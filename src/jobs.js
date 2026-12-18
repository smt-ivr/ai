// Heavy work in the background, so a call never waits on it: background music, a song, a job with music made
// for it, a song downloaded from the web. The work is kept in ai_bg (what to do, for whom, from which call) and
// runs from a Cloudflare Queue (ai-jobs: up to 15 minutes, retried after a passing fault), or after the reply
// (waitUntil) where no queue is bound (tests, local runs).
//
// When it ends the caller is told, the smart way:
//  - asked to be rung (ring_me_when_ready): rung, as before;
//  - still on the line: the AI tells them at the next answer (callerInfo);
//  - hung up: a tzintuk if they are on their own tzintuk list, and the next call opens with what is ready.
import { all, first, nowSec, run, getConfig, geminiKey } from './data.js';
import { usageStore, withUsage } from './usage.js';

const PASSING = /timeout|לא הסתיים בזמן|אין חיבור|\b(429|500|502|503|504)\b|overloaded|UNAVAILABLE|fetch failed|network/i;

/** A fault worth trying again (the work did nothing yet). */
export class Retry extends Error {}
/** Work that ended without its result (the caller must choose, or there was nothing to download). */
class NotYet extends Error {}

/** Starts work in the background. Returns its id at once. */
export async function startBackground(env, waitCtx, { kind, phone, callId = null, what = '', payload = {} }) {
  const id = (await run(env, `INSERT INTO ai_bg (phone, what, at, call_id, kind, payload, status) VALUES (?, ?, ?, ?, ?, ?, 'running')`,
    String(phone || ''), String(what).slice(0, 200), nowSec(), callId, kind, JSON.stringify(payload))).meta.last_row_id;
  const q = kind === 'index' && env.SLOW?.send ? env.SLOW : env.JOBS;
  if (q?.send) {
    try { await q.send({ id }); await run(env, `UPDATE ai_bg SET runner = 'queue' WHERE id = ?`, id); return id; }
    catch (e) { console.error('[ivr-ai] queue', e?.message || e); await run(env, `UPDATE ai_bg SET last_error = ? WHERE id = ?`, `התור לא קיבל: ${String(e?.message || e).slice(0, 200)}`, id); }
  }
  await run(env, `UPDATE ai_bg SET runner = ? WHERE id = ?`, waitCtx?.waitUntil ? 'after' : 'inline', id);
  const work = runBackground(env, id, { attempt: 3, fetchImpl: waitCtx?.fetchImpl || fetch }).catch((e) => console.error('[ivr-ai] bg', e?.message || e));
  if (waitCtx?.waitUntil) waitCtx.waitUntil(work); else await work;
  return id;
}

