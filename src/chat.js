// A plain chat with Gemini, apart from the phone line: its own page (<prefix>/chat) and API (<prefix>/chat/api/...),
// the same login as the admin page. Conversations are kept in ai_chats / ai_chat_msgs; answers stream as they come.
import { checkToken, HttpError } from './auth.js';
import { all, first, geminiKey, getConfig, getSetting, nowSec, putSetting, run } from './data.js';
import { AiError, listModels } from './gemini.js';
import { quotaAlert, quotaOk } from './reports.js';
import { setUsage } from './usage.js';

const ENDPOINT = 'https://generativelanguage.googleapis.com/v1beta/models/';
const HISTORY = 40; // messages sent back to the model with each question
const MAX_FILES_BYTES = 15 * 1024 * 1024;
export const CHAT_INSTRUCTIONS = 'אתה עוזר אישי חכם. ענה בעברית (אלא אם פנו אליך בשפה אחרת), בשפה נקייה ומכובדת, ברור ומסודר. השתמש בכותרות, רשימות וקוד כשזה עוזר.';


const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });

export async function chatSettings(env) {
  const cfg = await getConfig(env);
  return {
    model: (await getSetting(env, 'chat_model')) || cfg.model,
    instructions: (await getSetting(env, 'chat_instructions')) ?? CHAT_INSTRUCTIONS,
    search: (await getSetting(env, 'chat_search')) !== '0',
  };
}

const chatOf = async (env, id) => {
  const c = await first(env, `SELECT * FROM ai_chats WHERE id = ?`, +id);
  if (!c) throw new HttpError(404, 'השיחה לא נמצאה');
  return c;
};

const titleOf = (text, files) => {
  const t = String(text || '').replace(/\s+/g, ' ').trim();
  return (t || (files[0]?.name ? `קובץ: ${files[0].name}` : 'שיחה חדשה')).slice(0, 60);
};

/** The request to Gemini: the conversation so far, then the new question with its files. */
function contentsOf(history, text, files) {
  const contents = history.filter((m) => !m.error && m.text).map((m) => ({ role: m.role === 'user' ? 'user' : 'model', parts: [{ text: m.text }] }));
  const parts = files.map((f) => ({ inlineData: { mimeType: f.mime, data: f.data } }));
  if (text) parts.push({ text });
  contents.push({ role: 'user', parts });
  return contents;
}

