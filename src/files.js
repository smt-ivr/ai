// Audio jobs on Yemot systems: upload a file (from an e-mail, a Yemot extension, or music the AI made),
// optionally trimmed, split into parts, or with background music, to an extension of a connected system.
//
// Systems are connected in the admin page with their token (kept as given, by the admin's choice) and linked
// to e-mail addresses and phones: mail from a linked address, or a call from a linked phone, works on that system.
import { all, first, listOf, moveClients, nowSec, phoneOfEmail, run } from './data.js';
import { base64, download, remove, upload, yemotToken } from './yemot.js';
import { describeAudio, NoTranscript, findPhrase, makeMusic, speak, VOICES } from './gemini.js';
import { geminiKey, getConfig } from './data.js';
import { clean, compress, crossJoin, echo, encodeWav, fade, join, loudness, mixMusic, parseWav, pitchShift, reverb, seconds, splice, split, tapeStop, timeStretch, trim, trimSilence, voicePreset } from './wav.js';
import { blockedBy, makeDraft, rulesOfSystem } from './drafts.js';

const API = 'https://www.call2all.co.il/ym/api/';

// ------------------------------------------------------------------ systems
export const listSystems = (env) => all(env, `SELECT * FROM ai_systems ORDER BY name`);

/** A client's systems: system_ids ("1, 3"), else its first system. */
export const clientSystemIds = (c) => [...new Set(String(c.system_ids || c.system_id || '').split(/[\s,]+/).map(Number).filter(Boolean))];

/** The systems of the client (phone) an e-mail address or a phone belongs to ([] when none); each has .client. */
export async function systemsFor(env, { email, phone }) {
  await moveClients(env);
  const row = phone ? await first(env, `SELECT * FROM ai_phones WHERE phone = ?`, String(phone)) : email ? await phoneOfEmail(env, email) : null;
  if (row && clientSystemIds(row).length) {
    const out = [];
    for (const id of clientSystemIds(row)) {
      const s = await first(env, `SELECT * FROM ai_systems WHERE id = ?`, id);
      if (s) out.push({ ...s, client: { id: null, name: row.name || row.phone, phone: row.phone } });
    }
    return out;
  }
  for (const c of await all(env, `SELECT * FROM ai_clients ORDER BY id`)) {
    const hit = (email && listOf(c.emails).includes(String(email).toLowerCase())) || (phone && listOf(c.phones).map((p) => p.replace(/\D/g, '')).includes(String(phone)));
    if (!hit) continue;
    const out = [];
    for (const id of clientSystemIds(c)) {
      const s = await first(env, `SELECT * FROM ai_systems WHERE id = ?`, id);
      if (s) out.push({ ...s, client: { id: c.id, name: c.name } });
    }
    return out;
  }
  return [];
}

/** The first of them (or null). */
export const systemFor = async (env, who) => (await systemsFor(env, who))[0] || null;

// ------------------------------------------------------------------ Yemot folders
/** "3", "/1/2/", "ext 1/2" -> "1/2" (letters, digits, - and _). */
/**
 * A folder of a line that is an extension inside another system: "1" is "6/1" when the line is extension 6.
 * A path that already starts with the root is kept (the AI saw it so in a result). Without a root: as is.
 */
export function underRoot(sys, raw) {
  const f = cleanFolder(raw);
  let root = '';
  try { root = cleanFolder(JSON.parse(sys?.rules || '{}').root || ''); } catch { /* no rules */ }
  if (!root) return f;
  if (f === root || f.startsWith(`${root}/`)) return f;
  return f ? `${root}/${f}` : root;
}
/** ext:<path> in the line's own numbering -> the real path in the system. Other sources: as they are. */
export function extUnderRoot(sys, ref) {
  const m = /^ext:(.*)$/is.exec(String(ref ?? '').trim());
  if (!m) return ref;
  const p = m[1].replace(/^ivr2:/, '').replace(/^\/+/, '');
  const i = p.lastIndexOf('/');
  const folder = underRoot(sys, i < 0 ? '' : p.slice(0, i));
  return `ext:${folder ? `${folder}/` : ''}${p.slice(i + 1)}`;
}
/** Every path in a request, moved under the line's root. */
export function argsUnderRoot(sys, args = {}) {
  let root = '';
  try { root = JSON.parse(sys?.rules || '{}').root || ''; } catch { /* no rules */ }
  if (!root) return args;
  const a = { ...args };
  if (a.folder != null) a.folder = underRoot(sys, a.folder);
  if (a.goto != null && String(a.goto).trim()) a.goto = underRoot(sys, a.goto);
  if (a.path != null) a.path = extUnderRoot(sys, `ext:${a.path}`).slice(4);
  if (a.source != null) a.source = extUnderRoot(sys, a.source);
  if (Array.isArray(a.sources)) a.sources = a.sources.map((x) => extUnderRoot(sys, x));
  if (a.music?.source) a.music = { ...a.music, source: extUnderRoot(sys, a.music.source) };
  for (const k of ['insert', 'replace']) if (Array.isArray(a[k])) a[k] = a[k].map((x) => (x?.source ? { ...x, source: extUnderRoot(sys, x.source) } : x));
  return a;
}

export function cleanFolder(raw) {
  const f = String(raw ?? '').trim().replace(/^ivr2:/, '').replace(/^(ראשית|השלוחה הראשית|main|root)$/i, '').replace(/^\/+|\/+$/g, '');
  if (f === '') return '';
  if (!/^[\w\-/]{1,100}$/.test(f) || f.includes('..') || f.includes('//')) throw new Error(`שלוחה לא תקינה: ${raw}`);
  return f;
}