/** The kinds of work (imported when run, so this file stays small). */
async function doWork(env, row, p, fetchImpl) {
  if (row.kind === 'audio_job') {
    const { runJob, logFailedJob } = await import('./files.js');
    const ctx = { ...p.ctx, createdDrafts: [], attachments: [], fetchImpl };
    try {
      const r = await runJob(env, ctx, p.args);
      return `העבודה ${row.what ? `(${row.what}) ` : ''}הסתיימה: ${r.drafts.map((d) => `טיוטה ${d.draft} ל-${d.target}`).join(', ')}, מחכה לשמיעה ולאישור`;
    } catch (e) {
      if (!PASSING.test(String(e?.message || e))) await logFailedJob(env, ctx, p.args, e).catch(() => {});
      throw e;
    }
  }
  if (row.kind === 'describe') {
    // a long recording checked in parts; the result is kept as a text material, the caller is told its number
    const { source: audioOf, describeLong, addMaterial } = await import('./files.js');
    const ctx = { ...p.ctx, createdDrafts: [], attachments: [], fetchImpl };
    const r = await describeLong(env, await audioOf(env, ctx, p.source), p.request, fetchImpl);
    const id = await addMaterial(env, { phone: row.phone, kind: 'text', name: `${p.request ? 'בדיקה' : 'תמלול'} של ${p.source}`, note: p.request ? `הבקשה: ${p.request}`.slice(0, 500) : `${Math.round(r.seconds / 60)} דקות, עם הזמנים בשניות`, text: r.text, origin: 'phone', folder: 'תמלולים' });
    return `הבדיקה של ${p.source} (${Math.round(r.seconds / 60)} דק׳) הסתיימה ונשמרה בחומרים lib:${id}. התחלה: ${r.text.slice(0, 300)}… (הכל: read_material ${id})`;
  }
  if (row.kind === 'music') {
    const { makeMusic } = await import('./gemini.js');
    const { REC_FOLDER, upload, yemotToken } = await import('./yemot.js');
    const [cfg, key, token] = await Promise.all([getConfig(env), geminiKey(env), yemotToken(env)]);
    const { bytes, mime } = await makeMusic({ key, cfg, prompt: p.text, lyrics: p.words, singer: p.voice, fetchImpl });
    const path = await upload(token, `${REC_FOLDER}/m_${p.media}`, bytes, fetchImpl, mime);
    await run(env, `UPDATE ai_media SET status = 'ready', path = ? WHERE id = ?`, path, p.media);
    return `קטע המוזיקה ${p.media} מוכן לשמיעה`;
  }
  if (row.kind === 'song') {
    const { downloadWebAudio } = await import('./files.js');
    let from = p.from, name = p.name;
    if (p.locate) {
      const { locateSong, logSong } = await import('./songs.js');
      const at = await locateSong(env, p.url, { pick: p.pick, find: p.name, fetchImpl }).catch(async (e) => { await logSong(env, { phone: row.phone, action: 'download', query: p.name, url: p.url, ok: false, detail: String(e?.message || e) }); throw e; });
      if (at.choose) throw new NotYet(`השיר עוד לא הורד: בדף ${p.url} יש כמה קבצים: ${at.files.slice(0, 15).map((f) => `${f.pick}. ${f.file}`).join(', ')}. שאל איזה להוריד (find_song download עם אותה כתובת ו-pick)`);
      if (at.links) throw new NotYet(`השיר לא הורד: בדף ${p.url} אין קובץ שמע. הקישורים בו: ${at.links.slice(0, 12).map((l) => `${l.text} (${l.url})`).join(' | ')}`);
      from = at.from; name = name || at.name;
    }
    const r = await downloadWebAudio(env, { phone: row.phone, from, name, fetchImpl });
    return `השיר "${r.name}" הורד מהאתר ${r.site}${r.from_video ? ' (מסרטון, נשמר רק השמע)' : ''} ונשמר בחומרים (${r.material})`;
  }
  if (row.kind === 'index') {
    const { indexSource } = await import('./songs.js');
    const r = await indexSource(env, p.source, fetchImpl);
    if (r.more) {
      await startBackground(env, { fetchImpl }, { kind: 'index', phone: '', what: row.what, payload: { source: p.source, part: (p.part || 1) + 1 } });
      return `חלק ${p.part || 1}: נקראו עד עכשיו ${r.files} שירים מ-${r.folders} תיקיות; ממשיך בחלק הבא (נשארו ${r.left} תיקיות)`;
    }
    return `נקראו ${r.files} שירים מ-${r.folders} תיקיות${r.warning ? ` (${r.warning})` : ''}`;
  }
  throw new Error(`סוג עבודה לא מוכר: ${row.kind}`);
}

/** What happens when work fails for good. */
async function failed(env, row, p, err) {
  if (row.kind === 'music') await run(env, `UPDATE ai_media SET status = 'error', error = ? WHERE id = ?`, String(err?.message || err).slice(0, 300), p.media);
}

