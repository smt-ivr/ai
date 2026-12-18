// JSON API for the admin page. One password (auth.js); every route but status and login needs the token.
import { changePassword, checkToken, HttpError, login } from './auth.js';
import {
  all, cleanConfig, DEFAULTS, delSetting, first, geminiKey, getConfig, getKey, getPhone, getSetting, normalizePhone, nowSec,
  getGroup, listOf, moveClients, perOk, putSetting, rotateKey, rulesFor, rulesOf, run, saveConfig, todayStart, usedQuestions, windowStart,
} from './data.js';
import { AiError, ask, listModels, pickVoice, speak, systemText, VOICE_INFO } from './gemini.js';
import { checkToken as checkYemot, download, fromBase64, remove, upload, yemotToken, YemotError } from './yemot.js';
import { closeBrowser } from './browser.js';
import { cleanRules, discardDrafts, draftAudio, publishDrafts } from './drafts.js';
import { addMaterial, clientSystemIds, folderOf, keepAudio, libFolder, listMaterials, systemsFor, toWav } from './files.js';
import { clientFiles } from './ivr.js';
import { historyOf } from './memory.js';
import { putPrices, usageReport } from './usage.js';
import { adminEmails, answerReport, cardHtml, closeReport, listReports, sendMail } from './reports.js';
import { blockMail, mailGuardList, unblockMail } from './mailguard.js';
import { listDates, phoneLists } from './tzintuk.js';
import { aiExtension, approvedCallerIds, ensureRegisterExtension, readExtIni, writeExtIni, isRegistered, registerPath, sendTzintuk, tzintukCaller } from './tzintuk.js';
import { forgetJar } from './web.js';
import { BUILD } from './build-info.js';
import { ADMIN_NOTE, CALL_NOTE, callFunctions, priorityNote, userNote } from './tools.js';

const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });
const body = (req) => req.json().catch(() => ({}));

/** The AI's tools for a client, as in a call of theirs (no call: nothing is played, no ring). */
async function toolsAs(env, rawPhone, asAdmin, ctx) {
  const phone = rawPhone ? phoneParam(String(rawPhone)) : null;
  const cfg = await getConfig(env);
  const rules = await rulesOf(env, cfg, phone);
  const systems = phone ? await systemsFor(env, { phone }) : [];
  return callFunctions(env, { cfg, key: await geminiKey(env), admin: asAdmin || rules.admin, phone: phone || 'admin', ctx: ctx.ctx, systems, via: 'admin', who: phone || 'admin', fetchImpl: ctx.fetchImpl });
}

function phoneParam(raw) {
  const p = normalizePhone(decodeURIComponent(raw));
  if (!p) throw new HttpError(400, 'מספר טלפון לא תקין');
  return p;
}
const optInt = (v, lo, hi, what) => {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  if (!Number.isInteger(n) || n < lo || n > hi) throw new HttpError(400, `${what} לא תקין`);
  return n;
};

/** The extension's ext.ini in Yemot: the link and key, and the hold music while Gemini answers. */
export function extIni(cfg, key, link) {
  // api_end_goto=.: when the server fails midway (no answer), Yemot plays M1607 (our own short "a fault" file in the
  // extension) and enters this extension again, instead of moving the caller to the main extension; the server then
  // says the request failed and goes on (the server itself hangs up only when it cannot answer at all)
  const lines = ['type=api', `api_link=${link}`, `api_add_0=key=${key}`, 'api_hangup_send=yes', 'api_end_goto=.'];
  if (cfg.holdMusic !== 'off') {
    lines.push('api_wait_answer_music_on_hold=yes');
    if (cfg.holdMusic === 'custom' && cfg.holdName) lines.push(`api_wait_answer_music_on_hold_different=${cfg.holdName}`);
    if (cfg.holdContinue) lines.push('api_wait_answer_music_on_hold_continue_all_sends=yes');
  }
  return lines.join('\n');
}

