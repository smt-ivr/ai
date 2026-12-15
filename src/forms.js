// Forms: an API extension in a client's system that asks the caller a few questions (keys or a recording)
// and keeps the answers here: a registration for a bus, a request, a vote … The AI sets one up when asked
// (create_form), points a key in a playing file at it (file_key_action), and reads the answers (form_entries).
import { all, first, nowSec, run } from './data.js';
import { tts } from './ivr.js';

const API = 'https://www.call2all.co.il/ym/api/';
export const KINDS = { digits: 'מספר בהקשה', choice: 'בחירה במקש', yesno: 'כן / לא', record: 'הקלטה', phone: 'מספר טלפון' };
const clip = (s, n) => String(s ?? '').trim().slice(0, n);

/** A form's questions as given by the AI, checked: [{ kind, prompt, min, max, options, label }]. */
export function cleanQuestions(list) {
  if (!Array.isArray(list) || !list.length) throw new Error('צריך לפחות שאלה אחת');
  if (list.length > 10) throw new Error('אפשר עד 10 שאלות בטופס');
  return list.map((q, i) => {
    const kind = Object.keys(KINDS).includes(q?.kind) ? q.kind : null;
    if (!kind) throw new Error(`שאלה ${i + 1}: סוג לא מוכר (${q?.kind}). אפשר: ${Object.keys(KINDS).join(', ')}`);
    const prompt = clip(q.prompt, 400);
    if (!prompt) throw new Error(`שאלה ${i + 1}: חסר הנוסח שיושמע`);
    const out = { kind, prompt, label: clip(q.label, 40) || `שאלה ${i + 1}` };
    if (kind === 'digits') { out.min = Math.max(1, Math.min(15, Number(q.min) || 1)); out.max = Math.max(out.min, Math.min(15, Number(q.max) || 3)); }
    if (kind === 'choice') {
      const opts = (Array.isArray(q.options) ? q.options : []).map((o) => ({ key: String(o?.key ?? '').trim(), label: clip(o?.label, 60) })).filter((o) => /^[0-9]$/.test(o.key) && o.label);
      if (opts.length < 2) throw new Error(`שאלה ${i + 1}: לבחירה צריך לפחות שתי אפשרויות, כל אחת עם מקש (0-9) ושם`);
      out.options = opts;
    }
    if (kind === 'record') out.max = Math.max(3, Math.min(120, Number(q.max) || 20));
    return out;
  });
}

/** The ext.ini of a form's extension in the client's system. */
// the link goes without a query: Yemot adds its own "?Api…" to it, so the form and its secret go as api_add_N (as the AI line's key)
export function formIni(link, title) {
  const u = new URL(link);
  const ini = { type: 'api', api_link: `${u.origin}${u.pathname}`, api_hangup_send: 'no', title: clip(title, 40) };
  [...u.searchParams].forEach(([k, v], i) => { ini[`api_add_${i}`] = `${k}=${v}`; });
  return ini;
}

/** Creates the form's extension in the system (Yemot's UpdateExtension; makes the folder when it is missing). */
export async function makeFormExtension(token, folder, link, title, fetchImpl = fetch) {
  const res = await fetchImpl(`${API}UpdateExtension?${new URLSearchParams({ token, path: `ivr2:${folder}`, ...formIni(link, title) })}`, { signal: AbortSignal.timeout(15000) });
  const d = await res.json().catch(() => ({}));
  if (d.responseStatus !== 'OK') throw new Error(`ימות המשיח: ${d.message || 'לא הצלחתי ליצור את השלוחה'}`);
}

/** A new form: kept here, with a secret for its link. Returns the row. */
export async function addForm(env, { system, folder, title, intro = '', questions, done = '', oncePerPhone = true, maxEntries = null, back = '', by = '', opensAt = null, closesAt = null }) {
  const secret = [...crypto.getRandomValues(new Uint8Array(12))].map((b) => b.toString(16).padStart(2, '0')).join('');
  const t = nowSec();
  const res = await run(env, `INSERT INTO ai_forms (system_id, folder, title, intro, questions, done, once_per_phone, max_entries, back, secret, active, opens_at, closes_at, by, at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?)`,
    system.id, folder, clip(title, 80) || 'טופס', clip(intro, 600), JSON.stringify(questions), clip(done, 400), oncePerPhone ? 1 : 0, maxEntries, back, secret, opensAt, closesAt, String(by || ''), t, t);
  return first(env, `SELECT * FROM ai_forms WHERE id = ?`, res.meta.last_row_id);
}