/** Runs one piece of work (from the queue, or after the reply). Throws Retry for a passing fault. */
export async function runBackground(env, id, { attempt = 1, fetchImpl = fetch } = {}) {
  const row = await first(env, `SELECT * FROM ai_bg WHERE id = ?`, Number(id));
  if (!row || row.status !== 'running') return null;
  const p = JSON.parse(row.payload || '{}');
  const t0 = Date.now();
  await run(env, `UPDATE ai_bg SET attempts = COALESCE(attempts, 0) + 1, started_at = ? WHERE id = ?`, nowSec(), row.id);
  let summary, ok = true;
  try {
    summary = await withUsage({ ...(usageStore.getStore() || {}), env, phone: row.phone, via: 'job' }, () => doWork(env, row, p, fetchImpl));
  } catch (e) {
    const text = String(e?.message || e);
    await run(env, `UPDATE ai_bg SET last_error = ? WHERE id = ?`, text.slice(0, 500), row.id);
    if (PASSING.test(text) && attempt < 3) throw new Retry(text);
    console.error('[ivr-ai] bg', row.kind, text);
    await failed(env, row, p, e).catch(() => {});
    ok = false;
    summary = e instanceof NotYet ? text.slice(0, 900) : `${row.what || 'העבודה'} נכשלה: ${text.slice(0, 200)}`;
  }
  const now = await first(env, `SELECT status FROM ai_bg WHERE id = ?`, row.id);
  if (now?.status !== 'running') return null; // stopped by the admin meanwhile
  await run(env, `UPDATE ai_bg SET status = ?, summary = ?, done_at = ?, ms = ? WHERE id = ?`, ok ? 'done' : 'error', summary, nowSec(), Date.now() - t0, row.id);
  await tell(env, row, summary, fetchImpl).catch((e) => console.error('[ivr-ai] bg tell', e?.message || e));
  return { ok, summary };
}

/** Is the caller still in the call the work came from? */
async function onTheLine(env, callId) {
  if (!callId) return false;
  const c = await first(env, `SELECT ended, at FROM ai_calls WHERE call_id = ?`, callId).catch(() => null);
  if (!c || c.ended) return false;
  const last = await first(env, `SELECT MAX(at) AS at FROM ai_messages WHERE call_id = ?`, callId).catch(() => null);
  return Math.max(c.at || 0, last?.at || 0) > nowSec() - 600; // no sign of life for 10 minutes: gone
}

/** The work ended: ring if asked; on the line: told at the next answer; gone: a tzintuk if on their list. */
async function tell(env, row, summary, fetchImpl) {
  if (!row.phone || !/^0\d{8,9}$/.test(row.phone)) return;
  const { ringIfAsked, isRegistered, sendTzintuk, aiExtension, tzintukCaller } = await import('./tzintuk.js');
  if (await ringIfAsked(env, row.phone, summary, fetchImpl)) { await run(env, `UPDATE ai_bg SET told = 1, told_how = 'ring' WHERE id = ?`, row.id); return; }
  if (await onTheLine(env, row.call_id)) { await run(env, `UPDATE ai_bg SET told_how = 'line' WHERE id = ?`, row.id); return; } // the next answer tells it
  const { yemotToken } = await import('./yemot.js');
  const token = await yemotToken(env);
  if (!token || !(await isRegistered(token, row.phone, fetchImpl).catch(() => false))) { await run(env, `UPDATE ai_bg SET told_how = 'next' WHERE id = ?`, row.id); return; } // the next call opens with it
  await sendTzintuk(token, row.phone, await aiExtension(env), fetchImpl, await tzintukCaller(env));
  await run(env, `INSERT INTO ai_notify (phone, what, status, call_id, summary, at, sent_at) VALUES (?, ?, 'sent', ?, ?, ?, ?)`, row.phone, row.what || '', row.call_id, summary.slice(0, 300), nowSec(), nowSec());
  await run(env, `UPDATE ai_bg SET told = 1, told_how = 'tzintuk' WHERE id = ?`, row.id); // the tzintuk's own line opens the next call
}

/** Background work that ended and was not told yet (marked told): for the next answer or the next call. */
export async function untoldWork(env, phone) {
  const rows = await all(env, `SELECT id, summary, status FROM ai_bg WHERE phone = ? AND status IN ('done', 'error') AND COALESCE(told, 0) = 0 AND done_at > ? ORDER BY id`, phone, nowSec() - 6 * 3600);
  if (rows.length) await run(env, `UPDATE ai_bg SET told = 1 WHERE id IN (${rows.map(() => '?').join(',')})`, ...rows.map((r) => r.id));
  return rows;
}

/** Work still running for a phone. */
export const runningWork = (env, phone) => all(env, `SELECT id, what, at FROM ai_bg WHERE (phone = ? OR kind = 'index') AND status = 'running' AND at > ? ORDER BY id`, phone, nowSec() - 3600);

