// "Ring me when it is ready": a free tzintuk (Yemot's free-tzintuk lists) to the caller when a long job
// (background music, a song) finishes. Each phone has its own list, named after the phone, in the AI line's own
// system. A caller who is not on their list is sent once to a registration extension made for them
// (<AI extension>/99/<phone>, type=tzintuk: press 1 to join), which returns them to the AI extension.
// The tzintuk is remembered: the next call opens with "I rang you: …".
import { all, first, getSetting, nowSec, putSetting, run } from './data.js';
import { yemotToken } from './yemot.js';

const API = 'https://www.call2all.co.il/ym/api/';
const WAIT_SEC = 3 * 3600; // a request to ring waits this long for something to finish

const clean = (p) => String(p ?? '').replace(/^ivr2:/, '').replace(/^\/+|\/+$/g, '');
/** The AI extension's path (Yemot sends it with every request; kept for jobs that finish later). */
export async function rememberExtension(env, apiExtension) {
  const p = clean(apiExtension);
  if (p && p !== (await getSetting(env, 'ai_ext'))) await putSetting(env, 'ai_ext', p);
}
export const aiExtension = async (env) => clean(await getSetting(env, 'ai_ext'));
/** The caller ID the tzintuk goes out with ('' = the system's main number); one of the system's approved IDs. */
export const tzintukCaller = async (env) => String((await getSetting(env, 'tzintuk_caller')) || '');
export const registerPath = (aiPath, phone) => `${aiPath ? `${aiPath}/` : ''}99/${phone}`;

async function api(cmd, params, fetchImpl) {
  const res = await fetchImpl(`${API}${cmd}?${new URLSearchParams(params)}`, { signal: AbortSignal.timeout(15000) });
  return res.json().catch(() => ({}));
}

/** Is the phone on its own list (so a tzintuk reaches it)? */
export async function isRegistered(token, phone, fetchImpl = fetch) {
  const d = await api('TzintukimListManagement', { token, action: 'getlistEnteres', TzintukimList: phone }, fetchImpl);
  if (d.responseStatus !== 'OK') return false;
  return (d.enteres || []).some((e) => String(e.phone || '').replace(/\D/g, '').replace(/^972/, '0') === phone);
}

const phoneOf = (x) => String(x || '').replace(/\D/g, '').replace(/^972/, '0');

/** The system's tzintuk lists that are named after a phone (the AI makes one per caller): phone -> subscribers. */
export async function phoneLists(token, fetchImpl = fetch) {
  const d = await api('TzintukimListManagement', { token, action: 'getlists' }, fetchImpl);
  if (d.responseStatus !== 'OK') throw new Error(`ימות המשיח: ${d.message || 'לא הצלחתי לקרוא את רשימות הצינתוקים'}`);
  const out = new Map();
  for (const l of d.lists || []) { const p = phoneOf(l.listName); if (/^0\d{8,9}$/.test(p) && p === String(l.listName).replace(/^972/, '0')) out.set(p, +l.subscribers || 0); }
  return out;
}

/** All the tzintuk lists of a system: [{ name, subscribers }]. */
export async function systemLists(token, fetchImpl = fetch) {
  const d = await api('TzintukimListManagement', { token, action: 'getlists' }, fetchImpl);
  if (d.responseStatus !== 'OK') throw new Error(`ימות המשיח: ${d.message || 'לא הצלחתי לקרוא את רשימות הצינתוקים'}`);
  return (d.lists || []).map((l) => ({ name: String(l.listName), subscribers: +l.subscribers || 0, ...(l.active != null ? { active: +l.active || 0, blocked: +l.blocked || 0 } : {}) }));
}

/** Cost of a tzintuk to phone numbers directly (not through a list): units per number. */
export const PAID_TZINTUK_UNITS = 0.1;
/** How long a tzintuk rings: 16 seconds unless asked for less (1 to 16). */
export const TZ_SECONDS = 16;
export const tzSeconds = (s) => Math.max(1, Math.min(TZ_SECONDS, Math.round(Number(s) || TZ_SECONDS)));
/** A paid tzintuk straight to phone numbers (each costs units). phones: ['05…']. */
/**
 * Answering a tzintuk: '' = it cannot be answered at all; 'main' = answering and pressing 1 goes in as a call
 * to the system's number (the main extension); a folder = to that extension. (Yemot: sayInfoOnAnswer makes it
 * answerable, onAnswerTransferToFolder works only with it.)
 */
