// The Yemot HaMashiach API (call2all), for the recorded questions: the caller's question is recorded in
// Yemot (no speech-recognition units), downloaded here with the system's token and sent to Gemini as audio.
import { getSetting } from './data.js';

const API = 'https://www.call2all.co.il/ym/api/';
export const REC_FOLDER = '/aiq'; // where the questions are recorded in the system (deleted after use)

export class YemotError extends Error {}

export const yemotToken = async (env) => (await getSetting(env, 'yemot_token')) || env.YEMOT_TOKEN || null;

/** A recording's file name for a call and question: letters and digits only. */
export const recName = (callId, n) => `${String(callId).replace(/[^a-z0-9]/gi, '').slice(-40) || 'call'}_${n}`;

async function call(token, action, params, fetchImpl) {
  if (!token) throw new YemotError('לא הוגדר טוקן של ימות המשיח');
  let res;
  try { res = await fetchImpl(`${API}${action}?${new URLSearchParams({ token, ...params })}`, { signal: AbortSignal.timeout(15000) }); }
  catch (e) { throw new YemotError(`אין חיבור לימות המשיח: ${e?.message || e}`); }
  return res;
}

/** Downloads a recording (wav) as an ArrayBuffer. */
export async function download(token, path, fetchImpl = fetch) {
  const res = await call(token, 'DownloadFile', { path: `ivr2:${path}` }, fetchImpl);
  const type = res.headers.get('Content-Type') || '';
  if (!res.ok || type.includes('json') || type.includes('text')) {
    const t = await res.text().catch(() => '');
    let msg = t;
    try { msg = JSON.parse(t).message || t; } catch { /* plain text */ }
    throw new YemotError(`ההקלטה לא הורדה מימות המשיח: ${String(msg).slice(0, 200) || res.status}`);
  }
  return res.arrayBuffer();
}

/** Deletes a recording; errors are only logged. */
export async function remove(token, path, fetchImpl = fetch) {
  try { await call(token, 'FileAction', { action: 'delete', what: `ivr2:${path}` }, fetchImpl); }
  catch (e) { console.error('[ivr-ai] delete recording', e?.message || e); }
}

/** Deletes one file, and says whether it really went (unlike remove, which is for our own temporary files). */
export async function deleteFile(token, path, fetchImpl = fetch) {
  const res = await call(token, 'FileAction', { action: 'delete', what: `ivr2:${path}` }, fetchImpl);
  const d = await res.json().catch(() => ({}));
  if (d.responseStatus !== 'OK') throw new YemotError(`המחיקה בימות המשיח נכשלה${d.message ? `: ${d.message}` : ''}`);
  return true;
}

/** Checks a token (GetSession). Returns the system's number or throws. */
export async function checkToken(token, fetchImpl = fetch) {
  const res = await call(token, 'GetSession', {}, fetchImpl);
  const d = await res.json().catch(() => ({}));
  if (d.responseStatus !== 'OK') throw new YemotError(`הטוקן לא התקבל: ${d.message || d.responseStatus || res.status}`);
  return d.username || d.number || '';
}

/** The system's details from GetSession (name, units …), for the admin's "account" question. */
export async function session(token, fetchImpl = fetch) {
  const res = await call(token, 'GetSession', {}, fetchImpl);
  const d = await res.json().catch(() => ({}));
  if (d.responseStatus !== 'OK') throw new YemotError(`ימות המשיח: ${d.message || d.responseStatus || res.status}`);
  return { system: d.username || d.number || '', name: d.name || '', units: d.units ?? null };
}

/** Uploads a WAV file (Yemot converts it). Returns the path for playing: "/aiq/name" (no extension). */
export async function upload(token, path, bytes, fetchImpl = fetch, mime = 'audio/wav', filename = '', timeoutMs = 20000) {
  if (!token) throw new YemotError('לא הוגדר טוקן של ימות המשיח');
  const body = new FormData();
  body.append('token', token);
  body.append('path', `ivr2:${path}.wav`); // converted to wav by Yemot (convertAudio)
  body.append('convertAudio', '1');
  body.append('file', new Blob([bytes], { type: mime }), filename && /\.\w{2,5}$/.test(filename) ? `audio${filename.slice(filename.lastIndexOf('.')).toLowerCase()}` : /mpeg|mp3/i.test(mime) ? 'audio.mp3' : 'audio.wav');
  let res;
  try { res = await fetchImpl(`${API}UploadFile`, { method: 'POST', body, signal: AbortSignal.timeout(timeoutMs) }); }
  catch (e) { throw new YemotError(`אין חיבור לימות המשיח: ${e?.message || e}`); }
  const d = await res.json().catch(() => ({}));
  if (d.responseStatus !== 'OK') throw new YemotError(`ההעלאה לימות המשיח נכשלה${d.message ? `: ${d.message}` : ''}`);
  const saved = String(d.path || '').replace(/^ivr2?:?\/?/, '/').replace(/\.\w+$/, '');
  return saved && saved !== '/' ? saved : path;
}

// Native base64 (nodejs_compat): the old char-by-char way cost ~30ms of CPU for 30 seconds of audio, more than
// the Workers free plan allows a whole request.
const NodeBuffer = globalThis.Buffer;
export function base64(buf) {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  if (NodeBuffer) return NodeBuffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString('base64');
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
/** base64 text to bytes (native when there is Buffer). */
export function fromBase64(text) {
  if (NodeBuffer) { const b = NodeBuffer.from(String(text), 'base64'); return new Uint8Array(b.buffer, b.byteOffset, b.byteLength); }
  return Uint8Array.from(atob(String(text)), (c) => c.charCodeAt(0));
}