/** The files in a folder of a system: [{ name, duration }]. */
export async function listFolder(token, folder, fetchImpl = fetch) {
  const res = await fetchImpl(`${API}GetIVR2Dir?${new URLSearchParams({ token, path: folder || '/' })}`, { signal: AbortSignal.timeout(15000) });
  const d = await res.json().catch(() => ({}));
  if (d.responseStatus !== 'OK') throw new Error(`ימות המשיח: ${d.message || 'השלוחה לא נמצאה'}`);
  return (d.files || []).map((f) => ({ name: f.name, duration: f.durationStr || '' }));
}

/** The next free number in a folder: 000, 001 … */
async function nextNumber(token, folder, fetchImpl) {
  let max = -1;
  try { for (const f of await listFolder(token, folder, fetchImpl)) { const m = /^(\d+)\./.exec(f.name); if (m) max = Math.max(max, +m[1]); } } catch { /* a new folder */ }
  return max + 1;
}
const pad = (n) => String(n).padStart(3, '0');

/** Any audio file -> telephone WAV: uploaded to Yemot to convert, downloaded back, the temporary file deleted. */
export async function toWav(token, bytes, mime, filename, fetchImpl, { wait = 1500, tries = 8 } = {}) {
  if (/wav/i.test(mime || '') || /\.wav$/i.test(filename || '')) {
    try { const a = parseWav(bytes); if (seconds(a) >= 0.3) return a; } catch { /* not plain PCM: let Yemot convert it */ }
  }
  const tmp = `/aiq/tmp_${Date.now()}_${Math.floor(Math.random() * 1e6)}`;
  const path = await upload(token, tmp, bytes, fetchImpl, mime || 'application/octet-stream', filename);
  try {
    // Yemot may still be converting: wait until the file is there and no longer growing
    let last = -1, audio = null;
    for (let i = 0; i < tries; i++) {
      try {
        audio = parseWav(new Uint8Array(await download(token, `${path}.wav`, fetchImpl)));
        if (audio.samples.length > 0 && audio.samples.length === last) break;
        last = audio.samples.length;
      } catch { /* not ready yet */ }
      if (i < tries - 1) await new Promise((r) => setTimeout(r, wait));
    }
    if (!audio || seconds(audio) < 0.3) throw new Error('ימות המשיח לא הצליחו להמיר את הקובץ (התקבל קובץ ריק). נסו לשלוח אותו כ-MP3 או WAV');
    return audio;
  } finally { await remove(token, `${path}.wav`, fetchImpl); }
}

/** A job with nothing to change: the original goes straight to the extension, and Yemot converts it. */
const plainUpload = (p) => /^attachment:/i.test(String(p.source ?? '')) && !(Array.isArray(p.sources) && p.sources.length) && !p.volume && p.start == null && p.end == null && !p.split_every && !p.music?.source && !(Array.isArray(p.effects) && p.effects.length);

// ------------------------------------------------------------------ a job
/**
 * Resolves a source to audio: "attachment:2" (of the e-mail), "ext:3/000" (a file in the system), "music:5"
 * (music the AI made), "recording:12" (a recorded question; admins only).
 */
/** A text read aloud by the AI voice (ctx.voice: one of VOICES; a style can be written before the text). */
async function spoken(env, ctx, text) {
  const cfg = await getConfig(env);
  const voice = VOICES.find((v) => v.toLowerCase() === String(ctx.voice || '').toLowerCase()) || cfg.ttsVoice;
  const key = await geminiKey(env);
  const say = () => speak({ key, cfg: { ...cfg, ttsVoice: voice }, text: String(text).trim(), fetchImpl: ctx.fetchImpl, timeoutMs: 90000 });
  let bytes;
  try { bytes = await say(); } catch { bytes = await say(); }
  return parseWav(bytes);
}

/** A take of the caller (take:last = the newest); a wrong number tells which takes there are. */
async function takeRow(env, ctx, id) {
  const mine = String(ctx.phone || ctx.who || '');
  const row = /^last$/i.test(id) ? await first(env, `SELECT * FROM ai_takes WHERE phone = ? ORDER BY id DESC LIMIT 1`, mine) : await first(env, `SELECT * FROM ai_takes WHERE id = ?`, Number(id));
  if (row && (ctx.admin || row.phone === mine)) return row;
  const have = mine ? await recentTakes(env, mine, 5) : [];
  throw new Error(`ההקלטה take:${id} לא נמצאה. ${have.length ? `ההקלטות של הלקוח: ${have.map((t) => `take:${t.id}`).join(', ')} (האחרונה: take:${have[0].id}, אפשר גם take:last). השתמש רק במספר מהרשימה.` : 'אין ללקוח הקלטות.'}`);
}

/** Every take / draft / material named in a job exists and is the client's: checked before a long job starts. */
export async function checkRefs(env, ctx, params) {
  const refs = [params.source, ...(params.sources || []), params.music?.source, ...[...(params.insert || []), ...(params.replace || [])].map((x) => x?.source)];
  for (const r of refs.map((x) => String(x ?? '').trim()).filter(Boolean)) {
    let m;
    if ((m = /^take:(\d+|last)$/i.exec(r))) await takeRow(env, ctx, m[1]);
    else if ((m = /^lib:(\d+)$/i.exec(r))) await getMaterial(env, ctx, m[1]);
    else if ((m = /^draft:(\d+)$/i.exec(r))) {
      const row = await first(env, `SELECT who FROM ai_drafts WHERE id = ?`, Number(m[1]));
      if (!row || (!ctx.admin && row.who !== ctx.who && row.who !== ctx.phone)) throw new Error(`טיוטה ${m[1]} לא נמצאה`);
    }
  }
}