const onAnswer = (to) => (!to ? {} : to === 'main' ? { sayInfoOnAnswer: 'true' } : { sayInfoOnAnswer: 'true', onAnswerTransferToFolder: `/${String(to).replace(/^\/+|\/+$/g, '')}/` });
export async function phonesTzintuk(token, phones, fetchImpl = fetch, callerId = '', seconds = TZ_SECONDS, transfer = '') {
  const cid = cleanCid(callerId);
  const d = await api('RunTzintuk', { token, phones: phones.join(':'), TzintukTimeOut: String(tzSeconds(seconds)), ...onAnswer(transfer), ...(cid ? { callerId: cid } : {}) }, fetchImpl);
  if (d.responseStatus !== 'OK') throw new Error(cidError(d, 'הצינתוק לא נשלח'));
  return d;
}
/** Who is on a tzintuk list of a system: [{ phone, name, blocked }]. */
export async function tzintukEntries(token, list, fetchImpl = fetch) {
  const d = await api('TzintukimListManagement', { token, action: 'getlistEnteres', TzintukimList: String(list) }, fetchImpl);
  if (d.responseStatus !== 'OK') throw new Error(`ימות המשיח: ${d.message || `לא הצלחתי לקרוא את רשימת הצינתוקים ${list}`}`);
  const rows = d.enteres || [...(d.active || []).map((e) => ({ ...e, active: true })), ...(d.blocked || []).map((e) => ({ ...e, active: false }))];
  return rows.map((e) => ({ phone: phoneOf(e.phone), name: e.name || undefined, ...(e.active === false || e.active === '0' ? { blocked: true } : {}) })).filter((e) => e.phone);
}
/** A free tzintuk to everyone on a list of the system. */
const CID_NOTE = ' הזיהוי היוצא (caller_id) צריך להיות מספר מאושר במערכת: בדוק בהנחיות המערכת מאיזה זיהוי שולחים לכל רשימה (ברירת המחדל היא המספר הראשי של המערכת), ואם עדיין לא ברור, שאל את המשתמש.';
const cidError = (d, what) => `ימות המשיח: ${d.message || what}${/caller|זיהוי/i.test(d.message || '') ? CID_NOTE : ''}`;
/** A caller id as Yemot takes it: digits only (043-132739 -> 043132739). */
const cleanCid = (c) => String(c ?? '').replace(/[^\d]/g, '');

export async function listTzintuk(token, list, fetchImpl = fetch, callerId = '', seconds = TZ_SECONDS, transfer = '') {
  const cid = cleanCid(callerId);
  const d = await api('RunTzintuk', { token, phones: `tzl:${list}`, TzintukTimeOut: String(tzSeconds(seconds)), ...onAnswer(transfer), ...(cid ? { callerId: cid } : {}) }, fetchImpl);
  if (d.responseStatus !== 'OK') throw new Error(cidError(d, 'הצינתוק לא נשלח'));
  return d;
}

// ------------------------------------------------------------------ tzintukim at a set time (Yemot's own task scheduler)
const DAY_NAMES = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'];
/** Now in Israel: { year, month, day, hour, minute }. */
export function israelNow(date = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Jerusalem', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(date).map((x) => [x.type, x.value]));
  return { year: +p.year, month: +p.month, day: +p.day, hour: +p.hour, minute: +p.minute };
}
const stamp = (t) => t.year * 1e8 + t.month * 1e6 + t.day * 1e4 + t.hour * 100 + t.minute;

/**
 * When to ring: once ("2026-12-16 20:30") or every week on days (0 = Sunday … 6 = Saturday) at "20:30".
 * Returns the task's time fields and a sentence in Hebrew.
 */
