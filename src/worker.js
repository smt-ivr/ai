// The Worker: the admin page and the phone line (src/index.js) under BASE_PATH, mail to ai@<domain>
// (src/email.js), and the mail it sends (Resend, with the key and sender kept in ai_settings).
import { handle } from './index.js';
import { handleEmail } from './email.js';
import { setMailer } from './reports.js';
import { getSetting, init } from './data.js';
import { consume, sweepBackground } from './jobs.js';
import PostalMime from './vendor/postal-mime/postal-mime.js';
import { meteredFetch, withUsage } from './usage.js';

// every request to Gemini is counted, for the client it was made for (src/usage.js)
globalThis.fetch = meteredFetch(globalThis.fetch.bind(globalThis));

/** Sends a mail through Resend, from ai@<the sender's domain>. Key and sender: ai_settings resend_key, mail_from. */
async function sendMail(env, { to, subject, html, text, headers, attachments }) {
  await init(env);
  const [key, from] = await Promise.all([getSetting(env, 'resend_key'), getSetting(env, 'mail_from')]);
  // the sender as set on the page ("name <address>"); its address also receives the replies
  const addr = /([^<\s]+@[^>\s]+)/.exec(from || '')?.[1];
  if (!key || !addr) throw new Error('שליחת מיילים לא מוגדרת (מפתח Resend וכתובת שולח)');
  const name = String(from).replace(/<[^>]*>/, '').replace(/["']/g, '').trim() || 'שיחה עם AI';
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: `${name} <${addr}>`, to: [to], subject, html, text, reply_to: addr, ...(headers ? { headers } : {}), ...(attachments?.length ? { attachments } : {}) }),
  });
  if (!res.ok) throw new Error(`שליחת המייל נכשלה (${res.status}): ${(await res.text()).slice(0, 200)}`);
}
setMailer(sendMail);

/** Did the mail pass the sender checks (DKIM or DMARC pass for the sender's domain)? A From line alone can be forged. */
export function mailAuthOk(headers, from) {
  const domain = String(from).split('@')[1] || '';
  const res = [headers.get('authentication-results'), headers.get('arc-authentication-results')].filter(Boolean).join(';').toLowerCase();
  if (!domain || !res) return false;
  const d = domain.replace(/\./g, '\\.');
  return new RegExp(`dmarc=pass[^;]*header\\.from=${d}`).test(res) || new RegExp(`dkim=pass[^;]*header\\.(d|i)=@?${d}`).test(res);
}

/** A mail to the AI line: parsed, then handled as the same client as by phone. */
async function aiMail(message, env, ctx) {
  const auto = (message.headers.get('auto-submitted') || 'no').toLowerCase() !== 'no' || /bulk|junk|auto_reply|list/i.test(message.headers.get('precedence') || '');
  if (auto || message.rawSize > 30_000_000) return;
  const p = await PostalMime.parse(message.raw);
  const from = String(p.from?.address || message.from || '').toLowerCase();
  if (!from || /^(mailer-daemon|postmaster|no-?reply)@/i.test(from) || /^ai@/i.test(from)) return;
  await init(env);
  const reply = (mail) => sendMail(env, mail);
  const result = await handleEmail(env, {
    from, subject: p.subject || '', text: p.text || '', messageId: p.messageId || '', inReplyTo: p.inReplyTo || '', references: p.references || '',
    authOk: mailAuthOk(message.headers, from), attachments: p.attachments || [],
  }, { reply, ctx });
  console.log('[ai-mail]', from, result.status, result.detail);
}

export default {
  fetch(request, env, ctx) {
    const url = new URL(request.url);
    const base = String(env.BASE_PATH || '').replace(/\/$/, '');
    let path = url.pathname;
    if (base && (path === base || path.startsWith(`${base}/`))) path = path.slice(base.length);
    return withUsage({ env, ctx, via: 'web' }, () => handle(request, env, path, ctx));
  },
  // heavy work from the call (src/jobs.js): background music, songs, downloads
  async queue(batch, env, ctx) {
    await init(env);
    await withUsage({ env, ctx, via: 'job' }, () => consume(batch, env));
  },
  async scheduled(event, env, ctx) {
    await init(env);
    ctx.waitUntil(withUsage({ env, ctx, via: 'job' }, () => sweepBackground(env)).catch((e) => console.error('[ivr-ai] sweep', e?.message || e)));
  },
  async email(message, env, ctx) {
    try { await withUsage({ env, ctx, via: 'email' }, () => aiMail(message, env, ctx)); } catch (err) { console.error('[ai-mail]', err?.stack || err); }
  },
};