/** Does the folder exist in the system? null when it could not be checked. */
async function folderExists(token, folder, fetchImpl = fetch) {
  if (!folder) return true;
  let d;
  try {
    const res = await fetchImpl(`${API}GetIVR2Dir?${new URLSearchParams({ token, path: folder })}`, { signal: AbortSignal.timeout(15000) });
    d = await res.json();
  } catch { return null; }
  return d?.responseStatus === 'OK';
}

/** Where in the recording: seconds, or the words (found by listening). Returns [from, to]. */
async function placeOf(env, ctx, audio, { phrase, from, to }) {
  if (!phrase) return [Number(from) || 0, to == null || to === '' ? seconds(audio) : Number(to)];
  const at = await findPhrase({ key: await geminiKey(env), cfg: await getConfig(env), wavBase64: base64(encodeWav(audio.samples, audio.rate)), phrase, fetchImpl: ctx.fetchImpl });
  return [Math.max(0, at.start - 0.08), Math.min(seconds(audio), at.end + 0.08)];
}

export async function source(env, ctx, ref, { background = false } = {}) {
  const r = String(ref ?? '').trim();
  let m;
  if ((m = /^generate:([\s\S]{2,})$/i.exec(r))) {
    // background music made for this job: always without singing
    const cfg = await getConfig(env);
    const musicKey = await geminiKey(env);
    const make = () => makeMusic({ key: musicKey, cfg: { ...cfg, musicVocals: 'none' }, prompt: `${m[1].trim()}. Soft background music for speech, steady and calm.`, fetchImpl: ctx.fetchImpl });
    let made;
    try { made = await make(); } catch { made = await make(); } // the music model sometimes returns nothing: once more
    const { bytes, mime } = made;
    return toWav(ctx.system.token, bytes, mime, /mpeg|mp3/i.test(mime) ? 'music.mp3' : 'music.wav', ctx.fetchImpl, { wait: ctx.waitMs ?? 1500 });
  }
  if ((m = /^say:([\s\S]{1,4000})$/i.exec(r))) return spoken(env, ctx, m[1]);
  if ((m = /^attachment:(\d+)$/i.exec(r))) {
    const a = (ctx.attachments || [])[Number(m[1]) - 1];
    if (!a) throw new Error(`אין קובץ מצורף מספר ${m[1]}`);
    return toWav(ctx.system?.token || (await yemotToken(env)), a.bytes, a.mime, a.filename, ctx.fetchImpl, { wait: ctx.waitMs ?? 1500 });
  }
  if (/^ext:/i.test(r)) {
    const p = r.slice(4).replace(/^ivr2:/, '').replace(/^\/+/, '').replace(/\.wav$/i, '');
    const i = p.lastIndexOf('/');
    const folder = i < 0 ? '' : cleanFolder(p.slice(0, i)), file = p.slice(i + 1);
    if (!/^[\w\-]{1,60}$/.test(file)) throw new Error(`שם קובץ לא תקין: ${file}`);
    return parseWav(new Uint8Array(await download(ctx.system.token, `/${folder ? `${folder}/` : ''}${file}.wav`, ctx.fetchImpl)));
  }
  if ((m = /^take:(\d+|last)$/i.exec(r))) {
    const row = await takeRow(env, ctx, m[1]);
    return parseWav(new Uint8Array(await download(await yemotToken(env), `${row.path}.wav`, ctx.fetchImpl)));
  }
  if ((m = /^draft:(\d+)$/i.exec(r))) {
    // a draft made before (still a draft, or published), of this client
    const row = await first(env, `SELECT * FROM ai_drafts WHERE id = ?`, Number(m[1]));
    if (!row || (!ctx.admin && row.who !== ctx.who && row.who !== ctx.phone)) throw new Error(`טיוטה ${m[1]} לא נמצאה`);
    if (row.status === 'draft') return parseWav(new Uint8Array(await download(await yemotToken(env), `/aiq/dr_${row.id}.wav`, ctx.fetchImpl)));
    const sys = row.status === 'published' && (await first(env, `SELECT token FROM ai_systems WHERE id = ?`, row.system_id));
    if (!sys) throw new Error(`טיוטה ${m[1]} בוטלה`);
    return parseWav(new Uint8Array(await download(sys.token, `/${row.target_folder ? `${row.target_folder}/` : ''}${row.target_file}.wav`, ctx.fetchImpl)));
  }
  if ((m = /^lib:(\d+)$/i.exec(r))) {
    const row = await getMaterial(env, ctx, m[1]);
    if (row.kind !== 'audio') { if (!String(row.text || '').trim()) throw new Error(`חומר ${m[1]} ריק`); return spoken(env, ctx, row.text); } // a text: read aloud
    if (row.path) return parseWav(new Uint8Array(await download(await yemotToken(env), `${row.path}.wav`, ctx.fetchImpl)));
    if (row.ref) return source(env, { ...ctx, admin: true }, row.ref, { background });
    throw new Error(`לחומר ${m[1]} אין קובץ`);
  }
  if ((m = /^music:(\d+)$/i.exec(r))) {
    const row = await first(env, `SELECT * FROM ai_media WHERE id = ? AND status = 'ready'`, Number(m[1]));
    if (!row || (!ctx.admin && row.phone !== ctx.phone)) throw new Error('קטע המוזיקה לא נמצא');
    if (background && /מילים:/.test(row.prompt) && !ctx.allowSung) throw new Error('קטע המוזיקה הזה כולל שירה, ולא מתאים לרקע. לרקע השתמשו ב-generate:<תיאור> (מוזיקה בלי שירה), או אמרו במפורש שרוצים אותו עם השירה');
    return parseWav(new Uint8Array(await download(await yemotToken(env), `${row.path}.wav`, ctx.fetchImpl)));
  }
  if ((m = /^recording:(\d+)$/i.exec(r))) {
    if (!ctx.admin) throw new Error('אין הרשאה להקלטות');
    const row = await first(env, `SELECT rec FROM ai_messages WHERE id = ?`, Number(m[1]));
    if (!row?.rec) throw new Error('ההקלטה לא נמצאה');
    return parseWav(new Uint8Array(await download(await yemotToken(env), row.rec, ctx.fetchImpl)));
  }
  throw new Error(`מקור לא מוכר: ${r}. אפשר lib:<מספר>, attachment:<מספר>, take:<מספר>, draft:<מספר>, ext:<שלוחה>/<קובץ>, music:<מספר>`);
}