export function tzintukTime(when, days = null, now = israelNow()) {
  const w = String(when ?? '').trim();
  if (Array.isArray(days) && days.length) {
    const t = /^(\d{1,2}):(\d{2})$/.exec(w.split(/\s+/).pop());
    if (!t || +t[1] > 23 || +t[2] > 59) throw new Error('שעה לא תקינה: צריך בצורה 20:30');
    const set = [...new Set(days.map(Number))].filter((d) => d >= 0 && d <= 6).sort();
    if (!set.length) throw new Error('ימים לא תקינים: 0 = ראשון עד 6 = שבת');
    const json = JSON.stringify(Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((d) => [String(d), set.includes(d) ? 1 : 0])));
    return { fields: { hour: String(+t[1]), minute: String(+t[2]), ifAnyDay: '0', days: json }, text: `כל שבוע בימי ${set.map((d) => DAY_NAMES[d]).join(', ')} בשעה ${t[1].padStart(2, '0')}:${t[2]}` };
  }
  const m = /^(\d{4})-(\d{1,2})-(\d{1,2})[ T](\d{1,2}):(\d{2})$/.exec(w);
  if (!m) throw new Error('זמן לא תקין: צריך תאריך ושעה בצורה 2026-12-16 20:30 (שעון ישראל)');
  const t = { year: +m[1], month: +m[2], day: +m[3], hour: +m[4], minute: +m[5] };
  const check = new Date(Date.UTC(t.year, t.month - 1, t.day, t.hour, t.minute));
  if (check.getUTCMonth() !== t.month - 1 || check.getUTCDate() !== t.day || t.hour > 23 || t.minute > 59) throw new Error(`התאריך ${w} לא קיים`);
  if (stamp(t) <= stamp(now)) throw new Error(`הזמן ${w} כבר עבר (עכשיו ${String(now.hour).padStart(2, '0')}:${String(now.minute).padStart(2, '0')} בשעון ישראל)`);
  if (stamp(t) > stamp({ ...now, year: now.year + 1 })) throw new Error('אפשר לתזמן עד שנה קדימה');
  return { fields: { year: String(t.year), month: String(t.month), day: String(t.day), hour: String(t.hour), minute: String(t.minute), ifAnyDay: '1' }, text: `ב-${t.day}.${t.month}.${t.year} בשעה ${String(t.hour).padStart(2, '0')}:${String(t.minute).padStart(2, '0')}` };
}

/** A tzintuk to a list at a set time: a task in the system itself (Yemot rings, even if this server is down). */
export async function scheduleTzintuk(token, { list, when, days = null, skipHoly = true, callerId = '' }, fetchImpl = fetch) {
  const time = tzintukTime(when, days);
  const d = await api('CreateTask', {
    token, taskType: 'RunTzintuk', active: '1', typeList: 'tzl', toList: list, checkIsKodesh: skipHoly ? '1' : '0',
    description: `צינתוק לרשימה ${list} (העוזר הטלפוני)`, ...time.fields, ...(cleanCid(callerId) ? { callerId: cleanCid(callerId) } : {}),
  }, fetchImpl);
  if (d.responseStatus !== 'OK') throw new Error(`${cidError(d, 'התזמון לא נוצר')}${/limit|max|10 /i.test(d.message || '') ? ' (במערכת אפשר עד 10 משימות פעילות)' : ''}`);
  return { task: d.jobId ?? d.id ?? null, when: time.text };
}

/** The system's scheduled tzintukim. */
export async function tzintukTasks(token, fetchImpl = fetch) {
  const d = await api('GetTasks', { token, limit: '100' }, fetchImpl);
  if (d.responseStatus !== 'OK') throw new Error(`ימות המשיח: ${d.message || 'לא הצלחתי לקרוא את המשימות'}`);
  return (d.tasks || []).filter((t) => /tzintuk/i.test(String(t.type || ''))).map((t) => ({ task: t.id, description: t.description || '', next: t.nextRun || '', active: String(t.active) === '1' }));
}

/** Cancels a scheduled tzintuk (only a tzintuk task of this system). */
export async function cancelTzintukTask(token, id, fetchImpl = fetch) {
  const mine = await tzintukTasks(token, fetchImpl);
  if (!mine.some((t) => String(t.task) === String(id))) throw new Error(`אין צינתוק מתוזמן מספר ${id}. יש: ${mine.map((t) => t.task).join(', ') || 'אין'}`);
  const d = await api('DeleteTask', { token, TaskId: String(id) }, fetchImpl);
  if (d.responseStatus !== 'OK') throw new Error(`ימות המשיח: ${d.message || 'לא בוטל'}`);
  return { cancelled: Number(id) };
}

/** When the phone joined (or left) its list, from the list's log: { joined, left } as 'date time' text. */
export async function listDates(token, phone, fetchImpl = fetch) {
  const d = await api('TzintukimListManagement', { token, action: 'getLogList', TzintukimList: phone }, fetchImpl);
  if (d.responseStatus !== 'OK') return {};
  let joined = '', left = '';
  for (const e of d.events || []) {
    const when = `${e.Date || ''} ${e.Time || ''}`.trim();
    if (e.TypeOperation === 'AddToListTzintuk') joined = when;
    if (/Removing|Reset/.test(e.TypeOperation || '')) left = when;
  }
  return { joined, left };
}

