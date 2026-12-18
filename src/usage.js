// What the AI costs, per client. Every request to Gemini is counted where it goes out (the Worker's fetch is
// wrapped once, in worker.js): the tokens Google reports back (text in, audio in, out including thinking),
// priced by the price list (editable on the admin page, setting "prices"), and kept with the client the request
// was for. Who that is comes from the request being handled: a call, a mail, a background job (setUsage).
// Before this table existed only the total tokens of each answer were kept: the old months are an estimate.
import { AsyncLocalStorage } from 'node:async_hooks';
import { all, first, getSetting, nowSec, putSetting, run, windowStart } from './data.js';

export const usageStore = new AsyncLocalStorage();
/** Runs fn with a fresh "who is this for" (env, ctx for waitUntil, phone, via). */
export const withUsage = (base, fn) => usageStore.run({ phone: null, via: '', ...base }, fn);
/** The client (and how they came) of the request being handled now: what Gemini costs from here is theirs. */
export function setUsage(fields) {
  const s = usageStore.getStore();
  if (s) for (const [k, v] of Object.entries(fields)) if (v !== undefined) s[k] = v;
}

/**
 * Dollars per million tokens: in (text, images, video), audio (audio in), out (the answer and the thinking).
 * From Google's price page (checked 2026-12-18, standard paid tier). A price that starts on a date is written
 * "model@YYYY-MM-DD" and applies from that day (Google doubles the 3.8 prices on 2027-01-01).
 * A model is priced by the longest key its name starts with ("gemini-3.8-flash-tts" before "gemini-3.8-flash").
 */
export const DEFAULT_PRICES = {
  'gemini': { in: 0.75, audio: 0.75, out: 3.75 },
  'gemini@2027-01-01': { in: 1.5, audio: 1.5, out: 7.5 },
  'gemini-3.5-flash-lite': { in: 0.3, audio: 0.3, out: 2.5 },
  'gemini-3.8-flash': { in: 0.75, audio: 0.75, out: 3.75 },
  'gemini-3.8-flash@2027-01-01': { in: 1.5, audio: 1.5, out: 7.5 },
  'gemini-3.8-flash-tts': { in: 0.5, audio: 0.5, out: 9 },
  'gemini-3.8-flash-tts@2027-01-01': { in: 1, audio: 1, out: 18 },
};
export const PRICE_PAGE = 'https://aistudio.google.com/docs/pricing';

export async function getPrices(env) {
  try { const p = JSON.parse((await getSetting(env, 'prices')) || 'null'); if (p && typeof p === 'object' && p.models) return { models: p.models }; } catch { /* the defaults */ }
  return { models: DEFAULT_PRICES };
}
export async function putPrices(env, body) {
  const models = {};
  for (const [k, v] of Object.entries(body?.models || {})) {
    const key = String(k).trim().toLowerCase();
    if (!/^[a-z0-9][a-z0-9.\-]{0,80}(@\d{4}-\d{2}-\d{2})?$/.test(key)) continue;
    const num = (x) => Math.max(0, Math.min(1000, Number(x) || 0));
    models[key] = { in: num(v?.in), audio: num(v?.audio ?? v?.in), out: num(v?.out) };
  }
  if (!Object.keys(models).length) throw new Error('אין מחירים');
  await putSetting(env, 'prices', JSON.stringify({ models }));
  return { models };
}

/**
 * The dollar in shekels: the Bank of Israel's representative rate, kept for 6 hours. When the bank cannot be
 * reached, the last rate that came from it (with its date); never a guess.
 */