/** "2026-12-16 20:30" in Israel time -> unix seconds. */
export function israelTime(text) {
  const m = /^(\d{4})-(\d{1,2})-(\d{1,2})[ T](\d{1,2}):(\d{2})$/.exec(String(text ?? '').trim());
  if (!m) throw new Error(`זמן לא תקין: ${text}. צריך בצורה 2026-12-16 20:30 (שעון ישראל)`);
  const guess = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]);
  // the offset of Israel at that moment (2 or 3 hours)
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Jerusalem', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(new Date(guess)).map((x) => [x.type, x.value]));
  const off = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute) - guess;
  return Math.round((guess - off) / 1000);
}
export const israelText = (s) => (s ? new Intl.DateTimeFormat('he-IL', { timeZone: 'Asia/Jerusalem', day: 'numeric', month: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit' }).format(new Date(s * 1000)) : '');

/** Is the form taking entries now? { open, why } */
export function formState(form, count, now = nowSec()) {
  if (!form.active) return { open: false, why: 'ההרשמה סגורה' };
  if (form.opens_at && now < form.opens_at) return { open: false, why: `ההרשמה תיפתח ב-${israelText(form.opens_at)}` };
  if (form.closes_at && now >= form.closes_at) return { open: false, why: 'ההרשמה נסגרה' };
  if (form.max_entries && count >= form.max_entries) return { open: false, why: 'ההרשמה מלאה' };
  return { open: true, why: '' };
}

/** The entries as a CSV file (opens in Excel, Hebrew kept). */
export function entriesCsv(form, rows) {
  const qs = JSON.parse(form.questions || '[]');
  const cell = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const head = ['מספר אישור', 'טלפון', 'תאריך', ...qs.map((q) => q.label)];
  const body = rows.map((r) => [r.number, r.phone, israelText(r.at), ...qs.map((q) => r.answers[q.label])]);
  return '\ufeff' + [head, ...body].map((l) => l.map(cell).join(',')).join('\r\n');
}

export const formLink = (base, form) => `${base}/form?f=${form.id}&k=${form.secret}`;
const entriesOf = (env, id) => all(env, `SELECT id, phone, answers, at FROM ai_form_entries WHERE form_id = ? ORDER BY id`, id);

/** The forms of some systems, with how many answered each. */
export const listForms = (env, systemIds) => (systemIds.length ? all(env, `SELECT f.id, f.system_id, f.folder, f.title, f.active, f.max_entries, f.once_per_phone, f.opens_at, f.closes_at, f.at, (SELECT COUNT(*) FROM ai_form_entries e WHERE e.form_id = f.id) AS entries FROM ai_forms f WHERE f.system_id IN (${systemIds.map(() => '?').join(',')}) ORDER BY f.id DESC`, ...systemIds) : Promise.resolve([]));

/** The answers of a form, in words. */
export async function formEntries(env, form) {
  const qs = JSON.parse(form.questions || '[]');
  return (await entriesOf(env, form.id)).map((e) => {
    let a = {}; try { a = JSON.parse(e.answers); } catch { /* none */ }
    return { number: e.id, phone: e.phone, at: e.at, answers: Object.fromEntries(qs.map((q, i) => [q.label, shown(q, a[`f${i}`])])) };
  });
}
function shown(q, v) {
  if (v == null || v === '') return '';
  if (q.kind === 'choice') return (q.options.find((o) => o.key === String(v)) || {}).label || String(v);
  if (q.kind === 'yesno') return String(v) === '1' ? 'כן' : 'לא';
  return String(v);
}

// ------------------------------------------------------------------ the phone side (Yemot type=api)
const reply = (body) => new Response(body, { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } });
const say = (...texts) => texts.flatMap((t) => tts(t)).join('.');
const recName = (callId, i) => `${String(callId).replace(/[^\w]/g, '').slice(0, 40)}_${i}`;

/** One question as a Yemot read. */
function ask(form, q, i, pre, callId) {
  const name = `f${i}`;
  if (q.kind === 'record') return `read=${say(...pre, q.prompt, 'הקליטו אחרי הצליל, ובסיום הקישו סולמית')}=${[name, 'no', 'record', `/${form.folder}/rec`, recName(callId, i), 'no', 'no', 'no', 1, q.max].join(',')}`;
  if (q.kind === 'choice') return `read=${say(...pre, q.prompt, ...q.options.map((o) => `ל${o.label} הקישו ${o.key}`))}=${[name, 'no', 1, 1, 7, 'No', 'yes', 'no', '', q.options.map((o) => o.key).join(''), 2].join(',')}`;
  if (q.kind === 'yesno') return `read=${say(...pre, q.prompt, 'לכן הקישו 1, ללא הקישו 2')}=${[name, 'no', 1, 1, 7, 'No', 'yes', 'no', '', '12', 2].join(',')}`;
  if (q.kind === 'phone') return `read=${say(...pre, q.prompt)}=${[name, 'no', 10, 9, 10, 'Phone', 'yes', 'no', '', '', 2].join(',')}`;
  return `read=${say(...pre, q.prompt)}=${[name, 'no', q.max, q.min, 7, 'Number', 'yes', 'no', '', '', 2].join(',')}`;
}

/** Where the caller goes at the end: the folder the form was reached from (by default the one above it). */
const backTo = (form) => `go_to_folder=/${form.back || form.folder.split('/').slice(0, -1).join('/')}`;

export async function handleForm(request, env, params) {
  const p = params;
  // an extension made before api_add: Yemot glued "?Api…" to the secret
  for (const k of ['f', 'k']) if (p[k] && String(p[k]).includes('?')) p[k] = String(p[k]).split('?')[0];
  const form = await first(env, `SELECT * FROM ai_forms WHERE id = ?`, Number(p.f));
  if (!form || !p.k || p.k !== form.secret) return reply('id_list_message=t-השלוחה לא זמינה&go_to_folder=hangup');
  if (p.hangup === 'yes') return reply('');
  const phone = String(p.ApiPhone || '').replace(/[^\d]/g, '');
  const callId = String(p.ApiCallId || '');
  const done = (texts) => reply(`id_list_message=${say(...texts)}&${backTo(form)}`);
  const qs = JSON.parse(form.questions || '[]');
  const i = qs.findIndex((_, n) => p[`f${n}`] == null);
  if (i === 0 || i === -1) {
    // the start (and once more at the end): already registered, or full
    const mine = phone && form.once_per_phone ? await first(env, `SELECT id FROM ai_form_entries WHERE form_id = ? AND phone = ? AND call_id != ?`, form.id, phone, callId) : null;
    if (mine) return done([`כבר נרשמתם, מספר אישור ${mine.id}`]);
    const n = (await first(env, `SELECT COUNT(*) AS n FROM ai_form_entries WHERE form_id = ?`, form.id)).n;
    // closed, not yet open, past its time or full: said at the start (one who started before the end finishes)
    const st = formState(form, n);
    if (i === 0 && !st.open) return done([st.why]);
  }
  if (i >= 0) return reply(ask(form, qs[i], i, i === 0 && form.intro ? [form.intro] : [], callId));
  // all answered: kept once per call
  const answers = Object.fromEntries(qs.map((q, n) => [`f${n}`, q.kind === 'record' ? `${form.folder}/rec/${recName(callId, n)}` : String(p[`f${n}`] ?? '')]));
  await run(env, `INSERT INTO ai_form_entries (form_id, phone, call_id, answers, at) VALUES (?, ?, ?, ?, ?) ON CONFLICT(form_id, call_id) DO NOTHING`, form.id, phone, callId, JSON.stringify(answers), nowSec());
  const row = await first(env, `SELECT id FROM ai_form_entries WHERE form_id = ? AND call_id = ?`, form.id, callId);
  return done([form.done || 'ההרשמה התקבלה, תודה', `מספר אישור ${row.id}`]);
}