/** The phone's registration extension (made once): join the list named after the phone, then back to the AI. */
export async function ensureRegisterExtension(token, aiPath, phone, fetchImpl = fetch) {
  const path = registerPath(aiPath, phone);
  const d = await api('UpdateExtension', { token, path: `ivr2:${path}`, type: 'tzintuk', list_tzintuk: phone, title: `צינתוק ${phone}`, tzintuk_end: `/${aiPath}` }, fetchImpl);
  if (d.responseStatus !== 'OK') throw new Error(`ימות המשיח: ${d.message || 'לא הצלחתי ליצור את שלוחת ההרשמה'}`);
  return path;
}

/** Sends the free tzintuk; answering and pressing 1 brings the caller to the AI extension. */
export async function sendTzintuk(token, phone, aiPath, fetchImpl = fetch, callerId = '', direct = false) {
  const d = await api('RunTzintuk', { token, phones: direct ? phone : `tzl:${phone}`, TzintukTimeOut: '9', sayInfoOnAnswer: 'true', ...(callerId ? { callerId } : {}), ...(aiPath ? { onAnswerTransferToFolder: `/${aiPath}/` } : {}) }, fetchImpl);
  if (d.responseStatus !== 'OK') throw new Error(`ימות המשיח: ${d.message || 'הצינתוק לא נשלח'}`);
  return d;
}

/**
 * The caller asked to be rung when something is ready. Returns { will_ring } when they are on their list, or
 * { register: path } when they must join it first (the call then moves to the registration extension).
 */
export async function askToRing(env, { phone, what = '', callId = null, fetchImpl = fetch }) {
  const token = await yemotToken(env);
  if (!token) throw new Error('לשלוחת ה-AI לא הוגדר טוקן של ימות המשיח');
  const aiPath = await aiExtension(env);
  const registered = await isRegistered(token, phone, fetchImpl);
  await run(env, `INSERT INTO ai_notify (phone, what, status, call_id, at, reg) VALUES (?, ?, ?, ?, ?, ?)`, phone, String(what || '').slice(0, 200), registered ? 'waiting' : 'register', callId, nowSec(), registered ? null : 'asked');
  if (registered) return { will_ring: true };
  return { register: await ensureRegisterExtension(token, aiPath, phone, fetchImpl) };
}

/** Back from registering: on the list now? The waiting request becomes active. */
export async function afterRegister(env, phone, fetchImpl = fetch) {
  const row = await first(env, `SELECT id FROM ai_notify WHERE phone = ? AND status = 'register' AND at > ? ORDER BY id DESC LIMIT 1`, phone, nowSec() - WAIT_SEC);
  if (!row) return null;
  const ok = await isRegistered(await yemotToken(env), phone, fetchImpl).catch(() => false);
  await run(env, `UPDATE ai_notify SET status = ?, reg = ?, reg_at = ? WHERE id = ?`, ok ? 'waiting' : 'failed', ok ? 'done' : 'failed', nowSec(), row.id);
  return ok;
}

/** Something finished for this phone: ring them if they asked (once per request). */
export async function ringIfAsked(env, phone, summary, fetchImpl = fetch) {
  const rows = await all(env, `SELECT id FROM ai_notify WHERE phone = ? AND status = 'waiting' AND at > ?`, phone, nowSec() - WAIT_SEC);
  if (!rows.length) return false;
  try {
    await sendTzintuk(await yemotToken(env), phone, await aiExtension(env), fetchImpl, await tzintukCaller(env));
    for (const r of rows) await run(env, `UPDATE ai_notify SET status = 'sent', summary = ?, sent_at = ? WHERE id = ?`, String(summary || '').slice(0, 300), nowSec(), r.id);
    return true;
  } catch (e) {
    console.error('[ivr-ai] tzintuk', e?.message || e);
    for (const r of rows) await run(env, `UPDATE ai_notify SET status = 'failed', summary = ? WHERE id = ?`, String(e?.message || e).slice(0, 300), r.id);
    return false;
  }
}

/** Tzintukim sent and not told yet: said at the start of the next call (and marked told). */
export async function untold(env, phone, via = 'call') {
  const rows = await all(env, `SELECT id, summary, sent_at FROM ai_notify WHERE phone = ? AND status = 'sent' AND told = 0 AND sent_at > ? ORDER BY id`, phone, nowSec() - 86400);
  if (rows.length) await run(env, `UPDATE ai_notify SET told = 1, told_via = ? WHERE phone = ? AND status = 'sent' AND told = 0`, via, phone);
  return rows;
}