export async function usdRate(env, fetchImpl = fetch) {
  let kept = null;
  try { kept = JSON.parse((await getSetting(env, 'usdIls')) || 'null'); } catch { /* none */ }
  if (kept?.rate && nowSec() - kept.at < 6 * 3600) return kept;
  try {
    const res = await fetchImpl('https://boi.org.il/PublicApi/GetExchangeRate?key=USD&asJson=true', { signal: AbortSignal.timeout(8000), headers: { 'User-Agent': 'Mozilla/5.0' } });
    const d = await res.json();
    const rate = Number(d?.currentExchangeRate) / (Number(d?.unit) || 1);
    if (!(rate > 1 && rate < 10)) throw new Error('bad rate');
    const out = { rate, date: String(d.lastUpdate || '').slice(0, 10), at: nowSec(), source: 'בנק ישראל' };
    await putSetting(env, 'usdIls', JSON.stringify(out));
    return out;
  } catch (e) {
    console.error('[ivr-ai] usd rate', e?.message || e);
    return kept?.rate ? { ...kept, stale: true } : null;
  }
}

/** The price of a model on a day (YYYY-MM-DD, default today in Israel): the longest matching name, then the latest start date. */
export function priceOf(prices, model, day = null) {
  const m = String(model || '').toLowerCase();
  const today = day || new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem' }).format(new Date());
  let best = null, bestDate = '';
  for (const k of Object.keys(prices.models || {})) {
    const [name, from = ''] = k.split('@');
    if (!m.startsWith(name) || (from && from > today)) continue;
    const bn = best ? best.split('@')[0] : '';
    if (!best || name.length > bn.length || (name.length === bn.length && from > bestDate)) { best = k; bestDate = from; }
  }
  return (best && prices.models[best]) || { in: 0, audio: 0, out: 0 };
}
export const costOf = (p, u) => (u.in * p.in + u.audio * p.audio + u.out * p.out) / 1e6;

/** Google's usage report -> { in, audio, out } tokens. */
export function tokensOf(meta) {
  if (!meta) return null;
  const prompt = (meta.promptTokenCount || 0) + (meta.toolUsePromptTokenCount || 0);
  const audio = (meta.promptTokensDetails || []).filter((d) => d.modality === 'AUDIO').reduce((s, d) => s + (d.tokenCount || 0), 0);
  const out = (meta.candidatesTokenCount || 0) + (meta.thoughtsTokenCount || 0);
  if (!prompt && !out) return null;
  return { in: Math.max(0, prompt - audio), audio, out };
}