/** The queue consumer: one message = one piece of work. */
export async function consume(batch, env) {
  for (const m of batch.messages) {
    try { await runBackground(env, m.body?.id, { attempt: m.attempts || 1 }); m.ack(); }
    catch (e) {
      if (e instanceof Retry) m.retry({ delaySeconds: 20 });
      else { console.error('[ivr-ai] queue job', e?.message || e); m.ack(); }
    }
  }
}

/** For the admin: hides tokens, keys and passwords inside a job's details. */
export function safePayload(text) {
  let p;
  try { p = JSON.parse(text || '{}'); } catch { return text || ''; }
  const hide = (v) => {
    if (Array.isArray(v)) return v.map(hide);
    if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, /token|key|pass|secret/i.test(k) ? '•••' : hide(x)]));
    return v;
  };
  return hide(p);
}

/** For the admin: runs a job again (one that failed or got stuck). */
export async function retryBackground(env, id, waitCtx) {
  const row = await first(env, `SELECT * FROM ai_bg WHERE id = ?`, Number(id));
  if (!row) throw new Error('אין עבודה כזו');
  if (row.status === 'done') throw new Error('העבודה כבר הסתיימה בהצלחה');
  await run(env, `UPDATE ai_bg SET status = 'running', summary = NULL, done_at = NULL, told = NULL, told_how = NULL, at = ? WHERE id = ?`, nowSec(), row.id);
  const q = row.kind === 'index' && env.SLOW?.send ? env.SLOW : env.JOBS;
  if (q?.send) { await q.send({ id: row.id }); await run(env, `UPDATE ai_bg SET runner = 'queue' WHERE id = ?`, row.id); return; }
  const work = runBackground(env, row.id, { attempt: 3, fetchImpl: waitCtx?.fetchImpl || fetch }).catch((e) => console.error('[ivr-ai] bg', e?.message || e));
  if (waitCtx?.waitUntil) waitCtx.waitUntil(work); else await work;
}

/**
 * Every few minutes (cron): work that never started is sent again once; work that is stuck (never ended) is
 * ended as failed, and its caller is told, with a tzintuk when he is on his list. Nobody waits for nothing.
 */
export async function sweepBackground(env, fetchImpl = fetch) {
  const now = nowSec();
  const rows = await all(env, `SELECT * FROM ai_bg WHERE status = 'running' AND at > ? ORDER BY id LIMIT 20`, now - 86400);
  let ended = 0;
  for (const row of rows) {
    const long = row.kind === 'index' ? 20 * 60 : 16 * 60;
    if (!row.started_at && now - row.at > 4 * 60 && row.attempts == null) {
      // still in the queue after 4 minutes: once more, then it is left to the time limit
      await run(env, `UPDATE ai_bg SET attempts = 0, last_error = ? WHERE id = ?`, 'לא התחיל בזמן, נשלח שוב', row.id);
      const q = row.kind === 'index' && env.SLOW?.send ? env.SLOW : env.JOBS;
      if (q?.send) await q.send({ id: row.id }).catch(() => {});
      continue;
    }
    if (now - (row.started_at || row.at) < long) continue;
    const summary = `${row.what || 'העבודה'} לא הצליחה: היא לא הסתיימה בזמן${row.last_error ? ` (${String(row.last_error).slice(0, 120)})` : ''}. אפשר לנסות שוב`;
    const r = await run(env, `UPDATE ai_bg SET status = 'error', summary = ?, done_at = ? WHERE id = ? AND status = 'running'`, summary, now, row.id);
    if (!r.meta?.changes) continue;
    if (row.kind === 'music') { const p = JSON.parse(row.payload || '{}'); if (p.media) await run(env, `UPDATE ai_media SET status = 'error', error = ? WHERE id = ? AND status = 'pending'`, 'לא הסתיים בזמן', p.media).catch(() => {}); }
    await tell(env, row, summary, fetchImpl).catch((e) => console.error('[ivr-ai] sweep tell', e?.message || e));
    ended++;
  }
  return { checked: rows.length, ended };
}
