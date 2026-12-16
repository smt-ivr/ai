// The caller's files: the questions they recorded (kept in Yemot, ai_messages.rec) and music the AI made
// for them (ai_media). The AI can list them and play one in the call; music is made in the background
// (it takes longer than a phone reply) and is ready a minute or so later.
import { all, first, nowSec, rulesOf, run, todayStart, whoCounts } from './data.js';
import { REC_FOLDER, yemotToken } from './yemot.js';
import { startBackground } from './jobs.js';

/** Without the extension, for playing (f-…). */
const playPath = (p) => String(p).replace(/\.wav$/i, '');

/** Recent files of a phone: recordings and music. */
/** A phone's files: music, and for an admin also the recorded questions (regular callers hear only music). */
export async function listFiles(env, phone, { recordings = false } = {}) {
  const [recs, media] = await Promise.all([
    recordings ? all(env, `SELECT id, at, question FROM ai_messages WHERE phone = ? AND rec IS NOT NULL ORDER BY id DESC LIMIT 15`, phone) : [],
    all(env, `SELECT id, at, prompt, status, error FROM ai_media WHERE phone = ? ORDER BY id DESC LIMIT 10`, phone),
  ]);
  const when = (s) => new Intl.DateTimeFormat('he-IL', { timeZone: 'Asia/Jerusalem', day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' }).format(new Date(s * 1000));
  return {
    owner: phone, // whose files these are
    ...(recordings ? {} : { note: 'מתקשר רגיל שומע רק מוזיקה, לא הקלטות' }),
    recordings: recs.map((r) => ({ type: 'recording', id: r.id, when: when(r.at), question: r.question })),
    music: media.map((m) => ({ type: 'music', id: m.id, when: when(m.at), prompt: m.prompt, status: { pending: 'בהכנה', ready: 'מוכן', error: `נכשל: ${m.error || ''}` }[m.status] || m.status })),
  };
}

/** The path to play a file, if it belongs to the phone (any phone for an admin). */
export async function filePath(env, { type, id, phone, admin, other = false }) {
  // another caller's file is played only to the admin, and only when he asked for someone else's on purpose:
  // a wrong number must never play another person's recording
  const notMine = (owner) => owner !== phone && !(admin && other);
  const ofOther = 'הקובץ במספר הזה שייך למתקשר אחר, ולכן לא הושמע. בדוק את המספר הנכון (חומר הוא material עם המספר שאחרי lib:, הקלטה היא take). רק כשהמנהל ביקש במפורש הקלטה של מישהו אחר: other=true';
  if (type === 'material') {
    const m = await first(env, `SELECT * FROM ai_library WHERE id = ?`, Number(String(id).replace(/^lib:/i, '')));
    if (!m) throw new Error('החומר לא נמצא');
    if (notMine(m.phone)) throw new Error(admin ? ofOther : 'החומר לא נמצא');
    if (m.kind === 'text' || !m.path) throw new Error('זה חומר טקסט, אין מה להשמיע');
    return m.path;
  }
  if (type === 'take') {
    const t = await first(env, `SELECT * FROM ai_takes WHERE id = ?`, Number(id));
    if (!t) throw new Error('ההקלטה לא נמצאה');
    if (notMine(t.phone)) throw new Error(admin ? ofOther : 'ההקלטה לא נמצאה');
    return t.path;
  }
  if (type !== 'music' && !admin) throw new Error('אין הרשאה: הקלטות אפשר לשמוע רק מטלפון של מנהל. מתקשר רגיל יכול לשמוע רק את המוזיקה שלו');
  if (type === 'music') {
    const m = await first(env, `SELECT * FROM ai_media WHERE id = ?`, Number(id));
    if (!m) throw new Error('הקובץ לא נמצא');
    if (notMine(m.phone)) throw new Error(admin ? ofOther : 'הקובץ לא נמצא');
    if (m.status === 'pending') throw new Error('המוזיקה עדיין בהכנה. אפשר לבקש אותה שוב בעוד דקה');
    if (m.status !== 'ready') throw new Error(`יצירת המוזיקה נכשלה: ${m.error || ''}`);
    return playPath(m.path);
  }
  const r = await first(env, `SELECT phone, rec FROM ai_messages WHERE id = ?`, Number(id));
  if (!r?.rec) throw new Error('ההקלטה לא נמצאה');
  if (notMine(r.phone)) throw new Error(ofOther);
  return playPath(r.rec);
}

/** Starts making music for a phone; returns at once (the work continues in the background). */
export async function startMusic(env, { cfg, key, phone, admin, prompt, lyrics = '', singer = 'male', ctx, callId = null, fetchImpl = fetch }) {
  if (!cfg.musicEnabled) throw new Error('יצירת מוזיקה כבויה');
  const token = await yemotToken(env);
  if (!token) throw new Error('לא הוגדר טוקן של ימות המשיח');
  const rules = await rulesOf(env, cfg, phone);
  if (!admin && rules.musicPerDay >= 0) {
    // the phone's own limit, its group's, or the general one; a shared group counts all its members together
    const [where, params] = whoCounts(phone, rules, rules.sharedMusic);
    const n = (await first(env, `SELECT COUNT(*) AS n FROM ai_media WHERE ${where} AND at >= ?`, ...params, todayStart())).n;
    if (n >= rules.musicPerDay) {
      throw new Error(rules.musicPerDay === 0 ? 'ליצירת מוזיקה אין הרשאה' : `אפשר ליצור עד ${rules.musicPerDay} קטעי מוזיקה ביום${rules.sharedMusic ? ' לכל הקבוצה יחד' : ''}`);
    }
  }
  const text = String(prompt ?? '').trim().slice(0, 500);
  const words = cfg.musicVocals !== 'none' ? String(lyrics ?? '').trim().slice(0, 1500) : '';
  const voice = cfg.musicVocals === 'both' && singer === 'female' ? 'female' : 'male';
  if (!text) throw new Error('לא נאמר איזו מוזיקה ליצור');
  const res = await run(env, `INSERT INTO ai_media (phone, kind, prompt, status, at) VALUES (?, 'music', ?, 'pending', ?)`, phone, [text, words && `מילים: ${words}`, voice === 'female' && 'שירה: אישה'].filter(Boolean).join('\n'), nowSec());
  const id = res.meta.last_row_id;
  await startBackground(env, ctx && { waitUntil: (w) => ctx.waitUntil(w), fetchImpl }, { kind: 'music', phone, callId, what: `קטע מוזיקה ${id}`, payload: { media: id, text, words, voice } });
  return { id, status: 'בהכנה', ready_in: 'בערך דקה' };
}