/** The usage report of a Gemini reply (a JSON reply, or a stream of "data:" lines whose last one has the totals). */
async function usageOfReply(res) {
  const text = await res.text();
  if (/^\s*[[{]/.test(text)) {
    const d = JSON.parse(text);
    const list = Array.isArray(d) ? d : [d];
    return list.reduce((m, x) => x?.usageMetadata || m, null);
  }
  let meta = null;
  for (const line of text.split('\n')) if (line.startsWith('data:')) { try { meta = JSON.parse(line.slice(5)).usageMetadata || meta; } catch { /* a cut line */ } }
  return meta;
}

const GEMINI = /^https:\/\/generativelanguage\.googleapis\.com\/.*\/models\/([^:/?]+):(generateContent|streamGenerateContent|predict)/;
/** A fetch that counts what each Gemini reply cost, for the client of the request being handled. */
export function meteredFetch(inner) {
  return async (input, init) => {
    const res = await inner(input, init);
    const url = typeof input === 'string' ? input : input?.url || String(input);
    const m = GEMINI.exec(url);
    const st = usageStore.getStore();
    if (m && res.ok && st?.env) {
      const p = usageOfReply(res.clone()).then((meta) => recordUsage(st.env, { phone: st.phone, via: st.via, model: m[1], tokens: tokensOf(meta) })).catch((e) => console.error('[ivr-ai] usage', e?.message || e));
      if (st.ctx?.waitUntil) st.ctx.waitUntil(p);
    }
    return res;
  };
}

export async function recordUsage(env, { phone, via, model, tokens }) {
  if (!tokens) return;
  const cost = costOf(priceOf(await getPrices(env), model), tokens);
  await run(env, `INSERT INTO ai_usage (at, phone, via, model, in_tok, audio_tok, out_tok, cost) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    nowSec(), phone || null, via || null, String(model).slice(0, 80), tokens.in, tokens.audio, tokens.out, cost);
}

/** Dollars a client used since a time. */
export const spentSince = async (env, phone, since) => (await first(env, `SELECT COALESCE(SUM(cost), 0) AS c FROM ai_usage WHERE phone = ? AND at >= ?`, phone, since))?.c || 0;

/**
 * A money limit of the client (ai_phones money_day / money_month, in dollars; empty = no limit). Returns the text
 * to tell them when it is used up, or null.
 */
export async function overBudget(env, phone, row = null) {
  const p = row || (await first(env, `SELECT money_day, money_month FROM ai_phones WHERE phone = ?`, phone));
  if (!p || (!(p.money_day > 0) && !(p.money_month > 0))) return null;
  if (p.money_day > 0 && (await spentSince(env, phone, windowStart('day'))) >= p.money_day) return 'הגעתם למגבלת השימוש היומית. אפשר לחזור מחר';
  if (p.money_month > 0 && (await spentSince(env, phone, windowStart('month'))) >= p.money_month) return 'הגעתם למגבלת השימוש החודשית. אפשר לחזור בחודש הבא';
  return null;
}

/**
 * The costs page: each client today, this month and in the last 30 days (exact, from the counting), and before
 * the counting began an estimate from the tokens of the old answers.
 */
export async function usageReport(env) {
  const prices = await getPrices(env);
  const rate = await usdRate(env);
  const now = nowSec(), day = windowStart('day'), month = windowStart('month'), d30 = now - 30 * 86400;
  const since = (await first(env, `SELECT MIN(at) AS a FROM ai_usage`))?.a || now;
  const rows = await all(env, `SELECT u.phone, MAX(p.name) AS name, MAX(p.money_day) AS money_day, MAX(p.money_month) AS money_month,
      SUM(CASE WHEN u.at >= ? THEN u.cost ELSE 0 END) AS today, SUM(CASE WHEN u.at >= ? THEN u.cost ELSE 0 END) AS month,
      SUM(CASE WHEN u.at >= ? THEN u.cost ELSE 0 END) AS d30, SUM(u.cost) AS total, COUNT(*) AS requests,
      SUM(u.in_tok) AS in_tok, SUM(u.audio_tok) AS audio_tok, SUM(u.out_tok) AS out_tok
    FROM ai_usage u LEFT JOIN ai_phones p ON p.phone = u.phone GROUP BY u.phone ORDER BY month DESC, total DESC`, day, month, d30);
  // before the counting: the tokens of each answer (calls and mails), priced as the answer model with a usual
  // split (most of a request is the instructions and the conversation going in)
  const cfgModel = JSON.parse((await getSetting(env, 'cfg')) || '{}').model || 'gemini-3.8-flash';
  const p = priceOf(prices, cfgModel);
  const perToken = (0.88 * p.in + 0.12 * p.out) / 1e6;
  const old = await all(env, `SELECT m.phone, MAX(ph.name) AS name, SUM(m.tokens) AS tokens, COUNT(*) AS questions, MIN(m.at) AS first_at
    FROM ai_messages m LEFT JOIN ai_phones ph ON ph.phone = m.phone WHERE m.at < ? AND m.tokens > 0 GROUP BY m.phone ORDER BY tokens DESC`, since);
  const byModel = await all(env, `SELECT model, SUM(cost) AS cost, COUNT(*) AS requests FROM ai_usage WHERE at >= ? GROUP BY model ORDER BY cost DESC`, month);
  const r6 = (x) => Math.round((x || 0) * 1e6) / 1e6;
  return {
    since, prices, price_page: PRICE_PAGE, usd_ils: rate?.rate || null, rate,
    totals: { today: r6(rows.reduce((s, r) => s + r.today, 0)), month: r6(rows.reduce((s, r) => s + r.month, 0)), d30: r6(rows.reduce((s, r) => s + r.d30, 0)) },
    clients: rows.map((r) => ({ ...r, today: r6(r.today), month: r6(r.month), d30: r6(r.d30), total: r6(r.total) })),
    by_model: byModel.map((r) => ({ ...r, cost: r6(r.cost) })),
    before: { model: cfgModel, clients: old.map((r) => ({ ...r, estimate: r6(r.tokens * perToken) })) },
  };
}