/**
 * Runs a job and uploads the result to the system. params: { source, folder, name?, start?, end?, split_every?,
 * music?: { source, volume?, fade?, duck?, intro?, outro? } }. Returns { uploaded: ["/3/005", …], seconds }.
 */
export async function runJob(env, ctx, params) {
  const t0 = Date.now();
  if (params.folder == null || String(params.folder).trim() === '') throw new Error('לא נאמר לאיזו שלוחה להעלות (לשלוחה הראשית: /)');
  const folder = cleanFolder(params.folder);
  const rules = rulesOfSystem(ctx.system);
  if (folder && params.new_folder !== true && (await folderExists(ctx.system.token, folder, ctx.fetchImpl)) === false) {
    throw new Error(`השלוחה ${folder} לא קיימת במערכת. ייתכן שהמספר הובן לא נכון (למשל "ארבע אחת" היא 41, ולא 4/1 או 041). שאל את המשתמש לאיזו שלוחה התכוון (אפשר לבדוק עם list_folder), ורק אם הוא אומר שרוצים שלוחה חדשה הפעל שוב עם new_folder=true.`);
  }
  const name = String(params.name ?? '').trim().replace(/\.\w+$/, '');
  if (name && !/^[\w\-]{1,60}$/.test(name)) throw new Error(`שם קובץ לא תקין: ${name}`);
  if (name) { const why = blockedBy(rules, folder, name); if (why) throw new Error(why); }
  else { const why = blockedBy(rules, folder, '000'); if (why && !/הודעות מערכת/.test(why)) throw new Error(why); }
  const done = async (drafts) => {
    const result = { drafts, note: 'עדיין לא הועלה למערכת. אפשר להשמיע (play_file מסוג draft), ואז להעלות (publish_draft) או לבטל (discard_draft).' };
    await run(env, `INSERT INTO ai_jobs (system_id, via, who, request, result, status, ms, at) VALUES (?, ?, ?, ?, ?, 'draft', ?, ?)`,
      ctx.system.id, ctx.via, ctx.who, JSON.stringify(params).slice(0, 2000), JSON.stringify(drafts.map((d) => ({ draft: d.draft, target: d.target }))), Date.now() - t0, nowSec());
    (ctx.createdDrafts || []).push(...drafts.map((d) => d.draft));
    return result;
  };
  if (plainUpload(params)) {
    // nothing to change: the original becomes the draft (Yemot converts it)
    const a = (ctx.attachments || [])[Number(String(params.source).split(':')[1]) - 1];
    if (!a) throw new Error(`אין קובץ מצורף מספר ${String(params.source).split(':')[1]}`);
    if (!a.bytes?.length) throw new Error('הקובץ המצורף ריק');
    const fileName = name || pad(await nextNumber(ctx.system.token, folder, ctx.fetchImpl));
    return done([await makeDraft(env, ctx, { folder, file: fileName, bytes: a.bytes, mime: a.mime || 'application/octet-stream', filename: a.filename, params })]);
  }
  const list = [params.source, ...(Array.isArray(params.sources) ? params.sources : [])].filter((x) => x != null && String(x).trim()).slice(0, 10);
  if (!list.length) throw new Error('לא נאמר מאיזה קובץ (source)');
  // several sources: one after the other (e.g. a sentence before the message); the cut is on the result
  if (params.tts_voice) ctx = { ...ctx, voice: params.tts_voice };
  const loaded = await Promise.all(list.map((x) => source(env, ctx, x)));
  let audio = loaded.length === 1 ? loaded[0] : Number(params.crossfade) > 0 ? crossJoin(loaded, Math.min(5, Number(params.crossfade))) : join(loaded, { gap: params.gap ?? 0.3 });
  if (params.start != null || params.end != null) audio = trim(audio, params.start, params.end);
  // editing inside: remove / replace / insert. All places are found on the same recording, then done from the end
  const edits = [];
  for (const r of Array.isArray(params.remove) ? params.remove.slice(0, 10) : []) edits.push({ place: await placeOf(env, ctx, audio, r), with: null });
  for (const r of Array.isArray(params.replace) ? params.replace.slice(0, 10) : []) edits.push({ place: await placeOf(env, ctx, audio, r), with: r.source });
  for (const r of Array.isArray(params.insert) ? params.insert.slice(0, 10) : []) {
    let t;
    if (r.after_phrase) t = (await placeOf(env, ctx, audio, { phrase: r.after_phrase }))[1];
    else if (r.before_phrase) t = (await placeOf(env, ctx, audio, { phrase: r.before_phrase }))[0];
    else if (r.at === 'end') t = seconds(audio);
    else t = Number(r.at) || 0;
    edits.push({ place: [t, t], with: r.source, pad: r.gap ?? 0.25 });
  }
  edits.sort((x, y) => y.place[0] - x.place[0]);
  for (const e of edits) {
    if (!e.with) { audio = splice(audio, null, ...e.place); continue; }
    let piece = await source(env, ctx, e.with);
    if (e.pad) { const p = Math.round(Math.min(2, Number(e.pad)) * piece.rate); const s = new Int16Array(piece.samples.length + 2 * p); s.set(piece.samples, p); piece = { rate: piece.rate, samples: s }; }
    audio = splice(audio, piece, ...e.place);
  }
  if (params.clean) audio = clean(audio, typeof params.clean === 'object' ? params.clean : {});
  if (params.silence) audio = trimSilence(audio, { trim: params.silence.trim !== false, maxPause: params.silence.max_pause });
  if (params.speed && Number(params.speed) !== 1) audio = timeStretch(audio, Math.max(0.5, Math.min(2, Number(params.speed))));
  if (params.pitch) audio = pitchShift(audio, params.pitch);
  if (params.voice) audio = voicePreset(audio, String(params.voice));
  if (Array.isArray(params.parts) && params.parts.length) {
    // each part its own voice (one person recorded all the roles): places found first, then changed from the end
    const parts = [];
    for (const p of params.parts.slice(0, 40)) parts.push({ p, place: await placeOf(env, ctx, audio, p) });
    parts.sort((x, y) => y.place[0] - x.place[0]);
    for (const { p, place: [from, to] } of parts) {
      let piece = trim(audio, from, to);
      if (p.voice) piece = voicePreset(piece, String(p.voice));
      if (p.pitch) piece = pitchShift(piece, p.pitch);
      if (p.speed && Number(p.speed) !== 1) piece = timeStretch(piece, Math.max(0.5, Math.min(2, Number(p.speed))));
      if (p.db) piece = loudness(piece, { normalize: false, db: p.db });
      audio = splice(audio, piece, from, to);
    }
  }
  for (const fx of Array.isArray(params.effects) ? params.effects.slice(0, 6) : []) {
    let { from, to } = fx;
    if (fx.phrase) {
      // the words' place in the recording, found by listening (approximate); a little margin around them
      const at = await findPhrase({ key: await geminiKey(env), cfg: await getConfig(env), wavBase64: base64(encodeWav(audio.samples, audio.rate)), phrase: fx.phrase, fetchImpl: ctx.fetchImpl });
      from = Math.max(0, at.start - 0.1); to = at.end + 0.1;
    }
    if (fx.type === 'echo') audio = echo(audio, { ...fx, from, to });
    else if (fx.type === 'reverb') audio = reverb(audio, { ...fx, from, to });
    else if (fx.type === 'stop') audio = tapeStop(audio, { from: fx.phrase ? to : from, length: fx.length });
    else throw new Error(`אפקט לא מוכר: ${fx.type}`);
  }
  if (params.compress) audio = compress(audio, { amount: Number(params.compress) || 0.5 });
  if (params.volume) audio = loudness(audio, { normalize: params.volume.normalize !== false, db: params.volume.db }); // the speech, before the music
  if (params.fade) audio = fade(audio, params.fade);
  if (params.music?.source) {
    const music = await source(env, { ...ctx, allowSung: params.music.allow_singing === true }, params.music.source, { background: true });
    const made = /^generate:([\s\S]+)$/i.exec(String(params.music.source));
    if (made) {
      // kept, so it can be used again (louder, a longer intro …) without making new music
      const id = await keepAudio(env, ctx, music, { name: `מוזיקת רקע: ${made[1].trim().slice(0, 60)}`, origin: 'music' }).catch(() => null);
      if (id) params = { ...params, music: { ...params.music, source: `lib:${id}`, made_from: params.music.source } };
    }
    // only a part of the music (from start to end, in the music's own seconds), e.g. a song from its words
    const ms = Number(params.music.start) || 0, me = Number(params.music.end) || 0;
    let bed = music;
    if (ms > 0 || me > 0) {
      const a0 = Math.max(0, Math.round(ms * music.rate)), a1 = me > 0 ? Math.min(music.samples.length, Math.round(me * music.rate)) : music.samples.length;
      if (a1 - a0 < music.rate / 2) throw new Error(`בטווח של המוזיקה (${ms} עד ${me || 'הסוף'} שניות) אין כמעט כלום: המוזיקה באורך ${Math.round(seconds(music))} שניות`);
      bed = { rate: music.rate, samples: music.samples.slice(a0, a1) };
    }
    audio = mixMusic(audio, bed, params.music);
  }
  if (seconds(audio) < 0.3) throw new Error('התוצאה ריקה (פחות משליש שנייה), ולכן לא הועלתה');
  const parts = params.split_every ? split(audio, params.split_every) : [audio];
  const n = /^\d+$/.test(name) ? Number(name) : name ? null : await nextNumber(ctx.system.token, folder, ctx.fetchImpl);
  const width = /^\d+$/.test(name) ? Math.max(3, name.length) : 3;
  const drafts = [];
  for (let i = 0; i < parts.length; i++) {
    const fileName = n != null ? String(n + i).padStart(width, '0') : parts.length > 1 ? `${name}_${i + 1}` : name;
    drafts.push(await makeDraft(env, ctx, { folder, file: fileName, bytes: encodeWav(parts[i].samples, parts[i].rate), seconds: Math.round(seconds(parts[i])), params }));
  }
  return done(drafts);
}

