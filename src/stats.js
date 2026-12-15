// Listening reports (Yemot's daily LogPlaybackPlayStop files) and distribution lists (campaign templates).
// Everything here is read from / written to the client's own system with its token.

const API = 'https://www.call2all.co.il/ym/api/';

async function api(cmd, params, fetchImpl, timeout = 30000) {
  const res = await fetchImpl(`${API}${cmd}?${new URLSearchParams(params)}`, { signal: AbortSignal.timeout(timeout) });
  return res.json().catch(() => ({}));
}
const phoneOf = (x) => String(x || '').replace(/\D/g, '').replace(/^972/, '0');

// ------------------------------------------------------------------ listening

/** "0:1:05" -> 65 */
export function lengthSec(t) {
  const p = String(t || '').split(':').map(Number);
  if (p.some((n) => !Number.isFinite(n))) return 0;
  return p.reduce((a, n) => a * 60 + n, 0);
}

/** Israel dates "YYYY-MM-DD", from the newest (today, or `to`) back `days` days. */
export function lastDays(days, to = null, now = new Date()) {
  const base = to && /^\d{4}-\d{2}-\d{2}$/.test(to) ? new Date(`${to}T12:00:00Z`) : new Date(new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem' }).format(now) + 'T12:00:00Z');
  return Array.from({ length: Math.max(1, Math.min(31, Number(days) || 1)) }, (_, i) => new Date(base.getTime() - i * 86400000).toISOString().slice(0, 10));
}

/** The listening rows of these days (a day with no file gives none). */
export async function listeningRows(token, dates, fetchImpl = fetch) {
  const out = [];
  let any = false;
  for (const d of dates) {
    const r = await api('RenderYMGRFile', { token, wath: `ivr2:Log/LogPlaybackPlayStop/LogPlaybackPlayStop.${d}.ymgr`, convertType: 'json', notLoadLang: '1' }, fetchImpl);
    if (r.responseStatus !== 'OK' || !Array.isArray(r.data)) continue;
    any = true;
    for (const x of r.data) out.push({ date: d, folder: String(x.Folder ?? '').replace(/^\/+|\/+$/g, ''), file: String(x.Current ?? ''), phone: phoneOf(x.Phone), name: x.ValName || '', time: x.EnterTime || '', seconds: Number(x.TimeTotal) || 0, length: lengthSec(x.FileLength), stop: Number(x.PositionStop) });
  }
  return { rows: out, any };
}

/**
 * A summary per file: plays, listeners, minutes, and who listened to the end.
 * folder: only that folder (and below it when `below`); file: only that file; subscribers: the phones of a tzintuk list.
 */
export function listeningReport(rows, { folder = null, below = false, root = '', file = null, subscribers = null } = {}) {
  const inRoot = (f) => !root || f === root || f.startsWith(`${root}/`);
  const pick = rows.filter((r) => inRoot(r.folder) && (folder == null || r.folder === folder || (below && r.folder.startsWith(`${folder ? `${folder}/` : ''}`))) && (!file || r.file === String(file).replace(/\.\w+$/, '')));
  const files = new Map();
  for (const r of pick) {
    const k = `${r.folder}/${r.file}`;
    const f = files.get(k) || { folder: r.folder, file: r.file, length: r.length, plays: 0, seconds: 0, phones: new Set(), full: new Set() };
    f.plays++; f.seconds += r.seconds; if (r.phone) f.phones.add(r.phone);
    // to the end: Yemot writes -1 as the stop point when the file ended, or nearly all of it was heard
    if (r.phone && (r.stop === -1 || (r.length && r.seconds >= r.length * 0.9))) f.full.add(r.phone);
    if (r.length > f.length) f.length = r.length;
    files.set(k, f);
  }
  const phones = new Set(pick.map((r) => r.phone).filter(Boolean));
  const shown = (p) => (root && p.startsWith(`${root}/`) ? p.slice(root.length + 1) : p === root ? '' : p);
  const list = [...files.values()].sort((a, b) => b.phones.size - a.phones.size).map((f) => ({
    folder: `/${shown(f.folder)}`, file: f.file, length_sec: f.length || undefined, plays: f.plays, listeners: f.phones.size, to_the_end: f.full.size, minutes: Math.round(f.seconds / 6) / 10,
    ...(subscribers ? { subscribers_listened: [...f.phones].filter((p) => subscribers.has(p)).length } : {}),
    _phones: f.phones,
  }));
  const res = { plays: pick.length, listeners: phones.size, minutes: Math.round(pick.reduce((a, r) => a + r.seconds, 0) / 6) / 10, files: list };
  if (subscribers) {
    const heard = [...subscribers].filter((p) => phones.has(p));
    res.subscribers = { total: subscribers.size, listened: heard.length, not_listened: subscribers.size - heard.length };
  }
  return res;
}

/** The phones on a tzintuk list. */
export async function tzintukPhones(token, list, fetchImpl = fetch) {
  const d = await api('TzintukimListManagement', { token, action: 'getlistEnteres', TzintukimList: String(list) }, fetchImpl);
  if (d.responseStatus !== 'OK') throw new Error(`ימות המשיח: ${d.message || `לא הצלחתי לקרוא את רשימת הצינתוקים ${list}`}`);
  return new Set((d.enteres || []).map((e) => phoneOf(e.phone)).filter(Boolean));
}

/** The rows as a CSV file (opens in Excel, Hebrew kept). */
export function listeningCsv(rows, root = '') {
  const cell = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const shown = (p) => (root && p.startsWith(`${root}/`) ? p.slice(root.length + 1) : p);
  const head = ['תאריך', 'שעה', 'שלוחה', 'קובץ', 'טלפון', 'שם', 'שניות ששמע', 'אורך הקובץ'];
  return '﻿' + [head, ...rows.map((r) => [r.date, r.time, `/${shown(r.folder)}`, r.file, r.phone, r.name, r.seconds, r.length])].map((l) => l.map(cell).join(',')).join('\r\n');
}

// ------------------------------------------------------------------ distribution lists (campaign templates)

/**
 * The system's distribution lists, by their number in the system (the number ext.ini uses, e.g. check_template=2,
 * template_filter=11): the templates in the order Yemot keeps them.
 */
export async function templates(token, fetchImpl = fetch) {
  const d = await api('GetTemplates', { token }, fetchImpl);
  if (d.responseStatus !== 'OK') throw new Error(`ימות המשיח: ${d.message || 'לא הצלחתי לקרוא את רשימות התפוצה'}`);
  return (d.templates || []).slice().sort((a, b) => a.templateId - b.templateId).map((t, i) => ({ number: String(i + 1), id: t.templateId, name: t.description || '', count: t.entriesCount ?? null, blocked: t.blockedEntriesCount ?? 0 }));
}

export async function templateEntries(token, id, fetchImpl = fetch) {
  const d = await api('GetTemplateEntries', { token, templateId: String(id) }, fetchImpl);
  if (d.responseStatus !== 'OK') throw new Error(`ימות המשיח: ${d.message || 'לא הצלחתי לקרוא את הרשימה'}`);
  return (d.entries || []).map((e) => ({ rowid: e.rowid, phone: phoneOf(e.phone), name: e.name || '', blocked: !!e.blocked }));
}

/** Adds a phone (or unblocks it when it is there blocked); a phone already there keeps its name. */
export async function addToTemplate(token, id, phone, name = '', fetchImpl = fetch) {
  const have = (await templateEntries(token, id, fetchImpl)).find((e) => e.phone === phone);
  if (have && !have.blocked) return { already: true };
  const params = have ? { token, templateId: String(id), rowid: String(have.rowid), blocked: '0' } : { token, templateId: String(id), phone, ...(name ? { name } : {}) };
  const d = await api('UpdateTemplateEntry', params, fetchImpl);
  if (d.responseStatus !== 'OK') throw new Error(`ימות המשיח: ${d.message || 'המספר לא נוסף'}`);
  return { added: !have, unblocked: !!have };
}

export async function removeFromTemplate(token, id, phone, fetchImpl = fetch) {
  const have = (await templateEntries(token, id, fetchImpl)).find((e) => e.phone === phone);
  if (!have) return { missing: true };
  const d = await api('UpdateTemplateEntries', { token, templateId: String(id), rowids: String(have.rowid), action: 'delete' }, fetchImpl);
  if (d.responseStatus !== 'OK') throw new Error(`ימות המשיח: ${d.message || 'המספר לא הוסר'}`);
  return { removed: true };
}