/** Creates (id null) or updates a group from the page's form. */
export async function saveGroup(env, id, b) {
  const name = String(b.name ?? '').trim().slice(0, 60);
  if (!name) throw new HttpError(400, 'חסר שם לקבוצה');
  const per = b.per ? String(b.per) : null;
  if (per && !perOk(per)) throw new HttpError(400, 'תקופה לא תקינה');
  const offerCut = b.offer_cut === true ? 1 : b.offer_cut === false ? 0 : null; // null = the general setting
  const vals = [name, ['default', 'allowed', 'blocked'].includes(b.status) ? b.status : 'default', optInt(b.max_q, 0, 99999, 'מספר השאלות'), per,
    optInt(b.per_call, 1, 100, 'מספר השאלות לשיחה'), optInt(b.music_per_day, 0, 1000, 'מספר קטעי המוזיקה'), b.shared ? 1 : 0,
    String(b.instructions ?? '').trim().slice(0, 8000), b.instr_mode === 'replace' ? 'replace' : 'add', String(b.topics ?? '').trim().slice(0, 1000), nowSec()];
  if (id) {
    if (!(await getGroup(env, id))) throw new HttpError(404, 'הקבוצה לא נמצאה');
    await run(env, `UPDATE ai_groups SET name = ?, status = ?, max_q = ?, per = ?, per_call = ?, music_per_day = ?, shared = ?, instructions = ?, instr_mode = ?, topics = ?, updated_at = ? WHERE id = ?`, ...vals, id);
    await run(env, `UPDATE ai_groups SET offer_cut = ? WHERE id = ?`, offerCut, id);
    return { id };
  }
  const res = await run(env, `INSERT INTO ai_groups (name, status, max_q, per, per_call, music_per_day, shared, instructions, instr_mode, topics, updated_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, ...vals, vals[10]);
  await run(env, `UPDATE ai_groups SET offer_cut = ? WHERE id = ?`, offerCut, res.meta.last_row_id);
  return { id: res.meta.last_row_id };
}

/** Creates or updates a connected system; the token is checked with Yemot first. */
/** E-mails and phones from the page's text fields, checked. */
function contacts(b) {
  const emails = String(b.emails ?? '').split(/[\s,;]+/).map((e) => e.trim().toLowerCase()).filter(Boolean);
  for (const e of emails) if (!/^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(e)) throw new HttpError(400, `כתובת מייל לא תקינה: ${e}`);
  const phones = String(b.phones ?? '').split(/[\s,;]+/).filter(Boolean).map((p) => { const n = normalizePhone(p); if (!n) throw new HttpError(400, `מספר טלפון לא תקין: ${p}`); return n; });
  return { emails: emails.join(', '), phones: phones.join(', ') };
}

async function saveSystem(env, id, b, fetchImpl) {
  const name = String(b.name ?? '').trim().slice(0, 60);
  const token = String(b.token ?? '').trim();
  if (!name) throw new HttpError(400, 'חסר שם למערכת');
  const old = id ? await first(env, `SELECT token, emails, phones FROM ai_systems WHERE id = ?`, id) : null;
  if (id && !old) throw new HttpError(404, 'מערכת לא נמצאה');
  // editing without a new token keeps the saved one (the page never shows it)
  if (!token && old) return keepToken(env, id, name, b, old);
  if (!/^[\x21-\x7e]{6,300}$/.test(token)) throw new HttpError(400, 'הטוקן לא תקין');
  try { await checkYemot(token, fetchImpl); } catch (e) { if (e instanceof YemotError) throw new HttpError(400, e.message); throw e; }
  // the first way of linking (now: clients): kept as it was when the page does not send it
  const { emails, phones } = b.emails == null && b.phones == null ? { emails: old?.emails || '', phones: old?.phones || '' } : contacts(b);
  const rules = JSON.stringify(cleanRules(b.rules || {}));
  const t = nowSec();
  if (id) {
    await run(env, `UPDATE ai_systems SET name = ?, token = ?, emails = ?, phones = ?, rules = ?, updated_at = ? WHERE id = ?`, name, token, emails, phones, rules, t, id);
    return { id };
  }
  const res = await run(env, `INSERT INTO ai_systems (name, token, emails, phones, rules, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)`, name, token, emails, phones, rules, t, t);
  return { id: res.meta.last_row_id };
}

async function keepToken(env, id, name, b, old) {
  const { emails, phones } = b.emails == null && b.phones == null ? { emails: old.emails || '', phones: old.phones || '' } : contacts(b);
  await run(env, `UPDATE ai_systems SET name = ?, emails = ?, phones = ?, rules = ?, updated_at = ? WHERE id = ?`, name, emails, phones, JSON.stringify(cleanRules(b.rules || {})), nowSec(), id);
  return { id };
}

/** The connected systems for the page (only the admin sees it), with what happened on each. */
async function systemsView(env) {
  const since = nowSec() - 30 * 86400;
  const rows = await all(env, `SELECT s.id, s.name, s.token, s.emails, s.phones, s.rules, s.created_at, s.updated_at,
    (SELECT COUNT(*) FROM ai_drafts d WHERE d.system_id = s.id AND d.status = 'draft') AS waiting,
    (SELECT COUNT(*) FROM ai_jobs j WHERE j.system_id = s.id AND j.status = 'ok' AND j.at > ?) AS uploads,
    (SELECT COUNT(*) FROM ai_jobs j WHERE j.system_id = s.id AND j.status = 'error' AND j.at > ?) AS errors,
    (SELECT COUNT(*) FROM ai_sys_log l WHERE l.system_id = s.id AND l.at > ?) AS looks,
    MAX(COALESCE((SELECT MAX(at) FROM ai_jobs j WHERE j.system_id = s.id), 0), COALESCE((SELECT MAX(at) FROM ai_sys_log l WHERE l.system_id = s.id), 0)) AS last
    FROM ai_systems s ORDER BY s.name`, since, since, since);
  const clients = await all(env, `SELECT phone, name, system_ids FROM ai_phones WHERE system_ids IS NOT NULL AND system_ids != ''`);
  return rows.map(({ token, ...x }) => ({ ...x, token, token_hint: token.includes(':') ? token.split(':')[0] + ':••••' : mask(token),
    clients: clients.filter((c) => clientSystemIds(c).includes(x.id)).map((c) => ({ phone: c.phone, name: c.name || '' })) }));
}

// What was done on the systems, newest first: uploads, drafts made / dropped, failures and looks (list, check, play).
const ACTIVITY = `SELECT * FROM (
  SELECT 'j' || j.id AS key, j.system_id, j.via, j.who, CASE j.status WHEN 'ok' THEN 'upload' ELSE j.status END AS kind, j.request, j.result AS detail, j.ms, j.at FROM ai_jobs j
  UNION ALL SELECT 'd' || d.id, d.system_id, d.via, d.who, 'discard', '', '/' || CASE WHEN d.target_folder != '' THEN d.target_folder || '/' ELSE '' END || d.target_file, 0, COALESCE(d.done_at, d.at) FROM ai_drafts d WHERE d.status = 'discarded'
  UNION ALL SELECT 'l' || l.id, l.system_id, l.via, l.who, l.kind, '', l.detail, 0, l.at FROM ai_sys_log l)`;
const KINDS = { upload: ['upload'], draft: ['draft', 'discard'], error: ['error', 'tzfail', 'aiissue'], look: ['list', 'check', 'play'], tzintuk: ['tzintuk', 'tzfail'] };

async function activity(env, url) {
  const q = url.searchParams, where = [], args = [];
  if (+q.get('system')) { where.push('system_id = ?'); args.push(+q.get('system')); }
  if (KINDS[q.get('kind')]) { where.push(`kind IN (${KINDS[q.get('kind')].map(() => '?').join(', ')})`); args.push(...KINDS[q.get('kind')]); }
  if (['phone', 'email', 'admin'].includes(q.get('via'))) { where.push('via = ?'); args.push(q.get('via')); }
  const text = String(q.get('q') || '').trim().slice(0, 80);
  if (text) { where.push('(detail LIKE ? OR request LIKE ? OR who LIKE ?)'); args.push(...Array(3).fill(`%${text}%`)); }
  const offset = Math.max(0, +q.get('offset') || 0), limit = 50;
  const rows = await all(env, `${ACTIVITY}${where.length ? ' WHERE ' + where.join(' AND ') : ''} ORDER BY at DESC, key DESC LIMIT ? OFFSET ?`, ...args, limit + 1, offset);
  const names = new Map((await all(env, `SELECT s.id, s.name FROM ai_systems s`)).map((s) => [s.id, s.name]));
  const people = await all(env, `SELECT phone, name, emails FROM ai_phones WHERE (name IS NOT NULL AND name != '') OR (emails IS NOT NULL AND emails != '')`);
  const nameOf = (who) => { const w = String(who || '').toLowerCase(); const p = people.find((x) => x.phone === who || String(x.emails || '').toLowerCase().split(/[\s,]+/).includes(w)); return p ? p.name || p.phone : ''; };
  return { items: rows.slice(0, limit).map((r) => ({ ...r, system: names.get(r.system_id) || '', name: r.who === 'admin' ? 'מנהל' : nameOf(r.who) })), more: rows.length > limit, offset };
}

let liveCache = { at: 0, data: null };
/** The calls in the AI extension now: who, how long, and what they asked last. Cached for a second (many tabs, one request). */
async function liveCalls(env, fetchImpl = fetch) {
  if (liveCache.data && Date.now() - liveCache.at < 900) return liveCache.data;
  const own = await yemotToken(env);
  if (!own) throw new HttpError(400, 'אין לשלוחת ה-AI טוקן של ימות המשיח');
  const ext = String((await aiExtension(env)) || '').replace(/^\/+|\/+$/g, '');
  const res = await fetchImpl(`https://www.call2all.co.il/ym/api/GetCallsStatus?${new URLSearchParams({ token: own })}`, { signal: AbortSignal.timeout(8000) });
  const d = await res.json().catch(() => ({}));
  if (d.responseStatus !== 'OK') throw new HttpError(502, `ימות המשיח: ${d.message || 'לא הצלחתי לקרוא את השיחות הפעילות'}`);
  const inAi = (p) => { const x = String(p ?? '').replace(/^\/+|\/+$/g, ''); return ext ? x === ext || x.startsWith(`${ext}/`) : true; };
  const calls = (d.calls || []).filter((c) => inAi(c.callData?.path));
  const phoneOf = (x) => { const p = String(x || '').replace(/\D/g, '').replace(/^972/, '0'); return /^0\d{8,9}$/.test(p) ? p : ''; };
  const out = [];
  for (const c of calls) {
    const phone = phoneOf(c.callData?.callerIdNum);
    const start = Math.round((c.callData?.startTime || Date.now()) / 1000);
    const who = phone ? await first(env, `SELECT name FROM ai_phones WHERE phone = ?`, phone) : null;
    // this call's questions: asked by this phone since the call started
    const qs = phone ? await all(env, `SELECT question, answer, status, at FROM ai_messages WHERE phone = ? AND at >= ? ORDER BY id DESC LIMIT 30`, phone, start - 5) : [];
    out.push({ id: c.callId, phone, name: who?.name || '', seconds: c.callTime ?? Math.max(0, nowSec() - start), path: `/${String(c.callData?.path || '').replace(/^\/+/, '')}`, status: c.callData?.status || '',
      questions: qs.length, last_q: qs[0]?.question || '', last_a: qs[0]?.answer || '', last_status: qs[0]?.status || '', last_at: qs[0]?.at || null });
  }
  liveCache = { at: Date.now(), data: { at: Date.now(), ext: `/${ext}`, count: out.length, other: (d.calls || []).length - out.length, calls: out } };
  return liveCache.data;
}

const mask = (k) => (k ? `${k.slice(0, 4)}…${k.slice(-4)}` : '');

/** A phone with its effective rules and its use in the current window. */
async function phoneView(env, cfg, phone, row, stats, groups = null) {
  const group = row?.group_id ? (groups ? groups.get(row.group_id) : await getGroup(env, row.group_id)) : null;
  const rules = rulesFor(cfg, row, phone, group);
  return {
    phone,
    name: row?.name || '',
    status: row?.status || 'default',
    max_q: row?.max_q ?? null,
    per: row?.per ?? null,
    per_call: row?.per_call ?? null,
    instructions: row?.instructions || '',
    instr_mode: row?.instr_mode || 'add',
    topics: row?.topics || '',
    eff_topics: rules.topics,
    system_ids: row ? clientSystemIds(row) : [],
    emails: row?.emails || '',
    say_remaining: row?.say_remaining ?? null,
    offer_cut: row?.offer_cut ?? null,
    eff_offer_cut: rules.offerCut,
    allow_service: row?.allow_service ?? null,
    eff_say_remaining: rules.sayRemaining,
    eff_allow_service: rules.allowService,
    group_id: row?.group_id ?? null,
    group_name: rules.groupName,
    shared: rules.sharedQ,
    music_per_day: row?.music_per_day ?? null,
    eff_music: rules.musicPerDay,
    can_forms: !!row?.can_forms,
    can_download: !!row?.can_download,
    has_rules: !!row,
    allowed: rules.allowed,
    limit: rules.maxQ,
    eff_per: rules.per,
    eff_per_call: rules.perCall,
    used: await usedQuestions(env, phone, rules),
    total: stats?.total || 0,
    last_at: stats?.last_at || null,
  };
}

/** This server's phone address (<prefix>/talk), from the admin request's own address. */
const talkUrl = (req) => { const u = new URL(req.url); return `${u.origin}${u.pathname.replace(/\/api\/.*$/, '')}/talk`; };

const ROUTES = [
  ['GET', /^status$/, async () => json({ ok: true }), { open: true }],
  // an error in a browser showing the page: written to the server log only (open, so it works before a login too)
  ['POST', /^client-error$/, async (env, req) => {
    const t = await req.text().catch(() => '');
    if (t.length < 4000) { let b = {}; try { b = JSON.parse(t); } catch { /* not JSON */ } console.log('client-error', JSON.stringify({ m: String(b.m || '').slice(0, 1500), ua: String(b.ua || '').slice(0, 300), at: String(b.at || '').slice(0, 40) })); }
    return json({ ok: true });
  }, { open: true }],
  ['POST', /^login$/, async (env, req) => json(await login(env, req)), { open: true }],
  ['POST', /^password$/, async (env, req) => json({ token: await changePassword(env, req) })],

  // what each client costs (src/usage.js), the price list, and money limits per client (empty = none)
  ['GET', /^usage$/, async (env) => json(await usageReport(env))],
  ['PUT', /^usage\/prices$/, async (env, req) => json(await putPrices(env, await body(req)))],
  ['PUT', /^usage\/limits\/([^/]+)$/, async (env, req, url, m) => {
    const phone = normalizePhone(decodeURIComponent(m[1]));
    if (!phone) throw new HttpError(400, 'מספר לא תקין');
    const b = await body(req);
    const money = (x) => (x === '' || x == null || !(Number(x) > 0) ? null : Math.min(10000, Number(x)));
    const r = await run(env, `UPDATE ai_phones SET money_day = ?, money_month = ?, updated_at = ? WHERE phone = ?`, money(b.money_day), money(b.money_month), nowSec(), phone);
    if (!r.meta?.changes) throw new HttpError(404, 'הלקוח לא נמצא ברשימת הלקוחות');
    return json({ phone, money_day: money(b.money_day), money_month: money(b.money_month) });
  }],

  ['GET', /^summary$/, async (env) => {
    const cfg = await getConfig(env);
    const today = todayStart(), week = windowStart('week');
    const [t, w, all_, phones, errs, recent] = await Promise.all([
      first(env, `SELECT COUNT(*) AS n, COALESCE(AVG(ms), 0) AS ms FROM ai_messages WHERE status = 'ok' AND at >= ?`, today),
      first(env, `SELECT COUNT(*) AS n FROM ai_messages WHERE status = 'ok' AND at >= ?`, week),
      first(env, `SELECT COUNT(*) AS n, COUNT(DISTINCT phone) AS phones, COUNT(DISTINCT call_id) AS calls FROM ai_messages WHERE status = 'ok'`),
      first(env, `SELECT COUNT(DISTINCT phone) AS n FROM ai_messages WHERE at >= ?`, today),
      first(env, `SELECT COUNT(*) AS n FROM ai_messages WHERE status = 'error' AND at >= ?`, today),
      all(env, `SELECT m.*, p.name FROM ai_messages m LEFT JOIN ai_phones p ON p.phone = m.phone ORDER BY m.id DESC LIMIT 8`),
    ]);
    return json({
      today: t.n, avg_ms: Math.round(t.ms), week: w.n, total: all_.n, phones_total: all_.phones, calls: all_.calls, phones_today: phones.n, errors_today: errs.n,
      enabled: cfg.enabled, access: cfg.access, has_key: !!(await geminiKey(env)), model: cfg.model, recent,
    });
  }],

  ['GET', /^messages$/, async (env, req, url) => {
    const phone = url.searchParams.get('phone') ? phoneParam(url.searchParams.get('phone')) : null;
    const q = (url.searchParams.get('q') || '').trim();
    const status = url.searchParams.get('status');
    const offset = Math.max(0, Number(url.searchParams.get('offset')) || 0);
    const where = [], params = [];
    if (phone) { where.push('m.phone = ?'); params.push(phone); }
    if (q) { where.push('(m.question LIKE ? OR m.answer LIKE ? OR m.phone LIKE ? OR p.name LIKE ?)'); params.push(...Array(4).fill(`%${q}%`)); }
    if (status === 'ok' || status === 'error') { where.push('m.status = ?'); params.push(status); }
    const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const total = (await first(env, `SELECT COUNT(*) AS n FROM ai_messages m LEFT JOIN ai_phones p ON p.phone = m.phone ${w}`, ...params)).n;
    const rows = await all(env, `SELECT m.*, p.name FROM ai_messages m LEFT JOIN ai_phones p ON p.phone = m.phone ${w} ORDER BY m.id DESC LIMIT 50 OFFSET ?`, ...params, offset);
    return json({ total, rows });
  }],
  // Conversations: the questions grouped by conversation (a call, or a mail thread), newest first.
  ['GET', /^conversations$/, async (env, req, url) => {
    const sp = url.searchParams;
    const phone = sp.get('phone') ? phoneParam(sp.get('phone')) : null;
    const q = (sp.get('q') || '').trim();
    const via = sp.get('via');
    const offset = Math.max(0, Number(sp.get('offset')) || 0);
    const where = [], params = [];
    if (phone) { where.push('m.phone = ?'); params.push(phone); }
    if (via === 'email') where.push(`m.call_id LIKE 'mail:%'`);
    if (via === 'phone') where.push(`m.call_id NOT LIKE 'mail:%'`);
    if (q) { where.push('COALESCE(m.conv, m.call_id) IN (SELECT COALESCE(x.conv, x.call_id) FROM ai_messages x LEFT JOIN ai_phones y ON y.phone = x.phone WHERE x.question LIKE ? OR x.answer LIKE ? OR x.phone LIKE ? OR y.name LIKE ?)'); params.push(...Array(4).fill(`%${q}%`)); }
    const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const having = sp.get('status') === 'error' ? `HAVING SUM(m.status = 'error') > 0` : '';
    const grouped = `SELECT COALESCE(m.conv, m.call_id) AS k, m.phone, MAX(p.name) AS name, MIN(m.at) AS first_at, MAX(m.at) AS last_at, COUNT(*) AS n,
      SUM(m.status = 'error') AS errors, MAX(COALESCE(m.hidden, 0)) AS hidden, MIN(m.id) AS first_id, MAX(m.id) AS last_id, SUM(m.rec IS NOT NULL) AS recs
      FROM ai_messages m LEFT JOIN ai_phones p ON p.phone = m.phone ${w} GROUP BY k ${having}`;
    const total = (await first(env, `SELECT COUNT(*) AS n FROM (${grouped})`, ...params)).n;
    const rows = await all(env, `${grouped} ORDER BY last_at DESC, last_id DESC LIMIT 30 OFFSET ?`, ...params, offset);
    if (rows.length) {
      const ids = rows.flatMap((r) => [r.first_id, r.last_id]);
      const texts = Object.fromEntries((await all(env, `SELECT id, question, answer, status, error FROM ai_messages WHERE id IN (${ids.map(() => '?').join(',')})`, ...ids)).map((x) => [x.id, x]));
      for (const r of rows) {
        r.via = String(r.k).startsWith('mail:') ? 'email' : 'phone';
        r.title = String(texts[r.first_id]?.question || '').slice(0, 160);
        const last = texts[r.last_id];
        r.last = String(last?.status === 'error' ? `תקלה: ${last.error || ''}` : last?.answer || '').slice(0, 200);
      }
    }
    return json({ total, rows });
  }],
  // The clients who talked, for the filter: by name, with how many conversations and when last.
  ['GET', /^conversations\/clients$/, async (env) => json(await all(env, `SELECT m.phone, MAX(p.name) AS name, COUNT(DISTINCT COALESCE(m.conv, m.call_id)) AS convs,
    SUM(m.call_id LIKE 'mail:%') AS mails, MAX(m.at) AS last FROM ai_messages m LEFT JOIN ai_phones p ON p.phone = m.phone GROUP BY m.phone ORDER BY last DESC LIMIT 500`))],
  // One conversation, in order; with the conversation it continues (a resumed one) and its tzintukim.
  ['GET', /^conversations\/thread$/, async (env, req, url) => {
    const k = url.searchParams.get('k') || '';
    const rows = await all(env, `SELECT m.*, p.name FROM ai_messages m LEFT JOIN ai_phones p ON p.phone = m.phone WHERE COALESCE(m.conv, m.call_id) = ? ORDER BY m.id`, k);
    if (!rows.length) throw new HttpError(404, 'השיחה לא נמצאה');
    const resumed = await first(env, `SELECT from_conv FROM ai_resumes WHERE conv = ?`, k).catch(() => null);
    const callId = String(k).replace(/#\d+$/, '');
    const rings = await all(env, `SELECT status, what, summary, at, sent_at FROM ai_notify WHERE call_id = ? OR call_id = ? ORDER BY id`, k, callId).catch(() => []);
    return json({ k, via: String(k).startsWith('mail:') ? 'email' : 'phone', rows, resumed_from: resumed?.from_conv || null, rings });
  }],
  // Continue a conversation that ended, from the admin page: the AI answers as in that conversation (the client's
  // systems, drafts, memory and permissions), and the turn is saved in it, so a call or mail later continues from here.
  ['POST', /^conversations\/continue$/, async (env, req, url, m, ctx) => {
    const b = await body(req);
    const k = String(b.k ?? '');
    const question = String(b.question ?? '').trim().slice(0, 4000);
    if (!question) throw new HttpError(400, 'כתבו מה לבקש');
    const head = await first(env, `SELECT call_id, phone FROM ai_messages WHERE COALESCE(conv, call_id) = ? AND phone IS NOT NULL ORDER BY id LIMIT 1`, k);
    if (!head) throw new HttpError(404, 'השיחה לא נמצאה');
    const phone = head.phone;
    const cfg = await getConfig(env);
    const rules = await rulesOf(env, cfg, phone);
    const client = (await getPhone(env, phone)) || {};
    const systems = await systemsFor(env, { phone });
    const history = await historyOf(env, phone, k);
    const createdDrafts = [];
    const t0 = Date.now();
    const key = await geminiKey(env);
    const fns = callFunctions(env, { cfg, key, admin: rules.admin, canDownload: rules.canDownload, phone, ctx: ctx.ctx, callId: head.call_id, conv: k, systems, limited: !!rules.topics, via: 'admin', who: phone, createdDrafts, emails: listOf(client.emails), name: client.name || '', history, fetchImpl: ctx.fetchImpl });
    const info = [
      `פרטי הלקוח: ${client.name || ''} (טלפון ${phone}).${systems.length ? ` המערכות שלו: ${systems.map((x) => x.name).join(', ')}.` : ' אין לו מערכות משויכות.'}`,
      ...(await clientFiles(env, phone, { hasSystem: systems.length > 0 })),
    ].join('\n');
    const webNote = `המשך מהאתר: השיחה הזו כבר הסתיימה בטלפון או במייל, ו${cfg.adminName || 'המנהל'} ממשיך אותה עכשיו מממשק הניהול בשם הלקוח, כדי להשלים מה שנשאר פתוח. מה שנכתב כאן הוא בקשה בשם הלקוח: בצע אותה בכלים בהרשאות של הלקוח, כאילו הלקוח ביקש. אין כאן שיחת טלפון: אין הקלטה, אין השמעה ואין ניתוק. טיוטה שנוצרה: כתוב את מספרה, לאן תעלה ואם תדרוס קובץ קיים; המנהל ישמע אותה באתר ויאשר. אם חסר פרט, אל תנחש: כתוב מה חסר. ענה בטקסט קצר וברור.`;
    let row;
    try {
      const r = await ask({
        key, cfg: { ...cfg, maxChars: 3000, timeoutSec: 60, backupModel: '' }, question, history, fetchImpl: ctx.fetchImpl, functions: fns,
        instructions: [webNote, rules.instructions, CALL_NOTE, fns.note, rules.admin ? ADMIN_NOTE : userNote(cfg), info, priorityNote([rules.instructions, rules.topics && `מותר לדבר רק על: ${rules.topics}`].filter(Boolean).join('\n'))].filter(Boolean).join('\n\n'),
      });
      row = { status: 'ok', answer: r.text, error: null, tokens: r.tokens + fns.state.tokens, actions: r.actions || [] };
    } catch (e) {
      row = { status: 'error', answer: '', error: String(e?.message || e).slice(0, 500), tokens: 0, actions: [] };
    }
    await run(env, `INSERT INTO ai_messages (call_id, q_name, phone, question, answer, status, error, ms, tokens, at, speaker, conv, hidden) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING`,
      head.call_id, `web${Date.now()}`, phone, question, row.answer, row.status, row.error, Date.now() - t0, row.tokens, nowSec(), 'מנהל מהאתר', k, fns.state.forgotCurrent ? 1 : null);
    if (row.status === 'error') throw new HttpError(502, row.error);
    return json({ answer: row.answer, actions: row.actions, drafts: [...new Set(createdDrafts)], ms: Date.now() - t0 });
  }],
  // Tzintukim: who asked to be rung, what was sent, what failed; and (on request) who is on their list now.
  ['GET', /^tzintuk$/, async (env) => {
    const rows = await all(env, `SELECT n.*, p.name FROM ai_notify n LEFT JOIN ai_phones p ON p.phone = n.phone ORDER BY n.id DESC LIMIT 300`);
    const phones = await all(env, `SELECT n.phone, MAX(p.name) AS name, COUNT(*) AS asked, SUM(n.status = 'sent') AS sent, SUM(n.status = 'failed') AS failed,
      SUM(n.status = 'register') AS registering, MAX(n.at) AS last FROM ai_notify n LEFT JOIN ai_phones p ON p.phone = n.phone GROUP BY n.phone ORDER BY last DESC LIMIT 200`);
    const aiPath = await aiExtension(env);
    return json({ ai_ext: aiPath, has_token: !!(await yemotToken(env)), rows, phones: phones.map((x) => ({ ...x, register_path: registerPath(aiPath, x.phone) })) });
  }],
  // Who is on the tzintukim now (their lists in Yemot), who asked to register and did or did not finish, and when.
  ['GET', /^tzintuk\/subscribers$/, async (env, req, url, m, ctx) => {
    const token = await yemotToken(env);
    if (!token) throw new HttpError(400, 'לשלוחת ה-AI לא הוגדר טוקן של ימות המשיח');
    let lists;
    try { lists = await phoneLists(token, ctx.fetchImpl); } catch (e) { throw new HttpError(502, e.message); }
    const asked = await all(env, `SELECT n.phone, MAX(p.name) AS name, COUNT(*) AS asked, SUM(n.status = 'sent') AS sent, SUM(n.status = 'failed') AS failed,
      SUM(n.reg IS NOT NULL OR n.status = 'register') AS reg_asked, SUM(n.reg = 'done') AS reg_done, MAX(CASE WHEN n.reg IS NOT NULL OR n.status = 'register' THEN n.at END) AS reg_last,
      MAX(n.reg_at) AS reg_at, MAX(n.at) AS last FROM ai_notify n LEFT JOIN ai_phones p ON p.phone = n.phone GROUP BY n.phone`);
    const byPhone = new Map(asked.map((x) => [x.phone, x]));
    const phones = [...new Set([...lists.keys(), ...byPhone.keys()])].slice(0, 150);
    const names = new Map((await all(env, `SELECT phone, name FROM ai_phones WHERE name IS NOT NULL AND name != ''`)).map((x) => [x.phone, x.name]));
    const aiPath = await aiExtension(env);
    const rows = await Promise.all(phones.map(async (phone) => {
      const a = byPhone.get(phone) || {};
      const on = (lists.get(phone) || 0) > 0;
      const dates = lists.has(phone) ? await listDates(token, phone, ctx.fetchImpl).catch(() => ({})) : {};
      // connected; asked to register and did not finish; left the list; or only asked for tzintukim
      const state = on ? 'on' : a.reg_asked ? 'pending' : lists.has(phone) ? 'left' : 'off';
      return { phone, name: a.name || names.get(phone) || '', state, joined: dates.joined || '', left: dates.left || '', asked: a.asked || 0, sent: a.sent || 0, failed: a.failed || 0,
        reg_asked: a.reg_asked || 0, reg_last: a.reg_last || null, last: a.last || null, register_path: registerPath(aiPath, phone) };
    }));
    const order = { pending: 0, on: 1, left: 2, off: 3 };
    rows.sort((x, y) => order[x.state] - order[y.state] || (y.last || 0) - (x.last || 0));
    return json({ rows, checked_at: nowSec() });
  }],
  ['GET', /^tzintuk\/registered$/, async (env, req, url, m, ctx) => {
    const token = await yemotToken(env);
    if (!token) throw new HttpError(400, 'לשלוחת ה-AI לא הוגדר טוקן של ימות המשיח');
    const phones = (await all(env, `SELECT DISTINCT phone FROM ai_notify ORDER BY phone LIMIT 60`)).map((r) => r.phone);
    const out = {};
    await Promise.all(phones.map(async (p) => { out[p] = await isRegistered(token, p, ctx.fetchImpl).catch(() => null); }));
    return json(out);
  }],
  // A test tzintuk: free through the phone's own list; a phone not on it gets its registration extension made
  // (dial it and press 1), or, when asked (paid: true), a direct tzintuk (0.1 unit).
  ['POST', /^tzintuk\/test$/, async (env, req, url, m, ctx) => {
    const b = await body(req);
    const phone = phoneParam(b.phone);
    const token = await yemotToken(env);
    if (!token) throw new HttpError(400, 'לשלוחת ה-AI לא הוגדר טוקן של ימות המשיח');
    const aiPath = await aiExtension(env);
    const registered = await isRegistered(token, phone, ctx.fetchImpl);
    if (!registered && !b.paid) {
      let path = null;
      if (aiPath) { try { path = await ensureRegisterExtension(token, aiPath, phone, ctx.fetchImpl); } catch { /* shown as missing */ } }
      return json({ ok: false, registered: false, register_path: path });
    }
    await sendTzintuk(token, phone, aiPath, ctx.fetchImpl, await tzintukCaller(env), !registered);
    return json({ ok: true, registered, paid: !registered });
  }],
  // The tzintuk settings: the AI extension (learned from calls, may be corrected) and the caller ID, from the approved ones.
  ['GET', /^tzintuk\/settings$/, async (env, req, url, m, ctx) => {
    const token = await yemotToken(env);
    let approved = null, error = null;
    if (token) { try { approved = await approvedCallerIds(token, ctx.fetchImpl); } catch (e) { error = String(e?.message || e); } } else error = 'לשלוחת ה-AI לא הוגדר טוקן של ימות המשיח';
    const aiPath = await aiExtension(env);
    const ini = token && aiPath ? await readExtIni(token, aiPath, ctx.fetchImpl) : null;
    // the extension is the AI's when its ext.ini sends the calls to this server (type=api, the ivr-ai address)
    const talk = talkUrl(req);
    const link = ini == null ? '' : ((ini.match(/^api_link=(.*)$/m) || [])[1] || '').trim();
    const ext = ini == null ? null : { type: (ini.match(/^type=(.*)$/m) || [])[1] || '', is_ai: /^type=api/m.test(ini) && (link === talk || /(\/ai\/talk|ivr-ai)/.test(ini)), title: (ini.match(/^title=(.*)$/m) || [])[1] || '', ini, link, talk, link_ok: link === talk };
    return json({ ai_ext: aiPath, ext, caller_id: await tzintukCaller(env), approved, error, system: /^\d{6,12}:/.test(String(token || '')) ? String(token).split(':')[0] : '' });
  }],
  ['PUT', /^tzintuk\/settings$/, async (env, req, url, m, ctx) => {
    const b = await body(req);
    if (b.ai_ext !== undefined) {
      const p = String(b.ai_ext || '').replace(/^ivr2:/, '').replace(/^\/+|\/+$/g, '');
      if (p && !/^[0-9A-Za-z_\-]+(\/[0-9A-Za-z_\-]+)*$/.test(p)) throw new HttpError(400, 'נתיב שלוחה לא תקין (למשל 5 או 5/2)');
      await putSetting(env, 'ai_ext', p);
    }
    if (b.caller_id !== undefined) {
      const c = String(b.caller_id || '').replace(/[^\d+]/g, '');
      if (c) {
        const a = await approvedCallerIds(await yemotToken(env), ctx.fetchImpl);
        if (![a.main, ...a.secondary, ...a.callerIds].includes(c)) throw new HttpError(400, 'הזיהוי הזה לא מאושר במערכת להוצאת שיחות');
      }
      await putSetting(env, 'tzintuk_caller', c);
    }
    return json({ ok: true, ai_ext: await aiExtension(env), caller_id: await tzintukCaller(env) });
  }],
  // The AI extension in Yemot against the settings here: what its ext.ini should hold (this server's address,
  // the access key, the music on hold) and whether it does.
  ['GET', /^extension$/, async (env, req, url, m, ctx) => {
    const token = await yemotToken(env);
    const path = await aiExtension(env);
    const expected = extIni(await getConfig(env), await getKey(env), talkUrl(req));
    if (!token || !path) return json({ path, has_token: !!token, found: false, expected });
    const ini = await readExtIni(token, path, ctx.fetchImpl);
    if (ini == null) return json({ path, has_token: true, found: false, expected });
    const have = new Set(ini.split('\n').map((l) => l.trim()));
    const missing = expected.split('\n').filter((l) => !have.has(l));
    const link = ((ini.match(/^api_link=(.*)$/m) || [])[1] || '').trim();
    return json({ path, has_token: true, found: true, ini, expected, in_sync: !missing.length, missing: missing.map((l) => l.replace(/^(api_add_0=key=).+$/, '$1…')), link, link_ok: link === talkUrl(req) });
  }],
  // Writes the settings into the extension: its own lines (title, …) stay, the AI lines are replaced
  ['POST', /^extension\/apply$/, async (env, req, url, m, ctx) => {
    const token = await yemotToken(env);
    if (!token) throw new HttpError(400, 'לא הוגדר טוקן של ימות המשיח');
    const path = await aiExtension(env);
    if (!path) throw new HttpError(400, 'לא ידועה שלוחת ה-AI. כותבים אותה בשדה "שלוחת ה-AI"');
    const cur = (await readExtIni(token, path, ctx.fetchImpl)) ?? '';
    const keep = cur.split('\n').map((l) => l.replace(/\r$/, '')).filter((l) => l.trim() && !/^(type|api_[\w]*)=/.test(l));
    await writeExtIni(token, path, [extIni(await getConfig(env), await getKey(env), talkUrl(req)), ...keep].join('\n'), ctx.fetchImpl);
    return json({ ok: true, path });
  }],
  // The AI extension's ext.ini, edited on the page; fix_link: only api_link is set to this server's address
  ['PUT', /^ext-ini$/, async (env, req, url, m, ctx) => {
    const b = await body(req);
    const token = await yemotToken(env);
    if (!token) throw new HttpError(400, 'לשלוחת ה-AI לא הוגדר טוקן של ימות המשיח');
    const aiPath = await aiExtension(env);
    if (!aiPath) throw new HttpError(400, 'לא ידועה שלוחת ה-AI');
    let ini;
    if (b.fix_link) {
      const cur = (await readExtIni(token, aiPath, ctx.fetchImpl)) ?? '';
      const line = `api_link=${talkUrl(req)}`;
      ini = /^api_link=.*$/m.test(cur) ? cur.replace(/^api_link=.*$/m, line) : `${cur.replace(/\s*$/, '')}${cur.trim() ? '\n' : ''}${!/^type=/m.test(cur) ? 'type=api\n' : ''}${line}`;
    } else {
      ini = String(b.ini ?? '').replace(/\r\n?/g, '\n');
      if (ini.length > 20000) throw new HttpError(400, 'הקובץ ארוך מדי');
    }
    await writeExtIni(token, aiPath, ini, ctx.fetchImpl);
    return json({ ok: true, ini: await readExtIni(token, aiPath, ctx.fetchImpl) });
  }],
  ['DELETE', /^tzintuk\/(\d+)$/, async (env, req, url, m) => { await run(env, `DELETE FROM ai_notify WHERE id = ?`, +m[1]); return json({ ok: true }); }],
  ['DELETE', /^messages\/(\d+)$/, async (env, req, url, m, ctx) => {
    const row = await first(env, `SELECT rec FROM ai_messages WHERE id = ?`, +m[1]);
    if (row?.rec) await remove(await yemotToken(env), row.rec, ctx.fetchImpl); // the recording too
    await run(env, `DELETE FROM ai_messages WHERE id = ?`, +m[1]);
    return json({ ok: true });
  }],
  // The recorded question, from Yemot (for listening in the page).
  ['GET', /^messages\/(\d+)\/audio$/, async (env, req, url, m, ctx) => {
    const row = await first(env, `SELECT rec FROM ai_messages WHERE id = ?`, +m[1]);
    if (!row?.rec) throw new HttpError(404, 'אין הקלטה לשאלה הזו');
    try {
      const audio = await download(await yemotToken(env), row.rec, ctx.fetchImpl);
      return new Response(audio, { headers: { 'Content-Type': 'audio/wav', 'Cache-Control': 'private, max-age=3600' } });
    } catch (e) { if (e instanceof YemotError) throw new HttpError(502, e.message); throw e; }
  }],
  ['DELETE', /^messages$/, async (env, req, url) => {
    const phone = url.searchParams.get('phone');
    if (phone) await run(env, `DELETE FROM ai_messages WHERE phone = ?`, phoneParam(phone));
    else if (url.searchParams.get('all') === '1') await run(env, `DELETE FROM ai_messages`);
    else throw new HttpError(400, 'לא נבחר מה למחוק');
    return json({ ok: true });
  }],

  ['GET', /^phones$/, async (env) => {
    await moveClients(env);
    const cfg = await getConfig(env);
    const [rows, stats, groupRows] = await Promise.all([
      all(env, `SELECT * FROM ai_phones`),
      all(env, `SELECT phone, COUNT(*) AS total, MAX(at) AS last_at FROM ai_messages WHERE status = 'ok' GROUP BY phone`),
      all(env, `SELECT * FROM ai_groups`),
    ]);
    const groups = new Map(groupRows.map((g) => [g.id, g]));
    const byPhone = new Map(rows.map((r) => [r.phone, r]));
    const st = new Map(stats.map((s) => [s.phone, s]));
    const phones = [...new Set([...byPhone.keys(), ...st.keys()])];
    const out = await Promise.all(phones.map((p) => phoneView(env, cfg, p, byPhone.get(p), st.get(p), groups)));
    out.sort((a, b) => (b.last_at || 0) - (a.last_at || 0) || a.phone.localeCompare(b.phone));
    return json(out);
  }],
  ['GET', /^phones\/([^/]+)$/, async (env, req, url, m) => {
    const phone = phoneParam(m[1]);
    const cfg = await getConfig(env);
    const stats = await first(env, `SELECT COUNT(*) AS total, MAX(at) AS last_at FROM ai_messages WHERE phone = ? AND status = 'ok'`, phone);
    return json(await phoneView(env, cfg, phone, await getPhone(env, phone), stats));
  }],
  ['PUT', /^phones\/([^/]+)$/, async (env, req, url, m) => {
    const phone = phoneParam(m[1]);
    const old0 = await getPhone(env, phone);
    // a field the request does not send keeps its value (a partial update never wipes the rest)
    const sent = await body(req);
    const b = { ...sent };
    if (old0) {
      for (const k of ['name', 'status', 'max_q', 'per', 'per_call', 'instructions', 'instr_mode', 'group_id', 'music_per_day', 'topics']) if (!(k in sent)) b[k] = old0[k];
      for (const k of ['say_remaining', 'allow_service', 'offer_cut']) if (!(k in sent)) b[k] = old0[k] == null ? null : !!old0[k];
    }
    const status = ['default', 'allowed', 'blocked'].includes(b.status) ? b.status : 'default';
    const per = b.per ? String(b.per) : null;
    if (per && !perOk(per)) throw new HttpError(400, 'תקופה לא תקינה');
    const t = nowSec();
    const groupId = optInt(b.group_id, 1, 1e9, 'הקבוצה');
    if (groupId && !(await getGroup(env, groupId))) throw new HttpError(400, 'הקבוצה לא נמצאה');
    const tri = (v) => (v === true ? 1 : v === false ? 0 : null); // null = not set here
    const old = await getPhone(env, phone);
    // the client's systems and e-mails (kept as they were when the page does not send them)
    const ids = Array.isArray(b.system_ids) ? [...new Set(b.system_ids.map(Number).filter(Boolean))] : old ? clientSystemIds(old) : [];
    for (const sid of ids) if (!(await first(env, `SELECT 1 AS x FROM ai_systems WHERE id = ?`, sid))) throw new HttpError(400, 'מערכת לא נמצאה');
    const emails = b.emails == null ? old?.emails || '' : contacts({ emails: b.emails }).emails;
    for (const e of listOf(emails)) {
      const other = await first(env, `SELECT phone, name FROM ai_phones WHERE phone != ? AND (', ' || emails || ',') LIKE ?`, phone, `%, ${e},%`);
      if (other) throw new HttpError(400, `${e} כבר משויך ללקוח ${other.name || other.phone}`);
    }
    await run(env, `INSERT INTO ai_phones (phone, name, status, max_q, per, per_call, instructions, instr_mode, group_id, music_per_day, topics, say_remaining, allow_service, system_ids, emails, offer_cut, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(phone) DO UPDATE SET name = excluded.name, status = excluded.status, max_q = excluded.max_q, per = excluded.per,
        per_call = excluded.per_call, instructions = excluded.instructions, instr_mode = excluded.instr_mode,
        group_id = excluded.group_id, music_per_day = excluded.music_per_day, topics = excluded.topics, say_remaining = excluded.say_remaining, allow_service = excluded.allow_service, system_ids = excluded.system_ids, emails = excluded.emails, offer_cut = excluded.offer_cut, updated_at = excluded.updated_at`,
    phone, String(b.name ?? '').trim().slice(0, 80), status, optInt(b.max_q, 0, 99999, 'מספר השאלות'), per,
    optInt(b.per_call, 1, 100, 'מספר השאלות לשיחה'), String(b.instructions ?? '').trim().slice(0, 8000), b.instr_mode === 'replace' ? 'replace' : 'add',
    groupId, optInt(b.music_per_day, 0, 1000, 'מספר קטעי המוזיקה'), String(b.topics ?? '').trim().slice(0, 1000), tri(b.say_remaining), tri(b.allow_service), ids.join(', '), emails, tri(b.offer_cut), t, t);
    // forms (registration extensions) cost: only for clients the admin allowed; kept when the page does not send it
    if (typeof b.can_download === 'boolean') await run(env, `UPDATE ai_phones SET can_download = ? WHERE phone = ?`, b.can_download ? 1 : 0, phone);
    if (typeof b.can_forms === 'boolean') await run(env, `UPDATE ai_phones SET can_forms = ? WHERE phone = ?`, b.can_forms ? 1 : 0, phone);
    return json({ ok: true });
  }],
  ['DELETE', /^phones\/([^/]+)$/, async (env, req, url, m) => { await run(env, `DELETE FROM ai_phones WHERE phone = ?`, phoneParam(m[1])); return json({ ok: true }); }],
  // the client's materials (kept by mail and by phone): list, add a text, play, rename, delete
  ['GET', /^phones\/([^/]+)\/materials$/, async (env, req, url, m) => json(await listMaterials(env, phoneParam(m[1]), { q: url.searchParams.get('q') || '', limit: 1000 }))],
  ['POST', /^phones\/([^/]+)\/materials$/, async (env, req, url, m, ctx) => {
    const b = await body(req);
    if (b.data) {
      // an audio file from the page (any format: Yemot converts it in the AI line's own system)
      const own = await yemotToken(env);
      if (!own) throw new HttpError(400, 'אין לשלוחת ה-AI טוקן של ימות המשיח');
      const bytes = fromBase64(b.data);
      if (bytes.length > 40 * 1024 * 1024) throw new HttpError(400, 'הקובץ גדול מדי (עד 40MB)');
      let audio;
      try { audio = await toWav(own, bytes, String(b.mime || ''), String(b.filename || 'file'), ctx.fetchImpl, { wait: 1500 }); }
      catch (e) { throw new HttpError(400, `לא הצלחתי לקרוא את הקובץ כשמע: ${e?.message || e}`); }
      const name = String(b.name || b.filename || '').replace(/\.[a-z0-9]{2,4}$/i, '').trim() || 'קובץ';
      return json({ id: await keepAudio(env, { fetchImpl: ctx.fetchImpl }, audio, { name, note: String(b.note || ''), origin: 'admin', phone: phoneParam(m[1]), folder: b.folder || '' }) }, 201);
    }
    if (!String(b.name || '').trim() || !String(b.text || '').trim()) throw new HttpError(400, 'חסרים שם וטקסט');
    return json({ id: await addMaterial(env, { phone: phoneParam(m[1]), kind: 'text', name: b.name, note: b.note || '', text: b.text, origin: 'admin', folder: b.folder || '' }) }, 201);
  }],
  ['GET', /^materials\/(\d+)$/, async (env, req, url, m) => { const row = await first(env, `SELECT * FROM ai_library WHERE id = ?`, +m[1]); if (!row) throw new HttpError(404, 'לא נמצא'); return json({ ...row, folder: folderOf(row) }); }],
  // renaming a whole folder of the client's materials (nothing is deleted)
  ['POST', /^phones\/([^/]+)\/material-folders$/, async (env, req, url, m) => {
    const b = await body(req), from = libFolder(b.from), to = libFolder(b.to);
    if (!from || !to) throw new HttpError(400, 'חסר שם תיקייה');
    const rows = (await all(env, `SELECT id, kind, origin, folder FROM ai_library WHERE phone = ?`, phoneParam(m[1]))).filter((r) => folderOf(r) === from);
    for (let i = 0; i < rows.length; i += 90) { const part = rows.slice(i, i + 90); await run(env, `UPDATE ai_library SET folder = ?, updated_at = ? WHERE id IN (${part.map(() => '?').join(',')})`, to, nowSec(), ...part.map((r) => r.id)); }
    return json({ ok: true, moved: rows.length });
  }],
  ['PUT', /^materials\/(\d+)$/, async (env, req, url, m) => {
    const b = await body(req);
    const row = await first(env, `SELECT * FROM ai_library WHERE id = ?`, +m[1]);
    if (!row) throw new HttpError(404, 'לא נמצא');
    await run(env, `UPDATE ai_library SET name = ?, note = ?, text = ?, folder = ?, updated_at = ? WHERE id = ?`, String(b.name ?? row.name).trim().slice(0, 120) || row.name, String(b.note ?? row.note).slice(0, 500),
      row.kind === 'text' ? String(b.text ?? row.text ?? '').slice(0, 20000) : row.text, b.folder == null ? row.folder : libFolder(b.folder) || null, nowSec(), row.id);
    return json({ ok: true });
  }],
  ['DELETE', /^materials\/(\d+)$/, async (env, req, url, m, ctx) => {
    const row = await first(env, `SELECT * FROM ai_library WHERE id = ?`, +m[1]);
    if (!row) return json({ ok: true });
    await run(env, `DELETE FROM ai_library WHERE id = ?`, row.id);
    if (row.path && !row.ref) await remove(await yemotToken(env), `${row.path}.wav`, ctx.fetchImpl).catch(() => {});
    return json({ ok: true });
  }],
  ['GET', /^materials\/(\d+)\/audio$/, async (env, req, url, m, ctx) => {
    const row = await first(env, `SELECT path FROM ai_library WHERE id = ? AND kind = 'audio'`, +m[1]);
    if (!row?.path) throw new HttpError(404, 'הקובץ לא נמצא');
    try { return new Response(await download(await yemotToken(env), `${row.path}.wav`, ctx.fetchImpl), { headers: { 'Content-Type': 'audio/wav', 'Cache-Control': 'private, max-age=600' } }); }
    catch (e) { if (e instanceof YemotError) throw new HttpError(502, e.message); throw e; }
  }],
  // a file that was uploaded to a system (from the activity log): heard here
  ['GET', /^systems\/(\d+)\/file$/, async (env, req, url, m, ctx) => {
    const sys = await first(env, `SELECT token FROM ai_systems WHERE id = ?`, +m[1]);
    const path = String(url.searchParams.get('path') || '').replace(/\.wav$/i, '');
    if (!sys || !/^\/?[\w\-/]{1,120}$/.test(path) || path.includes('..')) throw new HttpError(404, 'הקובץ לא נמצא');
    try { return new Response(await download(sys.token, `/${path.replace(/^\/+/, '')}.wav`, ctx.fetchImpl), { headers: { 'Content-Type': 'audio/wav', 'Cache-Control': 'private, max-age=300' } }); }
    catch (e) { if (e instanceof YemotError) throw new HttpError(404, `הקובץ כבר לא נמצא במערכת (${e.message})`); throw e; }
  }],
  // who is on the AI line right now (Yemot's live calls of the AI line's own system, only inside the AI extension)
  // which version is live: a running number per deploy (kept in D1), the commit stamped on deploy, and when it went out
  ['GET', /^version$/, async (env) => {
    const meta = env.CF_VERSION_METADATA || {};
    const deployed = meta.timestamp ? Date.parse(meta.timestamp) : BUILD.builtAt;
    await run(env, `CREATE TABLE IF NOT EXISTS ai_versions (version_id TEXT PRIMARY KEY, n INTEGER NOT NULL, commit_id TEXT, message TEXT, deployed_at INTEGER)`);
    if (meta.id) {
      // the first look after a deploy gives it the next number (the first one: the number of commits so far)
      await run(env, `INSERT OR IGNORE INTO ai_versions (version_id, n, commit_id, message, deployed_at) SELECT ?, COALESCE(MAX(n) + 1, ?), ?, ?, ? FROM ai_versions`,
        meta.id, BUILD.count || 1, BUILD.commit || '', BUILD.message || '', deployed || null);
    }
    const list = await all(env, `SELECT n, commit_id, message, deployed_at FROM ai_versions ORDER BY n DESC LIMIT 15`);
    const cur = meta.id ? await first(env, `SELECT n FROM ai_versions WHERE version_id = ?`, meta.id) : null;
    return json({ id: meta.id || '', number: cur?.n ?? BUILD.count ?? null, commit: BUILD.commit || '', message: BUILD.message || '', committed_at: BUILD.committedAt || null, deployed_at: deployed || null, history: list });
  }],
  ['GET', /^live$/, async (env, req, url, m, ctx) => json(await liveCalls(env, ctx.fetchImpl))],
  ['POST', /^phones\/([^/]+)\/reset$/, async (env, req, url, m) => {
    const phone = phoneParam(m[1]);
    const t = nowSec();
    await run(env, `INSERT INTO ai_phones (phone, reset_at, created_at, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT(phone) DO UPDATE SET reset_at = excluded.reset_at, updated_at = excluded.updated_at`, phone, t, t, t);
    return json({ ok: true });
  }],

  // ---- groups
  ['GET', /^groups$/, async (env) => {
    const cfg = await getConfig(env);
    const rows = await all(env, `SELECT g.*, (SELECT COUNT(*) FROM ai_phones p WHERE p.group_id = g.id) AS members FROM ai_groups g ORDER BY g.name`);
    // the shared counter of each group, in its current period
    const out = await Promise.all(rows.map(async (g) => {
      const rules = rulesFor(cfg, null, `group:${g.id}`, g);
      const used = g.shared ? await usedQuestions(env, '', { ...rules, sharedQ: true }) : null;
      return { ...g, shared: !!g.shared, used, eff_max: rules.maxQ, eff_per: rules.per };
    }));
    return json(out);
  }],
  ['GET', /^groups\/(\d+)$/, async (env, req, url, m) => {
    const g = await getGroup(env, +m[1]);
    if (!g) throw new HttpError(404, 'הקבוצה לא נמצאה');
    const members = await all(env, `SELECT phone, name, status FROM ai_phones WHERE group_id = ? ORDER BY name, phone`, g.id);
    return json({ ...g, shared: !!g.shared, members });
  }],
  ['POST', /^groups$/, async (env, req) => json(await saveGroup(env, null, await body(req)), 201)],
  ['PUT', /^groups\/(\d+)$/, async (env, req, url, m) => json(await saveGroup(env, +m[1], await body(req)))],
  ['DELETE', /^groups\/(\d+)$/, async (env, req, url, m) => {
    await run(env, `UPDATE ai_phones SET group_id = NULL WHERE group_id = ?`, +m[1]);
    await run(env, `DELETE FROM ai_groups WHERE id = ?`, +m[1]);
    return json({ ok: true });
  }],
  ['POST', /^groups\/(\d+)\/reset$/, async (env, req, url, m) => { await run(env, `UPDATE ai_groups SET reset_at = ? WHERE id = ?`, nowSec(), +m[1]); return json({ ok: true }); }],
  // members: add (a phone that has no row gets one) or remove
  ['POST', /^groups\/(\d+)\/members$/, async (env, req, url, m) => {
    if (!(await getGroup(env, +m[1]))) throw new HttpError(404, 'הקבוצה לא נמצאה');
    const phone = phoneParam(String((await body(req)).phone ?? ''));
    const t = nowSec();
    await run(env, `INSERT INTO ai_phones (phone, group_id, created_at, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT(phone) DO UPDATE SET group_id = excluded.group_id, updated_at = excluded.updated_at`, phone, +m[1], t, t);
    return json({ ok: true, phone });
  }],
  ['DELETE', /^groups\/(\d+)\/members\/([^/]+)$/, async (env, req, url, m) => {
    await run(env, `UPDATE ai_phones SET group_id = NULL WHERE phone = ? AND group_id = ?`, phoneParam(m[2]), +m[1]);
    return json({ ok: true });
  }],

  ['GET', /^config$/, async (env) => json({ config: await getConfig(env), defaults: DEFAULTS })],
  ['PUT', /^config$/, async (env, req) => json({ config: await saveConfig(env, await body(req)) })],

  ['GET', /^gemini$/, async (env) => {
    const db = await getSetting(env, 'gemini_key');
    return json({ has_key: !!(db || env.GEMINI_API_KEY), source: db ? 'db' : env.GEMINI_API_KEY ? 'env' : null, masked: mask(db || env.GEMINI_API_KEY || '') });
  }],
  ['PUT', /^gemini$/, async (env, req) => {
    // Any printable key without spaces (Google's key formats vary); quotes from copying are removed.
    const key = String((await body(req)).key ?? '').trim().replace(/^["']+|["']+$/g, '');
    if (!/^[\x21-\x7e]{10,300}$/.test(key)) throw new HttpError(400, 'המפתח לא תקין: הדביקו את המפתח בלבד, בלי רווחים');
    await putSetting(env, 'gemini_key', key);
    return json({ ok: true, masked: mask(key) });
  }],
  ['GET', /^models$/, async (env, req, url, m, ctx) => {
    try { return json(await listModels(await geminiKey(env), ctx.fetchImpl)); } catch (e) {
      if (e instanceof AiError) throw new HttpError(502, e.message);
      throw e;
    }
  }],
  ['DELETE', /^gemini$/, async (env) => { await delSetting(env, 'gemini_key'); return json({ ok: true }); }],

  // Try a question from the page, with the instructions of a phone (or the general ones).
  // the test conversation ended ("new conversation" on the page): close its browser and forget its logins
  // the AI's tools, run by hand: as a client (its systems and permissions) or as the admin
  ['GET', /^tools$/, async (env, req, url, m, ctx) => json({ declarations: (await toolsAs(env, url.searchParams.get('phone'), url.searchParams.get('admin') === '1', ctx)).declarations })],
  ['POST', /^tools\/run$/, async (env, req, url, m, ctx) => {
    const b = await body(req);
    const fns = await toolsAs(env, b.phone, b.admin === true, ctx);
    const name = String(b.name ?? '');
    if (!fns.declarations.some((d) => d.name === name)) throw new HttpError(400, `אין כלי בשם ${name} ללקוח הזה`);
    const t0 = Date.now();
    try {
      const result = await fns.run(name, b.args && typeof b.args === 'object' ? b.args : {});
      return json({ ok: true, result, ms: Date.now() - t0, play: fns.state.play });
    } catch (e) { return json({ ok: false, error: String(e?.message || e), ms: Date.now() - t0 }); }
  }],
  ['POST', /^test\/end$/, async (env, req) => {
    const session = String((await body(req)).session ?? '');
    if (/^[\w-]{4,40}$/.test(session)) { await closeBrowser(env, `test-${session}`).catch(() => {}); await forgetJar(env, `test-${session}`); }
    return json({ ok: true });
  }],
  ['POST', /^test$/, async (env, req, url, m, ctx) => {
    const b = await body(req);
    const question = String(b.question ?? '').trim().slice(0, 4000);
    if (!question) throw new HttpError(400, 'כתבו שאלה');
    const cfg = b.config ? cleanConfig(b.config, await getConfig(env)) : await getConfig(env);
    const phone = b.phone ? phoneParam(String(b.phone)) : null;
    const rules = await rulesOf(env, cfg, phone);
    const history = (Array.isArray(b.history) ? b.history : []).slice(-10).map((h) => ({ question: String(h.question ?? ''), answer: String(h.answer ?? '') }));
    const t0 = Date.now();
    try {
      const key = await geminiKey(env);
      // one browser for the whole test conversation (like a phone call): its id comes from the page
      const session = /^[\w-]{4,40}$/.test(String(b.session ?? '')) ? String(b.session) : String(Date.now());
      const fns = callFunctions(env, { cfg, key, admin: rules.admin, phone: phone || 'test', ctx: ctx.ctx, callId: `test-${session}`, fetchImpl: ctx.fetchImpl });
      const instructions = [rules.instructions, CALL_NOTE, fns.note, rules.admin ? ADMIN_NOTE : userNote(cfg), priorityNote(rules.instructions)].filter(Boolean).join('\n\n');
      const r = await ask({ key, cfg, instructions, question, history, fetchImpl: ctx.fetchImpl, functions: fns });
      return json({ answer: r.text, tokens: r.tokens, ms: Date.now() - t0, system: systemText(instructions, cfg), actions: r.actions, allowed: rules.allowed });
    } catch (e) {
      if (e instanceof AiError) throw new HttpError(502, e.message);
      throw e;
    }
  }],

  ['GET', /^yemot$/, async (env) => {
    const db = await getSetting(env, 'yemot_token');
    return json({ has_token: !!(db || env.YEMOT_TOKEN), source: db ? 'db' : env.YEMOT_TOKEN ? 'env' : null, masked: mask(db || env.YEMOT_TOKEN || '') });
  }],
  ['PUT', /^yemot$/, async (env, req, url, m, ctx) => {
    const token = String((await body(req)).token ?? '').trim();
    if (!/^[\x21-\x7e]{6,300}$/.test(token)) throw new HttpError(400, 'הטוקן לא תקין');
    try { await checkYemot(token, ctx.fetchImpl); } catch (e) { if (e instanceof YemotError) throw new HttpError(400, e.message); throw e; }
    await putSetting(env, 'yemot_token', token);
    return json({ ok: true, masked: mask(token) });
  }],
  ['DELETE', /^yemot$/, async (env) => { await delSetting(env, 'yemot_token'); return json({ ok: true }); }],
  // Hear a Gemini voice in the page (returns a WAV file).
  ['POST', /^voice-test$/, async (env, req, url, m, ctx) => {
    const b = await body(req);
    const cfg = cleanConfig(b, await getConfig(env));
    const text = String(b.text ?? '').trim().slice(0, 500) || 'שלום, כך אני נשמע בטלפון.';
    try {
      const audio = await speak({ key: await geminiKey(env), cfg, text, fetchImpl: ctx.fetchImpl });
      return new Response(audio, { headers: { 'Content-Type': 'audio/wav', 'Cache-Control': 'no-store' } });
    } catch (e) { if (e instanceof AiError) throw new HttpError(502, e.message); throw e; }
  }],
  // Audio from free text: the request (how to say it, and what) goes as is to a Gemini voice model, which
  // takes instructions about voice, pace and pronunciation together with the text. Optionally uploaded to Yemot.
  ['POST', /^audio$/, async (env, req, url, m, ctx) => {
    const b = await body(req);
    const prompt = String(b.prompt ?? '').trim().slice(0, 8000);
    if (!prompt) throw new HttpError(400, 'כתבו מה ליצור');
    const base = await getConfig(env);
    // "auto": the voice that fits what the request says ("a warm man's voice …")
    const voice = b.voice === 'auto' ? await pickVoice({ key: await geminiKey(env), cfg: base, prompt, fetchImpl: ctx.fetchImpl }) : b.voice;
    const cfg = cleanConfig({ ttsVoice: voice, ttsModel: b.model }, base);
    // Yemot: a folder like "1" or "1/2" and a file name like "000" (letters, digits, - and _), checked before generating
    const folder = String(b.folder ?? '').trim().replace(/^\/+|\/+$/g, '');
    const name = String(b.name ?? '').trim() || '000';
    const toYemot = !!(folder || String(b.name ?? '').trim());
    if (folder && (!/^[\w\-/]{1,100}$/.test(folder) || folder.includes('..'))) throw new HttpError(400, 'שם תיקייה לא תקין');
    if (toYemot && !/^[\w\-]{1,60}$/.test(name)) throw new HttpError(400, 'שם קובץ לא תקין');
    let audio;
    try { audio = await speak({ key: await geminiKey(env), cfg, text: prompt, fetchImpl: ctx.fetchImpl, timeoutMs: 110000 }); }
    catch (e) { if (e instanceof AiError) throw new HttpError(502, e.message); throw e; }
    const headers = { 'Content-Type': 'audio/wav', 'Cache-Control': 'no-store', 'X-Voice': cfg.ttsVoice };
    if (toYemot) {
      try {
        const path = await upload(await yemotToken(env), `/${folder ? `${folder}/` : ''}${name}`, audio, ctx.fetchImpl);
        headers['X-Yemot-Path'] = encodeURIComponent(path);
      } catch (e) { if (e instanceof YemotError) throw new HttpError(502, e.message); throw e; }
    }
    return new Response(audio, { headers });
  }],
  // ---- connected Yemot systems (for audio jobs by e-mail and by phone) and the jobs log
  ['GET', /^systems$/, async (env) => json(await systemsView(env))],
  ['GET', /^systems\/activity$/, async (env, req, url) => json(await activity(env, url))],
  ['POST', /^systems$/, async (env, req, url, m, ctx) => json(await saveSystem(env, null, await body(req), ctx.fetchImpl), 201)],
  ['PUT', /^systems\/(\d+)$/, async (env, req, url, m, ctx) => json(await saveSystem(env, +m[1], await body(req), ctx.fetchImpl))],
  ['DELETE', /^systems\/(\d+)$/, async (env, req, url, m) => { await run(env, `DELETE FROM ai_systems WHERE id = ?`, +m[1]); return json({ ok: true }); }],
  // ---- messages to the admin (requests, missing abilities, faults)
  // background work: what runs now, what ended, and the technical details of each
  ['GET', /^bg$/, async (env) => {
    const { safePayload } = await import('./jobs.js');
    const rows = await all(env, `SELECT b.*, p.name AS who FROM ai_bg b LEFT JOIN ai_phones p ON p.phone = b.phone ORDER BY b.id DESC LIMIT 200`);
    return json({ now: nowSec(), queue: !!env.JOBS?.send, jobs: rows.map((r) => ({ ...r, payload: safePayload(r.payload) })) });
  }],
  ['POST', /^bg\/(\d+)\/retry$/, async (env, req, url, m, ctx) => {
    const { retryBackground } = await import('./jobs.js');
    try { await retryBackground(env, +m[1], { fetchImpl: ctx.fetchImpl, ...(ctx.ctx?.waitUntil ? { waitUntil: (w) => ctx.ctx.waitUntil(w) } : {}) }); return json({ ok: true }); } catch (e) { throw new HttpError(400, String(e?.message || e)); }
  }],
  ['POST', /^bg\/(\d+)\/stop$/, async (env, req, url, m) => {
    await run(env, `UPDATE ai_bg SET status = 'error', summary = 'הופסק בידי המנהל', done_at = ?, told = 1 WHERE id = ? AND status = 'running'`, nowSec(), +m[1]);
    return json({ ok: true });
  }],
  // songs: sources (Drive, sites), the index of the Drive files, what was learned, and every try
  ['GET', /^songs$/, async (env) => {
    const S = await import('./songs.js');
    const [sources, experience, log] = await Promise.all([
      all(env, `SELECT * FROM ai_song_sources ORDER BY id DESC`),
      S.siteExperience(env, 120),
      all(env, `SELECT l.*, p.name AS who FROM ai_song_log l LEFT JOIN ai_phones p ON p.phone = l.phone ORDER BY l.id DESC LIMIT 150`),
    ]);
    return json({ sources, experience, log });
  }],
  ['POST', /^songs\/sources$/, async (env, req, url, m, ctx) => {
    const S = await import('./songs.js');
    const b = await body(req);
    const wait = { fetchImpl: ctx.fetchImpl, ...(ctx.ctx?.waitUntil ? { waitUntil: (w) => ctx.ctx.waitUntil(w) } : {}) };
    try { return json(await S.addSource(env, { url: b.url, name: b.name, note: b.note, tips: b.tips, by: 'admin' }, ctx.fetchImpl, wait)); }
    catch (e) { throw new HttpError(400, String(e?.message || e)); }
  }],
  ['PUT', /^songs\/sources\/(\d+)$/, async (env, req, url, m) => {
    const b = await body(req);
    await run(env, `UPDATE ai_song_sources SET name = ?, note = ?, tips = ? WHERE id = ?`, String(b.name || '').slice(0, 120), String(b.note || '').slice(0, 500), String(b.tips || '').slice(0, 500), +m[1]);
    return json({ ok: true });
  }],
  ['DELETE', /^songs\/sources\/(\d+)$/, async (env, req, url, m) => {
    await run(env, `DELETE FROM ai_song_files WHERE source_id = ?`, +m[1]);
    await run(env, `DELETE FROM ai_song_sources WHERE id = ?`, +m[1]);
    return json({ ok: true });
  }],
  ['POST', /^songs\/sources\/(\d+)\/index$/, async (env, req, url, m, ctx) => {
    const S = await import('./songs.js');
    const wait = { fetchImpl: ctx.fetchImpl, ...(ctx.ctx?.waitUntil ? { waitUntil: (w) => ctx.ctx.waitUntil(w) } : {}) };
    try { const r = await S.indexLater(env, +m[1], ctx.fetchImpl, wait); if (r.indexed?.error) throw new Error(r.indexed.error); return json(r); } catch (e) { throw new HttpError(400, String(e?.message || e)); }
  }],
  ['GET', /^songs\/files$/, async (env, req, url) => {
    const S = await import('./songs.js');
    const q = url.searchParams.get('q') || '';
    const sid = +url.searchParams.get('source') || 0;
    if (sid) return json(await all(env, `SELECT name, folder, url FROM ai_song_files WHERE source_id = ? ORDER BY folder, name LIMIT 500`, sid));
    return json(q ? await S.findInSources(env, q, 50) : []);
  }],
  // Searching for songs from the page as in a call: the AI looks (our folders and the web) and can download;
  // what it downloads is kept in the materials of the chosen client (by default the admin's own phone).
  ['POST', /^songs\/ask$/, async (env, req, url, m, ctx) => {
    const b = await body(req);
    const question = String(b.q ?? '').trim().slice(0, 1000);
    if (!question) throw new HttpError(400, 'כתבו מה לחפש');
    const s = await songTools(env, ctx, b.phone);
    const found = [];
    const run0 = s.fns.run;
    s.fns.run = async (n, a) => { const r = await run0(n, a); if (n === 'find_song') found.push({ action: a?.action || 'search', args: a, result: r }); return r; };
    const history = (Array.isArray(b.history) ? b.history : []).slice(-6).map((h) => ({ question: String(h.question || '').slice(0, 1000), answer: String(h.answer || '').slice(0, 3000) }));
    const t0 = Date.now();
    const note = `חיפוש שירים מממשק הניהול: ${s.cfg.adminName || 'המנהל'} מחפש שיר או אלבום. השתמש ב-find_song בדיוק כמו בשיחה: חפש (בתיקיות שלנו וברשת), אמור בקצרה מה נמצא ומאיפה, והורד רק כשביקש להוריד או כשהבקשה ברורה ("תוריד את..."). מה שמורד נשמר בחומרים של ${s.label}. כאן אין שיחת טלפון: אין השמעה ואין צינתוק; אחרי הורדה אמור שזה בחומרים (lib:<מספר>). ענה בעברית, בקצרה.`;
    let r;
    try {
      r = await ask({ key: s.key, cfg: { ...s.cfg, maxChars: 2500, timeoutSec: 90, backupModel: '' }, question, history, fetchImpl: ctx.fetchImpl, functions: s.fns,
        instructions: [note, s.fns.note, s.rules.admin ? ADMIN_NOTE : userNote(s.cfg)].filter(Boolean).join('\n\n') });
    } catch (e) { throw new HttpError(502, String(e?.message || e).slice(0, 500)); }
    return json({ answer: r.text, found: songResults(found), for: s.label, ms: Date.now() - t0 });
  }],
  // a download button on a result: the same download as in a call, into the chosen client's materials
  ['POST', /^songs\/download$/, async (env, req, url, m, ctx) => {
    const b = await body(req);
    if (!String(b.url || '').trim()) throw new HttpError(400, 'חסר קישור');
    const s = await songTools(env, ctx, b.phone);
    try { return json({ ...(await s.fns.run('find_song', { action: 'download', url: b.url, name: b.name || '', pick: Number(b.pick) || undefined })), for: s.label }); }
    catch (e) { throw new HttpError(400, String(e?.message || e).slice(0, 500)); }
  }],
  // a link checked without downloading: what the line finds there
  ['POST', /^songs\/try$/, async (env, req, url, m, ctx) => {
    const S = await import('./songs.js');
    const b = await body(req);
    const t0 = Date.now();
    try { return json({ ...(await S.locateSong(env, b.url, { pick: b.pick, find: b.find || '', fetchImpl: ctx.fetchImpl })), ms: Date.now() - t0 }); }
    catch (e) { return json({ error: String(e?.message || e), ms: Date.now() - t0 }); }
  }],
  ['GET', /^reports$/, async (env, req, url) => json(await listReports(env, { status: ['open', 'done', 'all'].includes(url.searchParams.get('status')) ? url.searchParams.get('status') : 'open', limit: 200 }))],
  ['POST', /^reports\/(\d+)\/answer$/, async (env, req, url, m) => {
    try { return json(await answerReport(env, +m[1], (await body(req)).answer, 'admin page')); } catch (e) { throw new HttpError(400, String(e?.message || e)); }
  }],
  ['POST', /^reports\/(\d+)\/done$/, async (env, req, url, m) => json(await closeReport(env, +m[1], (await body(req)).note))],
  // Mail sending: the Resend key (never sent back, only its end) and the sender address.
  ['GET', /^mail-settings$/, async (env) => {
    const [key, from] = await Promise.all([getSetting(env, 'resend_key'), getSetting(env, 'mail_from')]);
    const domain = /@([^>\s]+)/.exec(from || '')?.[1] || '';
    return json({ has_key: !!key, key_hint: key ? `…${key.slice(-4)}` : '', mail_from: from || '', domain, ready: !!(key && domain) });
  }],
  ['PUT', /^mail-settings$/, async (env, req) => {
    const b = await body(req);
    if (b.resend_key) {
      if (!/^re_[A-Za-z0-9_]{10,}$/.test(String(b.resend_key))) throw new HttpError(400, 'מפתח Resend לא תקין (מתחיל ב-re_)');
      await putSetting(env, 'resend_key', String(b.resend_key));
    }
    // an empty field keeps the saved sender (a mail cannot go out without one)
    if (String(b.mail_from || '').trim()) {
      const f = String(b.mail_from || '').trim();
      if (!/^([^<>]*<)?[^@\s<>]+@[^@\s<>]+\.[^@\s<>]+>?$/.test(f)) throw new HttpError(400, 'כתובת שולח לא תקינה');
      await putSetting(env, 'mail_from', f);
    }
    return json({ ok: true });
  }],
  ['POST', /^mail-settings\/test$/, async (env) => {
    const to = await adminEmails(env);
    if (!to.length) throw new HttpError(400, 'לטלפון המנהל לא מוגדר מייל (בלשונית לקוחות)');
    try {
      for (const addr of to) await sendMail(env, { to: addr, subject: 'בדיקת שליחת מיילים', html: cardHtml('בדיקת שליחת מיילים', [], 'אם המייל הזה הגיע, שליחת המיילים של שיחה עם AI עובדת.'), text: 'שליחת המיילים עובדת.' });
    } catch (e) { throw new HttpError(502, String(e?.message || e)); }
    return json({ ok: true, to: to.map((x) => x.replace(/^(.).*(@.*)$/, '$1…$2')) });
  }],
  // The menu counters. Faults and failed tzintukim count only since the tab was last opened (?seen_x=time);
  // refusals by Gemini's safety filter are not faults.
  ['GET', /^counts$/, async (env, req, url) => {
    const n = async (sql, ...p) => (await first(env, sql, ...p).catch(() => null))?.n || 0;
    const seen = (k, min) => Math.max(min, Math.floor(+url.searchParams.get(`seen_${k}`) || 0));
    return json({
      reports_open: await n(`SELECT COUNT(*) AS n FROM ai_reports WHERE status = 'open'`),
      tz_failed: await n(`SELECT COUNT(*) AS n FROM ai_notify WHERE status = 'failed' AND at > ?`, seen('tzintuk', nowSec() - 7 * 86400)),
      mail_blocks: await n(`SELECT COUNT(*) AS n FROM ai_mail_blocks WHERE until > ?`, nowSec()),
      errors_today: await n(`SELECT COUNT(*) AS n FROM ai_messages WHERE status = 'error' AND at > ? AND error NOT LIKE '%SAFETY%' AND error NOT LIKE '%PROHIBITED%' AND error NOT LIKE '%BLOCKLIST%' AND error NOT LIKE '%חסם%'`, seen('messages', todayStart() - 1)),
    });
  }],
  ['GET', /^mail-guard$/, async (env) => json(await mailGuardList(env))],
  ['POST', /^mail-guard\/block$/, async (env, req) => {
    const b = await body(req);
    const addr = String(b.addr || '').trim().toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(addr)) return json({ error: 'כתובת מייל לא תקינה' }, 400);
    const hours = Number.isInteger(+b.hours) && +b.hours >= 1 && +b.hours <= 87600 ? +b.hours : (await getConfig(env)).mailBlockHours;
    await blockMail(env, addr, hours);
    return json({ ok: true });
  }],
  ['DELETE', /^mail-guard\/(.+)$/, async (env, req, url, m) => { await unblockMail(env, decodeURIComponent(m[1])); return json({ ok: true }); }],
  ['DELETE', /^reports\/(\d+)$/, async (env, req, url, m) => { await run(env, `DELETE FROM ai_reports WHERE id = ?`, +m[1]); return json({ ok: true }); }],
  // ---- drafts waiting to be published
  // all the drafts (waiting, uploaded, cancelled); ?phone= only one client's (made by phone or by one of the client's e-mails)
  ['GET', /^drafts$/, async (env, req, url) => {
    const p = url.searchParams.get('phone') ? phoneParam(url.searchParams.get('phone')) : null;
    const mails = p ? listOf((await first(env, `SELECT emails FROM ai_phones WHERE phone = ?`, p))?.emails) : [];
    const who = p ? [p, ...mails] : [];
    return json(await all(env, `SELECT d.*, s.name AS system, COALESCE(NULLIF(p.name, ''), q.name) AS client FROM ai_drafts d LEFT JOIN ai_systems s ON s.id = d.system_id LEFT JOIN ai_phones p ON p.phone = d.who LEFT JOIN ai_phones q ON (', ' || q.emails || ',') LIKE ('%, ' || d.who || ',%')
      ${who.length ? `WHERE lower(d.who) IN (${who.map(() => '?').join(', ')})` : ''} ORDER BY d.id DESC LIMIT ${p ? 200 : 300}`, ...who.map((x) => x.toLowerCase())));
  }],
  ['GET', /^drafts\/(\d+)\/audio$/, async (env, req, url, m, ctx) => {
    try { return new Response(await draftAudio(env, +m[1], ctx.fetchImpl), { headers: { 'Content-Type': 'audio/wav', 'Cache-Control': 'private, max-age=600' } }); }
    catch (e) {
      if (!(e instanceof YemotError)) throw e;
      const d = await first(env, `SELECT status, published_path FROM ai_drafts WHERE id = ?`, +m[1]);
      throw new HttpError(404, d?.status === 'published' ? `הקובץ כבר לא נמצא במקום שאליו הועלה (${d.published_path || ''}): כנראה נמחק או הוחלף מאז` : d?.status === 'discarded' ? 'הטיוטה בוטלה, ולכן הקובץ שלה נמחק' : 'הטיוטה לא נמצאה');
    }
  }],
  ['POST', /^drafts\/(\d+)\/publish$/, async (env, req, url, m, ctx) => {
    const b = await body(req);
    return json(await publishDrafts(env, { admin: true, systems: [], via: 'admin', who: 'admin', fetchImpl: ctx.fetchImpl }, [+m[1]], { overwrite: b.overwrite === true }));
  }],
  ['DELETE', /^drafts\/(\d+)$/, async (env, req, url, m, ctx) => json(await discardDrafts(env, { admin: true, systems: [], via: 'admin', who: 'admin', fetchImpl: ctx.fetchImpl }, [+m[1]]))],
  ['GET', /^jobs$/, async (env) => json(await all(env, `SELECT j.*, s.name AS system FROM ai_jobs j LEFT JOIN ai_systems s ON s.id = j.system_id ORDER BY j.id DESC LIMIT 100`))],
  ['GET', /^voices$/, async () => json(VOICE_INFO.map(([name, gender, sound]) => ({ name, gender, sound })))],
  ['GET', /^media$/, async (env) => json(await all(env, `SELECT m.*, p.name FROM ai_media m LEFT JOIN ai_phones p ON p.phone = m.phone ORDER BY m.id DESC LIMIT 100`))],
  ['GET', /^media\/(\d+)\/audio$/, async (env, req, url, m, ctx) => {
    const row = await first(env, `SELECT path FROM ai_media WHERE id = ? AND status = 'ready'`, +m[1]);
    if (!row?.path) throw new HttpError(404, 'הקובץ לא נמצא');
    try {
      const audio = await download(await yemotToken(env), `${row.path}.wav`, ctx.fetchImpl);
      return new Response(audio, { headers: { 'Content-Type': 'audio/wav', 'Cache-Control': 'private, max-age=3600' } });
    } catch (e) { if (e instanceof YemotError) throw new HttpError(502, e.message); throw e; }
  }],
  ['GET', /^setup$/, async (env) => json({ key: await getKey(env) })],
  ['GET', /^ini$/, async (env, req, url) => json({ ini: extIni(await getConfig(env), await getKey(env), url.searchParams.get('link') || '') })],
  ['POST', /^setup\/rotate$/, async (env) => json({ key: await rotateKey(env) })],
];

export async function handleAdmin(request, env, sub, ctx = {}) {
  const waitCtx = ctx.ctx;
  const url = new URL(request.url);
  try {
    for (const [method, re, fn, opts = {}] of ROUTES) {
      const m = re.exec(sub);
      if (!m || method !== request.method) continue;
      if (!opts.open) await checkToken(env, request);
      return await fn(env, request, url, m, { fetchImpl: ctx.fetchImpl || fetch, ctx: waitCtx });
    }
    return json({ error: 'לא נמצא' }, 404);
  } catch (err) {
    if (err instanceof HttpError) return json({ error: err.message }, err.status);
    console.error('[ivr-ai] admin', err?.stack || err);
    return json({ error: 'שגיאת שרת' }, 500);
  }
}

/** The song tools as in a call, for the page: saved for the chosen client (by default the admin's own phone). */
async function songTools(env, ctx, who) {
  const cfg = await getConfig(env);
  const phone = normalizePhone(String(who || '')) || cfg.adminPhones[0] || '';
  if (!phone) throw new HttpError(400, 'אין טלפון מנהל בהגדרות: בחרו לקוח שאצלו יישמר השיר');
  const rules = await rulesOf(env, cfg, phone);
  const client = (await getPhone(env, phone)) || {};
  const systems = await systemsFor(env, { phone });
  const key = await geminiKey(env);
  const fns = callFunctions(env, { cfg, key, admin: rules.admin, canDownload: true, phone, ctx: ctx.ctx, systems, via: 'admin', who: phone, emails: listOf(client.emails), name: client.name || '', fetchImpl: ctx.fetchImpl });
  return { cfg, key, rules, fns, phone, label: client.name ? `${client.name} (${phone})` : phone };
}
/** What find_song found, for buttons on the page: songs in our folders, albums, pages and links on the web, and downloads. */
function songResults(found) {
  const out = { folders: [], albums: [], web: [], links: [], downloads: [] };
  for (const f of found) {
    const r = f.result || {};
    for (const x of r.option_from_our_folders || []) {
      if (x.album) out.albums.push({ album: x.album, source: x.source, songs: (x.songs || []).slice(0, 40) });
      else if (x.url) out.folders.push({ name: x.name, folder: x.folder || '', source: x.source || '', url: x.url });
    }
    for (const p of r.web_pages || []) if (p.url || p.uri) out.web.push({ title: p.title || p.url || p.uri, url: p.url || p.uri });
    for (const l of Array.isArray(r.links) ? r.links : []) if (l?.url) out.links.push({ name: l.name || l.text || l.url, url: l.url });
    if (r.choose && Array.isArray(r.files)) for (const x of r.files) out.links.push({ name: x.file, url: f.args?.url || r.page, pick: x.pick });
    if (f.action === 'download' && (r.saved || r.downloading || r.indexing)) out.downloads.push({ name: r.name || f.args?.name || '', material: r.material || '', site: r.site || '', downloading: !!r.downloading, indexing: !!r.indexing });
  }
  const once = (a) => a.filter((x, i) => a.findIndex((y) => y.url === x.url && (y.pick || 0) === (x.pick || 0)) === i);
  return { folders: once(out.folders).slice(0, 30), albums: out.albums.slice(0, 6), web: once(out.web).slice(0, 12), links: once(out.links).slice(0, 30), downloads: out.downloads };
}