/** A look into a system (list, check, play), for the activity log of the admin page; never fails the action. */
/** A problem of the AI itself (a filter that stopped it, a failed transcript …): logged where the admin sees it. */
export async function logIssue(env, { phone, kind, detail }) {
  console.error('[ai-issue]', kind, detail);
  try {
    const ids = clientSystemIds((await first(env, `SELECT system_ids FROM ai_phones WHERE phone = ?`, phone || "")) || {});
    await run(env, `INSERT INTO ai_sys_log (system_id, kind, detail, via, who, at) VALUES (?, 'aiissue', ?, 'phone', ?, ?)`, ids[0] || 0, `${kind}: ${detail}`.slice(0, 500), phone || '', nowSec());
  } catch (e) { console.error('[ai-issue] log', e?.message || e); }
}

export const sysLog = (env, { system, kind, detail = '', via = '', who = '' }) => (system?.id
  ? run(env, `INSERT INTO ai_sys_log (system_id, kind, detail, via, who, at) VALUES (?, ?, ?, ?, ?, ?)`, system.id, kind, String(detail).slice(0, 300), via || '', who || '', nowSec()).catch(() => {})
  : Promise.resolve());

/** A failed job is logged too (the AI tells the caller why). */
export const logFailedJob = (env, ctx, params, err) => run(env, `INSERT INTO ai_jobs (system_id, via, who, request, result, status, ms, at) VALUES (?, ?, ?, ?, ?, 'error', 0, ?)`,
  ctx.system?.id ?? null, ctx.via, ctx.who, JSON.stringify(params || {}).slice(0, 2000), String(err?.message || err).slice(0, 500), nowSec()).catch(() => {});