/** Sends to Gemini and streams back our own events: {t} text pieces, then {done} or {error}; saves the answer. */
async function send(env, chat, b, ctx, fetchImpl) {
  const text = String(b.text || '').trim().slice(0, 100000);
  const files = (Array.isArray(b.files) ? b.files : []).slice(0, 10).map((f) => ({ name: String(f.name || 'file').slice(0, 120), mime: String(f.mime || 'application/octet-stream').slice(0, 100), data: String(f.data || '') }));
  if (!text && !files.length) throw new HttpError(400, 'אין מה לשלוח');
  if (files.reduce((n, f) => n + f.data.length * 0.75, 0) > MAX_FILES_BYTES) throw new HttpError(400, 'הקבצים גדולים מדי (עד 15MB ביחד)');
  const key = await geminiKey(env);
  if (!key) throw new HttpError(400, 'לא הוגדר מפתח Gemini (בממשק הניהול, בלשונית חיבור והגדרות)');
  const s = await chatSettings(env);
  const model = String(b.model || s.model);
  const search = b.search ?? s.search;

  const history = (await all(env, `SELECT role, text, error FROM ai_chat_msgs WHERE chat_id = ? ORDER BY id DESC LIMIT ?`, chat.id, HISTORY)).reverse();
  const t0 = nowSec();
  await run(env, `INSERT INTO ai_chat_msgs (chat_id, role, text, files, at) VALUES (?, 'user', ?, ?, ?)`, chat.id, text, files.length ? JSON.stringify(files.map((f) => ({ name: f.name, mime: f.mime }))) : null, t0);
  if (!history.length) await run(env, `UPDATE ai_chats SET title = ? WHERE id = ?`, titleOf(text, files), chat.id);
  await run(env, `UPDATE ai_chats SET updated = ? WHERE id = ?`, t0, chat.id);
  setUsage({ via: 'chat' }); // the admin's own chat: no client

  const body = { contents: contentsOf(history, text, files), systemInstruction: { parts: [{ text: `${s.instructions}\n\nהתאריך והשעה עכשיו (ישראל): ${new Date().toLocaleString('he-IL', { timeZone: 'Asia/Jerusalem' })}` }] } };
  const call = (withSearch) => fetchImpl(`${ENDPOINT}${encodeURIComponent(model)}:streamGenerateContent?alt=sse`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
    body: JSON.stringify({ ...body, ...(withSearch ? { tools: [{ google_search: {} }] } : {}) }),
  });

  const enc = new TextEncoder();
  const { readable, writable } = new TransformStream();
  const w = writable.getWriter();
  const emit = (o) => w.write(enc.encode(`data: ${JSON.stringify(o)}\n\n`));
  const work = (async () => {
    let answer = '';
    let tokens = 0;
    let finish = '';
    const sources = new Map();
    try {
      let res = await call(search);
      if (res.status === 400 && search) res = await call(false); // a model without search
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        throw new AiError(`Gemini ${res.status}: ${d?.error?.message || res.statusText}`);
      }
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = '';
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        let i;
        while ((i = buf.indexOf('\n')) >= 0) {
          const line = buf.slice(0, i).trim();
          buf = buf.slice(i + 1);
          if (!line.startsWith('data:')) continue;
          let d;
          try { d = JSON.parse(line.slice(5)); } catch { continue; }
          if (d.promptFeedback?.blockReason) throw new Error(`Gemini חסם את השאלה (${d.promptFeedback.blockReason})`);
          const cand = d.candidates?.[0];
          const piece = (cand?.content?.parts || []).filter((p) => !p.thought && p.text).map((p) => p.text).join('');
          if (piece) { answer += piece; await emit({ t: piece }); }
          for (const g of cand?.groundingMetadata?.groundingChunks || []) if (g.web?.uri) sources.set(g.web.uri, g.web.title || g.web.uri);
          if (cand?.finishReason) finish = cand.finishReason;
          if (d.usageMetadata?.totalTokenCount) tokens = d.usageMetadata.totalTokenCount;
        }
      }
      if (!answer.trim()) throw new Error(`Gemini לא החזיר תשובה${finish ? ` (${finish})` : ''}`);
      const src = [...sources].slice(0, 12).map(([url, title]) => ({ url, title }));
      const r = await run(env, `INSERT INTO ai_chat_msgs (chat_id, role, text, sources, model, tokens, at) VALUES (?, 'model', ?, ?, ?, ?, ?)`, chat.id, answer, src.length ? JSON.stringify(src) : null, model, tokens, nowSec());
      await quotaOk(env);
      await emit({ done: true, id: r.meta?.last_row_id ?? null, sources: src, model, cut: finish === 'MAX_TOKENS' });
    } catch (e) {
      const msg = String(e?.message || e);
      await quotaAlert(env, e, 'צ\'אט באתר');
      await run(env, `INSERT INTO ai_chat_msgs (chat_id, role, text, model, error, at) VALUES (?, 'model', ?, ?, 1, ?)`, chat.id, answer ? `${answer}\n\n[נקטע: ${msg}]` : msg, model, nowSec()).catch(() => {});
      await emit({ error: msg }).catch(() => {});
    } finally {
      await w.close().catch(() => {});
    }
  })();
  ctx?.waitUntil?.(work);
  return new Response(readable, { headers: { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-store', 'X-Accel-Buffering': 'no' } });
}

const ROUTES = [
  ['GET', /^chats$/, async (env, req, url) => {
    const q = (url.searchParams.get('q') || '').trim();
    const rows = q
      ? await all(env, `SELECT c.id, c.title, c.updated, c.pinned FROM ai_chats c WHERE c.title LIKE ?1 OR EXISTS (SELECT 1 FROM ai_chat_msgs m WHERE m.chat_id = c.id AND m.text LIKE ?1) ORDER BY c.pinned DESC, c.updated DESC LIMIT 200`, `%${q}%`)
      : await all(env, `SELECT id, title, updated, pinned FROM ai_chats ORDER BY pinned DESC, updated DESC LIMIT 200`);
    return json({ rows });
  }],
  ['POST', /^chats$/, async (env) => {
    const t = nowSec();
    const r = await run(env, `INSERT INTO ai_chats (title, created, updated) VALUES ('שיחה חדשה', ?, ?)`, t, t);
    return json({ id: r.meta.last_row_id });
  }],
  ['GET', /^chats\/(\d+)$/, async (env, req, url, m) => {
    const chat = await chatOf(env, m[1]);
    const rows = await all(env, `SELECT id, role, text, files, sources, model, error, at FROM ai_chat_msgs WHERE chat_id = ? ORDER BY id`, chat.id);
    return json({ chat, rows: rows.map((r) => ({ ...r, files: r.files ? JSON.parse(r.files) : [], sources: r.sources ? JSON.parse(r.sources) : [] })) });
  }],
  ['PATCH', /^chats\/(\d+)$/, async (env, req, url, m) => {
    const chat = await chatOf(env, m[1]);
    const b = await req.json().catch(() => ({}));
    if (b.title != null) await run(env, `UPDATE ai_chats SET title = ? WHERE id = ?`, String(b.title).trim().slice(0, 80) || chat.title, chat.id);
    if (b.pinned != null) await run(env, `UPDATE ai_chats SET pinned = ? WHERE id = ?`, b.pinned ? 1 : 0, chat.id);
    return json({ ok: true });
  }],
  ['DELETE', /^chats\/(\d+)$/, async (env, req, url, m) => {
    await run(env, `DELETE FROM ai_chat_msgs WHERE chat_id = ?`, +m[1]);
    await run(env, `DELETE FROM ai_chats WHERE id = ?`, +m[1]);
    return json({ ok: true });
  }],
  // the last answer again: drops it (and anything after the last question) and asks once more
  ['POST', /^chats\/(\d+)\/retry$/, async (env, req, url, m, ctx) => {
    const chat = await chatOf(env, m[1]);
    const q = await first(env, `SELECT * FROM ai_chat_msgs WHERE chat_id = ? AND role = 'user' ORDER BY id DESC LIMIT 1`, chat.id);
    if (!q) throw new HttpError(400, 'אין שאלה לשלוח שוב');
    if (q.files) throw new HttpError(400, 'לשאלה עם קבצים צריך לשלוח שוב את הקבצים');
    await run(env, `DELETE FROM ai_chat_msgs WHERE chat_id = ? AND id >= ?`, chat.id, q.id);
    const b = await req.json().catch(() => ({}));
    return send(env, chat, { ...b, text: q.text }, ctx.ctx, ctx.fetchImpl);
  }],
  ['POST', /^chats\/(\d+)\/send$/, async (env, req, url, m, ctx) => send(env, await chatOf(env, m[1]), await req.json().catch(() => ({})), ctx.ctx, ctx.fetchImpl)],
  ['GET', /^settings$/, async (env) => json(await chatSettings(env))],
  ['PUT', /^settings$/, async (env, req) => {
    const b = await req.json().catch(() => ({}));
    if (b.model != null) await putSetting(env, 'chat_model', String(b.model).slice(0, 100));
    if (b.instructions != null) await putSetting(env, 'chat_instructions', String(b.instructions).slice(0, 20000));
    if (b.search != null) await putSetting(env, 'chat_search', b.search ? '1' : '0');
    return json(await chatSettings(env));
  }],
  ['GET', /^models$/, async (env, req, url, m, ctx) => json(await listModels(await geminiKey(env), ctx.fetchImpl))],
];

/** `path` is after <prefix>/chat/api/. */
export async function handleChat(request, env, path, ctx = {}) {
  try {
    await checkToken(env, request);
    const url = new URL(request.url);
    for (const [method, re, fn] of ROUTES) {
      const m = path.match(re);
      if (m && request.method === method) return await fn(env, request, url, m, { ctx: ctx.ctx, fetchImpl: ctx.fetchImpl || fetch });
    }
    return json({ error: 'לא נמצא' }, 404);
  } catch (e) {
    if (e instanceof HttpError) return json({ error: e.message }, e.status);
    return json({ error: String(e?.message || e) }, 500);
  }
}