const local = (n) => String(n || '').replace(/^\+972/, '0').replace(/^972/, '0');
/** The system's approved caller IDs for calls (Yemot: GetApprovedCallerIDs), as local numbers. */
export async function approvedCallerIds(token, fetchImpl = fetch) {
  const d = await api('GetApprovedCallerIDs', { token }, fetchImpl);
  if (d.responseStatus !== 'OK') throw new Error(`ימות המשיח: ${d.message || 'לא הצלחתי לטעון את הזיהויים המאושרים'}`);
  const c = d.call || {};
  return { main: local(c.mainDid), secondary: (c.secondaryDids || []).map(local), callerIds: (c.callerIds || []).map(local) };
}

/** Writes the AI extension's ext.ini (the whole file, as edited on the admin page). */
export async function writeExtIni(token, path, contents, fetchImpl = fetch) {
  const d = await api('UploadTextFile', { token, what: `ivr2:${path ? `${path}/` : ''}ext.ini`, contents }, fetchImpl);
  if (d.responseStatus !== 'OK') throw new Error(`ימות המשיח: ${d.message || 'לא הצלחתי לשמור את ext.ini'}`);
}

/** The AI extension's ext.ini as it is in Yemot (to show that the path is right); null when it cannot be read. */
export async function readExtIni(token, path, fetchImpl = fetch) {
  const d = await api('GetTextFile', { token, what: `ivr2:${path ? `${path}/` : ''}ext.ini` }, fetchImpl).catch(() => ({}));
  return d.responseStatus === 'OK' ? String(d.contents ?? '') : null;
}

// ------------------------------------------------------------------ a phone book file (phone=name per line), e.g. EnterID/EnterIDValName.ini
export async function readTextFile(token, path, fetchImpl = fetch) {
  const d = await api('GetTextFile', { token, what: `ivr2:${path}` }, fetchImpl);
  if (d.responseStatus !== 'OK') throw new Error(`ימות המשיח: ${d.message || `לא הצלחתי לקרוא את ${path}`}`);
  return String(d.contents ?? '');
}
export async function writeTextFile(token, path, contents, fetchImpl = fetch) {
  const d = await api('UploadTextFile', { token, what: `ivr2:${path}`, contents }, fetchImpl);
  if (d.responseStatus !== 'OK') throw new Error(`ימות המשיח: ${d.message || `לא הצלחתי לשמור את ${path}`}`);
}
const bookPhone = (x) => { const p = String(x || '').replace(/[\s-]/g, '').replace(/^\+?972/, '0'); return /^0\d{8,9}$/.test(p) ? p : null; };
/**
 * The lines of a phone book: each { phone, name } with the line it came from. "phone=name" is the right form;
 * "name=phone" (written the other way round) is read too, and marked reversed. Other lines are kept as they are.
 */
export function parsePhoneBook(text) {
  const entries = [], other = [];
  String(text || '').split(/\r?\n/).forEach((line, i) => {
    if (!line.trim()) return;
    const eq = line.indexOf('=');
    const a = eq < 0 ? line : line.slice(0, eq), b = eq < 0 ? '' : line.slice(eq + 1);
    if (bookPhone(a)) entries.push({ phone: bookPhone(a), name: b.trim(), line: i });
    else if (bookPhone(b)) entries.push({ phone: bookPhone(b), name: a.trim(), line: i, reversed: true });
    else other.push(i);
  });
  return { entries, other, lines: String(text || '').split(/\r?\n/) };
}
/** Adds a name (or renames the phone's line), or removes the phone's lines. Returns the new text. */
export function editPhoneBook(text, { phone, name = '', remove = false }) {
  const book = parsePhoneBook(text);
  const mine = new Set(book.entries.filter((e) => e.phone === phone).map((e) => e.line));
  const lines = book.lines.filter((l, i) => !mine.has(i) || (!remove && i === Math.min(...mine)));
  if (!remove) {
    const line = `${phone}=${String(name).replace(/[\r\n=]/g, ' ').trim()}`;
    const at = mine.size ? lines.indexOf(book.lines[Math.min(...mine)]) : -1;
    if (at >= 0) lines[at] = line;
    else { while (lines.length && !lines[lines.length - 1].trim()) lines.pop(); lines.push(line); }
  }
  return lines.join('\n').replace(/\n*$/, '\n');
}
