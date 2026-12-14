// The chat page (<prefix>/chat): a plain conversation with Gemini, apart from the phone line.
// Same login as the admin page (the token is kept under the same key, so one login serves both).
// String.raw: the page must not contain backticks or "${".
export const CHAT_PAGE = String.raw`<!doctype html>
<html lang="he" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, interactive-widget=resizes-content">
<meta name="robots" content="noindex">
<meta name="color-scheme" content="light dark">
<title>צ׳אט AI</title>
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='9' fill='%235b4bd6'/%3E%3Cpath d='M16 6l2.4 7 7 2.4-7 2.4L16 25l-2.4-7.2-7-2.4 7-2.4z' fill='%23fff'/%3E%3C/svg%3E">
<style>
:root{
  --bg:#f6f6fb;--side:#eeeef6;--panel:#fff;--ink:#181a2a;--ink-2:#3d4160;--muted:#70758f;--line:#e2e3ee;
  --accent:#5b4bd6;--accent-soft:#ecebfd;--accent-ink:#fff;--danger:#c4343d;--danger-soft:#fdecee;--code:#f1f2f8;
  --user:#ecebfd;--shadow:0 6px 24px rgba(24,26,42,.08);
}
@media (prefers-color-scheme:dark){:root:not([data-theme=light]){
  --bg:#12131c;--side:#0d0e15;--panel:#1b1c28;--ink:#e9e9f3;--ink-2:#c5c6d8;--muted:#9093ab;--line:#2a2c3d;
  --accent:#9d92ff;--accent-soft:#29264a;--accent-ink:#12131c;--danger:#ff7c84;--danger-soft:#3d1d24;--code:#22243300;
  --user:#272545;--shadow:0 6px 24px rgba(0,0,0,.4);
}}
:root[data-theme=dark]{
  --bg:#12131c;--side:#0d0e15;--panel:#1b1c28;--ink:#e9e9f3;--ink-2:#c5c6d8;--muted:#9093ab;--line:#2a2c3d;
  --accent:#9d92ff;--accent-soft:#29264a;--accent-ink:#12131c;--danger:#ff7c84;--danger-soft:#3d1d24;--code:#22243300;
  --user:#272545;--shadow:0 6px 24px rgba(0,0,0,.4);
}
*{box-sizing:border-box}
[hidden]{display:none !important}
html,body{margin:0;height:100%}
body{background:var(--bg);color:var(--ink);font:15.5px/1.65 system-ui,-apple-system,"Segoe UI","Noto Sans Hebrew",Arial,sans-serif;-webkit-font-smoothing:antialiased}
button{font:inherit;color:inherit;cursor:pointer}
svg.i{width:18px;height:18px;flex:none;stroke:currentColor;fill:none;stroke-width:1.9;stroke-linecap:round;stroke-linejoin:round}
.app{display:flex;height:100dvh}
aside{width:272px;flex:none;background:var(--side);border-inline-end:1px solid var(--line);display:flex;flex-direction:column;min-height:0}
.side-top{padding:14px 12px 8px;display:flex;flex-direction:column;gap:10px}
.brand{display:flex;align-items:center;gap:9px;font-weight:700;font-size:16px;padding:2px 4px}
.brand .logo{width:28px;height:28px;border-radius:8px;background:var(--accent);display:grid;place-items:center;color:#fff}
.brand .logo svg{width:16px;height:16px}
.new{display:flex;align-items:center;justify-content:center;gap:8px;background:var(--accent);color:var(--accent-ink);border:0;border-radius:11px;padding:10px;font-weight:600}
.find{border:1px solid var(--line);background:var(--panel);border-radius:10px;padding:8px 11px;font:inherit;color:var(--ink);width:100%}
.list{flex:1;overflow:auto;padding:4px 8px 12px}
.item{display:flex;align-items:center;gap:6px;padding:8px 10px;border-radius:9px;cursor:pointer;color:var(--ink-2);font-size:14px}
.item:hover{background:var(--panel)}
.item.on{background:var(--accent-soft);color:var(--ink);font-weight:600}
.item .t{flex:1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.item .pin{color:var(--accent);font-size:11px}
.item .more{opacity:0;border:0;background:none;padding:2px;border-radius:6px;color:var(--muted)}
.item:hover .more,.item.on .more{opacity:1}
.grp{font-size:12px;color:var(--muted);padding:12px 10px 4px}
.side-foot{border-top:1px solid var(--line);padding:8px;display:flex;gap:4px}
.ghost{display:flex;align-items:center;gap:7px;border:0;background:none;border-radius:9px;padding:8px 10px;color:var(--ink-2);font-size:14px;text-decoration:none}
.ghost:hover{background:var(--panel)}
main{flex:1;display:flex;flex-direction:column;min-width:0;min-height:0}
.top{display:flex;align-items:center;gap:8px;padding:10px 16px;border-bottom:1px solid var(--line);background:var(--bg)}
.top .title{flex:1;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.top .menu-btn{display:none}
select.model{border:1px solid var(--line);background:var(--panel);color:var(--ink);border-radius:9px;padding:6px 9px;font:inherit;font-size:13.5px;max-width:210px}
.toggle{display:flex;align-items:center;gap:6px;font-size:13.5px;color:var(--ink-2);border:1px solid var(--line);border-radius:9px;padding:5px 10px;background:var(--panel);cursor:pointer;user-select:none}
.toggle input{accent-color:var(--accent);margin:0}
#msgs{flex:1;overflow:auto;scroll-behavior:smooth}
.wrap{max-width:820px;margin:0 auto;padding:24px 18px 30px}
.msg{margin:0 0 22px;display:flex;flex-direction:column}
.msg.user{align-items:flex-start}
.msg.user .bubble{background:var(--user);border-radius:16px 16px 16px 5px;padding:10px 15px;max-width:85%;white-space:pre-wrap;word-wrap:break-word}
.msg.model .bubble{max-width:100%;word-wrap:break-word}
.msg.err .bubble{background:var(--danger-soft);color:var(--danger);border-radius:12px;padding:10px 14px}
.who{display:flex;align-items:center;gap:7px;font-size:13px;color:var(--muted);margin-bottom:4px}
.who .av{width:22px;height:22px;border-radius:7px;background:var(--accent);color:#fff;display:grid;place-items:center}
.who .av svg{width:13px;height:13px}
.files{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:6px}
.chip{display:inline-flex;align-items:center;gap:6px;font-size:12.5px;background:var(--panel);border:1px solid var(--line);border-radius:8px;padding:3px 9px}
.chip button{border:0;background:none;padding:0;color:var(--muted)}
.tools{display:flex;gap:2px;margin-top:4px;opacity:.75}
.tools button{border:0;background:none;border-radius:7px;padding:5px;color:var(--muted);display:flex}
.tools button:hover{background:var(--panel);color:var(--ink)}
.src{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}
.src a{font-size:12.5px;color:var(--ink-2);background:var(--panel);border:1px solid var(--line);border-radius:8px;padding:3px 9px;text-decoration:none;max-width:240px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.md>:first-child{margin-top:0}.md>:last-child{margin-bottom:0}
.md p{margin:0 0 .8em}
.md h1,.md h2,.md h3,.md h4{margin:1.1em 0 .5em;line-height:1.35}
.md h1{font-size:1.35em}.md h2{font-size:1.2em}.md h3{font-size:1.07em}
.md ul,.md ol{margin:0 0 .8em;padding-inline-start:1.5em}
.md li{margin:.2em 0}
.md a{color:var(--accent)}
.md blockquote{margin:0 0 .8em;padding:2px 14px;border-inline-start:3px solid var(--accent);color:var(--ink-2)}
.md code{font-family:ui-monospace,Consolas,monospace;font-size:.9em;background:var(--accent-soft);padding:1px 5px;border-radius:5px;direction:ltr;unicode-bidi:isolate}
.md pre{position:relative;background:#16172200;border:1px solid var(--line);background-color:var(--panel);border-radius:11px;margin:0 0 .9em;overflow:hidden}
.md pre .bar{display:flex;justify-content:space-between;align-items:center;font-size:12px;color:var(--muted);padding:5px 10px;border-bottom:1px solid var(--line);direction:ltr}
.md pre .bar button{border:0;background:none;color:var(--muted);font-size:12px;display:flex;gap:4px;align-items:center}
.md pre code{display:block;background:none;padding:12px 14px;overflow:auto;direction:ltr;text-align:left;white-space:pre;font-size:13.5px;line-height:1.5}
.md table{border-collapse:collapse;margin:0 0 .9em;display:block;overflow:auto;max-width:100%}
.md th,.md td{border:1px solid var(--line);padding:6px 10px;text-align:start}
.md th{background:var(--panel)}
.md hr{border:0;border-top:1px solid var(--line);margin:1em 0}
.cursor::after{content:"";display:inline-block;width:8px;height:15px;background:var(--accent);margin-inline-start:3px;vertical-align:-2px;animation:blink 1s steps(2) infinite;border-radius:2px}
@keyframes blink{50%{opacity:0}}
.empty{text-align:center;padding:12vh 20px 20px;color:var(--muted)}
.empty h1{color:var(--ink);font-size:26px;margin:14px 0 6px}
.empty .logo{width:54px;height:54px;border-radius:16px;background:var(--accent);display:inline-grid;place-items:center;color:#fff}
.empty .logo svg{width:28px;height:28px}
.ideas{display:flex;flex-wrap:wrap;justify-content:center;gap:8px;margin-top:22px}
.ideas button{border:1px solid var(--line);background:var(--panel);border-radius:12px;padding:9px 14px;font-size:14px;color:var(--ink-2)}
.ideas button:hover{border-color:var(--accent)}
.composer{padding:6px 16px 14px}
.box{max-width:820px;margin:0 auto;background:var(--panel);border:1px solid var(--line);border-radius:18px;box-shadow:var(--shadow);padding:8px 8px 8px 8px}
.box.drag{border-color:var(--accent);background:var(--accent-soft)}
.box textarea{width:100%;border:0;background:none;resize:none;font:inherit;color:var(--ink);padding:6px 8px;max-height:40vh;outline:none;display:block}
.row{display:flex;align-items:center;gap:6px}
.row .sp{flex:1}
.icon{border:0;background:none;border-radius:10px;padding:8px;display:flex;color:var(--ink-2)}
.icon:hover{background:var(--accent-soft)}
.go{border:0;background:var(--accent);color:var(--accent-ink);border-radius:11px;width:38px;height:38px;display:grid;place-items:center}
.go:disabled{opacity:.4;cursor:default}
.go.stop{background:var(--ink);color:var(--bg)}
#audioBar{display:flex;flex-wrap:wrap;gap:6px;align-items:center;padding:6px 6px 2px;border-bottom:1px solid var(--line);margin-bottom:4px}
#audioBar select,#audioBar input{border:1px solid var(--line);background:var(--bg);color:var(--ink);border-radius:9px;padding:5px 8px;font:inherit;font-size:13px}
#audioBar input{width:120px;direction:ltr}
#audioBar input:placeholder-shown{direction:rtl}
#audioBar .lbl{font-size:13px;color:var(--accent);font-weight:600;display:flex;align-items:center;gap:5px}
.icon.on{background:var(--accent-soft);color:var(--accent)}
.msg.audio audio{width:100%;max-width:460px;margin-top:6px}
.hint{max-width:820px;margin:6px auto 0;text-align:center;font-size:12px;color:var(--muted)}
.login{min-height:100dvh;display:grid;place-items:center;padding:16px}
.login form{background:var(--panel);border:1px solid var(--line);border-radius:18px;padding:30px 26px;width:100%;max-width:360px;box-shadow:var(--shadow);text-align:center}
.login input{width:100%;border:1px solid var(--line);border-radius:11px;padding:11px 13px;font:inherit;background:var(--bg);color:var(--ink);margin:16px 0 10px;text-align:center}
.login button{width:100%;border:0;background:var(--accent);color:var(--accent-ink);border-radius:11px;padding:11px;font-weight:700}
.login .err{color:var(--danger);min-height:1.4em;font-size:14px;margin-top:8px}
dialog{border:1px solid var(--line);border-radius:16px;background:var(--panel);color:var(--ink);padding:0;width:min(560px,calc(100vw - 32px));box-shadow:var(--shadow)}
dialog::backdrop{background:rgba(10,10,20,.45)}
dialog .in{padding:20px}
dialog h3{margin:0 0 12px}
dialog label{display:block;font-size:13.5px;color:var(--ink-2);margin:12px 0 5px}
dialog textarea,dialog input,dialog select{width:100%;border:1px solid var(--line);border-radius:10px;padding:9px 11px;font:inherit;background:var(--bg);color:var(--ink)}
dialog .acts{display:flex;gap:8px;justify-content:flex-start;margin-top:16px}
.btn{border:1px solid var(--line);background:var(--panel);border-radius:10px;padding:8px 16px}
.btn.pri{background:var(--accent);color:var(--accent-ink);border-color:var(--accent);font-weight:600}
.btn.bad{color:var(--danger)}
.pop{position:fixed;z-index:20;background:var(--panel);border:1px solid var(--line);border-radius:11px;box-shadow:var(--shadow);padding:5px;min-width:150px}
.pop button{display:flex;align-items:center;gap:8px;width:100%;border:0;background:none;border-radius:8px;padding:7px 10px;font-size:14px;text-align:start}
.pop button:hover{background:var(--accent-soft)}
#toast{position:fixed;bottom:22px;left:50%;transform:translateX(-50%);background:var(--ink);color:var(--bg);padding:8px 16px;border-radius:10px;font-size:14px;opacity:0;pointer-events:none;transition:opacity .2s;z-index:30}
#toast.on{opacity:1}
.scrim{display:none}
@media (max-width:800px){
  aside{position:fixed;inset-block:0;inset-inline-start:0;z-index:15;transform:translateX(100%);transition:transform .2s;box-shadow:var(--shadow)}
  .app.open aside{transform:none}
  .app.open .scrim{display:block;position:fixed;inset:0;background:rgba(10,10,20,.4);z-index:14}
  .top .menu-btn{display:flex}
  .top{padding:8px 10px}
  select.model{max-width:130px}
  .toggle span{display:none}
  .wrap{padding:16px 14px 24px}
  .composer{padding:4px 10px 10px}
}
</style>
</head>
<body>
<div id="root"></div>
<dialog id="dlg"></dialog>
<div id="toast"></div>
<script>
'use strict';
const BASE = location.pathname.replace(/\/chat\/?$/, '/');
const API = BASE + 'chat/api/';
const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const store = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch {} } };
const P = {
  spark: 'M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z',
  plus: 'M12 5v14M5 12h14', send: 'M12 19V5M6 11l6-6 6 6', stop: 'M7 7h10v10H7z',
  clip: 'M20 11.5l-8.2 8.2a5 5 0 0 1-7.1-7.1l8.5-8.5a3.3 3.3 0 0 1 4.7 4.7l-8.5 8.5a1.7 1.7 0 0 1-2.4-2.4l7.8-7.8',
  copy: 'M9 9h11v11H9zM5 15H4V4h11v1', check: 'M5 12l5 5 9-10', redo: 'M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7',
  dots: 'M5 12h.01M12 12h.01M19 12h.01', menu: 'M4 7h16M4 12h16M4 17h16', gear: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-2.9 1.2V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-2.9-1.2l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1A1.7 1.7 0 0 0 3 15.4H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.2-2.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1A1.7 1.7 0 0 0 9 4.6V4.5a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 2.9 1.2l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0 1.2 2.9h.1a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z',
  back: 'M10 6l6 6-6 6', globe: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM3 12h18M12 3c2.5 2.8 3.5 5.8 3.5 9s-1 6.2-3.5 9c-2.5-2.8-3.5-5.8-3.5-9s1-6.2 3.5-9z',
  edit: 'M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16v4z', trash: 'M4 7h16M10 11v6M14 11v6M9 7V4h6v3M6 7l1 13h10l1-13', pin: 'M9 4h6l-1 6 4 3H6l4-3zM12 13v7',
  mic: 'M12 3a3 3 0 0 1 3 3v6a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3zM5 11a7 7 0 0 0 14 0M12 18v3', down: 'M12 4v12M6 11l6 6 6-6M5 20h14',
  out: 'M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 8l-4 4 4 4M6 12h10', x: 'M6 6l12 12M18 6L6 18',
};
const ic = (n) => '<svg class="i" viewBox="0 0 24 24"><path d="' + P[n] + '"/></svg>';
function toast(t) { const el = $('#toast'); el.textContent = t; el.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => el.classList.remove('on'), 2200); }

let token = store.get('ai_token');
const S = { audio: false, voices: null, chats: [], id: +(store.get('chat_id') || 0) || null, msgs: [], settings: null, models: [], files: [], busy: null, q: '' };

async function api(path, opt = {}) {
  const res = await fetch(API + path, { method: opt.method || 'GET', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token }, body: opt.body ? JSON.stringify(opt.body) : undefined });
  const d = await res.json().catch(() => ({}));
  if (res.status === 401) { logout(); throw new Error(d.error || 'יש להתחבר'); }
  if (!res.ok) throw new Error(d.error || ('שגיאה ' + res.status));
  return d;
}
function logout() { token = null; store.set('ai_token', null); start(); }

// ---------------------------------------------------------------- markdown (escaped first, then marked up)
function inline(s) {
  const codes = [];
  s = s.replace(/\x60([^\x60\n]+)\x60/g, (m, c) => { codes.push(c); return '\u0000' + (codes.length - 1) + '\u0000'; });
  s = s.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>')
    .replace(/(^|[\s(])(https?:\/\/[^\s<)]+)/g, '$1<a href="$2" target="_blank" rel="noopener noreferrer">$2</a>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>').replace(/__([^_]+)__/g, '<strong>$1</strong>')
    .replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<em>$2</em>').replace(/~~([^~]+)~~/g, '<del>$1</del>');
  return s.replace(/\u0000(\d+)\u0000/g, (m, i) => '<code>' + codes[+i] + '</code>');
}
function md(src) {
  const lines = esc(src).split('\n');
  const out = [];
  let i = 0;
  const isTableSep = (l) => /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(l);
  const cells = (l) => l.trim().replace(/^\||\|$/g, '').split('|').map((c) => inline(c.trim()));
  while (i < lines.length) {
    const l = lines[i];
    const fence = l.match(/^\s*\x60{3,}\s*([\w+#.-]*)/);
    if (fence) {
      const body = [];
      i++;
      while (i < lines.length && !/^\s*\x60{3,}\s*$/.test(lines[i])) body.push(lines[i++]);
      i++;
      out.push('<pre><div class="bar"><span>' + (fence[1] || 'code') + '</span><button data-copy>' + ic('copy') + 'העתקה</button></div><code>' + body.join('\n') + '</code></pre>');
      continue;
    }
    if (/^\s*$/.test(l)) { i++; continue; }
    const h = l.match(/^(#{1,6})\s+(.*)/);
    if (h) { const n = Math.min(4, h[1].length); out.push('<h' + n + '>' + inline(h[2]) + '</h' + n + '>'); i++; continue; }
    if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(l)) { out.push('<hr>'); i++; continue; }
    if (l.includes('|') && i + 1 < lines.length && isTableSep(lines[i + 1])) {
      const head = cells(l); i += 2;
      const rows = [];
      while (i < lines.length && lines[i].includes('|') && !/^\s*$/.test(lines[i])) rows.push(cells(lines[i++]));
      out.push('<table><thead><tr>' + head.map((c) => '<th>' + c + '</th>').join('') + '</tr></thead><tbody>' + rows.map((r) => '<tr>' + r.map((c) => '<td>' + c + '</td>').join('') + '</tr>').join('') + '</tbody></table>');
      continue;
    }
    if (/^\s*&gt;\s?/.test(l)) {
      const q = [];
      while (i < lines.length && /^\s*&gt;\s?/.test(lines[i])) q.push(lines[i++].replace(/^\s*&gt;\s?/, ''));
      out.push('<blockquote>' + md2(q.join('\n')) + '</blockquote>');
      continue;
    }
    const li = l.match(/^(\s*)([-*+]|\d+[.)])\s+(.*)/);
    if (li) {
      const ordered = /\d/.test(li[2]);
      const items = [];
      while (i < lines.length) {
        const m = lines[i].match(/^(\s*)([-*+]|\d+[.)])\s+(.*)/);
        if (m) { items.push({ d: m[1].length, t: m[3] }); i++; continue; }
        if (/^\s{2,}\S/.test(lines[i]) && items.length) { items[items.length - 1].t += ' ' + lines[i].trim(); i++; continue; }
        break;
      }
      out.push(listHtml(items, ordered));
      continue;
    }
    const para = [];
    while (i < lines.length && !/^\s*$/.test(lines[i]) && !/^(#{1,6}\s|\s*\x60{3}|\s*([-*+]|\d+[.)])\s|\s*&gt;)/.test(lines[i])) para.push(lines[i++]);
    if (!para.length) para.push(lines[i++]);
    out.push('<p>' + para.map(inline).join('<br>') + '</p>');
  }
  return out.join('');
}
const md2 = (s) => md(s.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'"));
function listHtml(items, ordered) {
  const base = Math.min(...items.map((x) => x.d));
  let html = ordered ? '<ol>' : '<ul>';
  let k = 0;
  while (k < items.length) {
    html += '<li>' + inline(items[k].t);
    const sub = [];
    k++;
    while (k < items.length && items[k].d > base) sub.push(items[k++]);
    if (sub.length) html += listHtml(sub, false);
    html += '</li>';
  }
  return html + (ordered ? '</ol>' : '</ul>');
}

// ---------------------------------------------------------------- layout
function start() {
  if (!token) return drawLogin();
  $('#root').innerHTML =
    '<div class="app" id="app"><div class="scrim" id="scrim"></div>' +
    '<aside><div class="side-top"><div class="brand"><span class="logo">' + ic('spark') + '</span>צ׳אט AI</div>' +
    '<button class="new" id="newBtn">' + ic('plus') + 'שיחה חדשה</button>' +
    '<input class="find" id="find" placeholder="חיפוש בשיחות"></div>' +
    '<div class="list" id="list"></div>' +
    '<div class="side-foot"><button class="ghost" id="setBtn">' + ic('gear') + 'הגדרות</button><a class="ghost" href="' + BASE + '">' + ic('back') + 'ניהול הקו</a><button class="ghost" id="outBtn" title="יציאה">' + ic('out') + '</button></div></aside>' +
    '<main><div class="top"><button class="icon menu-btn" id="menuBtn">' + ic('menu') + '</button><div class="title" id="title"></div>' +
    '<label class="toggle" title="חיפוש בגוגל לתשובות עדכניות"><input type="checkbox" id="search">' + ic('globe') + '<span>חיפוש ברשת</span></label>' +
    '<select class="model" id="model" title="מודל"></select></div>' +
    '<div id="msgs"><div class="wrap" id="wrap"></div></div>' +
    '<div class="composer"><div class="box" id="box"><div id="audioBar" hidden><span class="lbl">' + ic('mic') + 'יצירת אודיו</span><select id="aVoice" title="קול"><option value="auto">קול אוטומטי (לפי הבקשה)</option></select>' +
    '<input id="aFolder" placeholder="שלוחה (לא חובה)" title="העלאה לימות המשיח: תיקייה, למשל 1/2"><input id="aName" placeholder="שם קובץ" title="שם הקובץ בימות, למשל 000"></div><div class="files" id="files" hidden></div>' +
    '<textarea id="input" rows="1" placeholder="שאלו כל דבר…"></textarea>' +
    '<div class="row"><button class="icon" id="attach" title="צירוף קובץ או תמונה">' + ic('clip') + '</button><input type="file" id="file" multiple hidden><button class="icon" id="audioBtn" title="יצירת קטע אודיו בקול של Gemini">' + ic('mic') + '</button>' +
    '<span class="sp"></span><button class="go" id="go" title="שליחה (Enter)">' + ic('send') + '</button></div></div>' +
    '<div class="hint">Enter לשליחה · Shift+Enter לשורה חדשה · אפשר להדביק או לגרור תמונות וקבצים</div></div></main></div>';
  $('#newBtn').onclick = () => { openChat(null); closeMenu(); $('#input').focus(); };
  $('#menuBtn').onclick = () => $('#app').classList.add('open');
  $('#scrim').onclick = closeMenu;
  $('#outBtn').onclick = logout;
  $('#setBtn').onclick = settingsDlg;
  $('#find').oninput = (e) => { S.q = e.target.value; clearTimeout(start.t); start.t = setTimeout(loadChats, 250); };
  const input = $('#input');
  input.oninput = grow;
  input.onkeydown = (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); sendMsg(); } };
  input.onpaste = (e) => { const f = [...(e.clipboardData?.files || [])]; if (f.length) { e.preventDefault(); addFiles(f); } };
  $('#go').onclick = () => (S.busy ? S.busy.abort() : sendMsg());
  $('#attach').onclick = () => $('#file').click();
  $('#audioBtn').onclick = () => setAudioMode(!S.audio);
  ['aFolder', 'aName'].forEach((k) => { const el = $('#' + k); el.value = store.get('chat_' + k) || ''; el.oninput = () => store.set('chat_' + k, el.value.trim() || null); });
  $('#aVoice').onchange = (e) => store.set('chat_aVoice', e.target.value);
  $('#file').onchange = (e) => { addFiles([...e.target.files]); e.target.value = ''; };
  const box = $('#box');
  box.ondragover = (e) => { e.preventDefault(); box.classList.add('drag'); };
  box.ondragleave = () => box.classList.remove('drag');
  box.ondrop = (e) => { e.preventDefault(); box.classList.remove('drag'); addFiles([...e.dataTransfer.files]); };
  $('#wrap').onclick = onMsgClick;
  $('#model').onchange = (e) => store.set('chat_model', e.target.value);
  $('#search').onchange = (e) => store.set('chat_search', e.target.checked ? '1' : '0');
  loadSettings();
  loadChats();
  openChat(S.id);
}
function closeMenu() { $('#app')?.classList.remove('open'); }
function grow() { const t = $('#input'); t.style.height = 'auto'; t.style.height = Math.min(t.scrollHeight, innerHeight * 0.4) + 'px'; }

function drawLogin() {
  $('#root').innerHTML = '<div class="login"><form id="lf"><div class="empty" style="padding:0"><span class="logo">' + ic('spark') + '</span></div>' +
    '<h2 style="margin:14px 0 2px">צ׳אט AI</h2><div style="color:var(--muted);font-size:14px">אותה סיסמה כמו בממשק הניהול</div>' +
    '<input type="password" id="pw" placeholder="סיסמה" autocomplete="current-password" autofocus><button>כניסה</button><div class="err" id="lerr"></div></form></div>';
  $('#lf').onsubmit = async (e) => {
    e.preventDefault();
    try {
      const res = await fetch(BASE + 'api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password: $('#pw').value }) });
      const d = await res.json().catch(() => ({}));
      if (!res.ok || !d.token) throw new Error(d.error || 'סיסמה שגויה');
      token = d.token; store.set('ai_token', token); start();
    } catch (err) { $('#lerr').textContent = err.message; }
  };
}

async function loadSettings() {
  try {
    S.settings = await api('settings');
    const sel = $('#model');
    const cur = store.get('chat_model') || S.settings.model;
    sel.innerHTML = '<option value="' + esc(cur) + '">' + esc(cur) + '</option>';
    sel.value = cur;
    const st = store.get('chat_search');
    $('#search').checked = st == null ? S.settings.search : st === '1';
    S.models = await api('models');
    const ids = S.models.map((m) => m.id);
    if (!ids.includes(cur)) ids.unshift(cur);
    sel.innerHTML = ids.map((id) => '<option value="' + esc(id) + '">' + esc((S.models.find((m) => m.id === id) || {}).name || id) + '</option>').join('');
    sel.value = cur;
  } catch (e) { toast(e.message); }
}

function groupOf(s) {
  const d = Date.now() / 1000 - s;
  if (d < 86400) return 'היום';
  if (d < 86400 * 2) return 'אתמול';
  if (d < 86400 * 7) return 'השבוע';
  if (d < 86400 * 30) return 'החודש';
  return 'קודם';
}
async function loadChats() {
  try { S.chats = (await api('chats' + (S.q ? '?q=' + encodeURIComponent(S.q) : ''))).rows; } catch (e) { return toast(e.message); }
  drawList();
}
function drawList() {
  let html = '';
  let g = '';
  for (const c of S.chats) {
    const gg = c.pinned ? 'נעוצות' : groupOf(c.updated);
    if (gg !== g) { g = gg; html += '<div class="grp">' + g + '</div>'; }
    html += '<div class="item' + (c.id === S.id ? ' on' : '') + '" data-id="' + c.id + '"><span class="t">' + esc(c.title) + '</span><button class="more" data-more="' + c.id + '" title="עוד">' + ic('dots') + '</button></div>';
  }
  $('#list').innerHTML = html || '<div class="grp">' + (S.q ? 'לא נמצאו שיחות' : 'עוד אין שיחות') + '</div>';
  $('#list').onclick = (e) => {
    const more = e.target.closest('[data-more]');
    if (more) { e.stopPropagation(); return chatMenu(+more.dataset.more, more); }
    const it = e.target.closest('[data-id]');
    if (it) { openChat(+it.dataset.id); closeMenu(); }
  };
}
function chatMenu(id, el) {
  document.querySelector('.pop')?.remove();
  const c = S.chats.find((x) => x.id === id);
  const r = el.getBoundingClientRect();
  const pop = document.createElement('div');
  pop.className = 'pop';
  pop.innerHTML = '<button data-a="rename">' + ic('edit') + 'שינוי שם</button><button data-a="pin">' + ic('pin') + (c.pinned ? 'ביטול נעיצה' : 'נעיצה למעלה') + '</button><button data-a="del" style="color:var(--danger)">' + ic('trash') + 'מחיקה</button>';
  pop.style.top = Math.min(r.bottom + 4, innerHeight - 140) + 'px';
  pop.style.right = Math.max(8, innerWidth - r.right) + 'px';
  document.body.appendChild(pop);
  const off = (e) => { if (!pop.contains(e.target)) { pop.remove(); document.removeEventListener('mousedown', off); } };
  setTimeout(() => document.addEventListener('mousedown', off));
  pop.onclick = async (e) => {
    const a = e.target.closest('[data-a]')?.dataset.a;
    if (!a) return;
    pop.remove();
    try {
      if (a === 'rename') {
        const t = prompt('שם השיחה', c.title);
        if (t && t.trim()) await api('chats/' + id, { method: 'PATCH', body: { title: t } });
      } else if (a === 'pin') await api('chats/' + id, { method: 'PATCH', body: { pinned: !c.pinned } });
      else if (a === 'del') {
        if (!confirm('למחוק את השיחה "' + c.title + '"?')) return;
        await api('chats/' + id, { method: 'DELETE' });
        if (S.id === id) openChat(null);
      }
      loadChats();
    } catch (err) { toast(err.message); }
  };
}

// ---------------------------------------------------------------- the conversation
async function openChat(id) {
  if (S.busy) S.busy.abort();
  S.id = id || null;
  store.set('chat_id', S.id ? String(S.id) : null);
  S.msgs = [];
  if (S.id) {
    try { const d = await api('chats/' + S.id); S.msgs = d.rows; $('#title').textContent = d.chat.title; } catch (e) { S.id = null; store.set('chat_id', null); }
  }
  if (!S.id) $('#title').textContent = 'שיחה חדשה';
  drawMsgs();
  drawList();
  scrollEnd(true);
}
const IDEAS = ['תסביר לי מושג בפשטות', 'תעזור לי לנסח מכתב רשמי', 'תכתוב לי קוד בפייתון ש…', 'תסכם לי את הטקסט הזה', 'תתרגם לאנגלית'];
function drawMsgs() {
  const w = $('#wrap');
  if (!S.msgs.length) {
    w.innerHTML = '<div class="empty"><span class="logo">' + ic('spark') + '</span><h1>במה אפשר לעזור?</h1><div>שיחה חופשית עם AI. אפשר לצרף תמונות, מסמכים וקבצים.</div><div class="ideas">' +
      IDEAS.map((t) => '<button data-idea="' + esc(t) + '">' + esc(t) + '</button>').join('') + '</div></div>';
    return;
  }
  w.innerHTML = S.msgs.map(msgHtml).join('');
}
function msgHtml(m, idx) {
  const files = (m.files || []).length ? '<div class="files">' + m.files.map((f) => '<span class="chip">' + ic('clip') + esc(f.name) + '</span>').join('') + '</div>' : '';
  if (m.role === 'audio') return '<div class="msg model audio"><div class="who"><span class="av">' + ic('mic') + '</span>' + esc(m.voice || 'אודיו') + (m.up ? ' · הועלה לימות: ' + esc(m.up) : '') + '</div>' +
    (m.url ? '<audio controls src="' + m.url + '"></audio><div class="tools"><a class="ghost" style="padding:5px" href="' + m.url + '" download="audio.wav" title="הורדה">' + ic('down') + '</a></div>' : '<div class="bubble md cursor">יוצר אודיו… (קטע ארוך יכול לקחת עד דקה)</div>') + '</div>';
  if (m.role === 'user') return '<div class="msg user">' + files + (m.text ? '<div class="bubble" dir="auto">' + esc(m.text) + '</div>' : '') + '</div>';
  const last = idx === S.msgs.length - 1;
  const src = (m.sources || []).length ? '<div class="src">' + m.sources.map((s) => '<a href="' + esc(s.url) + '" target="_blank" rel="noopener noreferrer" title="' + esc(s.url) + '">' + esc(s.title) + '</a>').join('') + '</div>' : '';
  const body = m.error ? '<div class="bubble">' + esc(m.text) + '</div>' : '<div class="bubble md' + (m.live ? ' cursor' : '') + '" dir="auto">' + md(m.text || '') + '</div>';
  const tools = m.live ? '' : '<div class="tools"><button data-copymsg="' + idx + '" title="העתקה">' + ic('copy') + '</button>' + (last ? '<button data-retry title="תשובה חדשה">' + ic('redo') + '</button>' : '') + '</div>';
  return '<div class="msg model' + (m.error ? ' err' : '') + '"><div class="who"><span class="av">' + ic('spark') + '</span>' + esc(m.model || '') + '</div>' + body + src + tools + '</div>';
}
function scrollEnd(force) {
  const box = $('#msgs');
  if (force || box.scrollHeight - box.scrollTop - box.clientHeight < 160) box.scrollTop = box.scrollHeight;
}
async function onMsgClick(e) {
  const idea = e.target.closest('[data-idea]');
  if (idea) { const t = $('#input'); t.value = idea.dataset.idea; grow(); t.focus(); return; }
  const cp = e.target.closest('[data-copy]');
  if (cp) { copy(cp.closest('pre').querySelector('code').innerText, cp); return; }
  const cm = e.target.closest('[data-copymsg]');
  if (cm) { copy(S.msgs[+cm.dataset.copymsg].text, cm); return; }
  if (e.target.closest('[data-retry]')) retry();
}
async function copy(text, btn) {
  try { await navigator.clipboard.writeText(text); } catch { const t = document.createElement('textarea'); t.value = text; document.body.appendChild(t); t.select(); document.execCommand('copy'); t.remove(); }
  const old = btn.innerHTML; btn.innerHTML = btn.innerHTML.replace(/<path d="[^"]*"/, '<path d="' + P.check + '"'); setTimeout(() => { btn.innerHTML = old; }, 1400);
}

function addFiles(list) {
  for (const f of list) {
    if (f.size > 15 * 1024 * 1024) { toast('הקובץ ' + f.name + ' גדול מדי (עד 15MB)'); continue; }
    const r = new FileReader();
    r.onload = () => { S.files.push({ name: f.name, mime: f.type || 'application/octet-stream', data: String(r.result).split(',')[1] || '' }); drawFiles(); };
    r.readAsDataURL(f);
  }
}
function drawFiles() {
  const el = $('#files');
  el.hidden = !S.files.length;
  el.innerHTML = S.files.map((f, i) => '<span class="chip">' + ic('clip') + esc(f.name) + '<button data-rm="' + i + '" title="הסרה">' + ic('x') + '</button></span>').join('');
  el.onclick = (e) => { const b = e.target.closest('[data-rm]'); if (b) { S.files.splice(+b.dataset.rm, 1); drawFiles(); } };
}

function setBusy(on) {
  const go = $('#go');
  go.classList.toggle('stop', !!on);
  go.innerHTML = ic(on ? 'stop' : 'send');
  go.title = on ? 'עצירה' : 'שליחה (Enter)';
}
async function sendMsg() {
  if (S.audio) return makeAudio();
  const input = $('#input');
  const text = input.value.trim();
  if ((!text && !S.files.length) || S.busy) return;
  if (!S.id) {
    try { S.id = (await api('chats', { method: 'POST' })).id; store.set('chat_id', String(S.id)); } catch (e) { return toast(e.message); }
  }
  const files = S.files;
  S.files = []; drawFiles();
  input.value = ''; grow();
  S.msgs.push({ role: 'user', text, files: files.map((f) => ({ name: f.name })) });
  if (S.msgs.length === 1) $('#title').textContent = (text || files[0].name).slice(0, 60);
  stream('chats/' + S.id + '/send', { text, files });
}
function retry() {
  if (S.busy || !S.id) return;
  while (S.msgs.length && S.msgs[S.msgs.length - 1].role !== 'user') S.msgs.pop();
  stream('chats/' + S.id + '/retry', {});
}
async function stream(path, body) {
  const m = { role: 'model', text: '', live: true, model: $('#model').value };
  S.msgs.push(m);
  drawMsgs(); scrollEnd(true);
  const ctl = new AbortController();
  S.busy = ctl; setBusy(true);
  const node = () => $('#wrap').lastElementChild;
  let raf = 0;
  const paint = () => { raf = 0; const el = node()?.querySelector('.bubble'); if (el) { el.innerHTML = md(m.text); scrollEnd(); } };
  try {
    const res = await fetch(API + path, { method: 'POST', signal: ctl.signal, headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token }, body: JSON.stringify({ ...body, model: $('#model').value, search: $('#search').checked }) });
    if (!res.ok) { const d = await res.json().catch(() => ({})); if (res.status === 401) logout(); throw new Error(d.error || ('שגיאה ' + res.status)); }
    const reader = res.body.getReader();
    const dec = new TextDecoder();
    let buf = '';
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      let i;
      while ((i = buf.indexOf('\n\n')) >= 0) {
        const line = buf.slice(0, i).replace(/^data:\s*/, '');
        buf = buf.slice(i + 2);
        let d; try { d = JSON.parse(line); } catch { continue; }
        if (d.t) { m.text += d.t; if (!raf) raf = requestAnimationFrame(paint); }
        if (d.done) { m.sources = d.sources; m.model = d.model; if (d.cut) m.text += '\n\n*(התשובה נקטעה באורך המרבי)*'; }
        if (d.error) { m.error = 1; m.text = m.text ? m.text + '\n\n[נקטע: ' + d.error + ']' : d.error; }
      }
    }
  } catch (e) {
    if (e.name === 'AbortError') { if (!m.text) m.text = '(נעצר)'; else m.text += '\n\n*(נעצר)*'; }
    else { m.error = 1; m.text = m.text ? m.text + '\n\n[' + e.message + ']' : e.message; }
  }
  m.live = false;
  S.busy = null; setBusy(false);
  drawMsgs(); scrollEnd();
  loadChats();
}

// ---------------------------------------------------------------- audio (Gemini's voice; the admin API of the same login)
async function setAudioMode(on) {
  S.audio = on;
  $('#audioBar').hidden = !on;
  $('#audioBtn').classList.toggle('on', on);
  $('#attach').hidden = on;
  $('#input').placeholder = on ? 'מה להקריא ואיך: קול, קצב, הגייה, הפסקות, ואת הטקסט…' : 'שאלו כל דבר…';
  $('#input').focus();
  if (on && !S.voices) {
    try {
      const res = await fetch(BASE + 'api/voices', { headers: { Authorization: 'Bearer ' + token } });
      S.voices = await res.json();
      const sel = $('#aVoice');
      const grp = (g, label) => '<optgroup label="' + label + '">' + S.voices.filter((v) => v.gender === g).map((v) => '<option value="' + esc(v.name) + '">' + esc(v.name + ' · ' + v.sound) + '</option>').join('') + '</optgroup>';
      sel.innerHTML = '<option value="auto">קול אוטומטי (לפי הבקשה)</option>' + grp('גבר', 'קולות גברים') + grp('אישה', 'קולות נשים');
      sel.value = store.get('chat_aVoice') || 'auto';
    } catch (e) { toast('לא הצלחתי לטעון את הקולות'); }
  }
}
async function makeAudio() {
  const input = $('#input');
  const prompt = input.value.trim();
  if (!prompt || S.busy) return;
  input.value = ''; grow();
  const m = { role: 'audio', voice: '' };
  if (!S.msgs.length) $('#title').textContent = 'אודיו: ' + prompt.slice(0, 50);
  S.msgs.push({ role: 'user', text: '🎙 ' + prompt, files: [] }, m);
  drawMsgs(); scrollEnd(true);
  const ctl = new AbortController();
  S.busy = ctl; setBusy(true);
  try {
    const res = await fetch(BASE + 'api/audio', { method: 'POST', signal: ctl.signal, headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt: prompt, voice: $('#aVoice').value, folder: $('#aFolder').value.trim(), name: $('#aName').value.trim() }) });
    if (!res.ok) throw new Error(((await res.json().catch(() => ({}))).error) || ('שגיאה ' + res.status));
    m.url = URL.createObjectURL(await res.blob());
    const v = (S.voices || []).find((x) => x.name === res.headers.get('X-Voice'));
    m.voice = v ? v.name + ' · ' + v.sound : (res.headers.get('X-Voice') || '');
    const up = res.headers.get('X-Yemot-Path');
    if (up) m.up = decodeURIComponent(up);
  } catch (e) {
    S.msgs.pop();
    S.msgs.push({ role: 'model', error: 1, text: e.name === 'AbortError' ? '(נעצר)' : e.message });
  }
  S.busy = null; setBusy(false);
  drawMsgs(); scrollEnd(true);
  const a = $('#wrap').querySelector('.msg.audio:last-child audio');
  if (a) a.play().catch(() => {});
}

// ---------------------------------------------------------------- settings
function settingsDlg() {
  const s = S.settings || {};
  const d = $('#dlg');
  d.innerHTML = '<form class="in" method="dialog" id="sf"><h3>הגדרות הצ׳אט</h3>' +
    '<label>הנחיות קבועות ל-AI (נשלחות בכל שיחה)</label><textarea id="sIns" rows="6">' + esc(s.instructions || '') + '</textarea>' +
    '<label>מודל ברירת מחדל</label><select id="sModel">' + (S.models.length ? S.models : [{ id: s.model }]).map((m) => '<option value="' + esc(m.id) + '"' + (m.id === s.model ? ' selected' : '') + '>' + esc(m.name || m.id) + '</option>').join('') + '</select>' +
    '<label style="display:flex;gap:8px;align-items:center"><input type="checkbox" id="sSearch" style="width:auto"' + (s.search ? ' checked' : '') + '> חיפוש ברשת כברירת מחדל</label>' +
    '<div class="acts"><button class="btn pri" value="save">שמירה</button><button class="btn" value="">ביטול</button></div></form>';
  d.showModal();
  d.onclose = async () => {
    if (d.returnValue !== 'save') return;
    try {
      S.settings = await api('settings', { method: 'PUT', body: { instructions: $('#sIns').value, model: $('#sModel').value, search: $('#sSearch').checked } });
      store.set('chat_model', null); store.set('chat_search', null);
      $('#model').value = S.settings.model; $('#search').checked = S.settings.search;
      toast('נשמר');
    } catch (e) { toast(e.message); }
  };
}

start();
</script>
</body>
</html>`;