// ------------------------------------------------------------------ the client's materials
const clip = (s, n) => String(s ?? '').trim().slice(0, n);
/** Keeps a material of the client. Returns its id. */
/** The folder a material is in: the one the client chose, or a default by where it came from. */
const FOLDER_BY_ORIGIN = { web: 'שירים', music: 'מוזיקה שנוצרה', call: 'הקלטות', phone: 'נשמר בשיחה', mail: 'מהמייל', email: 'מהמייל', backup: 'גיבויים', admin: 'מהמנהל' };
export const libFolder = (f) => String(f ?? '').replace(/[\\/]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60);
export const folderOf = (m) => libFolder(m.folder) || (m.kind === 'text' && m.origin !== 'backup' ? 'טקסטים' : FOLDER_BY_ORIGIN[m.origin] || 'כללי');
export async function addMaterial(env, { phone, kind = 'audio', name, note = '', text = null, path = null, origin = '', ref = null, seconds: secs = null, folder = '' }) {
  if (!phone) return null;
  const t = nowSec();
  const res = await run(env, `INSERT INTO ai_library (phone, kind, name, note, text, path, origin, ref, seconds, at, updated_at, folder) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    String(phone), kind, clip(name, 120) || 'ללא שם', clip(note, 500), text == null ? null : clip(text, 20000), path, origin, ref, secs, t, t, libFolder(folder) || null);
  return res.meta.last_row_id;
}
/** The client's materials, newest first (with q: by name, note or text). */
export async function listMaterials(env, phone, { q = '', limit = 40, folder = '' } = {}) {
  const like = `%${clip(q, 60)}%`;
  const rows = await all(env, `SELECT id, kind, name, note, substr(COALESCE(text, ''), 1, 300) AS text, length(COALESCE(text, '')) AS text_len, origin, ref, seconds, at, folder FROM ai_library
    WHERE phone = ? ${q ? 'AND (name LIKE ? OR note LIKE ? OR text LIKE ? OR folder LIKE ?)' : ''} ORDER BY id DESC LIMIT ?`, String(phone), ...(q ? [like, like, like, like] : []), folder ? 2000 : limit);
  for (const r of rows) r.folder = folderOf(r);
  const f = libFolder(folder);
  return f ? rows.filter((r) => r.folder === f).slice(0, limit) : rows;
}
/** The client's folders, with how many materials each holds. */
export async function materialFolders(env, phone) {
  const rows = await all(env, `SELECT kind, origin, folder FROM ai_library WHERE phone = ?`, String(phone));
  const n = new Map();
  for (const r of rows) { const f = folderOf(r); n.set(f, (n.get(f) || 0) + 1); }
  return [...n].map(([name, count]) => ({ name, count })).sort((a, b) => a.name.localeCompare(b.name, 'he'));
}
/** One material of the client (the admin: anyone's). */
export async function getMaterial(env, ctx, id) {
  const row = await first(env, `SELECT * FROM ai_library WHERE id = ?`, Number(id));
  if (!row || (!ctx.admin && row.phone !== String(ctx.phone || ctx.who))) throw new Error(`חומר ${id} לא נמצא`);
  return row;
}
/** Audio kept as a material: copied into the AI line's own system. */
export async function keepAudio(env, ctx, audio, { name, note = '', origin, phone = null, folder = '' }) {
  const own = await yemotToken(env);
  if (!own) return null;
  const path = `/aiq/lib_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  await upload(own, path, encodeWav(audio.samples, audio.rate), ctx.fetchImpl, 'audio/wav');
  return addMaterial(env, { phone: phone || ctx.phone || ctx.who, kind: 'audio', name, note, path, origin, folder, seconds: Math.round(seconds(audio)) });
}

/** The caller's recent takes, newest first. */
export const recentTakes = (env, phone, limit = 5) => all(env, `SELECT id, at, call_id, text FROM ai_takes WHERE phone = ? ORDER BY id DESC LIMIT ?`, phone, limit);

/**
 * What is said in a recording of any length: up to 8 minutes at a time (one AI request each), with the times of
 * every part moved to the whole recording's times, so an edit by them cuts at the right place.
 */
export const DESCRIBE_PART = 480;
export async function describeLong(env, audio, request = '', fetchImpl = fetch) {
  const [key, cfg] = await Promise.all([geminiKey(env), getConfig(env)]);
  const total = seconds(audio), step = DESCRIBE_PART * audio.rate;
  const parts = [];
  for (let at = 0, n = 1; at < audio.samples.length; at += step, n++) {
    const piece = audio.samples.subarray(at, Math.min(audio.samples.length, at + step));
    if (piece.length < audio.rate) break; // under a second left: nothing to say
    const off = at / audio.rate;
    let text = await describeAudio({ key, cfg, wavBase64: base64(encodeWav(piece, audio.rate)), request, fetchImpl });
    if (off) text = text.replace(/\[(\d+(?:\.\d+)?)\s*-\s*(\d+(?:\.\d+)?)\]/g, (m, a, b) => `[${Math.round((+a + off) * 10) / 10}-${Math.round((+b + off) * 10) / 10}]`);
    parts.push(total > DESCRIBE_PART ? `חלק ${n} (משנייה ${Math.round(off)}):\n${text}` : text);
  }
  return { seconds: Math.round(total), text: parts.join('\n\n') };
}
/**
 * What was said in a take, kept with it: the AI knows the content of the recording without guessing
 * (it hears only what the caller says to it, never the take itself).
 */
export async function transcribeTake(env, id, fetchImpl = fetch) {
  const row = await first(env, `SELECT path, phone FROM ai_takes WHERE id = ?`, id);
  if (!row) return null;
  const a = parseWav(new Uint8Array(await download(await yemotToken(env), `${row.path}.wav`, fetchImpl)));
  const len = Math.round(seconds(a));
  let text;
  try {
    text = (await describeAudio({ key: await geminiKey(env), cfg: await getConfig(env), wavBase64: base64(encodeWav(a.samples, a.rate)), request: 'כתוב מה נאמר בהקלטה, ברצף ובלי זמנים (עד 400 תווים; אם ארוך יותר, ההתחלה ו"…"). אם אין בה דיבור, כתוב: אין דיבור.', fetchImpl })).slice(0, 500);
  } catch (e) {
    // the recording is there and fine: the AI must not ask to record again because of this
    const why = e instanceof NoTranscript ? e.reason : String(e?.message || e).slice(0, 120);
    await run(env, `UPDATE ai_takes SET text = ? WHERE id = ?`, `${len} שנ׳: (לא תומלל, ${why}. ההקלטה קיימת ותקינה, אפשר להשמיע אותה ולעבוד איתה)`, id);
    await logIssue(env, { phone: row.phone, kind: 'transcribe', detail: `הקלטה take:${id} (${len} שנ׳): התמלול נכשל, ${why}` });
    return null;
  }
  await run(env, `UPDATE ai_takes SET text = ? WHERE id = ?`, `${len} שנ׳: ${text}`, id);
  return text;
}

/** Registers a take (idempotent per call and question). Returns its id. */
export async function saveTake(env, { phone, callId, qName, path, material = true }) {
  const res = await run(env, `INSERT INTO ai_takes (phone, call_id, q_name, path, at) VALUES (?, ?, ?, ?, ?) ON CONFLICT(call_id, q_name) DO NOTHING`, phone, callId, qName, path, nowSec());
  const id = (await first(env, `SELECT id FROM ai_takes WHERE call_id = ? AND q_name = ?`, callId, qName)).id;
  // a new recording is kept with the client's materials too
  if (material && res.meta?.changes) await addMaterial(env, { phone, kind: 'audio', name: `הקלטה ${id}`, origin: 'call', path, ref: `take:${id}` }).catch(() => {});
  return id;
}

/**
 * A file of the linked system, made playable in this call: played as is when the system is the AI line's own;
 * from another system it is copied into this one for the call (deleted when the call ends).
 */
export async function playableFile(env, { system, path, callId, index = 0, fetchImpl = fetch }) {
  const p = String(path ?? '').replace(/^ext:/i, '').replace(/^ivr2:/, '').replace(/^\/+/, '').replace(/\.wav$/i, '');
  const i = p.lastIndexOf('/');
  const folder = i < 0 ? '' : cleanFolder(p.slice(0, i)), file = p.slice(i + 1);
  if (!/^[\w\-]{1,60}$/.test(file)) throw new Error(`שם קובץ לא תקין: ${file}`);
  const src = `/${folder ? `${folder}/` : ''}${file}`;
  const own = await yemotToken(env);
  if (own && own === system.token) return src;
  const bytes = new Uint8Array(await download(system.token, `${src}.wav`, fetchImpl));
  return upload(own, playCopy(callId, index), bytes, fetchImpl, 'audio/wav');
}
/** Where a file from another system is copied to be played (one per file played in the call). */
export const playCopy = (callId, index = 0) => `/aiq/${String(callId).replace(/[^a-z0-9]/gi, '').slice(-40) || 'call'}_play${index ? index : ''}`;
export const MAX_PLAY = 10;

/** Long jobs (music made for the job): run after the reply, so the call is not kept waiting. */
export const isLong = (params) => /^generate:|^say:/i.test(String(params?.source ?? '')) || /^generate:/i.test(String(params?.music?.source ?? ''))
  || JSON.stringify(params ?? {}).match(/"(phrase|after_phrase|before_phrase)"|"say:/g)?.length > 1;

/** The caller's last jobs (to tell whether a long one has finished). */
export const recentJobs = (env, who, limit = 5) => all(env, `SELECT id, status, request, result, at FROM ai_jobs WHERE who = ? ORDER BY id DESC LIMIT ?`, who, limit);

/** Audio attachments of an e-mail, kept as the client's takes (heard and used by phone, too). Returns their ids. */
export async function saveMailTakes(env, { phone, msgId, attachments, fetchImpl = fetch }) {
  const own = await yemotToken(env);
  if (!own || !phone) return [];
  const ids = [];
  const key = String(msgId || Date.now()).replace(/[^a-z0-9]/gi, '').slice(-24) || String(Date.now());
  for (const [i, a] of attachments.slice(0, 10).entries()) {
    try {
      const path = await upload(own, `/aiq/mail_${key}_${i + 1}`, a.bytes, fetchImpl, a.mime || 'application/octet-stream', a.filename);
      const take = await saveTake(env, { phone, callId: `mail:${key}`, qName: `a${i + 1}`, path, material: false });
      await addMaterial(env, { phone, kind: 'audio', name: String(a.filename || `קובץ ${i + 1}`).replace(/\.\w{2,4}$/, ''), origin: 'mail', path, ref: `take:${take}` });
      ids.push(take);
    } catch (e) { console.error('[ivr-ai] mail take', e?.message || e); ids.push(null); }
  }
  return ids;
}

// ------------------------------------------------------------------ songs from the web (src/songs.js)
/** Downloads a song (a file found by locateSong) into the client's materials. */
export async function downloadWebAudio(env, { phone, from, got = null, name = '', fetchImpl = fetch }) {
  const { fetchSong, isSong, isVideo, logSong, siteOf, MAX_VIDEO, AUDIO_EXT } = await import('./songs.js');
  const { uploadStream } = await import('./yemot.js');
  const own = await yemotToken(env);
  if (!own) throw new Error('לא הוגדר חיבור לימות המשיח');
  const t0 = Date.now();
  try {
    const r = got || (await fetchSong(env, from, fetchImpl));
    const video = r.stream ? !!(r.video || /^video\//.test(r.type)) : isVideo(r);
    const size = r.stream ? r.length : r.bytes.length;
    if (video && size > MAX_VIDEO) throw new Error(`זה סרטון גדול מדי (${Math.round(size / 1048576)}MB, סרטון עד ${MAX_VIDEO / 1048576}MB). עדיף לחפש את השיר כקובץ שמע`);
    if (r.stream && !/^audio\/|^video\/|octet-stream|binary/.test(r.type) && !AUDIO_EXT.test(`${r.fname} ${r.url}`)) { await r.stream.cancel().catch(() => {}); throw new Error('הקישור לא הוביל לקובץ שמע'); }
    if (!r.stream && !isSong(r)) throw new Error('הקישור לא הוביל לקובץ שמע (אולי צריך להיכנס לאתר כדי להוריד)');
    const real = r.fname || decodeURIComponent(String(r.url || from).split('#').pop().split('/').filter(Boolean).pop()?.split('?')[0] || '');
    const file = (/\.\w{2,4}$/.test(real) ? real : '').slice(0, 80);
    const title = String(name || '').trim() || (file ? file.replace(/\.\w{2,4}$/, '') : 'שיר מהרשת');
    const key = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
    const mime = r.type && !/octet|binary/.test(r.type) ? r.type.split(';')[0] : 'audio/mpeg';
    const fileName = file || (video ? (/mp2t/.test(r.type) ? 'video.ts' : 'video.mp4') : 'song.mp3');
    const path = r.stream ? await uploadStream(own, `/aiq/web_${key}`, r.stream, r.length, fetchImpl, mime, fileName)
      : await upload(own, `/aiq/web_${key}`, r.bytes, fetchImpl, mime, fileName, Math.max(20000, Math.ceil(r.bytes.length / 1e6) * 4000));
    const take = await saveTake(env, { phone, callId: `web:${key}`, qName: 'a1', path, material: false });
    const site = siteOf(from);
    const id = await addMaterial(env, { phone, kind: 'audio', name: title, origin: 'web', path, ref: `take:${take}`, note: `הורד מהאתר ${site}${video ? ' (מסרטון: נשמר רק השמע)' : ''}: ${from}`.slice(0, 500) });
    await logSong(env, { phone, action: 'download', query: title, url: from, ok: true, detail: `lib:${id}, ${Math.round(size / 104857.6) / 10}MB`, ms: Date.now() - t0 });
    return { saved: true, material: `lib:${id}`, name: title, site, from, mb: Math.round(size / 104857.6) / 10, ...(video ? { from_video: true } : {}) };
  } catch (e) {
    await logSong(env, { phone, action: 'download', query: name, url: from, ok: false, detail: String(e?.message || e), ms: Date.now() - t0 });
    throw e;
  }
}

/** Locate and download at once (no background): for tests and the admin page. */
export async function saveWebAudio(env, { phone, url, name, pick = 0, find = '', fetchImpl = fetch }) {
  const { locateSong } = await import('./songs.js');
  const at = await locateSong(env, url, { pick, find, fetchImpl });
  if (!at.from) return at;
  return downloadWebAudio(env, { phone, from: at.from, got: at.got, name: name || at.name, fetchImpl });
}
