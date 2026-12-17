// Songs from the web, and what the line learns about where to find them.
//
// Sources (ai_song_sources): Google Drive folders and files, and sites, added on the admin page (the "שירים"
// tab) or by a caller who may download songs. A Drive folder is indexed (ai_song_files: every audio file in it
// and its sub-folders), so a song in it is found by name, before the web.
// Every search and download is written down (ai_song_log): which site worked, which blocked, and why. The AI
// gets that experience with every search, and the admin sees it in the tab.
// A site that blocks plain requests (403, a challenge page) or builds its player with JavaScript is opened in a
// real browser (Cloudflare Browser Rendering), which also downloads the file when a plain request is refused.
import { all, first, nowSec, run } from './data.js';

export const AUDIO_EXT = /\.(mp3|wav|m4a|ogg|oga|aac|flac|opus|wma)(\?|#|$)/i;
export const MAX_VIDEO = 100 * 1024 * 1024; // a video up to this size is taken: Yemot turns it into audio
export const MAX_BIG = 100 * 1024 * 1024; // above MAX_SONG a file is passed on to Yemot as it arrives, never held in memory
export const MAX_SONG = 45 * 1024 * 1024; // the file and its copy for the upload stay within the 128MB of memory
const UA = { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36', 'Accept-Language': 'he-IL,he;q=0.9,en;q=0.8' };

export const siteOf = (url) => { try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return ''; } };

// ------------------------------------------------------------------ Google Drive
/** A Drive link: { kind: 'file' | 'folder', id } or null. */
export function driveLink(url) {
  const u = String(url || '');
  if (!/(^|\.)google\.com\//.test(u.replace(/^https?:\/\//, '').split('?')[0] + '/') && !/drive\.google|docs\.google|drive\.usercontent/.test(u)) return null;
  let m = /\/folders\/([\w-]{10,})/.exec(u) || /[?&]id=([\w-]{10,})/.exec(u.includes('folderview') ? u : '');
  if (m) return { kind: 'folder', id: m[1] };
  m = /\/file\/d\/([\w-]{10,})/.exec(u) || /[?&]id=([\w-]{10,})/.exec(u);
  return m ? { kind: 'file', id: m[1] } : null;
}
export const driveFileUrl = (id) => `https://drive.google.com/file/d/${id}/view`;
const driveDownload = (id) => `https://drive.usercontent.google.com/download?id=${encodeURIComponent(id)}&export=download&confirm=t`;

/** The files of a public Drive folder (and its sub-folders, two levels): [{ id, name, folder }]. */
/** One Drive folder's page: its files and sub-folders. */
async function driveFolderPage(id, fetchImpl) {
  let res;
  for (let t = 0; ; t++) {
    res = await fetchImpl(`https://drive.google.com/embeddedfolderview?id=${encodeURIComponent(id)}`, { headers: UA, signal: AbortSignal.timeout(20000) }).catch((e) => ({ ok: false, status: 0, err: e }));
    if (res.ok || t >= 2 || ![0, 429, 500, 502, 503].includes(res.status)) break;
    await new Promise((r) => setTimeout(r, 1500 * (t + 1)));
  }
  if (!res.ok) throw new Error(res.status === 404 ? 'התיקייה בדרייב לא נמצאה, או שהיא לא משותפת לכל מי שיש לו את הקישור' : res.status ? `דרייב החזיר ${res.status}` : `אין חיבור לדרייב (${res.err?.message || 'timeout'})`);
  const html = await res.text();
  if (/accounts\.google\.com|ServiceLogin/.test(html) && !/flip-entry/.test(html)) throw new Error('התיקייה בדרייב פרטית: צריך לשתף אותה ל"כל מי שיש לו את הקישור"');
  const files = [], folders = [];
  for (const m of html.matchAll(/<div class="flip-entry" id="entry-([\w-]+)"[\s\S]*?<a href="([^"]+)"[\s\S]*?<div class="flip-entry-title">([^<]*)<\/div>/g)) {
    const [, fid, href, raw] = m;
    const name = raw.replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/&quot;/g, '"').trim();
    (/\/folders\//.test(href) ? folders : files).push({ id: fid, name });
  }
  return { files, folders };
}

/**
 * All the files of a shared Drive folder and its sub-folders (deep, several at a time): [{ id, name, folder }].
 * With `report`, also how many folders were read and which could not be.
 */
export async function driveFolder(id, fetchImpl = fetch, { maxDepth = 10, limit = 20000, together = 10, report = false } = {}) {
  const out = [], failed = [];
  let queue = [{ id, path: '', depth: 0 }], read = 0;
  const first_ = await driveFolderPage(id, fetchImpl); // the top folder: its error is the answer
  read++;
  out.push(...first_.files.map((f) => ({ ...f, folder: '' })));
  queue = first_.folders.map((f) => ({ id: f.id, path: `${f.name}/`, depth: 1 }));
  while (queue.length && out.length < limit) {
    const batch = queue.splice(0, together);
    const pages = await Promise.all(batch.map((b) => driveFolderPage(b.id, fetchImpl).then((p) => ({ b, p }), (e) => ({ b, e }))));
    for (const { b, p, e } of pages) {
      if (e) { failed.push(`${b.path} (${String(e.message || e).slice(0, 60)})`); continue; }
      read++;
      out.push(...p.files.map((f) => ({ ...f, folder: b.path })));
      if (b.depth < maxDepth) queue.push(...p.folders.map((f) => ({ id: f.id, path: `${b.path}${f.name}/`, depth: b.depth + 1 })));
    }
  }
  const files = out.slice(0, limit);
  return report ? { files, folders: read, failed, cut: out.length >= limit || queue.length > 0 } : files;
}

// ------------------------------------------------------------------ pages and files
async function fetchCapped(url, fetchImpl, max = MAX_SONG, { stream = false } = {}) {
  const res = await fetchImpl(url, { headers: UA, redirect: 'follow', signal: AbortSignal.timeout(stream ? 600000 : 60000) });
  if (!res.ok) { const e = new Error(`האתר החזיר ${res.status}${res.status === 403 ? ' (חוסם גישה אוטומטית)' : ''}`); e.status = res.status; throw e; }
  const len = +(res.headers.get('content-length') || 0);
  const vid = /^video\//i.test(res.headers.get('content-type') || '') || VIDEO_EXT.test(url);
  const cd0 = res.headers.get('content-disposition') || '';
  const fname0 = /filename\*=UTF-8''([^;]+)/i.exec(cd0)?.[1] || /filename="?([^";]+)"?/i.exec(cd0)?.[1] || '';
  // a big file of a known size: passed through to the upload as it arrives
  if (stream && res.body && len > MAX_SONG && len <= MAX_BIG && !res.headers.get('content-encoding') && !/html|text/.test(res.headers.get('content-type') || '')) {
    return { stream: res.body, length: len, type: String(res.headers.get('content-type') || '').toLowerCase(), url: res.url || url, fname: fname0 ? decodeURIComponent(fname0) : '', video: vid };
  }
  if (len > max) throw new Error(`הקובץ גדול מדי (${Math.round(len / 1048576)}MB, עד ${(stream ? MAX_BIG : max) / 1048576}MB)`);
  const bytes = new Uint8Array(await res.arrayBuffer());
  if (bytes.length > max) throw new Error(`הקובץ גדול מדי (עד ${max / 1048576}MB)`);
  const cd = res.headers.get('content-disposition') || '';
  const fname = /filename\*=UTF-8''([^;]+)/i.exec(cd)?.[1] || /filename="?([^";]+)"?/i.exec(cd)?.[1] || '';
  return { bytes, type: String(res.headers.get('content-type') || '').toLowerCase(), url: res.url || url, fname: fname ? decodeURIComponent(fname) : '' };
}
/** A song played as a stream (HLS): a playlist, or one of its small pieces. */
export const HLS = /\.m3u8(\?|#|$)/i;
export const isPiece = (u) => /\/(?:media_|chunk|seg|segment|fragment)[^/]*?[_-]\d+\.(aac|ts|m4s|mp3)(\?|#|$)/i.test(u) || /[_-]\d{2,}\.(ts|m4s)(\?|#|$)/i.test(u);
/** The playlist of the pieces of a stream (Wowza: media_w123_45.aac -> chunklist_w123.m3u8), or null. */
export function playlistOf(piece) {
  const m = /^(.*\/)media_(w-?\d+)_\d+\.\w+(\?.*)?$/i.exec(piece);
  return m ? `${m[1]}chunklist_${m[2]}.m3u8${m[3] || ''}` : null;
}

/** A whole stream (HLS) as one file: the playlist's pieces one after the other (AAC and MPEG-TS pieces join as they are). */
export async function fetchStream(url, fetchImpl = fetch) {
  const text = async (u) => { const r = await fetchImpl(u, { headers: UA, redirect: 'follow', signal: AbortSignal.timeout(30000) }); if (!r.ok) { const e = new Error(`האתר החזיר ${r.status}`); e.status = r.status; throw e; } return { t: await r.text(), u: r.url || u }; };
  let { t, u } = await text(url);
  if (!/#EXTM3U/.test(t)) throw new Error('הכתובת אינה רשימת השמעה של זרם');
  if (/#EXT-X-STREAM-INF/.test(t)) { // a master playlist: the first quality
    const v = t.split(/\r?\n/).find((l) => l.trim() && !l.startsWith('#'));
    if (!v) throw new Error('ברשימת ההשמעה אין זרם');
    ({ t, u } = await text(new URL(v.trim(), u).href));
  }
  if (/#EXT-X-KEY:(?![^\n]*METHOD=NONE)/.test(t)) throw new Error('השיר מוצפן באתר (זרם מוגן), ואי אפשר להוריד אותו');
  if (!/#EXT-X-ENDLIST/.test(t)) throw new Error('זה שידור חי, לא שיר שלם');
  const pieces = t.split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith('#')).map((l) => new URL(l, u).href);
  if (!pieces.length) throw new Error('ברשימת ההשמעה אין קטעים');
  if (pieces.length > 1500) throw new Error('השיר ארוך מדי');
  const parts = []; let size = 0;
  for (const p of pieces) {
    const r = await fetchImpl(p, { headers: UA, redirect: 'follow', signal: AbortSignal.timeout(30000) });
    if (!r.ok) throw new Error(`קטע מהשיר לא ירד (${r.status})`);
    const b = new Uint8Array(await r.arrayBuffer());
    size += b.length;
    if (size > (/\.(ts|m4s|mp4)(\?|$)/i.test(pieces[0]) ? MAX_VIDEO : MAX_SONG)) throw new Error(`השיר גדול מדי (עד ${(/\.(ts|m4s|mp4)(\?|$)/i.test(pieces[0]) ? MAX_VIDEO : MAX_SONG) / 1048576}MB)`);
    parts.push(b);
  }
  const bytes = new Uint8Array(size); let at = 0;
  for (const b of parts) { bytes.set(b, at); at += b.length; }
  const ts = /\.(ts|m4s|mp4)(\?|$)/i.test(pieces[0]);
  return { bytes, type: ts ? 'video/mp2t' : 'audio/aac', url, fname: ts ? 'song.ts' : 'song.aac', pieces: pieces.length };
}

/** Video (clips, films) is never downloaded: by address, by type, or by what the file really is. */
export const VIDEO_EXT = /\.(mp4|m4v|mkv|webm|avi|mov|wmv|flv|3gp|mpg|mpeg|ts|m2ts|vob)(\?|#|$)/i;
export const VIDEO_SITE = /(^|\.)(youtube\.com|youtu\.be|vimeo\.com|dailymotion\.com|tiktok\.com|facebook\.com|instagram\.com|rumble\.com)$/i;
export function isVideo(r) {
  const b = r.bytes || new Uint8Array();
  const tag = (o, n) => String.fromCharCode(...b.slice(o, o + n));
  if (/^video\//i.test(r.type || '')) return true;
  if (tag(4, 4) === 'ftyp' && !/^M4[ABP] /.test(tag(8, 4))) return true; // MP4/MOV (an M4A song is ftyp M4A)
  if (b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) return true; // Matroska / WebM
  if (tag(0, 4) === 'RIFF' && tag(8, 4) === 'AVI ') return true;
  if (tag(0, 3) === 'FLV') return true;
  if (b[0] === 0x47 && b[188] === 0x47) return true; // MPEG-TS
  if (b[0] === 0x00 && b[1] === 0x00 && b[2] === 0x01 && (b[3] === 0xba || b[3] === 0xb3)) return true; // MPEG program
  return false;
}
export const isAudio = (r) => !isVideo(r) && (/^audio\/|application\/octet-stream|binary/.test(r.type) || (AUDIO_EXT.test(r.url) && !/html/.test(r.type)));
/** Something to save as a song: audio, or a small video (Yemot keeps only its sound). */
export const isSong = (r) => isAudio(r) || (isVideo(r) && (r.bytes?.length || 0) <= MAX_VIDEO);
const blocked = (e) => [401, 403, 429, 503].includes(e?.status) || /challenge|cloudflare|captcha/i.test(String(e?.message || ''));

/** The audio files a page links to or embeds, the likely ones first. */
/** A sound of the site itself (a click, a beep, Google's own sounds), never a song. */
export const siteSound = (u) => {
  try {
    const x = new URL(u);
    return /(^|\.)(gstatic\.com|ytimg\.com)$/i.test(x.hostname) || /(^|\/)(failure|success|open|no_input|click|beep|ding|notification|error|alert|ping|tick)\.(mp3|ogg|wav|m4a)$/i.test(x.pathname);
  } catch { return false; }
};
/** YouTube gives no audio file to plain requests (its streams are locked): such a song is looked for elsewhere. */
export const isYouTube = (u) => { try { return /(^|\.)(youtube\.com|youtu\.be|youtube-nocookie\.com)$/i.test(new URL(u).hostname); } catch { return false; } };
export function audioLinks(html, base) {
  const found = new Set();
  const add = (u) => { try { const x = new URL(u.replace(/&amp;/g, '&'), base).href; if (/^https?:/.test(x) && !siteSound(x)) found.add(x); } catch { /* not a link */ } };
  for (const m of html.matchAll(/<(?:audio|source)\b[^>]*\bsrc\s*=\s*["']([^"']+)["']/gi)) add(m[1]);
  for (const m of html.matchAll(/\b(?:href|src|data-src|data-url|data-file|data-audio|content)\s*=\s*["']([^"']+)["']/gi)) if (AUDIO_EXT.test(m[1])) add(m[1]);
  for (const m of html.matchAll(/https?:\\?\/\\?\/[^"'\s<>]+?\.(?:mp3|m4a|ogg|wav)\b[^"'\s<>]*/gi)) add(m[0].replace(/\\\//g, '/'));
  for (const m of html.matchAll(/https?:\\?\/\\?\/[^"'\s<>]+?\.m3u8\b[^"'\s<>]*/gi)) add(m[0].replace(/\\\//g, '/'));
  for (const m of html.matchAll(/\b(?:href|src|data-src|data-url|data-file|data-video|content)\s*=\s*["']([^"']+)["']/gi)) if (VIDEO_EXT.test(m[1]) && !/\.ts(\?|$)/i.test(m[1])) add(m[1]);
  for (const m of html.matchAll(/https?:\/\/drive\.google\.com\/(?:file\/d\/|open\?id=|uc\?[^"'\s<>]*id=)[\w-]{10,}/gi)) add(m[0]);
  const rank = (u) => (/\.mp3/i.test(u) ? 0 : VIDEO_EXT.test(u) ? 2 : 1); // audio first, video last
  return [...found].sort((a, b) => rank(a) - rank(b)).slice(0, 25);
}

/** The links of a page that may lead to a song (an album or song page), for going one step deeper. */
export function pageLinks(html, base) {
  const out = [], seen = new Set();
  for (const m of html.matchAll(/<a\b[^>]*\bhref\s*=\s*["']([^"'#]+)["'][^>]*>([\s\S]{0,300}?)<\/a>/gi)) {
    const text = m[2].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    let url;
    try { url = new URL(m[1].replace(/&amp;/g, '&'), base).href; } catch { continue; }
    if (!/^https?:/.test(url) || text.length < 3 || seen.has(url) || url === base) continue;
    seen.add(url);
    out.push({ text: text.slice(0, 90), url });
  }
  return out;
}

// ------------------------------------------------------------------ the real browser (blocked sites)
async function withBrowser(env, fn) {
  if (!env.BROWSER) throw new Error('האתר חוסם גישה אוטומטית, ואין דפדפן מחובר');
  const m = await import('@cloudflare/puppeteer');
  const puppeteer = m.default || m;
  const browser = await puppeteer.launch(env.BROWSER);
  try {
    const page = await browser.newPage();
    await page.setUserAgent(UA['User-Agent']);
    return await fn(page);
  } finally { await browser.close().catch(() => {}); }
}

/** A page as a browser sees it: its HTML after the scripts ran, and the audio it loaded on the way. */
export async function browsePage(env, url) {
  return withBrowser(env, async (page) => {
    const heard = new Set();
    page.on('response', (r) => { const t = String(r.headers()['content-type'] || ''); if (/^audio\/|mpegurl/i.test(t) || AUDIO_EXT.test(r.url()) || HLS.test(r.url())) heard.add(r.url()); });
    await page.goto(url, { waitUntil: 'networkidle2', timeout: 30000 }).catch(() => {});
    // a play button may load the file only when pressed
    await page.evaluate(() => { const b = document.querySelector('audio, .play, [class*="play"], button[aria-label*="Play"], button[title*="נגן"]'); if (b && b.tagName !== 'AUDIO') b.click(); }).catch(() => {});
    await new Promise((r) => setTimeout(r, 2500));
    const html = await page.content();
    return { html, url: page.url(), heard: [...heard] };
  });
}

/** A file downloaded through the browser (when the site refuses plain requests). */
async function browserFile(env, url) {
  return withBrowser(env, async (page) => {
    const res = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
    if (!res || !res.ok()) throw new Error(`האתר החזיר ${res?.status?.() || 'שגיאה'} גם בדפדפן`);
    const bytes = new Uint8Array(await res.buffer());
    if (bytes.length > MAX_SONG) throw new Error(`הקובץ גדול מדי (עד ${MAX_SONG / 1048576}MB)`);
    return { bytes, type: String(res.headers()['content-type'] || '').toLowerCase(), url: res.url(), fname: '' };
  });
}

/**
 * Where the song of a link is: { from } (a file to download), { choose } (several files on the page), or
 * { links } (no file on the page: its links, to go one step deeper). A file fetched on the way is kept (got).
 */
export async function locateSong(env, url, { pick = 0, find = '', browser = true, fetchImpl = fetch } = {}) {
  if (!/^https?:\/\//i.test(String(url || ''))) throw new Error('צריך כתובת מלאה (https://...)');
  if (isYouTube(url)) throw new Error('מיוטיוב אי אפשר להוריד (הוא לא נותן קובץ שמע). חפש את אותו שיר באתרים אחרים (find_song search) והורד משם, ואל תנסה שוב ביוטיוב');
  const d = driveLink(url);
  if (d?.kind === 'file') return { from: driveFileUrl(d.id), drive: d.id };
  if (d?.kind === 'folder') {
    // a folder we already read: its index, at once (a big folder takes minutes to read again)
    const src = env.DB ? await first(env, `SELECT id, files, state FROM ai_song_sources WHERE url LIKE ? ORDER BY files DESC LIMIT 1`, `%${d.id}%`).catch(() => null) : null;
    if (src?.files) {
      const words = norm(find).split(' ').filter((w) => w.length > 1);
      const rows = await all(env, `SELECT name, folder, url FROM ai_song_files WHERE source_id = ? ORDER BY folder, name LIMIT 6000`, src.id);
      const hits = words.length ? rows.map((r) => ({ r, n: words.filter((w) => norm(`${r.folder} ${r.name}`).includes(w)).length })).filter((x) => x.n).sort((a, b) => b.n - a.n).map((x) => x.r) : rows;
      if (!hits.length) return { links: [], page: url, note: `בתיקייה (${src.files} שירים) לא נמצא שיר שמתאים ל"${find}". אפשר לחפש בשם אחר (find_song search)` };
      return choose(hits.map((f) => ({ url: f.url, name: `${f.folder}${f.name}` })), pick, url, 'בתיקייה');
    }
    if (!browser) return { needs_index: true, indexing: src?.state === 'indexing', source: src?.id || null, page: url };
    const files = (await driveFolder(d.id, fetchImpl)).filter((f) => AUDIO_EXT.test(f.name));
    return choose(files.map((f) => ({ url: driveFileUrl(f.id), name: `${f.folder}${f.name}` })), pick, url, 'בתיקייה');
  }
  if (AUDIO_EXT.test(url) || VIDEO_EXT.test(String(url).split('#')[0])) return { from: String(url), ...(VIDEO_EXT.test(String(url).split('#')[0]) ? { video: true } : {}) };
  let page, via = 'fetch';
  try {
    const r = await fetchCapped(String(url), fetchImpl);
    if (isSong(r)) return { from: r.url, got: r };
    if (!/html|text/.test(r.type)) throw new Error(`בכתובת הזו אין קובץ שמע (${r.type || 'סוג לא ידוע'})`);
    page = { html: new TextDecoder().decode(r.bytes), url: r.url, heard: [] };
    if (/cf-challenge|challenge-platform|Just a moment|captcha/i.test(page.html)) throw Object.assign(new Error('challenge'), { status: 403 });
  } catch (e) {
    if (!blocked(e)) throw e;
    page = null;
  }
  let links = page ? audioLinks(page.html, page.url) : [];
  if (!links.length && env.BROWSER && !browser) return { needs_browser: true, page: url }; // the caller runs it in the background
  if (!links.length && env.BROWSER) {
    // blocked, or the player is built by scripts: the real browser
    try { page = await browsePage(env, String(url)); via = 'browser'; links = [...new Set([...page.heard, ...audioLinks(page.html, page.url)])]; }
    catch (e) { if (!page) throw new Error(`האתר חוסם גישה, וגם הדפדפן לא הצליח: ${String(e?.message || e).slice(0, 120)}`); }
  }
  if (!page) throw new Error('האתר חוסם גישה אוטומטית');
  if (!links.length) {
    const words = String(find || '').split(/\s+/).filter((w) => w.length > 1);
    const all_ = pageLinks(page.html, page.url);
    const hits = words.length ? all_.filter((l) => words.some((w) => l.text.includes(w))) : [];
    return { links: (hits.length ? hits : all_).slice(0, 25), page: page.url, via, note: 'בדף הזה אין קובץ שמע. אלה הקישורים שבו: בחר דף של שיר או אלבום שמתאים לבקשה, והפעל download עם הכתובת שלו' };
  }
  const lists = links.filter((l) => HLS.test(l));
  const pieces = links.filter(isPiece);
  if (lists.length || pieces.length) {
    const list = lists[0] || pieces.map(playlistOf).find(Boolean);
    if (!list) throw new Error('האתר משמיע את השיר כזרם בחלקים קטנים, ולא נמצאה רשימת ההשמעה שלו, ולכן אי אפשר להוריד אותו כקובץ');
    const rest = links.filter((l) => !HLS.test(l) && !isPiece(l));
    if (!rest.length) return { from: list, stream: true, via, note: 'השיר מושמע באתר כזרם: הוא יורד בחלקים ומחובר לקובץ אחד' };
    links = [list, ...rest];
  }
  const r = choose(links.map((l) => ({ url: l, name: decodeURIComponent(l.split('/').pop().split('?')[0]).slice(0, 80) })), pick, page.url, 'בדף');
  return { ...r, via };
}

function choose(files, pick, page, where) {
  if (!files.length) throw new Error(`${where} אין קבצי שמע`);
  if (files.length > 1 && !pick) return { choose: true, page, files: files.slice(0, 40).map((f, i) => ({ pick: i + 1, file: f.name })), note: `${where} יש כמה קבצים. אמור את השמות (או את המתאימים לבקשה) ושאל איזה להוריד, ואז הפעל שוב עם אותה כתובת ועם pick` };
  const f = files[Math.max(0, Math.min(files.length - 1, (Number(pick) || 1) - 1))];
  return { from: f.url, name: String(f.name).split('/').pop().replace(/\.\w{2,4}$/, ''), ...(VIDEO_EXT.test(f.url) ? { video: true, note: 'זה סרטון: נשמר ממנו רק השמע. אם יש את השיר כקובץ שמע, עדיף אותו' } : {}) };
}

/** The song's bytes: a plain request, Drive's download address, or the browser when the site refuses. */
export async function fetchSong(env, from, fetchImpl = fetch) {
  const d = driveLink(from);
  if (d?.kind === 'file') {
    const r = await fetchCapped(driveDownload(d.id), fetchImpl, MAX_SONG, { stream: true });
    if (/html/.test(r.type)) throw new Error('דרייב לא נתן להוריד את הקובץ (אולי הוא פרטי, או שעברה מכסת ההורדות שלו היום)');
    return { ...r, url: r.fname ? `${from}#${r.fname}` : from };
  }
  if (HLS.test(from)) return fetchStream(from, fetchImpl);
  try { return await fetchCapped(from, fetchImpl, MAX_SONG, { stream: true }); }
  catch (e) { if (blocked(e) && env.BROWSER) return browserFile(env, from); throw e; }
}

// ------------------------------------------------------------------ sources, index, log
/** A folder is read in the background (a big one takes minutes); a single file at once. */
export async function indexLater(env, id, fetchImpl = fetch, waitCtx = null) {
  const s = await first(env, `SELECT url FROM ai_song_sources WHERE id = ?`, Number(id));
  if (driveLink(s?.url)?.kind !== 'folder') return { indexed: await indexSource(env, id, fetchImpl).catch((e) => ({ error: String(e?.message || e) })) };
  // check the top folder now: a private or wrong link is said at once
  try { await driveFolderPage(driveLink(s.url).id, fetchImpl); }
  catch (e) { await run(env, `UPDATE ai_song_sources SET last_error = ?, state = 'error' WHERE id = ?`, String(e?.message || e).slice(0, 300), Number(id)); return { indexed: { error: String(e?.message || e) } }; }
  await run(env, `UPDATE ai_song_sources SET state = 'indexing', state_at = ?, last_error = NULL WHERE id = ?`, nowSec(), Number(id));
  const { startBackground } = await import('./jobs.js');
  await startBackground(env, waitCtx || { fetchImpl }, { kind: 'index', phone: '', what: `קריאת תיקיית דרייב (מקור ${id})`, payload: { source: Number(id) } });
  return { indexing: true };
}

export async function addSource(env, { url, name = '', note = '', tips = '', by = '' }, fetchImpl = fetch, waitCtx = null) {
  const u = String(url || '').trim();
  if (!/^https?:\/\//i.test(u)) throw new Error('צריך כתובת מלאה (https://...)');
  const d = driveLink(u);
  const kind = d ? `drive_${d.kind}` : 'site';
  const old = await first(env, `SELECT id, files, state, state_at FROM ai_song_sources WHERE url = ? OR (? <> '' AND url LIKE ?)`, u, d?.id || '', `%${d?.id || '#'}%`);
  if (old && d && !old.files && old.state !== 'indexing') return { id: old.id, kind, again: true, ...(await indexLater(env, old.id, fetchImpl, waitCtx)) };
  if (old) throw new Error(old.state === 'indexing' ? 'המקור כבר קיים, והתיקייה נקראת עכשיו' : `המקור כבר קיים (${old.id})`);
  const id = (await run(env, `INSERT INTO ai_song_sources (url, kind, name, note, tips, added_by, at) VALUES (?, ?, ?, ?, ?, ?, ?)`,
    u, kind, String(name || '').slice(0, 120) || (d ? 'דרייב' : siteOf(u)), String(note || '').slice(0, 500), String(tips || '').slice(0, 500), String(by || ''), nowSec())).meta.last_row_id;
  return { id, kind, ...(d ? await indexLater(env, id, fetchImpl, waitCtx) : {}) };
}

/** Reads a Drive source again: its files go to the index. */
const MAX_INDEX = 150000; // songs kept for one source
/**
 * Reads a Drive source into the index, in parts that each fit in one background job: the folders still to read
 * are kept with the source, and the next part goes on from there. The old index stays searchable until the new
 * one is complete. Returns { files, folders, more } (more: another part is needed).
 */
export async function indexSource(env, id, fetchImpl = fetch, { budgetMs = 8 * 60 * 1000, together = 10 } = {}) {
  const s = await first(env, `SELECT * FROM ai_song_sources WHERE id = ?`, Number(id));
  if (!s) throw new Error('המקור לא נמצא');
  const d = driveLink(s.url);
  if (!d) return { files: 0 };
  const t0 = Date.now();
  if (d.kind !== 'folder') {
    await run(env, `DELETE FROM ai_song_files WHERE source_id = ?`, s.id);
    const name = s.name || 'קובץ מדרייב';
    await run(env, `INSERT INTO ai_song_files (source_id, name, folder, url, at, gen, skel) VALUES (?, ?, '', ?, ?, 0, ?)`, s.id, name, driveFileUrl(d.id), nowSec(), skel(name));
    await run(env, `UPDATE ai_song_sources SET indexed_at = ?, files = 1, folders = 0, last_error = NULL, state = 'ready', crawl = NULL WHERE id = ?`, nowSec(), s.id);
    return { files: 1, folders: 0 };
  }
  let c = null;
  try { c = s.crawl ? JSON.parse(s.crawl) : null; } catch { c = null; }
  if (!c) {
    // a new reading: the top folder is checked now, so a wrong or private link is said at once
    const top = await driveFolderPage(d.id, fetchImpl).catch(async (e) => {
      await run(env, `UPDATE ai_song_sources SET last_error = ?, last_at = ?, state = 'error' WHERE id = ?`, String(e?.message || e).slice(0, 300), nowSec(), s.id);
      throw e;
    });
    c = { gen: (s.gen || 0) + 1, queue: top.folders.map((f) => ({ id: f.id, path: `${f.name}/`, depth: 1 })), folders: 1, failed: [], files: 0 };
    c.files += await saveFiles(env, s.id, c.gen, top.files, '');
  }
  await run(env, `UPDATE ai_song_sources SET state = 'indexing', state_at = ? WHERE id = ?`, nowSec(), s.id);
  while (c.queue.length && c.files < MAX_INDEX && Date.now() - t0 < budgetMs) {
    const batch = c.queue.splice(0, together);
    const pages = await Promise.all(batch.map((b) => driveFolderPage(b.id, fetchImpl).then((p) => ({ b, p }), (e) => ({ b, e }))));
    for (const { b, p, e } of pages) {
      if (e) { if (c.failed.length < 50) c.failed.push(`${b.path} (${String(e.message || e).slice(0, 60)})`); continue; }
      c.folders++;
      c.files += await saveFiles(env, s.id, c.gen, p.files, b.path);
      if (b.depth < 12) c.queue.push(...p.folders.map((f) => ({ id: f.id, path: `${b.path}${f.name}/`, depth: b.depth + 1 })));
    }
  }
  if (c.queue.length && c.files < MAX_INDEX) {
    await run(env, `UPDATE ai_song_sources SET crawl = ?, state = 'indexing', state_at = ?, last_error = ? WHERE id = ?`, JSON.stringify(c), nowSec(), `נקראו עד עכשיו ${c.files} שירים מ-${c.folders} תיקיות, ממשיך…`, s.id);
    return { files: c.files, folders: c.folders, more: true, left: c.queue.length };
  }
  // complete: the new index replaces the old one
  await run(env, `DELETE FROM ai_song_files WHERE source_id = ? AND COALESCE(gen, 0) <> ?`, s.id, c.gen);
  if (!c.files) {
    await run(env, `UPDATE ai_song_sources SET state = 'error', crawl = NULL, gen = ?, files = 0, last_error = 'אין בתיקייה קבצי שמע' WHERE id = ?`, c.gen, s.id);
    throw new Error('אין בתיקייה קבצי שמע');
  }
  const warn = c.failed.length ? `${c.failed.length} תיקיות לא נקראו: ${c.failed.slice(0, 5).join(', ')}` : c.queue.length ? 'התיקייה גדולה מאוד: נקראו רק חלק מהקבצים' : null;
  await run(env, `UPDATE ai_song_sources SET indexed_at = ?, files = ?, folders = ?, last_error = ?, state = 'ready', crawl = NULL, gen = ? WHERE id = ?`, nowSec(), c.files, c.folders, warn, c.gen, s.id);
  return { files: c.files, folders: c.folders, ...(warn ? { warning: warn } : {}) };
}

/** The audio files of one folder into the index (14 rows a statement: D1 takes up to 100 values). */
async function saveFiles(env, sourceId, gen, files, folder) {
  const audio = files.filter((f) => AUDIO_EXT.test(f.name));
  for (let i = 0; i < audio.length; i += 14) {
    const part = audio.slice(i, i + 14);
    await run(env, `INSERT INTO ai_song_files (source_id, name, folder, url, at, gen, skel) VALUES ${part.map(() => '(?, ?, ?, ?, ?, ?, ?)').join(', ')}`,
      ...part.flatMap((f) => [sourceId, f.name.slice(0, 200), folder.slice(0, 300), driveFileUrl(f.id), nowSec(), gen, skel(`${folder} ${f.name}`).slice(0, 400)]));
  }
  return audio.length;
}

/**
 * The letters a name is written with, for spellings that differ (שוורץ / שווארץ, אפריון / אפיריון): the
 * vowel letters (א ו י ע ה) inside words are dropped, and final letters become regular ones.
 */
const FINAL = { 'ך': 'כ', 'ם': 'מ', 'ן': 'נ', 'ף': 'פ', 'ץ': 'צ' };
export function skel(text) {
  return norm(String(text || '').replace(/\.(mp3|wav|m4a|ogg|oga|aac|flac|opus|wma)\b/gi, '').replace(/[/|&+]/g, ' ')).split(' ').map((w) => {
    const x = w.replace(/[ךםןףץ]/g, (ch) => FINAL[ch]);
    return /[א-ת]/.test(x) ? x[0] + x.slice(1).replace(/[אויעה]/g, '') : x;
  }).filter(Boolean).join(' ');
}

const norm = (s) => String(s || '').toLowerCase().replace(/["'׳״`´\-_.,()]/g, ' ').replace(/\s+/g, ' ').trim();
/** Songs in the sources whose name has the words asked (most words first). */
export async function findInSources(env, query, limit = 12, { source = null } = {}) {
  const words = [...new Set(norm(query).split(' ').filter((w) => w.length > 1))].slice(0, 6);
  if (!words.length) return [];
  const hay = `(f.folder || ' ' || f.name)`;
  const one = `(${hay} LIKE ? OR COALESCE(f.skel, '') LIKE ?)`;
  const score = words.map(() => `(CASE WHEN ${one} THEN 1 ELSE 0 END)`).join(' + ');
  const pairs = words.flatMap((w) => [`%${w}%`, `%${skel(w) || w}%`]);
  const rows = await all(env, `SELECT f.name, f.folder, f.url, s.name AS source, (${score}) AS score FROM ai_song_files f JOIN ai_song_sources s ON s.id = f.source_id
    WHERE (${words.map(() => one).join(' OR ')}) ${source ? 'AND s.id = ?' : ''} ORDER BY score DESC, f.folder, f.name LIMIT 400`,
  ...pairs, ...pairs, ...(source ? [source] : []));
  if (!rows.length) return [];
  const best = rows[0].score;
  const top = rows.filter((r) => r.score === best);
  // many hits in one folder with the words in its name: an album
  const byFolder = new Map();
  for (const r of top) byFolder.set(r.folder, (byFolder.get(r.folder) || 0) + 1);
  const inName = (f, w) => norm(f).includes(w) || skel(f).includes(skel(w));
  const albums = [...byFolder].filter(([f, n]) => n > 2 && words.filter((w) => inName(f, w)).length >= Math.min(2, words.length)).map(([f]) => f);
  if (albums.length) {
    return albums.slice(0, 3).map((folder) => {
      const songs = top.filter((r) => r.folder === folder).sort((a, b) => a.name.localeCompare(b.name, 'he', { numeric: true }));
      return { album: folder.replace(/\/$/, ''), source: songs[0].source, songs: songs.slice(0, 30).map((r, n) => ({ n: n + 1, name: r.name, url: r.url })) };
    });
  }
  return [...top, ...rows.filter((r) => r.score < best)].slice(0, limit).map(({ score, ...r }) => r);
}

/** What a folder holds, by its sub-folders (albums), newest names last as in Drive; for "what is there?". */
export async function browseSource(env, sourceId, path = '') {
  const p = String(path || '').replace(/^\/+/, '');
  const rows = await all(env, `SELECT folder, COUNT(*) AS n FROM ai_song_files WHERE source_id = ? AND folder LIKE ? GROUP BY folder ORDER BY folder LIMIT 3000`, sourceId, `${p}%`);
  const next = new Map();
  for (const r of rows) {
    const rest = r.folder.slice(p.length).split('/').filter(Boolean);
    const key = rest[0] || '';
    next.set(key, (next.get(key) || 0) + r.n);
  }
  const loose = next.get('') || 0;
  next.delete('');
  return { path: p || '/', folders: [...next].map(([name, songs]) => ({ name, songs })).slice(0, 80), songs_here: loose };
}

/** Writes down a search or a download, and counts it to the source of that site. */
export async function logSong(env, { phone = '', action, query = '', url = '', ok, detail = '', ms = 0 }) {
  const site = siteOf(url);
  await run(env, `INSERT INTO ai_song_log (phone, action, query, url, site, ok, detail, ms, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    String(phone), action, String(query).slice(0, 300), String(url).slice(0, 600), site, ok ? 1 : 0, String(detail).slice(0, 400), ms, nowSec()).catch(() => {});
  if (site && action === 'download') {
    const d = driveLink(url);
    // a Drive file counts to its own source, or to the folder it was indexed from
    const where = d ? `(url LIKE ? OR id IN (SELECT source_id FROM ai_song_files WHERE url = ?))` : `kind = 'site' AND url LIKE ?`;
    await run(env, `UPDATE ai_song_sources SET ${ok ? 'ok = ok + 1' : 'fail = fail + 1, last_error = ?'}, last_at = ? WHERE ${where}`,
      ...(ok ? [] : [String(detail).slice(0, 300)]), nowSec(), ...(d ? [`%${d.id}%`, driveFileUrl(d.id)] : [`%${site}%`])).catch(() => {});
  }
}

/** What was learned per site (from the log): for the AI and the tab. */
export async function siteExperience(env, days = 60) {
  return all(env, `SELECT site, SUM(ok) AS ok, COUNT(*) - SUM(ok) AS fail, MAX(at) AS at,
      (SELECT detail FROM ai_song_log l2 WHERE l2.site = l.site AND l2.ok = 0 AND l2.action = 'download' ORDER BY id DESC LIMIT 1) AS last_error
    FROM ai_song_log l WHERE action = 'download' AND site != '' AND at > ? GROUP BY site ORDER BY SUM(ok) DESC, COUNT(*) DESC LIMIT 30`, nowSec() - days * 86400);
}

/** The sources and the experience, short, for a search. */
export async function songHints(env) {
  const [sources, exp] = await Promise.all([all(env, `SELECT name, url, kind, note, tips, files FROM ai_song_sources ORDER BY ok DESC, id LIMIT 30`), siteExperience(env)]);
  return {
    sources: sources.map((s) => ({ name: s.name, url: s.url, ...(s.kind === 'drive_folder' ? { songs_indexed: s.files } : {}), ...(s.note ? { note: s.note } : {}), ...(s.tips ? { tips: s.tips } : {}) })),
    experience: exp.map((e) => `${e.site}: ${e.ok} הצליחו, ${e.fail} נכשלו${e.fail && e.last_error ? ` (אחרון: ${String(e.last_error).slice(0, 80)})` : ''}`),
  };
}
