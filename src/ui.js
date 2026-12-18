// The admin page: one self-contained HTML document (no build, no external files).
// It talks to ./api/ relative to its own address, so it works under any prefix.
// Login by link: <page>?code=<password> logs in and removes the code from the address bar.
// String.raw: backslashes in the page's script stay as written. The page must not contain backticks or "${".
export const PAGE = String.raw`<!doctype html>
<html lang="he" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<meta name="color-scheme" content="light dark">
<title>שיחה עם AI</title>
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='9' fill='%230f7a8a'/%3E%3Cpath d='M16 6l2.4 7 7 2.4-7 2.4L16 25l-2.4-7.2-7-2.4 7-2.4z' fill='%23ffd166'/%3E%3C/svg%3E">
<style>
:root{
  --bg:#f3f4f8;--panel:#fff;--panel-2:#f8f9fc;--ink:#171b2c;--ink-2:#3b4258;--muted:#6b7389;--line:#e4e7ef;--line-2:#eef0f5;
  --accent:#0f7a8a;--accent-2:#1795a8;--accent-ink:#fff;--accent-soft:#e2f4f6;--gold:#c98a0c;--gold-soft:#fff5dc;
  --ok:#14825a;--ok-soft:#e3f6ee;--danger:#c4343d;--danger-soft:#fdecee;--warn:#a96500;--warn-soft:#fff3e0;
  --shadow:0 1px 2px rgba(23,27,44,.05),0 4px 16px rgba(23,27,44,.05);--shadow-lg:0 12px 40px rgba(23,27,44,.18);
  --radius:14px;
}
@media (prefers-color-scheme:dark){:root:not([data-theme=light]){
  --bg:#0f1220;--panel:#171b2e;--panel-2:#1c2136;--ink:#e8eaf3;--ink-2:#c3c8da;--muted:#8f97b0;--line:#2a3048;--line-2:#222840;
  --accent:#4fd1e0;--accent-2:#7fe0eb;--accent-ink:#0d1020;--accent-soft:#153238;--gold:#ffc94d;--gold-soft:#3a3018;
  --ok:#4fd6a0;--ok-soft:#173a2f;--danger:#ff7c84;--danger-soft:#3d1d24;--warn:#ffb649;--warn-soft:#3b2c14;
  --shadow:none;--shadow-lg:0 12px 40px rgba(0,0,0,.5);
}}
:root[data-theme=dark]{
  --bg:#0f1220;--panel:#171b2e;--panel-2:#1c2136;--ink:#e8eaf3;--ink-2:#c3c8da;--muted:#8f97b0;--line:#2a3048;--line-2:#222840;
  --accent:#4fd1e0;--accent-2:#7fe0eb;--accent-ink:#0d1020;--accent-soft:#153238;--gold:#ffc94d;--gold-soft:#3a3018;
  --ok:#4fd6a0;--ok-soft:#173a2f;--danger:#ff7c84;--danger-soft:#3d1d24;--warn:#ffb649;--warn-soft:#3b2c14;
  --shadow:none;--shadow-lg:0 12px 40px rgba(0,0,0,.5);
}
*{box-sizing:border-box}
html,body{margin:0}
body{background:var(--bg);color:var(--ink);font:15px/1.55 system-ui,-apple-system,"Segoe UI","Noto Sans Hebrew",Arial,sans-serif;-webkit-font-smoothing:antialiased}
svg.i{width:18px;height:18px;flex:none;stroke:currentColor;fill:none;stroke-width:1.9;stroke-linecap:round;stroke-linejoin:round}
button{font:inherit;color:inherit}
input,select,textarea{font:inherit;color:var(--ink);background:var(--panel);border:1px solid var(--line);border-radius:10px;padding:9px 12px;min-width:0;transition:border-color .15s,box-shadow .15s}
input:focus,select:focus,textarea:focus{outline:none;border-color:var(--accent);box-shadow:0 0 0 3px var(--accent-soft)}
input[type=checkbox]{width:18px;height:18px;accent-color:var(--accent);padding:0}
a{color:var(--accent)}

/* layout */
.top{position:sticky;top:0;z-index:5;background:color-mix(in srgb,var(--panel) 88%,transparent);backdrop-filter:blur(10px);border-bottom:1px solid var(--line)}
.top-in{max-width:1180px;margin:0 auto;padding:10px 16px;display:flex;align-items:center;gap:12px;flex-wrap:wrap}
.brand{display:flex;align-items:center;gap:10px;margin-inline-end:auto;font-weight:700;font-size:18px}
.brand-mark{width:34px;height:34px;border-radius:10px;background:linear-gradient(135deg,var(--accent),var(--accent-2));display:grid;place-items:center;color:#ffd166;box-shadow:0 4px 12px color-mix(in srgb,var(--accent) 35%,transparent)}
.brand small{display:block;font-weight:500;font-size:12px;color:var(--muted);margin-top:-2px}
.role{display:inline-flex;align-items:center;gap:6px;font-size:13px;padding:4px 10px;border-radius:999px;background:var(--accent-soft);color:var(--accent);font-weight:600}
.role.manager{background:var(--gold-soft);color:var(--gold)}
.listpick{display:flex;align-items:center;gap:6px}
.listpick select{padding:6px 10px;border-radius:999px;font-size:14px}
.nav{max-width:1180px;margin:0 auto;padding:0 12px;display:flex;gap:4px;overflow-x:auto;scrollbar-width:none}
.nav::-webkit-scrollbar{display:none}
.nav button{display:flex;align-items:center;gap:7px;background:none;border:0;padding:10px 14px;border-radius:10px 10px 0 0;color:var(--muted);cursor:pointer;white-space:nowrap;border-bottom:2.5px solid transparent;font-weight:500}
.nav button:hover{color:var(--ink)}
.nav button.on{color:var(--accent);border-bottom-color:var(--accent);font-weight:650}
.nav .count{font-size:11.5px;background:var(--line-2);color:var(--muted);border-radius:999px;padding:0 7px;line-height:18px}
main{max-width:1180px;margin:0 auto;padding:18px 16px 60px}
.shell{display:grid;grid-template-columns:248px minmax(0,1fr);min-height:100vh}
.side{position:sticky;top:0;height:100vh;overflow-y:auto;background:var(--panel);border-inline-end:1px solid var(--line);display:flex;flex-direction:column;padding:14px 10px;gap:2px;z-index:20}
.side .brand{margin:0 6px 12px;font-size:16.5px}
.side-g{font-size:11.5px;font-weight:700;color:var(--muted);letter-spacing:.3px;padding:12px 12px 4px}
.ver{display:inline-flex;align-items:center;gap:6px;margin-inline-start:10px;padding:5px 11px;border-radius:999px;border:1px solid var(--line, #ddd);background:var(--panel-2);color:var(--ink-2);font-size:13px;font-weight:600;cursor:pointer;white-space:nowrap}
.ver svg{width:14px;height:14px}.ver b{font-weight:800}
#updBar{position:fixed;inset-inline:12px;bottom:14px;z-index:9000;display:flex;align-items:center;gap:10px;flex-wrap:wrap;padding:12px 14px;border-radius:14px;background:var(--panel);color:var(--ink);border:1px solid var(--accent);box-shadow:0 8px 30px rgba(0,0,0,.18);max-width:560px;margin-inline:auto}
#updBar .grow{flex:1;min-width:160px;overflow-wrap:anywhere}
.ver.fresh{background:var(--accent-soft);color:var(--accent);border-color:var(--accent)}
@media (max-width:640px){.ver span{display:none}.ver{font-size:12px;padding:4px 8px}}
.side-b{display:flex;align-items:center;gap:10px;width:100%;background:none;border:0;padding:9px 12px;border-radius:10px;color:var(--ink-2);cursor:pointer;font-weight:550;font-size:14.5px;text-align:start}
.side-b:hover{background:var(--panel-2);color:var(--ink)}
.side-b.on{background:var(--accent-soft);color:var(--accent);font-weight:700}
.side-b .badge{margin-inline-start:auto;font-size:11.5px;font-weight:700;min-width:20px;height:20px;line-height:20px;text-align:center;border-radius:999px;padding:0 6px;background:var(--danger);color:#fff}
.side-b .badge.soft{background:var(--line-2);color:var(--muted)}
.side-foot{margin-top:auto;padding-top:10px;border-top:1px solid var(--line-2);display:flex;flex-direction:column;gap:2px}
.content{min-width:0}
.bar{position:sticky;top:0;z-index:10;background:color-mix(in srgb,var(--bg) 85%,transparent);backdrop-filter:blur(10px);border-bottom:1px solid var(--line)}
.bar-in{max-width:1180px;margin:0 auto;padding:12px 16px;display:flex;align-items:center;gap:10px}
.bar h1{margin:0;font-size:19px;display:flex;align-items:center;gap:9px}
.bar h1 svg{color:var(--accent)}
.bar .menu-btn{display:none}
.scrim{display:none}
@media (max-width:900px){
  .shell{grid-template-columns:1fr}
  .side{position:fixed;inset-block:0;inset-inline-start:0;width:min(280px,84vw);transform:translateX(105%);transition:transform .2s ease;box-shadow:var(--shadow-lg)}
  .shell.open .side{transform:none}
  .shell.open .scrim{display:block;position:fixed;inset:0;background:rgba(12,15,30,.4);z-index:15}
  .bar .menu-btn{display:inline-flex}
  .bar-in{padding:10px 12px}
  .bar h1{font-size:17px}
}

/* cards & stats */
.card{background:var(--panel);border:1px solid var(--line);border-radius:var(--radius);box-shadow:var(--shadow);margin-bottom:16px}
.card-h{display:flex;align-items:center;gap:10px;padding:14px 18px;border-bottom:1px solid var(--line-2);flex-wrap:wrap}
.card-h h3{margin:0;font-size:16px;margin-inline-end:auto;display:flex;align-items:center;gap:8px}
.card-b{padding:16px 18px}
.stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:12px;margin-bottom:18px}
.stat{background:var(--panel);border:1px solid var(--line);border-radius:var(--radius);padding:14px 16px;display:flex;gap:12px;align-items:center;box-shadow:var(--shadow)}
.stat .ico{width:42px;height:42px;border-radius:12px;display:grid;place-items:center;flex:none}
.stat .ico svg{width:21px;height:21px}
.stat b{display:block;font-size:24px;line-height:1.15;font-variant-numeric:tabular-nums;letter-spacing:-.3px}
.stat span{color:var(--muted);font-size:13px}
.t-accent{background:var(--accent-soft);color:var(--accent)}.t-gold{background:var(--gold-soft);color:var(--gold)}.t-ok{background:var(--ok-soft);color:var(--ok)}.t-danger{background:var(--danger-soft);color:var(--danger)}
.stat.hero{background:linear-gradient(135deg,var(--accent),var(--accent-2));border-color:transparent;color:#fff}
.stat.hero span{color:rgba(255,255,255,.82)}
.stat.hero .ico{background:rgba(255,255,255,.16);color:#ffd166}


/* buttons */
.btn{display:inline-flex;align-items:center;justify-content:center;gap:7px;border:1px solid var(--line);background:var(--panel);color:var(--ink);border-radius:10px;padding:8px 13px;cursor:pointer;font-weight:550;white-space:nowrap;transition:background .15s,border-color .15s,transform .05s;text-decoration:none;font-size:14.5px}
.btn:hover{background:var(--panel-2);border-color:color-mix(in srgb,var(--line) 60%,var(--muted))}
.btn:active{transform:translateY(1px)}
.btn.primary{background:var(--accent);border-color:var(--accent);color:var(--accent-ink)}
.btn.primary:hover{background:var(--accent-2);border-color:var(--accent-2)}
.btn.danger{color:var(--danger)}
.btn.danger.solid{background:var(--danger);border-color:var(--danger);color:#fff}
.btn.ghost{background:transparent;border-color:transparent}
.btn.ghost:hover{background:var(--line-2)}
.btn.sm{padding:5px 9px;font-size:13.5px;border-radius:8px}
.btn.icon{padding:7px}
.btn:disabled{opacity:.5;cursor:default}
.link{background:none;border:0;color:var(--accent);cursor:pointer;padding:0;font-weight:550}
.row{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
.grow{flex:1}
.muted{color:var(--muted)}.small{font-size:13px}
.pos{color:var(--ok)}.neg{color:var(--danger)}
.err{color:var(--danger);min-height:1.4em;font-size:14px}
.hint{font-size:13px;color:var(--muted);margin:6px 0 0}
.chip{display:inline-flex;align-items:center;gap:4px;font-size:12px;border-radius:999px;padding:1px 9px;background:var(--line-2);color:var(--ink-2);font-weight:550;white-space:nowrap}
.chip.danger{background:var(--danger-soft);color:var(--danger)}.chip.ok{background:var(--ok-soft);color:var(--ok)}.chip.gold{background:var(--gold-soft);color:var(--gold)}.chip.accent{background:var(--accent-soft);color:var(--accent)}.chip.warn{background:var(--warn-soft);color:var(--warn)}
.seg{display:inline-flex;background:var(--line-2);border-radius:10px;padding:3px;gap:2px;flex-wrap:wrap}
.seg button{border:0;background:none;padding:5px 11px;border-radius:8px;cursor:pointer;color:var(--muted);font-weight:550;font-size:13.5px}
.seg button.on{background:var(--panel);color:var(--ink);box-shadow:var(--shadow)}
.search{position:relative;flex:1;min-width:200px}
.search svg{position:absolute;inset-inline-start:11px;top:50%;transform:translateY(-50%);color:var(--muted)}
.search input{width:100%;padding-inline-start:36px}

/* tables */
.table-wrap{overflow-x:auto}
table{width:100%;border-collapse:collapse}
th,td{text-align:start;padding:10px 14px;border-bottom:1px solid var(--line-2);white-space:nowrap}
th{color:var(--muted);font-weight:600;font-size:12.5px;background:var(--panel-2);position:sticky;top:0}
tbody tr:last-child td{border-bottom:0}
td.num{font-variant-numeric:tabular-nums}
tr.click{cursor:pointer}
tr.click:hover td{background:var(--panel-2)}
.phone{direction:ltr;text-align:right;font-variant-numeric:tabular-nums;font-weight:550}
.empty{color:var(--muted);text-align:center;padding:38px 16px}
.empty svg{width:34px;height:34px;opacity:.5;display:block;margin:0 auto 8px}
.pager{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:10px 14px;border-top:1px solid var(--line-2);font-size:13.5px;color:var(--muted)}

/* forms */
.grid2{display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:14px}
label.f{display:flex;flex-direction:column;gap:5px;font-size:13px;color:var(--muted);font-weight:550}
label.f input,label.f select,label.f textarea{color:var(--ink);font-size:15px;font-weight:400}
label.chk{display:flex;gap:9px;align-items:center;cursor:pointer}
pre{background:var(--panel-2);border:1px solid var(--line-2);border-radius:10px;padding:12px 14px;direction:ltr;text-align:left;overflow-x:auto;margin:8px 0;font-size:13px;line-height:1.6;white-space:pre-wrap;word-break:break-all;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace}
code{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;background:var(--line-2);padding:2px 7px;border-radius:6px;font-size:13.5px}

/* dialogs */
dialog{border:0;border-radius:18px;background:var(--panel);color:var(--ink);padding:0;width:min(720px,calc(100vw - 24px));max-height:88vh;box-shadow:var(--shadow-lg)}
dialog.narrow{width:min(440px,calc(100vw - 24px))}
dialog::backdrop{background:rgba(12,15,30,.45);backdrop-filter:blur(2px)}
dialog[open]{animation:pop .16s ease-out}
@keyframes pop{from{opacity:0;transform:translateY(8px) scale(.98)}to{opacity:1;transform:none}}
.dlg-head{display:flex;align-items:center;gap:10px;padding:16px 20px;border-bottom:1px solid var(--line-2)}
.dlg-head h2{margin:0;font-size:17px;margin-inline-end:auto;display:flex;align-items:center;gap:8px;flex-wrap:wrap}
dialog[open]{display:flex;flex-direction:column}
dialog.wide{width:min(940px,calc(100vw - 24px))}
.dlg-head,.dlg-foot{flex:none}
.dlg-body{padding:18px 20px;overflow:auto;flex:1 1 auto;min-height:0}
[hidden]{display:none !important}
.dlg-foot{display:flex;gap:8px;flex-wrap:wrap;justify-content:flex-start;padding:14px 20px;border-top:1px solid var(--line-2);background:var(--panel-2)}
.note-box{display:flex;gap:10px;align-items:flex-start;padding:11px 13px;border-radius:12px;font-size:14px;margin-bottom:14px}
.note-box.danger{background:var(--danger-soft);color:var(--danger)}
.note-box.info{background:var(--accent-soft);color:var(--ink-2)}
.note-box.gold{background:var(--gold-soft);color:var(--ink-2)}
.note-box.ok{background:var(--ok-soft);color:var(--ink-2)}


/* login */
.login{min-height:100vh;display:grid;place-items:center;padding:16px;background:radial-gradient(1200px 500px at 50% -10%,var(--accent-soft),transparent)}
.login-card{width:min(400px,100%);background:var(--panel);border:1px solid var(--line);border-radius:20px;box-shadow:var(--shadow-lg);padding:28px}
.login-card .brand-mark{width:52px;height:52px;border-radius:15px;margin-bottom:14px}
.login-card .brand-mark svg{width:26px;height:26px}
.login-card h1{margin:0 0 4px;font-size:22px}
.login-card input{width:100%;font-size:16px;padding:12px 14px;margin:18px 0 10px;text-align:center;letter-spacing:3px}
.login-card .btn{width:100%;padding:12px}

/* toast */
#toast{position:fixed;bottom:22px;left:50%;transform:translate(-50%,12px);background:var(--ink);color:var(--bg);padding:10px 18px;border-radius:12px;opacity:0;transition:opacity .2s,transform .2s;pointer-events:none;z-index:50;display:flex;gap:8px;align-items:center;box-shadow:var(--shadow-lg);font-weight:550}
#toast.on{opacity:1;transform:translate(-50%,0)}
#toast.bad{background:var(--danger);color:#fff}
.skel{height:14px;border-radius:7px;background:linear-gradient(90deg,var(--line-2),var(--line),var(--line-2));background-size:200% 100%;animation:sk 1.2s infinite linear;margin:12px 0}
@keyframes sk{to{background-position:-200% 0}}
@media (max-width:700px){
  main{padding:12px 10px 50px}.top-in{padding:8px 12px}
  th,td{padding:9px 10px}.hide-sm{display:none}
  .brand small{display:none}
  .stats{grid-template-columns:1fr 1fr;gap:8px}.stats .hero,.stats .stat:last-child{grid-column:1/-1}
  .stat{padding:11px 12px;gap:10px}.stat .ico{width:34px;height:34px;border-radius:10px}.stat .ico svg{width:18px;height:18px}.stat span{font-size:12px}
  .card-h .btn{flex:1}
}
/* this page */
[hidden]{display:none!important}
.chat{display:flex;flex-direction:column;gap:10px;margin-bottom:12px}
.bubble{max-width:85%;padding:10px 14px;border-radius:14px;white-space:pre-wrap;word-wrap:break-word;line-height:1.6}
.bubble.q{align-self:flex-start;background:var(--accent);color:var(--accent-ink);border-end-start-radius:4px}
.bubble.a{align-self:flex-end;background:var(--panel-2);border:1px solid var(--line);border-end-end-radius:4px}
.bubble.e{align-self:flex-end;background:var(--danger-soft);color:var(--danger)}
.bubble .meta{display:block;font-size:11.5px;opacity:.7;margin-top:4px}
.msg{padding:12px 18px;border-bottom:1px solid var(--line-2)}
.msg:last-child{border-bottom:0}
.msg-h{display:flex;gap:8px;align-items:center;flex-wrap:wrap;font-size:13px;color:var(--muted);margin-bottom:6px}
.msg-q{font-weight:600;white-space:pre-wrap}
.msg-a{color:var(--ink-2);white-space:pre-wrap;margin-top:4px}
/* long words and addresses (a link in an error) wrap inside their box, and never widen the page on a phone */
.msg,.msg-a,.msg-q,.msg-h,.card-b,.note-box,.small,td,th{overflow-wrap:anywhere;word-break:break-word;min-width:0}
.msg-a.err{color:var(--danger)}
.player{top:auto;right:auto;height:auto;margin:0;overflow:visible;color:inherit;position:fixed;bottom:14px;left:50%;transform:translateX(-50%);width:min(760px,calc(100vw - 20px));background:var(--panel);border:1px solid var(--line);border-radius:16px;box-shadow:var(--shadow-lg);padding:10px 14px;z-index:40;display:flex;flex-direction:column;gap:6px}
.player-top{display:flex;align-items:center;gap:8px;min-width:0}
.player-t{flex:1;min-width:0;font-weight:600;font-size:14px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.player-t small{display:block;font-weight:400;color:var(--muted);font-size:12px}
.player .pp{width:40px;height:40px;border-radius:50%;background:var(--accent);border:0;color:var(--accent-ink);display:grid;place-items:center;cursor:pointer;flex:none}
.player .pp svg{width:18px;height:18px;fill:currentColor;stroke:none}
.player-seek{display:flex;align-items:center;gap:8px;font-size:12px;color:var(--muted);font-variant-numeric:tabular-nums;direction:ltr}
.player-seek input{flex:1;accent-color:var(--accent);padding:0;border:0;height:18px;background:none}
.player .spd{min-width:44px;font-variant-numeric:tabular-nums}
body.has-player main{padding-bottom:130px}
.answer-box{margin-top:8px;padding:9px 12px;border-inline-start:3px solid var(--ok);background:var(--ok-soft);border-radius:8px;white-space:pre-wrap;font-size:14px}
.answer-box b{display:flex;gap:6px;align-items:center;font-size:12.5px;color:var(--ok);margin-bottom:3px}
.reply-row{margin-top:8px}
textarea{width:100%;resize:vertical;line-height:1.6}
.section-t{font-weight:700;font-size:14px;margin:18px 0 10px;color:var(--ink-2);display:flex;gap:8px;align-items:center}
.section-t:first-child{margin-top:0}
.switch{display:flex;gap:10px;align-items:flex-start;padding:10px 12px;border:1px solid var(--line);border-radius:12px;cursor:pointer}
.switch input{margin-top:3px}
.switch b{display:block;font-size:14.5px}
.switch span{font-size:13px;color:var(--muted)}
.save-bar{position:sticky;bottom:0;background:color-mix(in srgb,var(--panel) 92%,transparent);backdrop-filter:blur(8px);border-top:1px solid var(--line);padding:12px 18px;display:flex;gap:10px;align-items:center;border-radius:0 0 var(--radius) var(--radius)}
.dot{width:9px;height:9px;border-radius:50%;display:inline-block;background:var(--muted)}
.dot.ok{background:var(--ok)}.dot.bad{background:var(--danger)}
@media (max-width:700px){.msg{padding-inline:14px}.bubble{max-width:95%}}
.filters{display:flex;gap:10px;flex-wrap:wrap;align-items:center;width:100%}
.filters select{max-width:100%}
.filters input[type=search]{flex:1;min-width:180px}
.sys-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(280px,1fr));gap:14px;margin-bottom:14px}
.sys-grid .card{margin:0}
.sys-card:hover{border-color:var(--accent)}
.sys-stats{display:grid;grid-template-columns:repeat(4,1fr);gap:6px;margin:12px 0 10px;text-align:center}
.sys-stats div{background:var(--line-2);border-radius:10px;padding:8px 4px}
.sys-stats b{display:block;font-size:18px}
.sys-stats span{font-size:11.5px;color:var(--muted)}
.act-day{font-weight:650;color:var(--muted);font-size:12.5px;margin:14px 0 6px;padding-bottom:4px;border-bottom:1px solid var(--line)}
.act-day:first-child{margin-top:0}
.act{display:flex;gap:10px;align-items:flex-start;padding:7px 0}
.act .grow{min-width:0;overflow-wrap:anywhere}
.act-ic{flex:none;width:30px;height:30px;border-radius:50%;display:grid;place-items:center;background:var(--line-2);color:var(--muted)}
.act-ic svg{width:16px;height:16px}
.act-ic.ok{background:color-mix(in srgb,var(--ok, #16a34a) 15%,transparent);color:var(--ok, #16a34a)}
.act-ic.gold{background:color-mix(in srgb,#d97706 15%,transparent);color:#d97706}
.act-ic.danger{background:color-mix(in srgb,var(--danger, #dc2626) 15%,transparent);color:var(--danger, #dc2626)}
.conv{display:flex;gap:12px;padding:13px 18px;border-bottom:1px solid var(--line-2);cursor:pointer;align-items:flex-start;transition:background .12s}
.conv:hover{background:var(--panel-2)}
.conv:last-child{border-bottom:0}
.av{width:40px;height:40px;border-radius:12px;display:grid;place-items:center;flex:none}
.conv-b{flex:1;min-width:0}
.conv-m{display:flex;gap:6px;align-items:center;flex-wrap:wrap;font-size:13px;color:var(--muted);margin-bottom:3px}
.conv-t{font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.conv-l{color:var(--muted);font-size:13.5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;margin-top:2px}
.conv-side{font-size:12.5px;color:var(--muted);white-space:nowrap;display:flex;flex-direction:column;gap:5px;align-items:flex-end}
.thread{padding:16px 18px}
.turn-tools{display:flex;gap:6px;align-items:center;flex-wrap:wrap;font-size:12px;color:var(--muted)}
.bubble.q .turn-tools{color:inherit;opacity:.85}
.bubble.q .btn{background:rgba(255,255,255,.16);border-color:transparent;color:inherit}
.sys-line{align-self:center;font-size:12.5px;color:var(--muted);background:var(--line-2);border-radius:999px;padding:3px 12px;display:flex;gap:6px;align-items:center}
@media (max-width:700px){.conv{padding-inline:14px}.conv-side{display:none}.thread{padding-inline:12px}}
</style>
</head>
<body>
<div id="app"></div>
<dialog id="dlg"></dialog>
<dialog id="ask" class="narrow"></dialog>
<div id="toast"></div>
<script>
/* written in old JavaScript on purpose: it runs on any browser, also one too old for the page itself, and shows
   the error (and sends it to the server log) instead of a white page */
(function () {
  var sent = 0;
  function report(m, bar) {
    try {
      if (bar) {
        var d = document.getElementById('fatalErr');
        if (!d) { d = document.createElement('div'); d.id = 'fatalErr'; d.setAttribute('dir', 'rtl'); d.style.cssText = 'position:fixed;top:0;left:0;right:0;z-index:99999;background:#b00020;color:#fff;padding:12px 14px;font:14px/1.5 sans-serif;white-space:pre-wrap;max-height:60vh;overflow:auto'; (document.body || document.documentElement).appendChild(d); }
        d.textContent = 'תקלה בדף (כדאי לצלם ולשלוח): ' + m + '\nדפדפן: ' + navigator.userAgent;
      }
    } catch (e) { /* nothing more to do */ }
    try {
      if (sent++ > 5) return;
      var x = new XMLHttpRequest();
      x.open('POST', location.pathname.replace(/[^\/]*$/, '') + 'api/client-error');
      x.setRequestHeader('Content-Type', 'application/json');
      x.send(JSON.stringify({ m: String(m).slice(0, 1500), ua: navigator.userAgent, at: location.hash }));
    } catch (e) { /* nothing more to do */ }
  }
  window.onerror = function (msg, src, line, col, err) { report(msg + ' (' + line + ':' + col + ')' + (err && err.stack ? '\n' + String(err.stack).slice(0, 600) : ''), true); };
  window.addEventListener('unhandledrejection', function (e) { var r = e && e.reason; if (r && r.stale) { if (e.preventDefault) e.preventDefault(); return; } report('Promise: ' + (r && (r.stack || r.message) || r), false); });
})();
</script>
<script>
'use strict';
const BASE = location.pathname.replace(/[^/]*$/, '');
const API = BASE + 'api/';
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const store = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch {} } };
const num = (n) => Number(n || 0).toLocaleString('he-IL');
const fmtDate = (s) => s ? new Date(s * 1000).toLocaleString('he-IL', { timeZone: 'Asia/Jerusalem', day: 'numeric', month: 'numeric', year: '2-digit', hour: '2-digit', minute: '2-digit' }) : '';
function ago(s) {
  if (!s) return '';
  const d = Math.floor(Date.now() / 1000) - s;
  if (d < 60) return 'עכשיו';
  if (d < 3600) return 'לפני ' + Math.floor(d / 60) + ' דק׳';
  if (d < 86400) return 'לפני ' + Math.floor(d / 3600) + ' שע׳';
  if (d < 86400 * 7) { const n = Math.floor(d / 86400); return n === 1 ? 'אתמול' : 'לפני ' + n + ' ימים'; }
  return fmtDate(s).split(',')[0];
}

const PATHS = {
  users: 'M16 19v-1a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v1M9.5 10a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM21 19v-1a4 4 0 0 0-3-3.9M16 3.1a3.5 3.5 0 0 1 0 6.8',
  chat: 'M4 5h16v11H9l-5 4zM8 9h8M8 12h5',
  home: 'M4 11l8-7 8 7v9H4zM10 20v-6h4v6',
  ban: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM5.7 5.7l12.6 12.6',
  sliders: 'M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1M15 4v4M9 10v4M17 16v4',
  plus: 'M12 5v14M5 12h14',
  search: 'M11 18a7 7 0 1 1 0-14 7 7 0 0 1 0 14zM20 20l-4-4',
  logout: 'M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 8l-4 4 4 4M6 12h10',
  trash: 'M4 7h16M10 11v6M14 11v6M9 7V4h6v3M6 7l1 13h10l1-13',
  folder: 'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z', edit: 'M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16v4z',
  spark: 'M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8zM19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8z',
  week: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4M8 14h2M14 14h2',
  today: 'M12 3v2M12 19v2M4.2 4.2l1.4 1.4M18.4 18.4l1.4 1.4M3 12h2M19 12h2M4.2 19.8l1.4-1.4M18.4 5.6l1.4-1.4M12 8a4 4 0 1 1 0 8 4 4 0 0 1 0-8z',
  copy: 'M9 9h11v11H9zM5 15H4V4h11v1',
  check: 'M5 12l5 5 9-10', x: 'M6 6l12 12M18 6L6 18', send: 'M4 12l16-8-6 16-2-7z',
  key: 'M14.5 9.5a4.5 4.5 0 1 1-1.3 3.2M13.2 12.7L4 22M7 19l2 2M9 17l2 2',
  shield: 'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z', phone: 'M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z',
  lock: 'M6 11h12v10H6zM8 11V7a4 4 0 0 1 8 0v4', info: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 11v5M12 8h.01',
  phone: 'M6.5 3h3l1.5 4.5-2 1.5a11 11 0 0 0 6 6l1.5-2 4.5 1.5v3a2 2 0 0 1-2 2A16 16 0 0 1 4.5 5a2 2 0 0 1 2-2z',
  mail: 'M3 6h18v12H3zM3 7l9 6 9-6',
  alert: 'M12 3l9.5 17h-19zM12 10v4M12 17.5v.01',
  info: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 11v6M12 7.5v.01',
  send: 'M8 5v14l11-7z',
  x: 'M6 6l12 12M18 6L6 18',
  bell: 'M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 20a2 2 0 0 0 4 0',
  back: 'M9 6l6 6-6 6',
  menu: 'M4 7h16M4 12h16M4 17h16',
  pause: 'M8 5h3v14H8zM13 5h3v14h-3z',
  back10: 'M4 12a8 8 0 1 0 2.4-5.7M4 4v4h4',
  fwd10: 'M20 12a8 8 0 1 1-2.4-5.7M20 4v4h-4',
  down: 'M12 4v11M7 10l5 5 5-5M5 20h14',
  reset: 'M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5', alert: 'M12 4l9 16H3zM12 10v4M12 17h.01',
};
const ic = (n, extra = '') => '<svg class="i" viewBox="0 0 24 24" aria-hidden="true"' + extra + '><path d="' + PATHS[n] + '"/></svg>';

let token = store.get('ai_token');
const state = { setup: '', rules: '', tab: store.get('ai_tab') || 'home', q: '', status: 'all', phone: '', offset: 0, via: 'all', conv: '', pq: '', pfilter: 'all' };
const PER_OPTS = [['day', 'ביום'], ['week', 'בשבוע (מיום ראשון)'], ['month', 'בחודש'], ['ever', 'בכל הזמן'], ['rolling', 'בפרק זמן מתגלגל']];
const STATUS = { default: ['רגיל', ''], allowed: ['מורשה', 'ok'], blocked: ['חסום', 'danger'] };

function perText(per) {
  if (!per) return '';
  const m = /^(\d+)([mhd])$/.exec(per);
  if (m) return 'ב-' + m[1] + ' ' + ({ m: 'דקות', h: 'שעות', d: 'ימים' })[m[2]] + ' אחרונים';
  return ({ day: 'ליום', week: 'לשבוע', month: 'לחודש', ever: 'בסך הכל' })[per] || per;
}
function perPicker(id, value, allowEmpty) {
  const m = /^(\d+)([mhd])$/.exec(value || '');
  const kind = !value ? '' : m ? 'rolling' : value;
  return '<div class="row" data-per="' + id + '"><select data-k>' + (allowEmpty ? '<option value=""' + (kind === '' ? ' selected' : '') + '>כמו בהגדרה הכללית</option>' : '') +
    PER_OPTS.map(([v, t]) => '<option value="' + v + '"' + (v === kind ? ' selected' : '') + '>' + t + '</option>').join('') + '</select>' +
    '<span data-roll class="row"' + (kind === 'rolling' ? '' : ' hidden') + '><input data-n type="number" min="1" max="9999" style="width:90px" value="' + (m ? m[1] : 24) + '">' +
    '<select data-u>' + [['m', 'דקות'], ['h', 'שעות'], ['d', 'ימים']].map(([v, t]) => '<option value="' + v + '"' + ((m ? m[2] : 'h') === v ? ' selected' : '') + '>' + t + '</option>').join('') + '</select></span></div>';
}
function wirePer(root) {
  $$('[data-per]', root).forEach((el) => { const k = $('[data-k]', el); k.onchange = () => { $('[data-roll]', el).hidden = k.value !== 'rolling'; }; });
}
function readPer(root, id) {
  const el = $('[data-per="' + id + '"]', root);
  const k = $('[data-k]', el).value;
  return k === 'rolling' ? Math.max(1, Math.min(9999, parseInt($('[data-n]', el).value, 10) || 1)) + $('[data-u]', el).value : k;
}

function toast(msg, bad) {
  const t = $('#toast');
  t.className = bad ? 'bad' : '';
  t.innerHTML = ic(bad ? 'x' : 'check') + '<span>' + esc(msg) + '</span>';
  requestAnimationFrame(() => t.classList.add('on'));
  clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('on'), 2800);
}
// a fault of the page itself (not a message from the server): said plainly, and sent to the server log with its place in the code
const fail = (err) => {
  if (err && err.stale) return; // a load of a screen that was left: nothing to say
  const bug = err instanceof TypeError || err instanceof ReferenceError || err instanceof RangeError;
  if (!bug) return toast((err && err.message) || String(err), true);
  toast('תקלה בממשק (נרשמה אצלנו). נסו שוב, ואם חוזר: רעננו את הדף', true);
  try { fetch(API + 'client-error', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ m: String(err.message) + '\n' + String(err.stack || '').slice(0, 900), ua: navigator.userAgent, at: location.hash + ' · ' + (document.querySelector('dialog[open]') ? 'dialog open' : '') }) }); } catch (e) { /* nothing more */ }
};

// every move to another tab or section gets a new number: a page load that comes back after the move is
// dropped quietly (it would draw into a screen that is no longer there). Actions (not GET) always finish.
let viewGen = 0;
class Stale extends Error { constructor() { super('stale'); this.stale = true; } }
async function api(path, { method = 'GET', body, keep = false } = {}) {
  const gen = viewGen;
  const res = await fetch(API + path, { method, headers: { ...(token ? { Authorization: 'Bearer ' + token } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const data = (res.headers.get('Content-Type') || '').includes('json') ? await res.json() : await res.text();
  if (res.status === 401 && path !== 'login' && path !== 'password') { logout(); throw new Error(data.error || 'יש להתחבר מחדש'); }
  if (!res.ok) throw new Error(data.error || 'שגיאה');
  if (method === 'GET' && !keep && gen !== viewGen && !document.querySelector('dialog[open]')) throw new Stale();
  return data;
}

function ask({ title, text = '', ok = 'אישור', danger = false }) {
  return new Promise((resolve) => {
    const d = $('#ask');
    playerOut(d);
    d.innerHTML = '<form method="dialog"><div class="dlg-head"><h2>' + esc(title) + '</h2></div><div class="dlg-body">' + (text ? '<p style="margin-top:0">' + text + '</p>' : '') + '</div>' +
      '<div class="dlg-foot"><button class="btn ' + (danger ? 'danger solid' : 'primary') + '" value="ok">' + esc(ok) + '</button><button class="btn" value="cancel">ביטול</button></div></form>';
    d.onclose = () => resolve(d.returnValue === 'ok');
    d.returnValue = '';
    d.showModal();
    playerFront();
  });
}

function dialog(title, body, foot = '') {
  const d = $('#dlg');
  d.classList.remove('wide');
  playerOut(d);
  d.innerHTML = '<div class="dlg-head"><h2>' + title + '</h2><button class="btn ghost icon" data-close title="סגירה">' + ic('x') + '</button></div><div class="dlg-body">' + body + '</div>' + (foot ? '<div class="dlg-foot">' + foot + '</div>' : '');
  d.querySelector('[data-close]').onclick = () => d.close();
  if (!d.open) d.showModal();
  playerFront();
  return d;
}

function logout() { token = null; store.set('ai_token', null); render(); }

// ------------------------------------------------------------------ login
// ------------------------------------------------------------------ the address follows the page
// #tab, #setup/<section>, #messages/<conversation>, and the messages filters as ?status=… : a refresh, a shared link
// and the back button all land in the same place, at the same scroll position.
function hashOf() {
  let h = state.tab;
  const sub = state.tab === 'setup' ? state.setup : state.tab === 'rules' ? state.rules : state.tab === 'systems' ? state.systems : state.tab === 'messages' ? state.conv : '';
  if (sub) h += '/' + encodeURIComponent(sub);
  if (state.tab === 'messages' && !state.conv) {
    const q = new URLSearchParams();
    if (state.status === 'error') q.set('status', 'error');
    if (state.via !== 'all') q.set('via', state.via);
    if (state.phone) q.set('phone', state.phone);
    if (state.q) q.set('q', state.q);
    if (state.offset) q.set('offset', state.offset);
    if (String(q)) h += '?' + q;
  }
  if (state.tab === 'systems' && state.act) {
    const q = new URLSearchParams();
    for (const k of ['system', 'kind', 'via', 'q', 'offset']) if (state.act[k]) q.set(k, state.act[k]);
    if (String(q)) h += '?' + q;
  }
  return '#' + h;
}
/** Writes the current place into the address: a new history entry when the place changed, else replaced. */
function syncHash() {
  viewGen++;
  const h = hashOf();
  if (location.hash === h) return;
  const page = (x) => x.replace(/\?.*$/, '');
  if (page(location.hash) !== page(h)) history.pushState(null, '', h); else history.replaceState(null, '', h);
}
/** Reads the place from the address into the state; false when there is none. */
function readHash() {
  const raw = location.hash.replace(/^#/, '');
  if (!raw) return false;
  const [path, query] = raw.split('?');
  const [tab, ...rest] = path.split('/');
  if (!TABS.some((t) => t[0] === tab)) return false;
  const sub = decodeURIComponent(rest.join('/'));
  state.tab = tab;
  if (tab === 'setup') state.setup = sub;
  if (tab === 'rules') state.rules = sub;
  if (tab === 'systems') {
    state.systems = sub;
    const q = new URLSearchParams(query || '');
    state.act = { system: q.get('system') || '', kind: q.get('kind') || '', via: q.get('via') || '', q: q.get('q') || '', offset: +q.get('offset') || 0 };
  }
  if (tab === 'messages') {
    const q = new URLSearchParams(query || '');
    state.conv = sub; state.status = q.get('status') === 'error' ? 'error' : 'all'; state.via = q.get('via') || 'all';
    state.phone = q.get('phone') || ''; state.q = q.get('q') || ''; state.offset = +q.get('offset') || 0;
  }
  return true;
}
const scrollKey = () => 'ai_scroll' + location.hash;
let restoring = false;
/** After a view has drawn: back to where this address was scrolled to (a refresh or the back button). */
function restoreScroll() {
  if (!restoring) return;
  restoring = false;
  let y = 0;
  try { y = +sessionStorage.getItem(scrollKey()) || 0; } catch {}
  if (y) requestAnimationFrame(() => window.scrollTo(0, y));
}
let scrollTimer = 0;
window.addEventListener('scroll', () => { clearTimeout(scrollTimer); scrollTimer = setTimeout(() => { try { sessionStorage.setItem(scrollKey(), String(Math.round(window.scrollY))); } catch {} }, 150); }, { passive: true });
window.addEventListener('popstate', () => { if (!token || !readHash()) return; restoring = true; showTab(state.tab, true); });

function renderLogin(msg = '') {
  $('#app').innerHTML = '<div class="login"><div class="login-card"><div class="brand-mark">' + ic('spark') + '</div>' +
    '<h1>שיחה עם AI</h1><div class="muted">ממשק הניהול של השלוחה</div>' +
    '<form id="lf"><input id="pw" type="password" placeholder="סיסמה" autocomplete="current-password" required autofocus inputmode="numeric">' +
    '<button class="btn primary">' + ic('lock') + ' כניסה</button><p class="err" id="le">' + esc(msg) + '</p></form></div></div>';
  const f = $('#lf');
  f.onsubmit = async (e) => {
    e.preventDefault();
    const btn = f.querySelector('button'); btn.disabled = true;
    try { token = (await api('login', { method: 'POST', body: { password: $('#pw').value } })).token; store.set('ai_token', token); render(); }
    catch (err) { $('#le').textContent = err.message; btn.disabled = false; }
  };
}

// ------------------------------------------------------------------ shell
const TABS = [
  ['home', 'סקירה', 'home', 'פעילות'],
  ['messages', 'שיחות', 'chat', 'פעילות'],
  ['reports', 'פניות', 'alert', 'פעילות'],
  ['tzintuk', 'צינתוקים', 'bell', 'פעילות'],
  ['phones', 'לקוחות', 'users', 'לקוחות'],
  ['groups', 'קבוצות', 'users', 'לקוחות'],
  ['costs', 'עלויות', 'week', 'לקוחות'],
  ['systems', 'מערכות וטיוטות', 'phone', 'לקוחות'],
  ['rules', 'הגבלות והנחיות', 'shield', 'הגדרות'],
  ['setup', 'חיבור והגדרות', 'sliders', 'הגדרות'],
  ['songs', 'שירים', 'down', 'כלים'],
  ['jobs', 'עבודות ברקע', 'spark', 'כלים'],
  ['test', 'בדיקה מהדפדפן', 'spark', 'כלים'],
];

function render() {
  const code = new URLSearchParams(location.search).get('code');
  if (code) {
    history.replaceState(null, '', location.pathname + location.hash);
    api('login', { method: 'POST', body: { password: code } }).then((r) => { token = r.token; store.set('ai_token', token); render(); }).catch((e) => renderLogin(e.message));
    return;
  }
  if (!token) return renderLogin();
  let group = '';
  const nav = TABS.map(([k, t, i, g]) => {
    const head = g !== group ? '<div class="side-g">' + g + '</div>' : '';
    group = g;
    return head + '<button class="side-b" data-tab="' + k + '">' + ic(i) + '<span>' + t + '</span><span class="badge" data-count="' + k + '" hidden></span></button>';
  }).join('');
  $('#app').innerHTML = '<div class="shell" id="shell"><aside class="side"><div class="brand"><div class="brand-mark">' + ic('spark') + '</div><div>שיחה עם AI<small>שלוחת Gemini בטלפון</small></div></div>' +
    '<nav>' + nav + '</nav><div class="side-foot"><a class="side-b" href="chat" style="text-decoration:none">' + ic('spark') + '<span>צ׳אט AI חופשי</span></a><button class="side-b" id="out">' + ic('logout') + '<span>יציאה</span></button></div></aside>' +
    '<div class="scrim" id="scrim"></div><div class="content"><div class="bar"><div class="bar-in"><button class="btn ghost icon menu-btn" id="menu" aria-label="תפריט">' + ic('menu') + '</button><h1 id="ptitle"></h1><span class="grow"></span><span id="pactions"></span><button class="ver" id="ver" title="הגרסה שרצה עכשיו">גרסה…</button></div></div>' +
    '<main id="main"></main></div></div>';
  $('#out').onclick = logout;
  $('#menu').onclick = () => $('#shell').classList.toggle('open');
  $('#scrim').onclick = () => $('#shell').classList.remove('open');
  $$('[data-tab]').forEach((b) => { b.onclick = () => { if (b.dataset.tab === 'messages' && state.tab === 'messages') state.conv = ''; showTab(b.dataset.tab); }; });
  restoring = readHash();
  if (!restoring) history.replaceState(null, '', hashOf());
  showTab(state.tab, true);
  refreshCounts();
  showVersion();
  clearInterval(render.timer);
  render.timer = setInterval(refreshCounts, 60000);
}

/** The counters in the menu: open reports, failed tzintukim, blocked addresses. */
async function refreshCounts() {
  try {
    const c = await api('counts?seen_messages=' + (store.get('seen_messages') || 0) + '&seen_tzintuk=' + (store.get('seen_tzintuk') || 0), { keep: true });
    const set = (k, n, soft) => { const el = $('[data-count="' + k + '"]'); if (!el) return; el.hidden = !n; el.textContent = n > 99 ? '99+' : n; el.classList.toggle('soft', !!soft); };
    set('reports', c.reports_open);
    set('tzintuk', c.tz_failed);
    set('rules', c.mail_blocks, true);
    set('messages', c.errors_today);
    const m = $('[data-count="messages"]');
    if (m) { m.title = 'תקלות חדשות היום: ' + c.errors_today + ' (לחיצה מציגה אותן)'; m.onclick = (e) => { e.stopPropagation(); state.conv = ''; state.status = 'error'; state.offset = 0; showTab('messages'); }; }
    const r = $('[data-count="reports"]'); if (r) r.title = 'פניות פתוחות';
    const t = $('[data-count="tzintuk"]'); if (t) t.title = 'צינתוקים חדשים שנכשלו';
    const b = $('[data-count="rules"]'); if (b) b.title = 'כתובות מייל חסומות עכשיו';
  } catch (e) { /* the counters are only a help */ }
}

function showTab(tab, fromAddress) {
  if (!TABS.some((t) => t[0] === tab)) tab = 'home';
  state.tab = tab; store.set('ai_tab', tab); viewGen++;
  // opening the tab marks its faults as seen: the counter goes away until a new one comes
  if (tab === 'messages' || tab === 'tzintuk') { store.set('seen_' + tab, String(Math.floor(Date.now() / 1000))); const el = $('[data-count="' + tab + '"]'); if (el) el.hidden = true; }
  $$('[data-tab]').forEach((b) => b.classList.toggle('on', b.dataset.tab === tab));
  const t = TABS.find((x) => x[0] === tab);
  $('#ptitle').innerHTML = ic(t[2]) + esc(t[1]);
  $('#pactions').innerHTML = '';
  $('#shell').classList.remove('open');
  window.scrollTo(0, 0);
  $('#main').innerHTML = '<div class="card"><div class="card-b"><div class="skel"></div><div class="skel" style="width:70%"></div></div></div>';
  if (!fromAddress) syncHash();
  ({ home: viewHome, messages: viewMessages, reports: viewReports, costs: viewCosts, tzintuk: viewTzintuk, phones: viewPhones, groups: viewGroups, rules: viewRules, test: viewTest, songs: viewSongs, jobs: viewJobs, systems: viewSystems, setup: viewSetup })[tab]().then(restoreScroll, fail);
}

const phoneLabel = (phone, name) => '<span class="phone">' + esc(phone) + '</span>' + (name ? ' <span class="muted small">' + esc(name) + '</span>' : '');
function msgItem(m, { del = false } = {}) {
  return '<div class="msg"><div class="msg-h">' + ic('phone', ' style="width:14px;height:14px"') + '<button class="link" data-phone="' + esc(m.phone) + '">' + phoneLabel(m.phone, m.name) + '</button>' +
    '<span>' + fmtDate(m.at) + '</span>' + (m.ms ? '<span class="chip">' + (m.ms / 1000).toFixed(1) + ' שנ׳</span>' : '') +
    (m.status === 'error' ? '<span class="chip danger">תקלה</span>' : '') + (String(m.call_id || '').startsWith('mail:') ? '<span class="chip">מייל</span>' : '') + (m.hidden ? '<span class="chip warn" title="המתקשר ביקש למחוק את השיחה: ה-AI לא ניגש אליה יותר">נמחקה מהזיכרון</span>' : '') + (m.cut ? '<span class="chip warn" title="המתקשר ניתק לפני שהתשובה הסתיימה' + (m.cut === 2 ? '. בשיחה הבאה הוצע לו לשמוע אותה' : '') + '">ניתק באמצע התשובה</span>' : '') + '<span class="grow"></span>' +
    (m.speaker ? '<span class="chip">' + esc(m.speaker) + '</span>' : '') +
    (m.rec ? '<button class="btn ghost sm" data-play="' + m.id + '" title="השמעת ההקלטה">' + ic('send') + ' הקלטה</button>' : '') +
    (del ? '<button class="btn ghost icon sm" data-del="' + m.id + '" title="מחיקה">' + ic('trash') + '</button>' : '') + '</div>' +
    '<div class="msg-q">' + esc(m.question) + '</div>' +
    (m.status === 'error' ? '<div class="msg-a err">' + esc(m.error) + '</div>' : '<div class="msg-a">' + esc(m.answer) + '</div>') + '</div>';
}
// ------------------------------------------------------------------ the audio player (one, at the bottom)
const player = { a: null, url: '', name: '' };
const mmss = (t) => { t = Math.max(0, Math.floor(t || 0)); return Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0'); };
/**
 * The player over everything: an open window (dialog) covers the whole page and makes the rest unclickable,
 * so the player moves into the top open window, and back to the page when the windows close.
 */
/** Before a window's content is replaced: the player goes back to the page (it is not lost with the content). */
function playerOut(d) { const el = $('#player'); if (el && d.contains(el)) document.body.appendChild(el); }
function playerFront() {
  const el = $('#player');
  if (!el) return;
  const open = [$('#ask'), $('#dlg')].find((d) => d && d.open);
  const home = open || document.body;
  if (el.parentNode !== home) home.appendChild(el); // moving keeps the audio playing (the Audio is not in the page)
}
['ask', 'dlg'].forEach((id) => { const d = document.getElementById(id); if (d) d.addEventListener('close', () => setTimeout(playerFront, 0)); });
function playerBar() {
  let el = $('#player');
  if (el) return el;
  el = document.createElement('div');
  el.id = 'player'; el.className = 'player'; el.hidden = true;
  el.innerHTML = '<div class="player-top"><button class="pp" id="plPP" title="ניגון / השהיה">' + ic('send') + '</button>' +
    '<button class="btn ghost icon sm" id="plB" title="10 שניות אחורה">' + ic('back10') + '</button><button class="btn ghost icon sm" id="plF" title="10 שניות קדימה">' + ic('fwd10') + '</button>' +
    '<div class="player-t" id="plT"></div>' +
    '<button class="btn ghost sm spd" id="plS" title="מהירות">1×</button>' +
    '<a class="btn ghost icon sm" id="plD" title="הורדה">' + ic('down') + '</a>' +
    '<button class="btn ghost icon sm" id="plX" title="סגירה">' + ic('x') + '</button></div>' +
    '<div class="player-seek"><span id="plC">0:00</span><input type="range" id="plR" min="0" max="1000" value="0"><span id="plL">0:00</span></div>';
  document.body.appendChild(el);
  const a = new Audio();
  player.a = a;
  const icon = () => { $('#plPP').innerHTML = ic(a.paused ? 'send' : 'pause'); };
  let dragging = false;
  a.onplay = icon; a.onpause = icon; a.onended = icon;
  a.ontimeupdate = () => { $('#plC').textContent = mmss(a.currentTime); if (!dragging && a.duration) $('#plR').value = Math.round(a.currentTime / a.duration * 1000); };
  a.onloadedmetadata = () => { $('#plL').textContent = isFinite(a.duration) ? mmss(a.duration) : ''; };
  $('#plPP').onclick = () => { a.paused ? a.play().catch(fail) : a.pause(); };
  $('#plB').onclick = () => { a.currentTime = Math.max(0, a.currentTime - 10); };
  $('#plF').onclick = () => { a.currentTime = Math.min(a.duration || 0, a.currentTime + 10); };
  const R = $('#plR');
  R.oninput = () => { dragging = true; if (a.duration) $('#plC').textContent = mmss(R.value / 1000 * a.duration); };
  R.onchange = () => { if (a.duration) a.currentTime = R.value / 1000 * a.duration; dragging = false; };
  const speeds = [1, 1.25, 1.5, 2, 0.75];
  $('#plS').onclick = () => { const i = (speeds.indexOf(a.playbackRate) + 1) % speeds.length; a.playbackRate = speeds[i]; $('#plS').textContent = speeds[i] + '×'; };
  $('#plX').onclick = () => { a.pause(); el.hidden = true; document.body.classList.remove('has-player'); };
  document.addEventListener('keydown', (e) => { if (e.code === 'Space' && !el.hidden && !/INPUT|TEXTAREA|SELECT|BUTTON/.test(document.activeElement.tagName)) { e.preventDefault(); $('#plPP').click(); } });
  return el;
}
/** Plays a blob in the player: title, a line under it, and the file name for the download. */
function playBlob(blob, title, sub, name) {
  const el = playerBar();
  const a = player.a;
  a.pause();
  if (player.url) URL.revokeObjectURL(player.url);
  player.url = URL.createObjectURL(blob);
  a.src = player.url;
  a.playbackRate = Number(($('#plS').textContent || '1').replace('×', '')) || 1;
  $('#plT').innerHTML = esc(title || 'שמע') + (sub ? '<small>' + esc(sub) + '</small>' : '');
  $('#plD').href = player.url; $('#plD').download = name || 'audio.wav';
  $('#plR').value = 0; $('#plC').textContent = '0:00'; $('#plL').textContent = '';
  el.hidden = false; document.body.classList.add('has-player');
  playerFront();
  a.play().catch(() => {});
}
/** Fetches an audio file from the API (a recording, music, a draft) and plays it in the player. */
async function playUrl(btn, path, title, sub) {
  if (btn) btn.disabled = true;
  try {
    const res = await fetch(API + path, { headers: { Authorization: 'Bearer ' + token } });
    if (!res.ok) throw new Error(((await res.json().catch(() => ({}))).error) || 'שגיאה');
    playBlob(await res.blob(), title, sub, path.replace(/\/audio$/, '').replace(/\//g, '-') + '.wav');
  } catch (e) { fail(e); }
  if (btn) btn.disabled = false;
}
function wireMsgs(root, reload) {
  $$('[data-play]', root).forEach((b) => {
    b.onclick = () => playUrl(b, 'messages/' + b.dataset.play + '/audio', 'הקלטת השאלה', b.dataset.ptitle || '');
  });
  $$('[data-phone]', root).forEach((b) => { b.onclick = () => openPhone(b.dataset.phone); });
  $$('[data-del]', root).forEach((b) => {
    b.onclick = async () => {
      if (!(await ask({ title: 'מחיקת שאלה', text: 'למחוק את השאלה והתשובה? שאלה שנמחקה לא נספרת יותר במכסה.', ok: 'מחיקה', danger: true }))) return;
      try { await api('messages/' + b.dataset.del, { method: 'DELETE' }); toast('נמחק'); reload(); } catch (e) { fail(e); }
    };
  });
}

// ------------------------------------------------------------------ home
async function viewHome() {
  const s = await api('summary');
  const warn = [];
  if (!s.has_key) warn.push('<div class="note-box danger">' + ic('alert') + '<div>עדיין לא הוגדר מפתח Gemini, ולכן השלוחה לא יכולה לענות. מגדירים אותו בלשונית <button class="link" data-go="setup">חיבור והגדרות</button>.</div></div>');
  if (!s.enabled) warn.push('<div class="note-box gold">' + ic('info') + '<div>השלוחה סגורה כעת. מתקשרים שומעים "השירות סגור כעת". פותחים אותה בלשונית <button class="link" data-go="rules">הגבלות והנחיות</button>.</div></div>');
  $('#main').innerHTML = warn.join('') +
    '<div class="stats">' +
    '<div class="stat hero"><div class="ico">' + ic('chat') + '</div><div><b>' + num(s.today) + '</b><span>שאלות היום</span></div></div>' +
    '<div class="stat"><div class="ico t-accent">' + ic('week') + '</div><div><b>' + num(s.week) + '</b><span>שאלות השבוע</span></div></div>' +
    '<div class="stat"><div class="ico t-ok">' + ic('users') + '</div><div><b>' + num(s.phones_today) + '</b><span>טלפונים היום (' + num(s.phones_total) + ' בסך הכל)</span></div></div>' +
    '<div class="stat"><div class="ico t-gold">' + ic('today') + '</div><div><b>' + (s.avg_ms ? (s.avg_ms / 1000).toFixed(1) + ' שנ׳' : '–') + '</b><span>זמן תשובה ממוצע היום</span></div></div>' +
    '<div class="stat"><div class="ico t-danger">' + ic('alert') + '</div><div><b>' + num(s.errors_today) + '</b><span>תקלות היום</span></div></div>' +
    '</div>' +
    '<div class="card" id="liveCard"><div class="card-h"><h3>' + ic('phone') + ' מחוברים עכשיו לקו ה-AI <span class="chip" id="liveN">…</span></h3><span class="muted small" id="liveT"></span></div><div id="liveB"><div class="empty">בודק…</div></div></div>' +
    '<div class="card"><div class="card-h"><h3>' + ic('info') + ' מצב השלוחה</h3></div><div class="card-b row" style="gap:18px">' +
    '<span><span class="dot ' + (s.enabled ? 'ok' : 'bad') + '"></span> ' + (s.enabled ? 'פתוחה' : 'סגורה') + '</span>' +
    '<span><span class="dot ' + (s.has_key ? 'ok' : 'bad') + '"></span> ' + (s.has_key ? 'מחובר ל-Gemini' : 'אין מפתח Gemini') + '</span>' +
    '<span>מודל: <code>' + esc(s.model) + '</code></span>' +
    '<span>הרשאה: ' + (s.access === 'all' ? 'כל מספר מזוהה (חוץ מחסומים)' : 'רק מספרים מורשים') + '</span>' +
    '<span>' + num(s.total) + ' שאלות ב-' + num(s.calls) + ' שיחות מאז ההתחלה</span></div></div>' +
    '<div class="card"><div class="card-h"><h3>' + ic('chat') + ' שאלות אחרונות</h3><button class="btn sm" data-go="messages">לכל השיחות</button></div>' +
    (s.recent.length ? s.recent.map((m) => msgItem(m)).join('') : '<div class="empty">' + ic('chat') + 'עדיין לא נשאלו שאלות</div>') + '</div>';
  const media = await api('media').catch(() => []);
  if (media.length) {
    $('#main').insertAdjacentHTML('beforeend', '<div class="card"><div class="card-h"><h3>' + ic('today') + ' מוזיקה שנוצרה</h3></div>' + media.slice(0, 15).map((m) =>
      '<div class="msg"><div class="msg-h">' + phoneLabel(m.phone, m.name) + '<span>' + fmtDate(m.at) + '</span>' +
      ({ pending: '<span class="chip warn">בהכנה</span>', ready: '<span class="chip ok">מוכן</span>', error: '<span class="chip danger">נכשל</span>' }[m.status] || '') + '<span class="grow"></span>' +
      (m.status === 'ready' ? '<button class="btn ghost sm" data-mplay="' + m.id + '">' + ic('send') + ' השמעה</button>' : '') + '</div>' +
      '<div class="msg-q">' + esc(m.prompt) + '</div>' + (m.error ? '<div class="msg-a err">' + esc(m.error) + '</div>' : '') + '</div>').join('') + '</div>');
    $$('[data-mplay]').forEach((b) => { b.onclick = () => playUrl(b, 'media/' + b.dataset.mplay + '/audio', 'מוזיקה #' + b.dataset.mplay); });
  }
  $$('[data-go]').forEach((b) => { b.onclick = () => showTab(b.dataset.go); });
  wireMsgs($('#main'), viewHome);
  liveLoop();
}

// a newer version went live while this page is open: offered with a button, never reloaded by itself
const PAGE_BUILD = '__PAGE_BUILD__';
let updSkip = '';
async function checkUpdate() {
  if (!PAGE_BUILD || PAGE_BUILD.indexOf('PAGE_BUILD') >= 0 || !token) return;
  let v;
  try { v = await api('version', { keep: true }); } catch (e) { return; }
  if (!v.id || v.id === PAGE_BUILD || v.id === updSkip || $('#updBar')) return;
  const bar = document.createElement('div');
  bar.id = 'updBar';
  bar.innerHTML = ic('spark') + '<div class="grow"><b>יש גרסה חדשה' + (v.number ? ' (' + v.number + ')' : '') + '</b>' + (v.message ? '<div class="small muted">' + esc(String(v.message).split('\n')[0].slice(0, 140)) + '</div>' : '') + '</div>' +
    '<button class="btn sm primary" id="updGo" type="button">' + ic('reset') + ' עדכון</button><button class="btn sm ghost" id="updLater" type="button">אחר כך</button>';
  document.body.appendChild(bar);
  $('#updGo').onclick = () => location.reload();
  $('#updLater').onclick = () => { updSkip = v.id; bar.remove(); }; // asked again only for a version newer than this one
}
setInterval(checkUpdate, 180000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) checkUpdate(); });

// which version of the site is live, and when it was published (stamped on deploy)
async function showVersion() {
  const b = $('#ver');
  if (!b) return;
  const when = (ms) => ms ? new Date(ms).toLocaleString('he-IL', { timeZone: 'Asia/Jerusalem', day: 'numeric', month: 'numeric', year: '2-digit', hour: '2-digit', minute: '2-digit' }) : 'לא ידוע';
  const ago = (ms) => { const m = Math.round((Date.now() - ms) / 60000); return m < 1 ? 'עכשיו' : m < 60 ? 'לפני ' + m + ' דק׳' : m < 1440 ? 'לפני ' + Math.round(m / 60) + ' שע׳' : 'לפני ' + Math.round(m / 1440) + ' ימים'; };
  try {
    const v = await api('version', { keep: true });
    const fresh = v.deployed_at && Date.now() - v.deployed_at < 3600000;
    b.className = 'ver' + (fresh ? ' fresh' : '');
    b.innerHTML = ic('spark') + '<b>גרסה ' + (v.number || '?') + '</b><span>· פורסמה ' + (v.deployed_at ? when(v.deployed_at) + ' · ' + ago(v.deployed_at) : 'לא ידוע') + '</span>';
    b.onclick = () => dialog('גרסה ' + (v.number || '?'), '<div class="kv"><div><b>מספר גרסה:</b> ' + (v.number || '?') + '</div>' +
      '<div><b>פורסמה באתר:</b> ' + when(v.deployed_at) + (v.deployed_at ? ' (' + ago(v.deployed_at) + ')' : '') + '</div>' +
      '<div><b>מה השתנה:</b> ' + (v.message ? esc(v.message) : 'לא ידוע') + '</div></div>' +
      ((v.history || []).length > 1 ? '<h4 style="margin:14px 0 6px">גרסאות קודמות</h4>' + v.history.map((h) => '<div class="msg"><div class="msg-h"><b>גרסה ' + h.n + '</b><span class="muted small">' + when(h.deployed_at) + '</span></div>' +
        (h.message ? '<div class="msg-q">' + esc(h.message) + '</div>' : '') + '</div>').join('') : ''));
  } catch (e) { b.textContent = 'גרסה לא ידועה'; }
}

// who is on the AI line now: asked every second while the home page is open (and the tab is shown)
let liveRun = 0;
function liveLoop() {
  const run = ++liveRun;
  const mmss = (s) => Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
  const tick = async () => {
    const card = $('#liveCard');
    if (run !== liveRun || !card) return; // another page, or drawn again
    if (!document.hidden) {
      try {
        const r = await api('live', { keep: true });
        if (run !== liveRun || !$('#liveCard')) return;
        $('#liveN').textContent = r.count;
        $('#liveT').textContent = 'מתעדכן כל שנייה · ' + new Date(r.at).toLocaleTimeString('he-IL') + (r.other ? ' · ' + r.other + ' בשלוחות אחרות (לא מוצגים)' : '');
        $('#liveB').innerHTML = r.calls.length ? r.calls.map((c) => '<div class="msg"><div class="msg-h"><span class="dot ok"></span>' + phoneLabel(c.phone, c.name) +
          '<span class="chip">' + mmss(c.seconds) + '</span><span class="chip">' + c.questions + ' שאלות</span><span class="muted small" dir="ltr">' + esc(c.path) + '</span></div>' +
          (c.last_q ? '<div class="msg-q">' + esc(c.last_q) + '</div>' + (c.last_a ? '<div class="msg-a' + (c.last_status === 'error' ? ' err' : '') + '">' + esc(c.last_a.slice(0, 300)) + '</div>' : '<div class="muted small">ממתין לתשובה…</div>') : '<div class="muted small">עוד לא שאל</div>') + '</div>').join('')
          : '<div class="empty">' + ic('phone') + 'אין כרגע מחוברים לקו ה-AI</div>';
      } catch (e) { $('#liveT').textContent = 'שגיאה: ' + (e.message || e); }
    }
    setTimeout(tick, 1000);
  };
  tick();
}

// ------------------------------------------------------------------ conversations
const VIA = { phone: ['טלפון', 'phone', 't-accent'], email: ['מייל', 'mail', 't-gold'] };
const span = (a, b) => { const d = Math.max(0, b - a); return d < 60 ? '' : d < 3600 ? Math.round(d / 60) + ' דק׳' : (d / 3600).toFixed(1) + ' שע׳'; };
async function viewMessages() {
  syncHash();
  if (state.conv) return viewThread(state.conv);
  const qs = new URLSearchParams({ offset: state.offset });
  if (state.q) qs.set('q', state.q);
  if (state.phone) qs.set('phone', state.phone);
  if (state.via !== 'all') qs.set('via', state.via);
  if (state.status === 'error') qs.set('status', 'error');
  const [r, clients] = await Promise.all([api('conversations?' + qs), api('conversations/clients').catch(() => [])]);
  const main = $('#main');
  const cur = clients.find((c) => c.phone === state.phone);
  main.innerHTML = '<div class="card"><div class="card-h"><div class="filters">' +
    '<div class="search">' + ic('search') + '<input id="mq" placeholder="חיפוש בשיחות: מילה, שם או מספר" value="' + esc(state.q) + '"></div>' +
    '<select id="mcl"><option value="">כל הלקוחות</option>' + clients.map((c) => '<option value="' + esc(c.phone) + '"' + (c.phone === state.phone ? ' selected' : '') + '>' +
      esc((c.name ? c.name + ' · ' : '') + c.phone) + ' (' + c.convs + ')</option>').join('') + (state.phone && !cur ? '<option selected value="' + esc(state.phone) + '">' + esc(state.phone) + '</option>' : '') + '</select>' +
    '<div class="seg">' + [['all', 'הכל'], ['phone', 'טלפון'], ['email', 'מייל']].map(([k, t]) => '<button data-via="' + k + '"' + (state.via === k ? ' class="on"' : '') + '>' + t + '</button>').join('') + '</div>' +
    '<div class="seg">' + [['all', 'כל השיחות'], ['error', 'עם תקלות']].map(([k, t]) => '<button data-st="' + k + '"' + ((state.status === 'error' ? 'error' : 'all') === k ? ' class="on"' : '') + '>' + t + '</button>').join('') + '</div>' +
    '</div></div>' +
    (cur ? '<div class="msg"><div class="msg-h">' + ic('users') + ' <b style="color:var(--ink)">' + esc(cur.name || cur.phone) + '</b> ' + phoneLabel(cur.phone) + '<span>' + num(cur.convs) + ' שיחות' + (cur.mails ? ', מהן ' + num(cur.mails) + ' שאלות במייל' : '') + '</span><span>אחרונה ' + ago(cur.last) + '</span><span class="grow"></span>' +
      '<button class="btn sm" data-phone="' + esc(cur.phone) + '">' + ic('edit') + ' כרטיס הלקוח</button></div></div>' : '') +
    (r.rows.length ? r.rows.map((c) => {
      const v = VIA[c.via];
      return '<div class="conv" data-conv="' + esc(c.k) + '"><div class="av ' + v[2] + '">' + ic(v[1]) + '</div><div class="conv-b">' +
        '<div class="conv-m"><b style="color:var(--ink)">' + esc(c.name || c.phone) + '</b>' + (c.name ? phoneLabel(c.phone) : '') + '<span>·</span><span>' + v[0] + '</span>' +
        (c.errors ? '<span class="chip danger">' + c.errors + ' תקלות</span>' : '') + (c.hidden ? '<span class="chip warn">נמחקה מהזיכרון</span>' : '') + (c.recs ? '<span class="chip">' + ic('send', ' style="width:11px;height:11px"') + ' הקלטות</span>' : '') + '</div>' +
        '<div class="conv-t">' + esc(c.title || '(ללא תוכן)') + '</div><div class="conv-l">' + esc(c.last) + '</div></div>' +
        '<div class="conv-side"><span>' + ago(c.last_at) + '</span><span class="chip accent">' + c.n + ' שאלות</span>' + (span(c.first_at, c.last_at) ? '<span>' + span(c.first_at, c.last_at) + '</span>' : '') + '</div></div>';
    }).join('') : '<div class="empty">' + ic('chat') + 'לא נמצאו שיחות</div>') +
    (r.total > 30 ? '<div class="pager"><span>' + num(state.offset + 1) + '–' + num(Math.min(state.offset + 30, r.total)) + ' מתוך ' + num(r.total) + ' שיחות</span><span class="row">' +
      '<button class="btn sm" id="prev"' + (state.offset ? '' : ' disabled') + '>הקודם</button><button class="btn sm" id="next"' + (state.offset + 30 < r.total ? '' : ' disabled') + '>הבא</button></span></div>' : '') + '</div>';
  let t;
  $('#mq').oninput = (e) => { clearTimeout(t); t = setTimeout(() => { state.q = e.target.value.trim(); state.offset = 0; viewMessages().then(() => { const i = $('#mq'); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }).catch(fail); }, 350); };
  $('#mcl').onchange = (e) => { state.phone = e.target.value; state.offset = 0; viewMessages().catch(fail); };
  $$('[data-via]').forEach((b) => { b.onclick = () => { state.via = b.dataset.via; state.offset = 0; viewMessages().catch(fail); }; });
  $$('[data-st]').forEach((b) => { b.onclick = () => { state.status = b.dataset.st; state.offset = 0; viewMessages().catch(fail); }; });
  $$('[data-conv]').forEach((el) => { el.onclick = () => { state.conv = el.dataset.conv; viewMessages().catch(fail); window.scrollTo(0, 0); }; });
  $$('[data-phone]', main).forEach((b) => { b.onclick = () => openPhone(b.dataset.phone); });
  if ($('#prev')) { $('#prev').onclick = () => { state.offset = Math.max(0, state.offset - 30); viewMessages().catch(fail); }; $('#next').onclick = () => { state.offset += 30; viewMessages().catch(fail); }; }
}

const RING = { register: ['ממתין להרשמה', 'warn'], waiting: ['ממתין לסיום', 'gold'], sent: ['נשלח', 'ok'], failed: ['נכשל', 'danger'] };
async function viewThread(k) {
  const r = await api('conversations/thread?k=' + encodeURIComponent(k)).catch((e) => { state.conv = ''; throw e; });
  const m0 = r.rows[0], last = r.rows[r.rows.length - 1], v = VIA[r.via];
  const main = $('#main');
  let day = '';
  const turns = r.rows.map((m) => {
    const d = fmtDate(m.at).split(',')[0];
    const sep = d !== day ? '<div class="sys-line">' + esc(d) + '</div>' : '';
    day = d;
    return sep + '<div class="bubble q">' + esc(m.question) + '<div class="turn-tools meta"><span>' + fmtDate(m.at).split(',')[1] + '</span>' +
      (m.speaker ? '<span>· ' + esc(m.speaker) + '</span>' : '') + (m.hidden ? '<span>· נמחקה מהזיכרון</span>' : '') + '<span class="grow"></span>' +
      (m.rec ? '<button class="btn ghost sm" data-play="' + m.id + '" data-ptitle="' + esc(String(m.question).slice(0, 80)) + '">' + ic('send') + ' הקלטה</button>' : '') +
      '<button class="btn ghost icon sm" data-del="' + m.id + '" title="מחיקה">' + ic('trash') + '</button></div></div>' +
      (m.status === 'error' ? '<div class="bubble e">' + esc(m.error || 'תקלה') + '</div>'
        : '<div class="bubble a">' + esc(m.answer) + '<span class="meta">' + (m.ms ? (m.ms / 1000).toFixed(1) + ' שנ׳ · ' : '') + (m.tokens ? num(m.tokens) + ' טוקנים' : '') + '</span></div>');
  }).join('');
  const rings = (r.rings || []).map((x) => '<div class="sys-line">' + ic('bell', ' style="width:13px;height:13px"') + ' צינתוק: ' + (RING[x.status] || [x.status])[0] + (x.what ? ' · ' + esc(x.what) : '') + (x.summary ? ' · ' + esc(x.summary) : '') + '</div>').join('');
  main.innerHTML = '<div class="card"><div class="card-h"><button class="btn ghost sm" id="back">' + ic('back') + ' לכל השיחות</button>' +
    '<div class="av ' + v[2] + '" style="width:34px;height:34px">' + ic(v[1]) + '</div><div><b>' + esc(m0.name || m0.phone) + '</b> ' + (m0.name ? phoneLabel(m0.phone) : '') +
    '<div class="muted small">' + v[0] + ' · ' + fmtDate(m0.at) + (last.at - m0.at >= 60 ? ' · ' + span(m0.at, last.at) : '') + ' · ' + r.rows.length + ' שאלות</div></div><span class="grow"></span>' +
    '<button class="btn sm" data-phone="' + esc(m0.phone) + '">' + ic('users') + ' כרטיס הלקוח</button>' +
    '<button class="btn sm" id="allc">' + ic('chat') + ' כל השיחות שלו</button></div>' +
    (r.resumed_from ? '<div class="msg"><div class="msg-h">' + ic('reset') + ' השיחה הזו ממשיכה שיחה קודמת. <button class="link" id="prevc">לשיחה הקודמת</button></div></div>' : '') +
    '<div class="thread"><div class="chat">' + turns + rings + '</div></div></div>' +
    '<div class="card"><div class="card-h"><h3>' + ic('chat') + ' המשך את השיחה מהאתר</h3></div>' +
    '<div class="muted small" style="margin-bottom:8px">ה-AI ימשיך את השיחה הזו בשם ' + esc(m0.name || m0.phone) + ', עם המערכות, הטיוטות וההרשאות שלו. מה שתכתבו נשמר בשיחה, וכך גם שיחה הבאה שלו תמשיך מכאן.</div>' +
    '<textarea id="contQ" rows="3" placeholder="למשל: תעלה את טיוטה 54, ותתזמן צינתוק לשעה 13:00 לרשימות 1 ו-3"></textarea>' +
    '<div class="row" style="margin-top:8px;gap:8px"><button class="btn primary" id="contGo">' + ic('send') + ' שליחה</button><span class="muted small" id="contS"></span></div>' +
    '<div id="contA"></div></div>' +
    '<div class="card"><div class="card-h"><h3>' + ic('today') + ' הטיוטות של הלקוח</h3></div><div id="thDrafts"></div></div>';
  drawDrafts($('#thDrafts'), m0.phone, 'draft').catch(() => { $('#thDrafts').innerHTML = '<div class="empty">לא נטענו</div>'; });
  $('#contGo').onclick = async () => {
    const q = $('#contQ').value.trim();
    if (!q) return;
    const go = $('#contGo');
    go.disabled = true; $('#contS').textContent = 'ה-AI עובד על זה… (עד דקה)';
    try {
      const a = await api('conversations/continue', { method: 'POST', body: { k: k, question: q } });
      toast('נענה ונשמר בשיחה' + (a.drafts.length ? ' · טיוטות חדשות: ' + a.drafts.join(', ') : ''));
      await viewThread(k);
      const box = $('#thDrafts');
      if (box) box.scrollIntoView({ block: 'nearest' });
    } catch (e) { go.disabled = false; $('#contS').textContent = ''; fail(e); }
  };
  $('#back').onclick = () => { state.conv = ''; viewMessages().catch(fail); };
  $('#allc').onclick = () => { state.conv = ''; state.phone = m0.phone; state.offset = 0; viewMessages().catch(fail); };
  if ($('#prevc')) $('#prevc').onclick = () => { state.conv = r.resumed_from; viewMessages().catch(fail); };
  wireMsgs(main, () => viewMessages().catch(fail));
}

// ------------------------------------------------------------------ tzintukim
// the settings: the AI extension (as learned from calls, checked against its ext.ini in Yemot) and the caller ID
async function drawTzSettings() {
  const box = $('#tzs');
  if (!box) return;
  const t = await api('tzintuk/settings');
  const a = t.approved;
  const opts = a ? [[a.main, 'המספר הראשי של המערכת']].concat(a.secondary.map((n) => [n, 'מספר משני']), a.callerIds.map((n) => [n, 'זיהוי מאושר'])).filter((o) => o[0]) : [];
  const extState = !t.ai_ext ? '<span class="chip warn">לא ידוע עדיין</span>'
    : t.ext == null ? '<span class="chip danger">לא נמצא ext.ini בנתיב הזה</span>'
    : t.ext.is_ai ? '<span class="chip ok">' + ic('check', ' style="width:12px;height:12px"') + ' זו שלוחת ה-AI</span>' + (t.ext.title ? ' <span class="muted small">' + esc(t.ext.title) + '</span>' : '')
    : '<span class="chip danger">השלוחה מסוג ' + esc(t.ext.type || 'לא ידוע') + ', לא שלוחת ה-AI</span>';
  const linkBox = '<p class="hint" style="margin-top:12px">את השלוחה עצמה (הכתובת, המוזיקה, עריכת ext.ini) מנהלים ב<a href="#" id="toExt">חיבור והגדרות ← השלוחה בימות</a>.</p>';
  box.innerHTML = '<div class="card-h"><h3>' + ic('sliders') + ' הגדרות צינתוק</h3></div><div class="card-b">' +
    (t.error ? '<div class="note-box danger">' + ic('alert') + '<div>' + esc(t.error) + '</div></div>' : '') +
    '<div class="grid2"><label class="f">שלוחת ה-AI במערכת<input id="tzExt" dir="ltr" value="' + esc(t.ai_ext) + '" placeholder="למשל 5"></label>' +
    '<label class="f">הזיהוי שממנו יוצא הצינתוק<select id="tzCaller"><option value="">ברירת המחדל של המערכת</option>' +
      opts.map((o) => '<option value="' + esc(o[0]) + '"' + (o[0] === t.caller_id ? ' selected' : '') + '>' + esc(o[0]) + ' · ' + o[1] + '</option>').join('') +
      (t.caller_id && !opts.some((o) => o[0] === t.caller_id) ? '<option value="' + esc(t.caller_id) + '" selected>' + esc(t.caller_id) + ' (לא נמצא ברשימה המאושרת)</option>' : '') + '</select></label></div>' +
    '<div class="row" style="gap:10px;margin-top:10px;align-items:center">' + extState + '</div>' +
    '<p class="hint">השלוחה נלמדת אוטומטית מכל שיחה שנכנסת, ואפשר לתקן אותה כאן. הבדיקה קוראת את ה-ext.ini שלה בימות המשיח. הזיהויים ברשימה הם אלה שמאושרים במערכת להוצאת שיחות' + (a ? ' (' + opts.length + ')' : '') + '. צינתוק שיוצא מהמספר של קו ה-AI מאפשר לחזור אליו בלחיצה.</p>' +
    '<div class="row" style="gap:8px;margin-top:8px"><button class="btn primary sm" id="tzSave">' + ic('check') + ' שמירה</button></div>' + linkBox + '</div>';
  $('#tzSave').onclick = async () => {
    try { await api('tzintuk/settings', { method: 'PUT', body: { ai_ext: $('#tzExt').value.trim(), caller_id: $('#tzCaller').value } }); toast('נשמר'); drawTzSettings().catch(fail); } catch (err) { fail(err); }
  };
  $('#toExt').onclick = (ev) => { ev.preventDefault(); state.setup = 'ext'; showTab('setup'); };
}

async function testTzintuk(btn, phone) {
  if (!phone) return toast('כתבו מספר טלפון');
  const out = $('#tzTestOut');
  btn.disabled = true;
  try {
    const r = await api('tzintuk/test', { method: 'POST', body: { phone: phone } });
    if (r.ok) { toast('הצינתוק נשלח'); out.innerHTML = '<div class="note-box ok">' + ic('check') + '<div>נשלח צינתוק ל-' + esc(phone) + '.</div></div>'; }
    else {
      out.innerHTML = '<div class="note-box gold">' + ic('info') + '<div>' + esc(phone) + ' עוד לא רשום לרשימת הצינתוקים שלו, ולכן צינתוק חינמי לא יגיע אליו. ' +
        (r.register_path ? 'כדי להירשם: מתקשרים למערכת, נכנסים לשלוחה <b dir="ltr">' + esc(r.register_path) + '</b> ומקישים 1. אחר כך הצינתוק חינמי. ' : '') +
        '<br><button class="btn sm" id="tzPaid" style="margin-top:8px">' + ic('bell') + ' לשלוח בכל זאת צינתוק ישיר (0.1 יחידה)</button></div></div>';
      $('#tzPaid').onclick = async () => {
        try { await api('tzintuk/test', { method: 'POST', body: { phone: phone, paid: true } }); toast('הצינתוק נשלח'); out.innerHTML = '<div class="note-box ok">' + ic('check') + '<div>נשלח צינתוק ישיר ל-' + esc(phone) + '.</div></div>'; } catch (e) { fail(e); }
      };
    }
  } catch (e) { fail(e); }
  btn.disabled = false;
}

async function viewTzintuk() {
  const r = await api('tzintuk');
  const main = $('#main');
  const sent = r.rows.filter((x) => x.status === 'sent').length, failed = r.rows.filter((x) => x.status === 'failed').length;
  const warn = [];
  if (!r.has_token) warn.push('<div class="note-box danger">' + ic('alert') + '<div>לשלוחת ה-AI לא הוגדר טוקן של ימות המשיח, ולכן אי אפשר לשלוח צינתוקים. מגדירים אותו בלשונית "חיבור והגדרות".</div></div>');
  if (!r.ai_ext) warn.push('<div class="note-box gold">' + ic('info') + '<div>עדיין לא ידוע איפה שלוחת ה-AI במערכת. זה נלמד אוטומטית מהשיחה הראשונה שנכנסת לשלוחה.</div></div>');
  main.innerHTML = warn.join('') + '<div class="note-box info">' + ic('info') + '<div>מתקשר שאומר "תצנתק לי כשזה מוכן" מקבל צינתוק חינמי כשמוזיקה או עבודה ברקע מסתיימת. לכל טלפון יש רשימת צינתוקים משלו בשם הטלפון. מי שלא רשום עובר פעם אחת לשלוחת הרשמה (' + esc(r.ai_ext ? r.ai_ext + '/99/' : '99/') + 'הטלפון), מקיש 1 וחוזר לשלוחת ה-AI.</div></div>' +
    '<div class="stats">' +
    '<div class="stat"><div class="ico t-accent">' + ic('bell') + '</div><div><b>' + num(r.rows.length) + '</b><span>בקשות לצינתוק</span></div></div>' +
    '<div class="stat"><div class="ico t-ok">' + ic('check') + '</div><div><b>' + num(sent) + '</b><span>נשלחו</span></div></div>' +
    '<div class="stat"><div class="ico t-danger">' + ic('alert') + '</div><div><b>' + num(failed) + '</b><span>תקלות</span></div></div>' +
    '<div class="stat"><div class="ico t-gold">' + ic('users') + '</div><div><b>' + num(r.phones.length) + '</b><span>טלפונים שביקשו</span></div></div></div>' +
    '<div class="card" id="tzs"><div class="card-b"><div class="skel"></div></div></div>' +
    '<div class="card"><div class="card-h"><h3>' + ic('bell') + ' צינתוק בדיקה</h3></div><div class="card-b"><div class="row" style="gap:8px;flex-wrap:wrap;align-items:flex-end">' +
      '<label class="f" style="flex:1;min-width:180px">טלפון<input id="tzTestPhone" dir="ltr" placeholder="05..."></label><button class="btn primary" id="tzTestBtn">' + ic('bell') + ' שליחת צינתוק</button></div>' +
      '<div id="tzTestOut"></div><p class="hint">צינתוק דרך רשימת הצינתוקים של הטלפון הוא חינמי. מענה והקשה על 1 מעבירים לשלוחת ה-AI.</p></div></div>' +
    '<div class="card" id="subs"><div class="card-h"><h3>' + ic('users') + ' מי מחובר לצינתוקים</h3><span class="grow"></span><button class="btn ghost sm" id="subsRe">' + ic('reset') + ' רענון מימות המשיח</button></div><div class="card-b" id="subsBody"><div class="skel"></div></div></div>' +
    '<div class="card"><div class="card-h"><h3>' + ic('week') + ' יומן צינתוקים</h3></div>' +
    (r.rows.length ? r.rows.map((x) => '<div class="msg"><div class="msg-h"><span class="chip ' + (RING[x.status] || ['', ''])[1] + '">' + (RING[x.status] || [x.status])[0] + '</span>' +
      '<button class="link" data-phone="' + esc(x.phone) + '">' + phoneLabel(x.phone, x.name) + '</button><span>ביקש ' + fmtDate(x.at) + '</span>' + (x.sent_at ? '<span>· נשלח ' + fmtDate(x.sent_at) + '</span>' : '') +
      (x.status === 'sent' ? (x.told ? '<span class="chip">נאמר לו בשיחה הבאה</span>' : '<span class="chip gold">עוד לא חזר</span>') : '') + '<span class="grow"></span>' +
      (x.call_id ? '<button class="btn ghost sm" data-cv="' + esc(x.call_id) + '">' + ic('chat') + ' השיחה</button>' : '') +
      '<button class="btn ghost icon sm" data-tdel="' + x.id + '" title="מחיקה">' + ic('trash') + '</button></div>' +
      (x.what ? '<div class="msg-q">' + esc(x.what) + '</div>' : '') + (x.summary ? '<div class="msg-a' + (x.status === 'failed' ? ' err' : '') + '">' + esc(x.summary) + '</div>' : '') + '</div>').join('')
      : '<div class="empty">' + ic('week') + 'אין רשומות</div>') + '</div>';
  drawTzSettings().catch(fail);
  $$('[data-phone]', main).forEach((b) => { b.onclick = () => openPhone(b.dataset.phone); });
  $$('[data-cv]', main).forEach((b) => { b.onclick = () => { state.conv = b.dataset.cv; showTab('messages'); }; });
  $$('[data-tdel]', main).forEach((b) => { b.onclick = async () => { try { await api('tzintuk/' + b.dataset.tdel, { method: 'DELETE' }); toast('נמחק'); viewTzintuk().catch(fail); } catch (e) { fail(e); } }; });
  $$('[data-test]', main).forEach((b) => { b.onclick = () => testTzintuk(b, b.dataset.test); });
  $('#tzTestBtn').onclick = () => testTzintuk($('#tzTestBtn'), $('#tzTestPhone').value.trim());
  $('#subsRe').onclick = () => drawSubs().catch(fail);
  drawSubs().catch((e) => { $('#subsBody').innerHTML = '<div class="note-box danger">' + ic('alert') + '<div>' + esc(e.message) + '</div></div>'; });
}

// who is on the tzintukim: their lists in Yemot, and who asked to register (and finished or not)
const SUB_STATE = { on: ['מחובר', 'ok'], pending: ['ביקש הרשמה, לא השלים', 'warn'], left: ['הוסר מהרשימה', 'danger'], off: ['לא מחובר', ''] };
async function drawSubs() {
  const box = $('#subsBody'); if (!box) return;
  box.innerHTML = '<div class="skel"></div>';
  const r = await api('tzintuk/subscribers');
  state.subf = state.subf || 'all';
  const count = (k) => r.rows.filter((x) => x.state === k).length;
  const draw = () => {
    const rows = r.rows.filter((x) => state.subf === 'all' || x.state === state.subf);
    box.innerHTML = '<div class="seg" style="margin-bottom:12px">' + [['all', 'הכל', r.rows.length], ['on', 'מחוברים', count('on')], ['pending', 'ביקשו הרשמה ולא השלימו', count('pending')], ['left', 'הוסרו', count('left')], ['off', 'לא מחוברים', count('off')]]
      .map(([k, t, n]) => '<button data-sf="' + k + '"' + (state.subf === k ? ' class="on"' : '') + '>' + t + ' <span class="muted">' + n + '</span></button>').join('') + '</div>' +
      (rows.length ? '<div class="table-wrap"><table><thead><tr><th>לקוח</th><th>מצב</th><th>נרשם</th><th class="hide-sm">בקשות הרשמה</th><th class="hide-sm">בקשות צינתוק</th><th class="hide-sm">נשלחו</th><th class="hide-sm">תקלות</th><th>אחרון</th><th></th></tr></thead><tbody>' + rows.map((p) => {
        const st = SUB_STATE[p.state] || [p.state, ''];
        return '<tr><td><button class="link" data-phone="' + esc(p.phone) + '">' + phoneLabel(p.phone, p.name) + '</button></td><td><span class="chip ' + st[1] + '">' + st[0] + '</span></td>' +
          '<td class="small" dir="ltr" style="text-align:right">' + esc(p.joined || '–') + (p.left && p.state !== 'on' ? '<div class="muted">הוסר ' + esc(p.left) + '</div>' : '') + '</td>' +
          '<td class="hide-sm">' + (p.reg_asked ? num(p.reg_asked) + (p.reg_last ? ' <span class="muted small">' + ago(p.reg_last) + '</span>' : '') : '–') + '</td>' +
          '<td class="hide-sm">' + num(p.asked) + '</td><td class="hide-sm">' + num(p.sent) + '</td><td class="hide-sm">' + (p.failed ? '<span class="chip danger">' + num(p.failed) + '</span>' : '0') + '</td>' +
          '<td class="small">' + (p.last ? ago(p.last) : '–') + '</td>' +
          '<td><button class="btn ghost sm" data-test="' + esc(p.phone) + '" title="שליחת צינתוק לבדיקה">' + ic('bell') + ' בדיקה</button></td></tr>';
      }).join('') + '</tbody></table></div>' : '<div class="empty">' + ic('users') + 'אין טלפונים להצגה</div>') +
      '<p class="hint">"מחובר": רשום ברשימת הצינתוקים שלו בימות המשיח (נבדק עכשיו). "ביקש הרשמה ולא השלים": הועבר לשלוחת ההרשמה ולא הקיש 1. תאריך ההרשמה לקוח מהיומן של הרשימה בימות.</p>';
    $$('[data-sf]', box).forEach((b) => { b.onclick = () => { state.subf = b.dataset.sf; draw(); }; });
    $$('[data-phone]', box).forEach((b) => { b.onclick = () => openPhone(b.dataset.phone); });
    $$('[data-test]', box).forEach((b) => { b.onclick = () => testTzintuk(b, b.dataset.test); });
  };
  draw();
}


// ------------------------------------------------------------------ songs: sources, what was learned, every try
const SRC_KIND = { drive_folder: ['תיקיית דרייב', 'ok'], drive_file: ['קובץ דרייב', 'ok'], site: ['אתר', ''] };
const JOB_KIND = { audio_job: 'עריכת שמע', music: 'יצירת מוזיקה', song: 'הורדת שיר' };
const JOB_RUNNER = { queue: 'תור (Queue)', after: 'אחרי התשובה (waitUntil)', inline: 'בתוך הבקשה' };
const JOB_TOLD = { ring: 'צלצול שביקש', line: 'נאמר לו בשיחה', tzintuk: 'צינתוק', next: 'בשיחה הבאה' };
const dur = (sec) => sec == null ? '' : sec < 60 ? Math.round(sec) + ' שנ׳' : sec < 3600 ? Math.floor(sec / 60) + ' דק׳ ' + Math.round(sec % 60) + ' שנ׳' : Math.floor(sec / 3600) + ' שע׳ ' + Math.floor((sec % 3600) / 60) + ' דק׳';
/** A text with web addresses, for the page: each address shown short (its site), the full one on hover. */
function shortLinks(t) {
  return esc(t).replace(/https?:\/\/[^\s|()<>]+/g, (u) => {
    let host = u;
    try { host = new URL(u.replace(/&amp;/g, '&')).hostname.replace(/^www\./, ''); } catch (e) { /* not an address */ }
    return '<span dir="ltr" title="' + u + '" style="text-decoration:underline dotted">' + host + (u.length > host.length + 12 ? '/…' : '') + '</span>';
  });
}
async function viewJobs() {
  const r = await api('bg');
  const main = $('#main');
  const stuck = (j) => j.status === 'running' && r.now - (j.started_at || j.at) > 20 * 60;
  const run = r.jobs.filter((j) => j.status === 'running' && !stuck(j)), bad = r.jobs.filter((j) => j.status === 'error'), st = r.jobs.filter(stuck);
  const day = r.jobs.filter((j) => j.at > r.now - 86400);
  const chip = (j) => stuck(j) ? '<span class="chip danger">תקוע</span>' : j.status === 'running' ? '<span class="chip gold">רץ עכשיו</span>' : j.status === 'done' ? '<span class="chip ok">הסתיים</span>' : '<span class="chip danger">נכשל</span>';
  const row = (j) => {
    const took = j.ms != null ? j.ms / 1000 : j.done_at ? j.done_at - j.at : j.status === 'running' ? r.now - j.at : null;
    const tech = [
      ['מזהה', '#' + j.id], ['סוג', (JOB_KIND[j.kind] || j.kind || '') + ' (' + (j.kind || '') + ')'], ['איך רץ', JOB_RUNNER[j.runner] || j.runner || 'לא ידוע'],
      ['ניסיונות', num(j.attempts || 0)], ['נוצר', fmtDate(j.at)], ['התחיל', fmtDate(j.started_at)], ['הסתיים', fmtDate(j.done_at)],
      ['זמן עבודה', j.ms != null ? (j.ms / 1000).toFixed(1) + ' שנ׳' : ''], ['שיחה', j.call_id || ''], ['איך נמסר לו', JOB_TOLD[j.told_how] || (j.told ? 'נמסר' : j.status === 'running' ? '' : 'עוד לא')],
    ].filter((x) => x[1]).map((x) => '<tr><th>' + x[0] + '</th><td dir="auto">' + esc(x[1]) + '</td></tr>').join('');
    return '<div class="msg"><div class="msg-h">' + chip(j) + '<span class="chip">' + esc(JOB_KIND[j.kind] || j.kind || 'עבודה') + '</span>' +
      (j.phone ? '<button class="link" data-phone="' + esc(j.phone) + '">' + phoneLabel(j.phone, j.who) + '</button>' : '') + '<span>' + fmtDate(j.at) + '</span>' + (took != null ? '<span class="chip">' + dur(took) + '</span>' : '') +
      (j.attempts > 1 ? '<span class="chip gold">' + j.attempts + ' ניסיונות</span>' : '') + '</div>' +
      (j.what ? '<div class="msg-q">' + esc(j.what) + '</div>' : '') +
      (j.summary ? '<div class="msg-a' + (j.status === 'error' ? ' err' : '') + '">' + shortLinks(j.summary) + '</div>' : '') +
      (j.last_error && j.status !== 'done' && j.last_error !== j.summary ? '<div class="small" style="color:var(--danger)">תקלה אחרונה: ' + shortLinks(j.last_error) + '</div>' : '') +
      '<details style="margin-top:6px"><summary class="small muted" style="cursor:pointer">פרטים טכניים</summary><div class="table-wrap"><table class="small"><tbody>' + tech + '</tbody></table></div>' +
      '<pre dir="ltr" style="white-space:pre-wrap;word-break:break-all;font-size:12px;max-height:260px;overflow:auto;background:var(--soft,#f4f4f4);padding:8px;border-radius:8px">' + esc(JSON.stringify(j.payload, null, 2)) + '</pre></details>' +
      '<div class="row" style="gap:6px;margin-top:6px">' + (j.status !== 'done' ? '<button class="btn ghost sm" data-jretry="' + j.id + '">' + ic('reset') + ' להריץ שוב</button>' : '') +
      (j.status === 'running' ? '<button class="btn ghost sm" data-jstop="' + j.id + '">' + ic('x') + ' לעצור</button>' : '') + '</div></div>';
  };
  main.innerHTML = '<div class="note-box info">' + ic('info') + '<div>עבודות כבדות (עריכת שמע ארוכה, יצירת מוזיקה, הורדת שירים) רצות ברקע, והשיחה ממשיכה בינתיים. כשעבודה מסתיימת: אם הלקוח עוד בשיחה, ה-AI אומר לו; אם ניתק, הוא מקבל צינתוק (כשהוא ברשימה) או שומע בשיחה הבאה. ' + (r.queue ? 'העבודות רצות דרך התור (Queue), עד 15 דקות לעבודה, עם עד 3 ניסיונות.' : 'התור לא מחובר: העבודות רצות אחרי התשובה, עד 30 שניות.') + '</div></div>' +
    '<div class="stats">' +
    '<div class="stat"><div class="ico t-gold">' + ic('spark') + '</div><div><b>' + num(run.length) + '</b><span>רצות עכשיו</span></div></div>' +
    '<div class="stat"><div class="ico t-accent">' + ic('today') + '</div><div><b>' + num(day.length) + '</b><span>ב-24 שעות</span></div></div>' +
    '<div class="stat"><div class="ico t-danger">' + ic('alert') + '</div><div><b>' + num(bad.length) + '</b><span>נכשלו</span></div></div>' +
    '<div class="stat"><div class="ico t-danger">' + ic('pause') + '</div><div><b>' + num(st.length) + '</b><span>תקועות</span></div></div></div>' +
    '<div class="row" style="gap:8px;margin-bottom:10px"><button class="btn" id="jbRe">' + ic('reset') + ' רענון</button><span class="small muted">' + (run.length ? 'מתרענן לבד כל 10 שניות' : '') + '</span></div>' +
    '<div class="card" id="jbList"><div class="card-h"><h3>' + ic('spark') + ' העבודות</h3></div>' +
    (r.jobs.length ? r.jobs.map(row).join('') : '<div class="empty">' + ic('spark') + 'עוד לא רצו עבודות ברקע</div>') + '</div>';
  $('#jbRe').onclick = () => viewJobs().catch(fail);
  $$('[data-phone]', main).forEach((b) => { b.onclick = () => openPhone(b.dataset.phone); });
  $$('[data-jretry]', main).forEach((b) => { b.onclick = async () => { if (!confirm('להריץ את העבודה שוב?')) return; b.disabled = true; try { await api('bg/' + b.dataset.jretry + '/retry', { method: 'POST' }); toast('נשלחה להרצה'); viewJobs().catch(fail); } catch (e) { fail(e); b.disabled = false; } }; });
  $$('[data-jstop]', main).forEach((b) => { b.onclick = async () => { if (!confirm('לסמן את העבודה כעצורה? (הלקוח לא יקבל עליה הודעה)')) return; try { await api('bg/' + b.dataset.jstop + '/stop', { method: 'POST' }); toast('נעצרה'); viewJobs().catch(fail); } catch (e) { fail(e); } }; });
  if (run.length) setTimeout(() => { if ($('#jbList') && !main.querySelector('details[open]')) viewJobs().catch(() => {}); }, 10000);
}

function viewSongsSoon(ms) { setTimeout(() => { if ($('#sgUrl') && !$('#sgUrl').value) viewSongs().catch(() => {}); }, ms); }
const srcStuck = (x) => x.state === 'indexing' && x.state_at && Date.now() / 1000 - x.state_at > 20 * 60;
function srcState(x) {
  if (x.state === 'indexing' && !srcStuck(x)) return '<span class="chip gold">קורא את התיקייה…</span><div class="small muted">התחיל ' + ago(x.state_at) + '</div>';
  if (srcStuck(x)) return '<span class="chip danger">הקריאה נתקעה</span><div class="small muted">לחצו על קריאה מחדש</div>';
  if (x.state === 'error' && !x.files) return '<span class="chip danger">לא נקראה</span>';
  return num(x.files || 0) + (x.folders ? '<div class="small muted">מ-' + num(x.folders) + ' תיקיות</div>' : '') + (x.indexed_at ? '<div class="small muted">' + ago(x.indexed_at) + '</div>' : '');
}
let songChat = [];
/** What the AI found, with a download button on each: albums, songs in our folders, links, web pages. */
function songFoundHtml(f) {
  const dl = (url, name, pick) => '<button class="btn ghost sm" data-sgdl="' + esc(url) + '" data-name="' + esc(name || '') + '"' + (pick ? ' data-pick="' + pick + '"' : '') + ' type="button">' + ic('down') + ' הורדה</button>';
  const row = (name, sub, btn) => '<tr><td>' + esc(name) + (sub ? '<div class="small muted">' + esc(sub) + '</div>' : '') + '</td><td style="white-space:nowrap">' + btn + '</td></tr>';
  const table = (t, rows) => rows.length ? '<div class="section-t" style="margin:8px 0 4px">' + t + '</div><div class="table-wrap"><table><tbody>' + rows.join('') + '</tbody></table></div>' : '';
  let h = '';
  (f.downloads || []).forEach((d) => { h += '<div class="small" style="margin:6px 0">' + ic('check') + ' ' + esc(d.name || 'שיר') + (d.material ? ' · נשמר בחומרים ' + esc(d.material) : d.downloading ? ' · יורד ברקע' : d.indexing ? ' · התיקייה נקראת ברקע' : '') + (d.site ? ' · מ-' + esc(d.site) : '') + '</div>'; });
  (f.albums || []).forEach((a) => { h += table(ic('folder') + ' ' + esc(a.album) + ' <span class="muted small">' + esc(a.source || '') + '</span>', (a.songs || []).map((x) => row((x.n ? x.n + '. ' : '') + x.name, '', dl(x.url, x.name)))); });
  h += table('בתיקיות שלנו', (f.folders || []).map((x) => row(x.name, [x.source, x.folder].filter(Boolean).join(' · '), dl(x.url, x.name))));
  h += table('קבצים וקישורים', (f.links || []).map((x) => row(x.name, '', dl(x.url, x.name, x.pick))));
  h += table('ברשת', (f.web || []).map((x) => row(x.title, '', dl(x.url, x.title) + ' <a class="btn ghost sm" target="_blank" rel="noopener" href="' + esc(x.url) + '">' + ic('send') + '</a>')));
  return h;
}
async function viewSongs() {
  const r = await api('songs');
  const main = $('#main');
  const okN = r.log.filter((x) => x.action === 'download' && x.ok).length, badN = r.log.filter((x) => x.action === 'download' && !x.ok).length;
  const files = r.sources.reduce((a, x) => a + (x.files || 0), 0);
  main.innerHTML = '<div class="note-box info">' + ic('info') + '<div>מכאן ה-AI מוריד שירים למי שיש לו הרשאה (בכרטיס הלקוח: "מותר לחפש ולהוריד שירים מהרשת"). הוא מחפש ברשת, והתיקיות שכאן (דרייב) הן אפשרות נוספת: כשיש בהן שיר מתאים הוא מציע גם אותו, בלי עדיפות קבועה. הוא לומד מכל ניסיון איזה אתר עובד. תיקיית דרייב צריכה להיות משותפת ל"כל מי שיש לו את הקישור".</div></div>' +
    '<div class="stats">' +
    '<div class="stat"><div class="ico t-accent">' + ic('folder') + '</div><div><b>' + num(r.sources.length) + '</b><span>מקורות</span></div></div>' +
    '<div class="stat"><div class="ico t-gold">' + ic('down') + '</div><div><b>' + num(files) + '</b><span>שירים במקורות</span></div></div>' +
    '<div class="stat"><div class="ico t-ok">' + ic('check') + '</div><div><b>' + num(okN) + '</b><span>הורדות שהצליחו</span></div></div>' +
    '<div class="stat"><div class="ico t-danger">' + ic('alert') + '</div><div><b>' + num(badN) + '</b><span>נכשלו</span></div></div></div>' +
    '<div class="card"><div class="card-h"><h3>' + ic('plus') + ' הוספת מקור</h3></div><div class="card-b">' +
      '<div class="grid2"><label class="f">קישור (תיקייה או קובץ בדרייב, או אתר)<input id="sgUrl" dir="ltr" placeholder="https://drive.google.com/drive/folders/..."></label>' +
      '<label class="f">שם (לא חובה)<input id="sgName" placeholder="למשל: ניגוני חתונה"></label></div>' +
      '<label class="f">מה יש שם, ומתי להשתמש בו (ה-AI רואה את זה)<input id="sgNote" placeholder="למשל: מוזיקה חסידית בלי זכויות, טובה לרקע"></label>' +
      '<div class="row" style="gap:8px;margin-top:10px"><button class="btn primary" id="sgAdd">' + ic('plus') + ' הוספה</button><button class="btn ghost" id="sgTry">' + ic('search') + ' בדיקה בלי לשמור</button></div>' +
      '<div id="sgOut"></div></div></div>' +
    '<div class="card"><div class="card-h"><h3>' + ic('folder') + ' תיקיות ואתרים (אפשרויות נוספות)</h3></div>' +
      (r.sources.length ? '<div class="table-wrap"><table><thead><tr><th>מקור</th><th>סוג</th><th>שירים</th><th>הצליחו / נכשלו</th><th class="hide-sm">תקלה אחרונה</th><th></th></tr></thead><tbody>' +
        r.sources.map((x) => {
          const k = SRC_KIND[x.kind] || [x.kind, ''];
          return '<tr><td><b>' + esc(x.name || '') + '</b><div class="small muted" dir="ltr" style="text-align:right;word-break:break-all">' + esc(x.url) + '</div>' + (x.note ? '<div class="small">' + esc(x.note) + '</div>' : '') + '</td>' +
            '<td><span class="chip ' + k[1] + '">' + k[0] + '</span></td><td>' + (x.kind === 'site' ? '–' : srcState(x)) + '</td>' +
            '<td>' + num(x.ok) + ' / ' + (x.fail ? '<span class="chip danger">' + num(x.fail) + '</span>' : '0') + '</td>' +
            '<td class="hide-sm small">' + esc(x.last_error || '') + '</td>' +
            '<td style="white-space:nowrap">' + (x.kind !== 'site' ? '<button class="btn ghost sm" data-sfiles="' + x.id + '" title="השירים במקור">' + ic('down') + '</button><button class="btn ghost sm" data-sre="' + x.id + '" title="קריאה מחדש של התיקייה">' + ic('reset') + '</button>' : '') +
            '<button class="btn ghost sm" data-sedit="' + x.id + '" title="עריכה">' + ic('sliders') + '</button><button class="btn ghost icon sm" data-sdel="' + x.id + '" title="מחיקה">' + ic('trash') + '</button></td></tr>';
        }).join('') + '</tbody></table></div>' : '<div class="empty">' + ic('folder') + 'עוד אין מקורות. הוסיפו קישור לתיקייה בדרייב או לאתר</div>') + '</div>' +
    '<div class="card"><div class="card-h"><h3>' + ic('search') + ' חיפוש והורדה עם ה-AI</h3><span class="grow"></span><button class="btn ghost sm" id="sgNew" type="button">' + ic('reset') + ' חיפוש חדש</button></div><div class="card-b">' +
      '<p class="hint" style="margin-top:0">כמו בטלפון: כותבים מה מחפשים ("יש את אפריון של שווארץ?", "תוריד את רצועה 2"), וה-AI מחפש בתיקיות שלנו וברשת ומוריד. מה שירד נשמר בחומרים של הלקוח שבוחרים (ריק = אצלך).</p>' +
      '<div class="row" style="gap:8px;flex-wrap:wrap"><input id="sgQ" placeholder="מה לחפש או להוריד" style="flex:1;min-width:200px"><input id="sgFor" list="sgPhones" placeholder="לשמור אצל (טלפון; ריק = אצלי)" style="width:220px"><datalist id="sgPhones"></datalist>' +
      '<button class="btn primary" id="sgAsk">' + ic('spark') + ' שאל את ה-AI</button><button class="btn ghost" id="sgFind" title="חיפוש מהיר בשמות, רק בתיקיות שלנו, בלי AI">' + ic('search') + ' רק בתיקיות</button></div>' +
      '<div id="sgChat"></div><div id="sgFound"></div></div></div>' +
    '<div class="card"><div class="card-h"><h3>' + ic('shield') + ' מה למדנו על אתרים</h3></div>' +
      (r.experience.length ? '<div class="table-wrap"><table><thead><tr><th>אתר</th><th>הצליחו</th><th>נכשלו</th><th class="hide-sm">תקלה אחרונה</th><th>מתי</th></tr></thead><tbody>' +
        r.experience.map((e) => '<tr><td dir="ltr" style="text-align:right">' + esc(e.site) + '</td><td>' + num(e.ok) + '</td><td>' + (e.fail ? '<span class="chip danger">' + num(e.fail) + '</span>' : '0') + '</td><td class="hide-sm small">' + esc(e.fail ? e.last_error || '' : '') + '</td><td class="small">' + ago(e.at) + '</td></tr>').join('') +
        '</tbody></table></div>' : '<div class="empty">' + ic('shield') + 'עוד אין ניסיון</div>') + '</div>' +
    '<div class="card"><div class="card-h"><h3>' + ic('week') + ' יומן חיפושים והורדות</h3></div>' +
      (r.log.length ? r.log.map((x) => '<div class="msg"><div class="msg-h"><span class="chip ' + (x.ok ? 'ok' : 'danger') + '">' + (x.action === 'search' ? 'חיפוש' : 'הורדה') + (x.ok ? '' : ' נכשל') + '</span>' +
        (x.phone ? '<button class="link" data-phone="' + esc(x.phone) + '">' + phoneLabel(x.phone, x.who) + '</button>' : '') + '<span>' + fmtDate(x.at) + '</span>' + (x.site ? '<span class="chip">' + esc(x.site) + '</span>' : '') + (x.ms ? '<span class="chip">' + (x.ms / 1000).toFixed(1) + ' שנ׳</span>' : '') + '</div>' +
        (x.query ? '<div class="msg-q">' + esc(x.query) + '</div>' : '') + (x.url ? '<div class="small muted" dir="ltr" style="text-align:right;word-break:break-all">' + esc(x.url) + '</div>' : '') +
        (x.detail ? '<div class="msg-a' + (x.ok ? '' : ' err') + '">' + esc(x.detail) + '</div>' : '') + '</div>').join('') : '<div class="empty">' + ic('week') + 'אין רשומות</div>') + '</div>';
  const out = $('#sgOut');
  const showTry = (t) => {
    if (t.error) return '<div class="note-box danger">' + ic('alert') + '<div>' + esc(t.error) + '</div></div>';
    if (t.from) return '<div class="note-box ok">' + ic('check') + '<div>נמצא קובץ להורדה' + (t.via === 'browser' ? ' (דרך דפדפן)' : '') + ': <span dir="ltr">' + esc(t.from) + '</span></div></div>';
    if (t.choose) return '<div class="note-box ok">' + ic('check') + '<div>נמצאו ' + t.files.length + ' קבצים' + (t.via === 'browser' ? ' (דרך דפדפן)' : '') + ': ' + t.files.slice(0, 20).map((f) => esc(f.file)).join(' · ') + '</div></div>';
    if (t.links) return '<div class="note-box gold">' + ic('info') + '<div>אין קובץ בדף עצמו. ה-AI ייכנס לאחד הקישורים שבו, למשל: ' + t.links.slice(0, 8).map((l) => esc(l.text)).join(' · ') + '</div></div>';
    return '';
  };
  $('#sgTry').onclick = async () => {
    const url = $('#sgUrl').value.trim(); if (!url) return;
    out.innerHTML = '<div class="skel"></div>';
    try { out.innerHTML = showTry(await api('songs/try', { method: 'POST', body: { url } })); } catch (e) { out.innerHTML = showTry({ error: e.message }); }
  };
  $('#sgAdd').onclick = async () => {
    const url = $('#sgUrl').value.trim();
    if (!url) { out.innerHTML = showTry({ error: 'הדביקו קישור לתיקייה או לקובץ בדרייב, או לאתר' }); return; }
    if (!/^https?:\/\//i.test(url)) { out.innerHTML = showTry({ error: 'הקישור צריך להתחיל ב-https://' }); return; }
    const btn = $('#sgAdd'); btn.disabled = true; const was = btn.innerHTML; btn.innerHTML = ic('reset') + ' בודק את הקישור…';
    out.innerHTML = '<div class="skel"></div>';
    try {
      const a = await api('songs/sources', { method: 'POST', body: { url, name: $('#sgName').value.trim(), note: $('#sgNote').value.trim() } });
      if (a.indexed && a.indexed.error) { out.innerHTML = showTry({ error: 'המקור נשמר, אבל התיקייה לא נקראה: ' + a.indexed.error }); btn.disabled = false; btn.innerHTML = was; viewSongsSoon(4000); return; }
      toast(a.indexing ? (a.again ? 'התיקייה נקראת שוב ברקע' : 'נוסף. השירים נקראים ברקע (תיקייה גדולה לוקחת כמה דקות)') : a.indexed && a.indexed.files != null ? 'נוסף, עם ' + a.indexed.files + ' שירים' : 'נוסף');
      viewSongs().catch(fail);
    } catch (e) { out.innerHTML = showTry({ error: e.message || String(e) }); btn.disabled = false; btn.innerHTML = was; }
  };
  $('#sgFind').onclick = async () => {
    const q = $('#sgQ').value.trim(); if (!q) return;
    const box = $('#sgFound'); box.innerHTML = '<div class="skel"></div>';
    try {
      const f = await api('songs/files?q=' + encodeURIComponent(q));
      box.innerHTML = f.length ? '<div class="table-wrap"><table><tbody>' + f.map((x) => '<tr><td>' + esc(x.name) + (x.folder ? '<div class="small muted">' + esc(x.folder) + '</div>' : '') + '</td><td class="small">' + esc(x.source || '') + '</td><td><a class="btn ghost sm" target="_blank" rel="noopener" href="' + esc(x.url) + '">' + ic('send') + '</a></td></tr>').join('') + '</tbody></table></div>' : '<div class="empty">לא נמצא במקורות</div>';
    } catch (e) { box.innerHTML = showTry({ error: e.message }); }
  };
  $('#sgQ').onkeydown = (e) => { if (e.key === 'Enter') $('#sgAsk').click(); };
  api('phones').then((ps) => { const dl = $('#sgPhones'); if (dl) dl.innerHTML = ps.map((p) => '<option value="' + esc(p.phone) + '">' + esc(p.name || '') + '</option>').join(''); }).catch(() => {});
  const drawChat = () => {
    $('#sgChat').innerHTML = songChat.map((h) => '<div class="msg"><div class="msg-q"><b>' + esc(h.question) + '</b></div><div class="msg-a" style="white-space:pre-wrap">' + (h.answer ? esc(h.answer) : '<div class="skel"></div>') + '</div>' + (h.found ? songFoundHtml(h.found) : '') + '</div>').join('');
  };
  drawChat();
  $('#sgNew').onclick = () => { songChat = []; drawChat(); $('#sgFound').innerHTML = ''; };
  $('#sgAsk').onclick = async () => {
    const q = $('#sgQ').value.trim(); if (!q) return;
    const btn = $('#sgAsk'); btn.disabled = true;
    const turn = { question: q, answer: '' };
    const history = songChat.filter((h) => h.answer).map((h) => ({ question: h.question, answer: h.answer }));
    songChat.push(turn); drawChat(); $('#sgQ').value = '';
    try { const r = await api('songs/ask', { method: 'POST', body: { q, phone: $('#sgFor').value.trim(), history } }); turn.answer = r.answer || '(אין תשובה)'; turn.found = r.found; }
    catch (e) { turn.answer = 'תקלה: ' + (e.message || e); }
    btn.disabled = false; drawChat();
  };
  if (!main.dataset.sgdl) main.dataset.sgdl = '1', main.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-sgdl]'); if (!b) return;
    b.disabled = true; const was = b.innerHTML; b.innerHTML = 'מוריד…';
    try {
      const r = await api('songs/download', { method: 'POST', body: { url: b.dataset.sgdl, name: b.dataset.name || '', pick: +b.dataset.pick || 0, phone: $('#sgFor').value.trim() } });
      if (r.saved) { b.innerHTML = ic('check') + ' ' + esc(r.material); toast('נשמר בחומרים של ' + r.for + ': ' + r.material); }
      else if (r.downloading) { b.innerHTML = 'יורד ברקע'; toast('ההורדה רצה ברקע (אפשר לראות בלשונית עבודות ברקע)'); }
      else if (r.indexing) { b.innerHTML = 'התיקייה נקראת'; toast('תיקיית הדרייב נקראת ברקע. נסו שוב בעוד כמה דקות'); }
      else if (r.choose || r.links) { b.innerHTML = was; b.disabled = false; songChat.push({ question: 'מה יש ב: ' + (b.dataset.name || b.dataset.sgdl), answer: r.choose ? 'יש כאן כמה קבצים, בחרו מה להוריד' : 'אין כאן קובץ ישיר. אלה הקישורים שבדף', found: { links: r.choose ? (r.files || []).map((x) => ({ name: x.file, url: b.dataset.sgdl, pick: x.pick })) : (r.links || []).map((l) => ({ name: l.name || l.text || l.url, url: l.url })) } }); drawChat(); }
      else { b.innerHTML = was; b.disabled = false; toast(r.error || r.note || 'לא הורד'); }
    } catch (err) { b.innerHTML = was; b.disabled = false; fail(err); }
  });
  if (r.sources.some((x) => x.state === 'indexing' && !srcStuck(x))) viewSongsSoon(8000);
  $$('[data-phone]', main).forEach((b) => { b.onclick = () => openPhone(b.dataset.phone); });
  $$('[data-sdel]', main).forEach((b) => { b.onclick = async () => { if (!confirm('למחוק את המקור? (השירים שכבר הורדו נשארים)')) return; try { await api('songs/sources/' + b.dataset.sdel, { method: 'DELETE' }); toast('נמחק'); viewSongs().catch(fail); } catch (e) { fail(e); } }; });
  $$('[data-sre]', main).forEach((b) => { b.onclick = async () => { b.disabled = true; try { const x = await api('songs/sources/' + b.dataset.sre + '/index', { method: 'POST' }); toast(x.indexing ? 'התיקייה נקראת ברקע' : 'נקראו ' + ((x.indexed && x.indexed.files) || 0) + ' שירים'); viewSongs().catch(fail); } catch (e) { fail(e); b.disabled = false; } }; });
  $$('[data-sfiles]', main).forEach((b) => { b.onclick = async () => {
    try {
      const f = await api('songs/files?source=' + b.dataset.sfiles);
      const box = $('#sgFound'); box.innerHTML = f.length ? '<div class="table-wrap"><table><tbody>' + f.map((x) => '<tr><td>' + esc(x.name) + (x.folder ? '<div class="small muted">' + esc(x.folder) + '</div>' : '') + '</td><td><a class="btn ghost sm" target="_blank" rel="noopener" href="' + esc(x.url) + '">' + ic('send') + '</a></td></tr>').join('') + '</tbody></table></div>' : '<div class="empty">אין שירים במקור הזה</div>';
      box.scrollIntoView({ behavior: 'smooth', block: 'center' });
    } catch (e) { fail(e); }
  }; });
  $$('[data-sedit]', main).forEach((b) => { b.onclick = async () => {
    const x = r.sources.find((y) => String(y.id) === b.dataset.sedit); if (!x) return;
    const name = prompt('שם', x.name || ''); if (name == null) return;
    const note = prompt('מה יש שם, ומתי להשתמש בו', x.note || ''); if (note == null) return;
    const tips = prompt('טיפים להורדה (למשל: צריך להיכנס לדף האלבום)', x.tips || ''); if (tips == null) return;
    try { await api('songs/sources/' + x.id, { method: 'PUT', body: { name, note, tips } }); toast('נשמר'); viewSongs().catch(fail); } catch (e) { fail(e); }
  }; });
}

// ------------------------------------------------------------------ phones
let phonesCache = [];
async function viewPhones() {
  phonesCache = await api('phones');
  const cfg = (await api('config')).config;
  const main = $('#main');
  const draw = () => {
    const q = state.pq.replace(/\D/g, '') || state.pq;
    const rows = phonesCache.filter((p) => (state.pfilter === 'all' || p.status === state.pfilter || (state.pfilter === 'custom' && p.has_rules && (p.max_q != null || p.per || p.per_call != null || p.instructions))) &&
      (!state.pq || p.phone.includes(q) || p.name.includes(state.pq)));
    const count = (k) => phonesCache.filter((p) => p.status === k).length;
    $('#plist').innerHTML = rows.length ? '<div class="table-wrap"><table><thead><tr><th>טלפון</th><th>מצב</th><th>שימוש בתקופה</th><th class="hide-sm">הגבלות</th><th class="hide-sm">שאלות בסך הכל</th><th class="hide-sm">אחרון</th></tr></thead><tbody>' +
      rows.map((p) => {
        const [st, c] = STATUS[p.status];
        const own = [p.max_q != null || p.per ? 'מכסה' : '', p.per_call != null ? 'לשיחה' : '', p.instructions ? (p.instr_mode === 'replace' ? 'הנחיות במקום' : 'הנחיות') : '', (p.system_ids || []).length ? 'מערכות: ' + p.system_ids.length : '', p.emails ? 'מייל' : ''].filter(Boolean);
        return '<tr class="click" data-open="' + esc(p.phone) + '"><td>' + phoneLabel(p.phone, p.name) + (p.group_name ? ' <span class="chip gold">' + esc(p.group_name) + (p.shared ? ' · משותף' : '') + '</span>' : '') + '</td>' +
          '<td><span class="chip ' + c + '">' + st + '</span>' + (!p.allowed && p.status !== 'blocked' ? ' <span class="chip warn">לא מורשה</span>' : '') + '</td>' +
          '<td class="num">' + (p.limit > 0 ? num(p.used) + ' / ' + num(p.limit) + ' <span class="muted small">' + perText(p.eff_per) + '</span>' : num(p.used) + ' <span class="muted small">ללא הגבלה</span>') + '</td>' +
          '<td class="hide-sm">' + (own.length ? own.map((o) => '<span class="chip accent">' + o + '</span>').join(' ') : '<span class="muted small">כלליות</span>') + '</td>' +
          '<td class="hide-sm num">' + num(p.total) + '</td><td class="hide-sm muted small">' + ago(p.last_at) + '</td></tr>';
      }).join('') + '</tbody></table></div>' : '<div class="empty">' + ic('users') + 'אין טלפונים להצגה</div>';
    $$('[data-open]', main).forEach((tr) => { tr.onclick = () => openPhone(tr.dataset.open); });
    $$('[data-pf]', main).forEach((b) => b.classList.toggle('on', b.dataset.pf === state.pfilter));
    $('#cnt-allowed').textContent = count('allowed'); $('#cnt-blocked').textContent = count('blocked');
  };
  main.innerHTML = '<div class="note-box info">' + ic('info') + '<div>' + (cfg.access === 'all'
    ? 'כרגע <b>כל מספר מזוהה</b> יכול להשתמש בשלוחה, חוץ ממספרים חסומים.'
    : 'כרגע רק מספרים שסומנו <b>מורשה</b> יכולים להשתמש בשלוחה.') +
    ' המכסה הכללית: ' + (cfg.maxQ > 0 ? num(cfg.maxQ) + ' שאלות ' + perText(cfg.per) : 'ללא הגבלה') + ', ועד ' + num(cfg.perCall) + ' שאלות בשיחה. ' +
    '<button class="link" id="gorules">שינוי</button></div></div>' +
    '<div class="card"><div class="card-h"><div class="search">' + ic('search') + '<input id="pq" placeholder="חיפוש לפי מספר או שם" value="' + esc(state.pq) + '"></div>' +
    '<div class="seg"><button data-pf="all">הכל</button><button data-pf="allowed">מורשים <span class="count" id="cnt-allowed"></span></button><button data-pf="blocked">חסומים <span class="count" id="cnt-blocked"></span></button><button data-pf="custom">עם הגדרות אישיות</button></div>' +
    '<button class="btn primary" id="addp">' + ic('plus') + ' לקוח חדש</button></div><div id="plist"></div></div>';
  $('#gorules').onclick = () => showTab('rules');
  $('#pq').oninput = (e) => { state.pq = e.target.value.trim(); draw(); };
  $$('[data-pf]').forEach((b) => { b.onclick = () => { state.pfilter = b.dataset.pf; draw(); }; });
  $('#addp').onclick = () => openPhone('');
  draw();
}

// The client's card: tabs inside one form (all saved together), the history apart; the buttons stay in view.
const PANES = [['main', 'פרטים', 'users'], ['limits', 'הגבלות', 'week'], ['ai', 'AI ונושאים', 'spark'], ['mail', 'מיילים ומערכות', 'mail'], ['lib', 'חומרים', 'folder'], ['drafts', 'טיוטות', 'chat'], ['hist', 'היסטוריה', 'chat']];
async function openPhone(phone, pane) {
  const [p, cfg, groups, systems] = await Promise.all([
    phone ? api('phones/' + encodeURIComponent(phone)) : Promise.resolve({ phone: '', name: '', status: 'default', max_q: null, per: null, per_call: null, instructions: '', instr_mode: 'add', has_rules: false, used: 0, total: 0, limit: 0 }),
    api('config').then((r) => r.config), api('groups'), api('systems')]);
  const host = location.hostname.replace(/^www\./, '');
  const panes = PANES.filter((x) => phone || (x[0] !== 'hist' && x[0] !== 'lib' && x[0] !== 'drafts'));
  let cur = pane || store.get('ai_pane') || 'main';
  if (!panes.some((x) => x[0] === cur)) cur = 'main';
  const opt = (name, list, val) => '<select name="' + name + '">' + list.map(([k, t]) => '<option value="' + k + '"' + (String(val ?? '') === k ? ' selected' : '') + '>' + t + '</option>').join('') + '</select>';
  const sec = (k, html) => '<div class="pane" data-pane="' + k + '"' + (k === cur ? '' : ' hidden') + '>' + html + '</div>';
  const d = dialog(phone ? ic('phone') + ' ' + phoneLabel(p.phone, p.name) : ic('plus') + ' לקוח חדש',
    (phone ? '<div class="row" style="margin-bottom:12px;gap:10px;flex-wrap:wrap"><span class="chip ' + STATUS[p.status][1] + '">' + STATUS[p.status][0] + '</span>' +
      (p.group_name ? '<span class="chip">' + ic('users', ' style="width:12px;height:12px"') + ' ' + esc(p.group_name) + '</span>' : '') +
      '<span class="small">בתקופה הנוכחית: <b>' + num(p.used) + '</b>' + (p.limit > 0 ? ' מתוך ' + num(p.limit) + ' ' + perText(p.eff_per) : ' (ללא הגבלה)') + '</span>' +
      '<span class="muted small">' + num(p.total) + ' שאלות בסך הכל</span></div>' : '') +
    '<div class="seg" id="ptabs" style="margin-bottom:14px">' + panes.map((x) => '<button type="button" data-p="' + x[0] + '"' + (x[0] === cur ? ' class="on"' : '') + '>' + ic(x[2], ' style="width:14px;height:14px;vertical-align:-2px"') + ' ' + x[1] + '</button>').join('') + '</div>' +
    '<form id="pf">' +
    sec('main', '<div class="grid2">' +
      (phone ? '' : '<label class="f">מספר טלפון<input name="phone" required inputmode="tel" dir="ltr" placeholder="05XXXXXXXX"></label>') +
      '<label class="f">שם<input name="name" maxlength="80" value="' + esc(p.name) + '" placeholder="לזיהוי (לא חובה)"></label>' +
      '<label class="f">מצב' + opt('status', Object.entries(STATUS).map(([k, [t]]) => [k, t]), p.status) + '</label>' +
      '<label class="f">קבוצה<select name="group_id"><option value="">בלי קבוצה</option>' + groups.map((g) => '<option value="' + g.id + '"' + (p.group_id === g.id ? ' selected' : '') + '>' + esc(g.name) + (g.shared ? ' (מכסה משותפת)' : '') + '</option>').join('') + '</select></label></div>' +
      '<p class="hint">' + (cfg.access === 'all' ? '"רגיל" ו"מורשה" יכולים להשתמש (כל מספר מזוהה מורשה). "חסום" לא יכול.' : 'כרגע רק "מורשה" יכול להשתמש. "רגיל" ו"חסום" שומעים שאין להם הרשאה.') + '</p>') +
    sec('limits', '<div class="grid2">' +
      '<label class="f">כמה שאלות (0 = ללא הגבלה)<input name="max_q" type="number" min="0" max="99999" value="' + (p.max_q ?? '') + '" placeholder="כללי: ' + cfg.maxQ + '"></label>' +
      '<label class="f">בכל<span>' + perPicker('pper', p.per, true) + '</span></label>' +
      '<label class="f">שאלות בשיחה אחת<input name="per_call" type="number" min="1" max="100" value="' + (p.per_call ?? '') + '" placeholder="כללי: ' + cfg.perCall + '"></label>' +
      '<label class="f">קטעי מוזיקה ביום (0 = אסור)<input name="music_per_day" type="number" min="0" max="1000" value="' + (p.music_per_day ?? '') + '" placeholder="' + (p.group_name ? 'מהקבוצה' : 'כללי') + ': ' + (p.eff_music ?? cfg.musicPerDay) + '"></label>' +
      '<label class="f">להשמיע בתחילת שיחה כמה שאלות נותרו' + opt('say_remaining', [['', 'כמו בהגדרה הכללית (' + (p.eff_say_remaining === false && p.say_remaining == null ? 'לא' : 'כן') + ')'], ['1', 'כן'], ['0', 'לא']], p.say_remaining ?? '') + '</label>' +
      '<label class="f">להציע תשובה שלא נשמעה (אחרי ניתוק)' + opt('offer_cut', [['', (p.group_name ? 'כמו בקבוצה' : 'כמו בהגדרה הכללית') + ' (' + (p.offer_cut == null && p.eff_offer_cut === false ? 'לא' : 'כן') + ')'], ['1', 'כן'], ['0', 'לא']], p.offer_cut ?? '') + '</label></div>' +
      '<p class="hint">שדה ריק לוקח את ההגדרה מהקבוצה, ואם אין קבוצה מההגדרה הכללית. הגבלה אישית לא נספרת במכסה המשותפת של הקבוצה.</p>') +
    sec('ai', '<label class="f">הנחיות אישיות ל-AI<textarea name="instructions" rows="6" maxlength="8000" placeholder="למשל: ענה תמיד באנגלית. או: המתקשר הוא תלמיד, הסבר בפשטות">' + esc(p.instructions) + '</textarea></label>' +
      '<div class="seg" style="margin-top:8px"><label class="row" style="padding:5px 10px;cursor:pointer"><input type="radio" name="instr_mode" value="add"' + (p.instr_mode !== 'replace' ? ' checked' : '') + '> בנוסף להנחיות הכלליות</label>' +
      '<label class="row" style="padding:5px 10px;cursor:pointer"><input type="radio" name="instr_mode" value="replace"' + (p.instr_mode === 'replace' ? ' checked' : '') + '> במקום ההנחיות הכלליות</label></div>' +
      '<div class="section-t">' + ic('shield') + ' נושאים מותרים בלבד</div>' +
      '<textarea name="topics" rows="2" maxlength="1000" placeholder="' + esc(p.eff_topics && !p.topics ? 'מהקבוצה או מההגדרה הכללית: ' + p.eff_topics : 'ריק = בלי הגבלה. למשל: מערכות טלפוניות בימות המשיח') + '">' + esc(p.topics || '') + '</textarea>' +
      '<div class="grid2" style="margin-top:10px"><label class="f">שאלות על השירות כשהנושאים מוגבלים' + opt('allow_service', [['', 'כמו בהגדרה הכללית'], ['1', 'מותרות'], ['0', 'חסומות']], p.allow_service ?? '') + '</label></div>' +
      '<p class="hint">הכללים הקבועים (תשובה קצרה, טקסט רגיל להקראה) נשלחים תמיד.</p>') +
    sec('mail', '<label class="f">מיילים של הלקוח (מופרדים בפסיק)<input name="emails" dir="ltr" value="' + esc(p.emails || '') + '" placeholder="name@example.com"></label>' +
      '<p class="hint">מייל ל-<b dir="ltr">ai@' + esc(host) + '</b> מהכתובות האלה מקבל את אותן הגדרות של הלקוח. כל כתובת שייכת ללקוח אחד בלבד.</p>' +
      '<div class="section-t">' + ic('phone') + ' מערכות שהלקוח יכול לעבוד עליהן</div>' +
      sw('can_download', !!p.can_download, 'מותר לחפש ולהוריד שירים מהרשת', 'ה-AI מחפש שירים ומוזיקה באינטרנט, מוריד אותם לחומרים של המשתמש ומשלב אותם כמוזיקת רקע') +
      sw('can_forms', !!p.can_forms, 'מותר לבנות טפסים והרשמות', 'שלוחות הרשמה (למשל להסעה) ומקשים בקבצים שמובילים אליהן, במערכות שמאפשרות זאת. זו הרשאה מיוחדת') +
      (systems.length ? '<div class="grid2">' + systems.map((sy) => '<label class="switch"><input type="checkbox" name="sys" value="' + sy.id + '"' + ((p.system_ids || []).includes(sy.id) ? ' checked' : '') + '><div><b>' + esc(sy.name) + '</b></div></label>').join('') + '</div>'
        : '<p class="hint">עדיין לא חוברו מערכות (בלשונית "מערכות וטיוטות").</p>') +
      '<p class="hint">בשיחה או במייל הלקוח עובד על המערכות שסומנו: קודם נוצרת טיוטה, ורק אחרי אישור היא עולה לשלוחה. עם יותר ממערכת אחת, ה-AI שואל באיזו לטפל.</p>') +
    '<p class="err" id="perr"></p></form>' +
    (phone ? sec('hist', '<div id="phist"><div class="skel"></div><div class="skel" style="width:70%"></div></div>') + sec('lib', '<div id="plib"><div class="skel"></div></div>') + sec('drafts', '<div id="pdrafts"><div class="skel"></div></div>') : ''),
    '<button class="btn primary" id="psave">' + ic('check') + ' שמירה</button>' +
    (phone ? '<button class="btn" id="preset">' + ic('reset') + ' איפוס המונה</button>' +
      (p.has_rules ? '<button class="btn danger" id="pdel">' + ic('trash') + ' הסרת ההגדרות</button>' : '') : ''));
  d.classList.add('wide');
  wirePer(d);
  let histDone = false, libDone = false, drDone = false;
  const show = (k) => {
    cur = k; store.set('ai_pane', k);
    $$('#ptabs [data-p]', d).forEach((b) => b.classList.toggle('on', b.dataset.p === k));
    $$('[data-pane]', d).forEach((el) => { el.hidden = el.dataset.pane !== k; });
    $('#psave').hidden = k === 'hist' || k === 'lib' || k === 'drafts';
    $('.dlg-body', d).scrollTop = 0;
    if (k === 'hist' && !histDone) { histDone = true; drawHistory(d, phone).catch(fail); }
    if (k === 'lib' && !libDone) { libDone = true; drawMaterials(d, phone).catch(fail); }
    if (k === 'drafts' && !drDone) { drDone = true; drawDrafts($('#pdrafts', d), phone).catch(fail); }
  };
  $('#ptabs').onclick = (e) => { const b = e.target.closest('[data-p]'); if (b) show(b.dataset.p); };
  show(cur);
  $('#psave').onclick = async () => {
    const f = new FormData($('#pf'));
    const target = phone || String(f.get('phone') || '').trim();
    try {
      if (!target) { show('main'); throw new Error('הקלידו מספר טלפון'); }
      await api('phones/' + encodeURIComponent(target), { method: 'PUT', body: {
        name: f.get('name'), status: f.get('status'), max_q: f.get('max_q'), per: readPer(d, 'pper') || null, per_call: f.get('per_call'),
        group_id: f.get('group_id') || null, music_per_day: f.get('music_per_day'),
        instructions: f.get('instructions'), instr_mode: f.get('instr_mode'), topics: f.get('topics') || '',
        emails: f.get('emails') || '', system_ids: f.getAll('sys').map(Number),
        say_remaining: f.get('say_remaining') === '' ? null : f.get('say_remaining') === '1', allow_service: f.get('allow_service') === '' ? null : f.get('allow_service') === '1',
        offer_cut: f.get('offer_cut') === '' ? null : f.get('offer_cut') === '1', can_forms: f.has('can_forms'), can_download: f.has('can_download'),
      } });
      d.close(); toast('נשמר'); if (state.tab === 'phones') viewPhones().catch(fail);
    } catch (e) { $('#perr').textContent = e.message; fail(e); }
  };
  if (!phone) return;
  $('#preset').onclick = async () => {
    if (!(await ask({ title: 'איפוס המונה', text: 'מעכשיו המספר יכול לשאול שוב את כל המכסה. השאלות הקודמות נשארות בהיסטוריה.', ok: 'איפוס' }))) return;
    try { await api('phones/' + encodeURIComponent(phone) + '/reset', { method: 'POST' }); toast('המונה אופס'); openPhone(phone, cur); if (state.tab === 'phones') viewPhones().catch(fail); } catch (e) { fail(e); }
  };
  if ($('#pdel')) $('#pdel').onclick = async () => {
    if (!(await ask({ title: 'הסרת ההגדרות', text: 'השם, המצב, ההגבלות וההנחיות האישיות יימחקו, והמספר יחזור להגדרות הכלליות. השאלות נשארות.', ok: 'הסרה', danger: true }))) return;
    try { await api('phones/' + encodeURIComponent(phone), { method: 'DELETE' }); d.close(); toast('ההגדרות הוסרו'); if (state.tab === 'phones') viewPhones().catch(fail); } catch (e) { fail(e); }
  };
}

// what the client keeps: files sent by mail, recordings, music made, and texts (words, lyrics)
const MAT_FROM = { mail: 'נשלח במייל', email: 'נשמר מהמייל', call: 'הוקלט בטלפון', phone: 'נשמר בשיחה', music: 'מוזיקה שנוצרה', admin: 'נוסף כאן' };
const DSTATE = { draft: ['מחכה לאישור', 'warn'], published: ['הועלתה', 'ok'], discarded: ['בוטלה', ''] };
/** All the drafts (or one client's), every status, with a filter; waiting ones can be heard, uploaded or cancelled. */
async function drawDrafts(box, phone, kind) {
  kind = kind == null ? '' : kind;
  const rows = await api('drafts' + (phone ? '?phone=' + encodeURIComponent(phone) : ''));
  const n = (k) => rows.filter((d) => !k || d.status === k).length;
  const list = rows.filter((d) => !kind || d.status === kind);
  box.innerHTML = '<div class="row" style="gap:8px;flex-wrap:wrap;margin-bottom:10px">' + [['', 'הכל'], ['draft', 'מחכות'], ['published', 'הועלו'], ['discarded', 'בוטלו']].map((k) =>
    '<button class="btn sm ' + (kind === k[0] ? 'primary' : 'ghost') + '" data-dk="' + k[0] + '" type="button">' + k[1] + ' (' + n(k[0]) + ')</button>').join('') + '</div>' +
    (list.length ? '<div class="card" style="margin:0">' + list.map((d) => { const st = DSTATE[d.status] || [d.status, '']; return '<div class="msg row"><div class="grow"><div class="msg-h"><b>טיוטה ' + d.id + '</b>' +
      (phone ? '' : '<span>' + esc(d.client || d.who) + '</span>') + '<span class="chip accent">' + esc(d.system || '') + '</span><span dir="ltr">' + esc(target(d)) + '</span>' +
      (d.seconds ? '<span class="chip">' + d.seconds + ' שנ׳</span>' : '') + '<span class="chip ' + st[1] + '">' + st[0] + '</span><span class="muted small">' + fmtDate(d.at) + (d.done_at && d.status !== 'draft' ? ' · ' + st[0] + ' ' + fmtDate(d.done_at) : '') + '</span></div></div>' +
      (d.status !== 'discarded' ? '<button class="btn ghost sm" data-dplay="' + d.id + '">' + ic('send') + ' השמעה</button>' : '') +
      (d.status === 'draft' ? '<button class="btn sm primary" data-dpub="' + d.id + '">' + ic('check') + ' העלאה</button><button class="btn ghost sm danger" data-ddel="' + d.id + '">' + ic('x') + ' ביטול</button>' : '') + '</div>'; }).join('') + '</div>'
      : '<div class="empty">' + ic('chat') + 'אין טיוטות</div>');
  const again = () => drawDrafts(box, phone, kind).catch(fail);
  $$('[data-dk]', box).forEach((b) => { b.onclick = () => drawDrafts(box, phone, b.dataset.dk).catch(fail); });
  draftButtons(box, again);
}

async function drawMaterials(d, phone, view) {
  const box = $('#plib', d);
  view = view || { q: '', kind: '', folder: '' };
  const all = await api('phones/' + encodeURIComponent(phone) + '/materials');
  const q = view.q.trim().toLowerCase();
  const fcount = {};
  all.forEach((m) => { fcount[m.folder] = (fcount[m.folder] || 0) + 1; });
  const folders = Object.keys(fcount).sort((a, b) => a.localeCompare(b, 'he'));
  if (view.folder && !fcount[view.folder]) view.folder = '';
  const rows = all.filter((m) => (!view.folder || m.folder === view.folder) && (!view.kind || m.kind === view.kind) && (!q || (m.name + ' ' + (m.note || '') + ' ' + (m.text || '') + ' ' + m.folder).toLowerCase().includes(q)));
  const matRow = (m) => '<div class="msg"><div class="msg-h"><span class="chip ' + (m.kind === 'text' ? 'gold' : 'accent') + '">' + (m.kind === 'text' ? 'טקסט' : 'שמע') + '</span><b>' + esc(m.name) + '</b>' +
      '<span class="muted small">lib:' + m.id + ' · ' + (MAT_FROM[m.origin] || esc(m.origin || '')) + ' · ' + fmtDate(m.at) + (m.seconds ? ' · ' + m.seconds + ' שנ׳' : '') + '</span><span class="grow"></span>' +
      (m.kind === 'audio' ? '<button class="btn ghost sm" data-mplay="' + m.id + '">' + ic('send') + ' השמעה</button>' : '') +
      '<button class="btn ghost sm" data-medit="' + m.id + '">' + ic('edit') + ' עריכה</button><button class="btn ghost icon sm danger" data-mdel="' + m.id + '" title="מחיקה">' + ic('trash') + '</button></div>' +
      (m.note ? '<div class="small muted">' + esc(m.note) + '</div>' : '') + (m.kind === 'text' && m.text ? '<div class="msg-a" style="white-space:pre-wrap">' + esc(m.text) + (m.text_len > 300 ? '…' : '') + '</div>' : '') + '</div>';
  // without a chosen folder: grouped by folder; with one: just its materials
  const groups = view.folder ? [[view.folder, rows]] : folders.map((f) => [f, rows.filter((m) => m.folder === f)]).filter((g) => g[1].length);
  const audioN = all.filter((m) => m.kind === 'audio').length;
  box.innerHTML = '<p class="hint" style="margin-top:0">החומרים הפרטיים של הלקוח, מסודרים בתיקיות (הלקוח יכול לבקש בטלפון או במייל ליצור תיקייה, להעביר אליה או לשנות שם): קבצים ששלח במייל, הקלטות, מוזיקה שנוצרה לו וטקסטים. לא שייכת למערכת מסוימת. נשמר עד שמוחקים, וזמין לו בטלפון ובמייל (ה-AI מוצא לפי השם).</p>' +
    '<div id="mDrop" class="card" style="margin:0 0 12px;border:2px dashed var(--line);text-align:center;padding:16px;cursor:pointer">' + ic('folder') +
    ' <b>העלאת קבצי שמע</b><div class="small muted">גוררים לכאן או לוחצים לבחירה (wav, mp3, m4a ועוד; אפשר כמה יחד)</div><input id="mFile" type="file" accept="audio/*,.wav,.mp3,.m4a,.ogg,.aac,.wma" multiple hidden></div>' +
    '<div id="mProg" class="small muted" style="margin-bottom:8px"></div>' +
    '<div class="row" style="gap:6px;flex-wrap:wrap;margin-bottom:8px">' + ic('folder') + ' <button class="btn sm ' + (!view.folder ? 'primary' : 'ghost') + '" data-mfold="" type="button">כל התיקיות</button>' +
    folders.map((f) => '<button class="btn sm ' + (view.folder === f ? 'primary' : 'ghost') + '" data-mfold="' + esc(f) + '" type="button">' + esc(f) + ' (' + fcount[f] + ')</button>').join('') +
    (view.folder ? '<button class="btn sm ghost" id="mRen" type="button">' + ic('edit') + ' שינוי שם התיקייה</button>' : '') + '</div>' +
    '<datalist id="mFolders">' + folders.map((f) => '<option value="' + esc(f) + '">').join('') + '</datalist>' +
    '<div class="row" style="gap:8px;flex-wrap:wrap;margin-bottom:10px"><input id="mQ" class="grow" placeholder="חיפוש לפי שם, הערה או טקסט" value="' + esc(view.q) + '" style="min-width:160px">' +
    [['', 'הכל (' + all.length + ')'], ['audio', 'שמע (' + audioN + ')'], ['text', 'טקסט (' + (all.length - audioN) + ')']].map((k) => '<button class="btn sm ' + (view.kind === k[0] ? 'primary' : 'ghost') + '" data-mkind="' + k[0] + '" type="button">' + k[1] + '</button>').join('') + '</div>' +
    (rows.length ? groups.map((g) => '<div class="section-t" style="margin:10px 0 6px">' + ic('folder') + ' ' + esc(g[0]) + ' <span class="muted small">(' + g[1].length + ')</span></div><div class="card" style="margin:0">' + g[1].map(matRow).join('') + '</div>').join('')
      : '<div class="empty">' + ic('folder') + (all.length ? 'לא נמצא חומר מתאים' : 'עוד אין חומרים שמורים') + '</div>') +
    '<details style="margin-top:12px"><summary class="section-t" style="cursor:pointer">' + ic('plus') + ' הוספת טקסט</summary><div class="grid2"><label class="f">שם<input id="mName" maxlength="120" placeholder="למשל: המילים לשיר"></label></div>' +
    '<label class="f">תיקייה<input id="mFold" maxlength="60" list="mFolders" placeholder="ריק = טקסטים" value="' + esc(view.folder) + '"></label><label class="f">הטקסט<textarea id="mText" rows="4"></textarea></label><button class="btn sm primary" id="mAdd" type="button">' + ic('check') + ' שמירה</button></details>';
  const again = () => drawMaterials(d, phone, view).catch(fail);
  $('#mAdd', box).onclick = async () => {
    try { await api('phones/' + encodeURIComponent(phone) + '/materials', { method: 'POST', body: { name: $('#mName', box).value, text: $('#mText', box).value, folder: $('#mFold', box).value } }); toast('נשמר'); again(); } catch (e) { fail(e); }
  };
  let timer = null;
  $('#mQ', box).oninput = (e) => { view.q = e.target.value; clearTimeout(timer); timer = setTimeout(() => { again(); setTimeout(() => { const i = $('#mQ', box); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } }, 50); }, 300); };
  // uploading: each file is read here and sent; the server converts it to the phone format
  const drop = $('#mDrop', box), input = $('#mFile', box), prog = $('#mProg', box);
  const send = async (files) => {
    files = [...files].filter((f) => f.size);
    for (let i = 0; i < files.length; i++) {
      const f = files[i];
      prog.textContent = 'מעלה ' + (i + 1) + ' מתוך ' + files.length + ': ' + f.name + '…';
      try {
        if (f.size > 40 * 1024 * 1024) throw new Error('הקובץ גדול מ-40MB');
        const data = await new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1] || ''); r.onerror = () => no(new Error('לא הצלחתי לקרוא את הקובץ')); r.readAsDataURL(f); });
        await api('phones/' + encodeURIComponent(phone) + '/materials', { method: 'POST', body: { filename: f.name, mime: f.type, data, folder: view.folder } });
      } catch (e) { fail(new Error(f.name + ': ' + (e.message || e))); }
    }
    prog.textContent = '';
    if (files.length) { toast(files.length > 1 ? 'הקבצים הועלו' : 'הקובץ הועלה'); again(); }
  };
  drop.onclick = () => input.click();
  input.onchange = () => send(input.files);
  drop.ondragover = (e) => { e.preventDefault(); drop.style.borderColor = 'var(--accent)'; };
  drop.ondragleave = () => { drop.style.borderColor = ''; };
  drop.ondrop = (e) => { e.preventDefault(); drop.style.borderColor = ''; send(e.dataTransfer.files); };
  box.onclick = async (e) => {
    const pl = e.target.closest('[data-mplay]'), ed = e.target.closest('[data-medit]'), dl = e.target.closest('[data-mdel]'), kd = e.target.closest('[data-mkind]');
    if (kd) { view.kind = kd.dataset.mkind; again(); return; }
    const fd = e.target.closest('[data-mfold]');
    if (fd) { view.folder = fd.dataset.mfold; again(); return; }
    if (e.target.closest('#mRen')) {
      const to = (prompt('שם חדש לתיקייה "' + view.folder + '"', view.folder) || '').trim();
      if (!to || to === view.folder) return;
      try { await api('phones/' + encodeURIComponent(phone) + '/material-folders', { method: 'POST', body: { from: view.folder, to } }); view.folder = to; toast('שם התיקייה שונה'); again(); } catch (err) { fail(err); }
      return;
    }
    if (pl) playUrl(pl, 'materials/' + pl.dataset.mplay + '/audio', all.find((x) => x.id === +pl.dataset.mplay).name);
    if (dl) {
      if (!(await ask({ title: 'מחיקת החומר', text: 'הלקוח לא יוכל להשתמש בו יותר.', ok: 'מחיקה', danger: true }))) return;
      try { await api('materials/' + dl.dataset.mdel, { method: 'DELETE' }); toast('נמחק'); again(); } catch (err) { fail(err); }
    }
    if (ed) {
      const m = await api('materials/' + ed.dataset.medit);
      const row = ed.closest('.msg');
      row.innerHTML = '<div class="grid2"><label class="f">שם<input class="me-n" maxlength="120" value="' + esc(m.name) + '"></label><label class="f">הערה<input class="me-o" maxlength="500" value="' + esc(m.note || '') + '"></label><label class="f">תיקייה<input class="me-f" maxlength="60" list="mFolders" value="' + esc(m.folder || '') + '"></label></div>' +
        (m.kind === 'text' ? '<label class="f">הטקסט<textarea class="me-t" rows="6">' + esc(m.text || '') + '</textarea></label>' : '') +
        '<div class="row" style="gap:8px"><button class="btn sm primary me-s" type="button">' + ic('check') + ' שמירה</button><button class="btn sm ghost me-c" type="button">ביטול</button></div>';
      $('.me-c', row).onclick = again;
      $('.me-s', row).onclick = async () => {
        try { await api('materials/' + m.id, { method: 'PUT', body: { name: $('.me-n', row).value, note: $('.me-o', row).value, folder: $('.me-f', row).value, text: m.kind === 'text' ? $('.me-t', row).value : undefined } }); toast('נשמר'); again(); } catch (err) { fail(err); }
      };
    }
  };
}

/** The client's conversations (newest first); a click opens the conversation. */
async function drawHistory(d, phone) {
  const box = $('#phist', d);
  let offset = 0;
  const draw = async () => {
    const r = await api('conversations?phone=' + encodeURIComponent(phone) + '&offset=' + offset);
    box.innerHTML = (r.rows.length ? '<div class="card" style="margin:0">' + r.rows.map((c) => {
      const v = VIA[c.via];
      return '<div class="conv" data-hconv="' + esc(c.k) + '"><div class="av ' + v[2] + '">' + ic(v[1]) + '</div><div class="conv-b">' +
        '<div class="conv-m"><span>' + v[0] + '</span>' + (c.errors ? '<span class="chip danger">' + c.errors + ' תקלות</span>' : '') + (c.hidden ? '<span class="chip warn">נמחקה מהזיכרון</span>' : '') + '</div>' +
        '<div class="conv-t">' + esc(c.title || '(ללא תוכן)') + '</div><div class="conv-l">' + esc(c.last) + '</div></div>' +
        '<div class="conv-side"><span>' + ago(c.last_at) + '</span><span class="chip accent">' + c.n + ' שאלות</span></div></div>';
    }).join('') + '</div>' : '<div class="empty">' + ic('chat') + 'עוד אין שיחות</div>') +
      (r.total > 30 ? '<div class="pager"><span>' + num(offset + 1) + '–' + num(Math.min(offset + 30, r.total)) + ' מתוך ' + num(r.total) + '</span><span class="row">' +
        '<button class="btn sm" data-hp="-1"' + (offset ? '' : ' disabled') + '>הקודם</button><button class="btn sm" data-hp="1"' + (offset + 30 < r.total ? '' : ' disabled') + '>הבא</button></span></div>' : '');
    box.onclick = (e) => {
      const pg = e.target.closest('[data-hp]');
      if (pg) { offset = Math.max(0, offset + 30 * +pg.dataset.hp); draw().catch(fail); return; }
      const cv = e.target.closest('[data-hconv]');
      if (cv) { d.close(); state.conv = cv.dataset.hconv; showTab('messages'); }
    };
  };
  await draw();
}

// ------------------------------------------------------------------ groups
const KIND = { request: ['בקשה', 'accent'], missing: ['יכולת חסרה', 'gold'], bug: ['תקלה', 'danger'] };
async function viewReports() {
  const filter = state.rfilter || 'open';
  const rows = await api('reports?status=' + filter);
  const main = $('#main');
  main.innerHTML = '<div class="note-box info">' + ic('info') + '<div>כאן מה שמשתמשים ביקשו להעביר אליך ("תגיד לשימי…"), ומה שה-AI מצא שחסר או נכשל. כל פנייה נשלחת גם למייל של טלפון המנהל (בלשונית לקוחות). אפשר לשאול גם בטלפון: "השאירו לי משהו?".</div></div>' +
    '<div class="card"><div class="card-h"><h3>' + ic('alert') + ' פניות</h3><div class="seg">' + [['open', 'פתוחות'], ['done', 'טופלו'], ['all', 'הכל']].map(([k, t]) => '<button class="' + (filter === k ? 'on' : '') + '" data-rf="' + k + '">' + t + '</button>').join('') + '</div></div>' +
    (rows.length ? rows.map((r) => '<div class="msg"><div class="msg-h"><span class="chip ' + (KIND[r.kind] || ['', ''])[1] + '">' + (KIND[r.kind] || [r.kind])[0] + '</span>' +
      (r.phone ? '<button class="link" data-phone="' + esc(r.phone) + '">' + phoneLabel(r.phone, r.name) + '</button>' : '') + '<span>' + fmtDate(r.at) + '</span><span class="chip">' + (r.via === 'email' ? 'מייל' : 'טלפון') + '</span>' +
      (r.status === 'done' ? '<span class="chip ok">טופל</span>' : '') + '<span class="grow"></span>' +
      '<button class="btn sm" data-ranswer="' + r.id + '">' + ic('chat') + (r.answer ? ' תשובה חדשה' : ' מענה למשתמש') + '</button>' +
      (r.status === 'open' ? '<button class="btn sm" data-rdone="' + r.id + '">' + ic('check') + ' טופל</button>' : '') +
      '<button class="btn ghost icon sm" data-rdel="' + r.id + '" title="מחיקה">' + ic('trash') + '</button></div>' +
      '<div class="msg-q">' + esc(r.subject) + '</div><div class="msg-a" style="white-space:pre-wrap">' + esc(r.details) + '</div>' +
      (r.context ? '<details style="margin-top:6px"><summary class="muted small">מהשיחה</summary><div class="small" style="white-space:pre-wrap">' + esc(r.context) + '</div></details>' : '') +
      (r.note ? '<div class="muted small">הערה: ' + esc(r.note) + '</div>' : '') +
      (r.answer ? '<div class="answer-box"><b>' + ic('send', ' style="width:13px;height:13px"') + ' התשובה שנשלחה ' + ago(r.answer_at) + (r.told ? ' · המשתמש קיבל אותה' : ' · ישמע בשיחה הבאה') + '</b>' + esc(r.answer) + '</div>' : '') +
      '<div class="reply-row" data-rbox="' + r.id + '" hidden><textarea rows="3" maxlength="4000" placeholder="התשובה למשתמש. תישלח אליו במייל, ואם פנה בטלפון ישמע אותה בפתיחת השיחה הבאה">' + esc(r.answer || '') + '</textarea>' +
      '<div class="row" style="gap:8px;margin-top:6px"><button class="btn primary sm" data-rsend="' + r.id + '">' + ic('send') + ' שליחה וסימון כטופל</button><button class="btn ghost sm" data-rcancel="' + r.id + '">ביטול</button></div></div>' +
      '</div>').join('')
      : '<div class="empty">' + ic('alert') + (filter === 'open' ? 'אין פניות פתוחות' : 'אין פניות') + '</div>') + '</div>';
  $$('[data-rf]', main).forEach((b) => { b.onclick = () => { state.rfilter = b.dataset.rf; viewReports().catch(fail); }; });
  $$('[data-ranswer]', main).forEach((b) => { b.onclick = () => { const box = $('[data-rbox="' + b.dataset.ranswer + '"]', main); box.hidden = !box.hidden; if (!box.hidden) $('textarea', box).focus(); }; });
  $$('[data-rcancel]', main).forEach((b) => { b.onclick = () => { $('[data-rbox="' + b.dataset.rcancel + '"]', main).hidden = true; }; });
  $$('[data-rsend]', main).forEach((b) => { b.onclick = async () => {
    const answer = $('textarea', $('[data-rbox="' + b.dataset.rsend + '"]', main)).value.trim();
    if (!answer) return toast('כתבו תשובה');
    b.disabled = true;
    try {
      const r = await api('reports/' + b.dataset.rsend + '/answer', { method: 'POST', body: { answer: answer } });
      toast(r.mailed_to.length ? 'נשלח במייל' + (r.will_hear_next_call ? ', וישמע גם בשיחה הבאה' : '') : 'נשמר. ישמע בשיחה הבאה');
      viewReports().catch(fail); refreshCounts();
    } catch (e) { fail(e); b.disabled = false; }
  }; });
  $$('[data-rdone]', main).forEach((b) => { b.onclick = async () => { try { await api('reports/' + b.dataset.rdone + '/done', { method: 'POST', body: {} }); toast('סומן כטופל'); viewReports().catch(fail); } catch (e) { fail(e); } }; });
  $$('[data-rdel]', main).forEach((b) => { b.onclick = async () => {
    if (!(await ask({ title: 'מחיקת הפנייה', text: 'הפנייה תימחק לגמרי.', ok: 'מחיקה', danger: true }))) return;
    try { await api('reports/' + b.dataset.rdel, { method: 'DELETE' }); toast('נמחק'); viewReports().catch(fail); } catch (e) { fail(e); }
  }; });
  $$('[data-phone]', main).forEach((b) => { b.onclick = () => openPhone(b.dataset.phone); });
}

// ------------------------------------------------------------------ what each client costs (Gemini)
async function viewCosts() {
  const u = await api('usage');
  const rate = u.usd_ils || 0; // the Bank of Israel's rate; none = dollars only, never a guess
  const usdTxt = (usd) => '$' + usd.toFixed(usd && usd < 0.01 ? 4 : 2);
  const money = (usd) => {
    usd = usd || 0;
    if (!rate) return '<b>' + usdTxt(usd) + '</b>';
    const ils = usd * rate;
    return '<b>₪' + ils.toFixed(ils && ils < 0.1 ? 3 : 2) + '</b> <span class="muted small">' + usdTxt(usd) + '</span>';
  };
  const big = (usd) => rate ? '₪' + (usd * rate).toFixed(2) : usdTxt(usd);
  const rateLine = u.rate ? 'שער הדולר: ' + u.rate.rate.toFixed(3) + ' ₪, השער היציג של בנק ישראל' + (u.rate.date ? ' מ-' + u.rate.date.split('-').reverse().join('.') : '') + (u.rate.stale ? ' (בנק ישראל לא ענה כרגע, זה השער האחרון שהתקבל)' : '') : 'לא הצלחתי לקבל את שער הדולר מבנק ישראל, ולכן הסכומים בדולרים';
  const who = (r) => r.phone ? '<button class="link" data-phone="' + esc(r.phone) + '">' + phoneLabel(r.phone, r.name) + '</button>' : '<span class="muted">בלי לקוח (הצ׳אט שלך, בדיקות מהדפדפן)</span>';
  const lim = (r) => r.phone ? '<span class="row" style="gap:4px;flex-wrap:nowrap"><input type="number" min="0" step="0.01" style="width:70px" placeholder="יום" data-lday="' + esc(r.phone) + '" value="' + (r.money_day || '') + '">' +
    '<input type="number" min="0" step="0.01" style="width:70px" placeholder="חודש" data-lmonth="' + esc(r.phone) + '" value="' + (r.money_month || '') + '">' +
    '<button class="btn ghost sm" data-lsave="' + esc(r.phone) + '" title="שמירת המגבלה">' + ic('check') + '</button></span>' : '';
  const since = u.clients.length ? 'מ-' + fmtDate(u.since) : 'מהיום (עוד אין נתונים)';
  const models = Object.entries(u.prices.models || {});
  const prow = (k, v) => '<tr><td><input data-pm value="' + esc(k) + '"></td><td><input type="number" step="0.01" style="width:80px" data-pi value="' + v.in + '"></td><td><input type="number" step="0.01" style="width:80px" data-pa value="' + v.audio + '"></td><td><input type="number" step="0.01" style="width:80px" data-po value="' + v.out + '"></td><td><button class="btn ghost icon sm" data-prdel title="הסרה">' + ic('trash') + '</button></td></tr>';
  const main = $('#main');
  main.innerHTML =
    '<div class="note-box info">' + ic('info') + '<div>כל בקשה ל-Gemini נספרת לפי מה ש-Google מדווח (טוקנים של טקסט, של שמע ושל התשובה), ומחושבת לפי מחירון שאפשר לתקן למטה. הספירה המדויקת ' + since + '. לפני כן יש רק הערכה, מהטוקנים שנשמרו בכל תשובה. הסכום המדויק שחויבת מופיע ב-AI Studio, וכאן הוא מתחלק לפי לקוחות. מגבלה ריקה = בלי מגבלה.</div></div>' +
    '<div class="stats">' +
    '<div class="stat hero"><div class="ico">' + ic('today') + '</div><div><b>' + big(u.totals.today) + '</b><span>היום</span></div></div>' +
    '<div class="stat"><div class="ico t-accent">' + ic('week') + '</div><div><b>' + big(u.totals.month) + '</b><span>החודש</span></div></div>' +
    '<div class="stat"><div class="ico t-gold">' + ic('week') + '</div><div><b>' + big(u.totals.d30) + '</b><span>30 הימים האחרונים</span></div></div>' +
    '</div><div class="small muted" style="margin:-4px 2px 10px">' + esc(rateLine) + '</div>' +
    '<div class="card"><div class="card-h"><h3>' + ic('users') + ' לפי לקוח</h3></div>' +
    (u.clients.length ? '<div class="table-wrap"><table><thead><tr><th>לקוח</th><th>היום</th><th>החודש</th><th class="hide-sm">30 יום</th><th class="hide-sm">בקשות</th><th>מגבלה בדולרים (יום / חודש)</th></tr></thead><tbody>' +
      u.clients.map((r) => '<tr><td>' + who(r) + '</td><td>' + money(r.today) + '</td><td>' + money(r.month) + '</td><td class="hide-sm">' + money(r.d30) + '</td><td class="hide-sm">' + num(r.requests) + '</td><td>' + lim(r) + '</td></tr>').join('') +
      '</tbody></table></div>' : '<div class="empty">' + ic('week') + 'עוד לא נספרו בקשות. הנתונים יופיעו מהשאלה הבאה</div>') + '</div>' +
    (u.by_model.length ? '<div class="card"><div class="card-h"><h3>' + ic('spark') + ' החודש לפי מודל</h3></div><div class="table-wrap"><table><tbody>' +
      u.by_model.map((r) => '<tr><td>' + esc(r.model) + '</td><td>' + money(r.cost) + '</td><td class="muted small">' + num(r.requests) + ' בקשות</td></tr>').join('') + '</tbody></table></div></div>' : '') +
    (u.before.clients.length ? '<div class="card"><div class="card-h"><h3>' + ic('info') + ' לפני הספירה (הערכה)</h3></div><div class="card-b small muted">לפי סך הטוקנים של כל תשובה בשיחות ובמיילים, במחיר של ' + esc(u.before.model) + '. לא כולל עבודות ברקע, קול של Gemini ותמלולים, ולכן העלות האמיתית הייתה גבוהה יותר.</div><div class="table-wrap"><table><thead><tr><th>לקוח</th><th>הערכה</th><th class="hide-sm">שאלות</th><th class="hide-sm">מאז</th></tr></thead><tbody>' +
      u.before.clients.map((r) => '<tr><td>' + who(r) + '</td><td>' + money(r.estimate) + '</td><td class="hide-sm">' + num(r.questions) + '</td><td class="hide-sm">' + fmtDate(r.first_at) + '</td></tr>').join('') + '</tbody></table></div></div>' : '') +
    '<div class="card"><div class="card-h"><h3>' + ic('sliders') + ' מחירון (דולר למיליון טוקנים)</h3><a class="btn ghost sm" target="_blank" rel="noopener" href="' + esc(u.price_page) + '">המחירים של Google</a></div><div class="card-b">' +
      '<div class="small muted" style="margin-bottom:8px">המחירים מהעמוד של Google (נבדק ב-18.12.2026). מודל נבחר לפי ההתחלה הארוכה ביותר של השם שלו, והשורה gemini היא ברירת המחדל לכל מודל אחר. שם עם @ ותאריך (למשל gemini-3.8-flash@2027-01-01) הוא מחיר שמתחיל ביום הזה: Google מכפילה את המחירים של 3.8 מ-1.1.2027, וזה נכנס לבד.</div>' +
      '<div class="table-wrap"><table><thead><tr><th>מודל</th><th>טקסט נכנס</th><th>שמע נכנס</th><th>יוצא</th><th></th></tr></thead><tbody id="prRows">' +
      models.map(([k, v]) => prow(k, v)).join('') +
      '</tbody></table></div>' +
      '<div class="row" style="gap:8px;margin-top:8px"><button class="btn ghost sm" id="prAdd">' + ic('plus') + ' מודל</button><span class="grow"></span><button class="btn primary sm" id="prSave">' + ic('check') + ' שמירת המחירון</button></div>' +
      '<div class="small muted" style="margin-top:6px">שינוי המחירון משפיע על בקשות מעכשיו. מה שכבר נספר נשאר במחיר שהיה.</div>' +
    '</div></div>';
  $$('[data-phone]', main).forEach((b) => { b.onclick = () => openPhone(b.dataset.phone); });
  $$('[data-lsave]', main).forEach((b) => { b.onclick = async () => {
    const p = b.dataset.lsave;
    try {
      await api('usage/limits/' + encodeURIComponent(p), { method: 'PUT', body: { money_day: $('[data-lday="' + p + '"]', main).value, money_month: $('[data-lmonth="' + p + '"]', main).value } });
      toast('המגבלה נשמרה');
    } catch (e) { fail(e); }
  }; });
  $$('[data-prdel]', main).forEach((b) => { b.onclick = () => b.closest('tr').remove(); });
  $('#prAdd').onclick = () => {
    $('#prRows').insertAdjacentHTML('beforeend', prow('', { in: 0, audio: 0, out: 0 }));
    const last = $('#prRows').lastElementChild;
    $('[data-prdel]', last).onclick = () => last.remove();
  };
  $('#prSave').onclick = async () => {
    const out = {};
    $$('#prRows tr').forEach((tr) => { const k = $('[data-pm]', tr).value.trim(); if (k) out[k] = { in: $('[data-pi]', tr).value, audio: $('[data-pa]', tr).value, out: $('[data-po]', tr).value }; });
    try { await api('usage/prices', { method: 'PUT', body: { models: out } }); toast('המחירון נשמר'); viewCosts().catch(fail); } catch (e) { fail(e); }
  };
}

async function viewGroups() {
  const [groups, { config: cfg }] = await Promise.all([api('groups'), api('config')]);
  const main = $('#main');
  main.innerHTML = '<div class="note-box info">' + ic('info') + '<div>בקבוצה קובעים הגדרות לכמה טלפונים יחד: הרשאה, מכסת שאלות, מכסת מוזיקה והנחיות ל-AI. הגדרה אישית של טלפון גוברת על הקבוצה. ב<b>מכסה משותפת</b> כל חברי הקבוצה נספרים יחד.</div></div>' +
    '<div class="card"><div class="card-h"><h3>' + ic('shield') + ' קבוצות</h3><button class="btn primary" id="addg">' + ic('plus') + ' קבוצה חדשה</button></div>' +
    (groups.length ? '<div class="table-wrap"><table><thead><tr><th>קבוצה</th><th>חברים</th><th>מכסה</th><th class="hide-sm">מוזיקה ביום</th><th class="hide-sm">מצב</th></tr></thead><tbody>' +
      groups.map((g) => '<tr class="click" data-g="' + g.id + '"><td><b>' + esc(g.name) + '</b>' + (g.shared ? ' <span class="chip gold">משותפת</span>' : '') + (g.instructions ? ' <span class="chip accent">הנחיות</span>' : '') + '</td>' +
        '<td class="num">' + num(g.members) + '</td>' +
        '<td class="num">' + (g.max_q == null ? '<span class="muted small">כללי (' + (cfg.maxQ || 'ללא הגבלה') + ')</span>' : g.max_q === 0 ? 'ללא הגבלה' : (g.shared ? num(g.used) + ' / ' : '') + num(g.max_q) + ' <span class="muted small">' + perText(g.eff_per) + '</span>') + '</td>' +
        '<td class="hide-sm num">' + (g.music_per_day ?? '<span class="muted small">כללי</span>') + '</td>' +
        '<td class="hide-sm"><span class="chip ' + STATUS[g.status][1] + '">' + STATUS[g.status][0] + '</span></td></tr>').join('') + '</tbody></table></div>'
      : '<div class="empty">' + ic('shield') + 'עדיין אין קבוצות</div>') + '</div>';
  $('#addg').onclick = () => openGroup(null);
  $$('[data-g]', main).forEach((tr) => { tr.onclick = () => openGroup(+tr.dataset.g); });
}

async function openGroup(id) {
  const [cfg, g, phones] = await Promise.all([api('config').then((r) => r.config), id ? api('groups/' + id) : null, api('phones')]);
  const v = g || { name: '', status: 'default', max_q: null, per: null, per_call: null, music_per_day: null, shared: false, instructions: '', instr_mode: 'add', members: [] };
  const memberSet = new Set(v.members.map((m) => m.phone));
  const d = dialog(id ? ic('shield') + ' ' + esc(v.name) : ic('plus') + ' קבוצה חדשה',
    '<form id="gfm"><div class="grid2">' +
    '<label class="f">שם הקבוצה<input name="name" required maxlength="60" value="' + esc(v.name) + '"></label>' +
    '<label class="f">מצב לחברי הקבוצה<select name="status">' + Object.entries(STATUS).map(([k, [t]]) => '<option value="' + k + '"' + (v.status === k ? ' selected' : '') + '>' + t + '</option>').join('') + '</select></label>' +
    '</div><div class="section-t">' + ic('week') + ' הגבלות <span class="muted small" style="font-weight:400">ריק = כמו בהגדרה הכללית</span></div><div class="grid2">' +
    '<label class="f">כמה שאלות (0 = ללא הגבלה)<input name="max_q" type="number" min="0" max="99999" value="' + (v.max_q ?? '') + '" placeholder="כללי: ' + cfg.maxQ + '"></label>' +
    '<label class="f">בכל<span>' + perPicker('gp', v.per, true) + '</span></label>' +
    '<label class="f">כמה שאלות בשיחה אחת<input name="per_call" type="number" min="1" max="100" value="' + (v.per_call ?? '') + '" placeholder="כללי: ' + cfg.perCall + '"></label>' +
    '<label class="f">קטעי מוזיקה ביום (0 = אסור)<input name="music_per_day" type="number" min="0" max="1000" value="' + (v.music_per_day ?? '') + '" placeholder="כללי: ' + cfg.musicPerDay + '"></label>' +
    '<label class="f">להציע תשובה שלא נשמעה (אחרי ניתוק)<select name="offer_cut">' + [['', 'כמו בהגדרה הכללית (' + (cfg.offerCut === false ? 'לא' : 'כן') + ')'], ['1', 'כן'], ['0', 'לא']].map(([k, t]) => '<option value="' + k + '"' + (String(v.offer_cut ?? '') === k ? ' selected' : '') + '>' + t + '</option>').join('') + '</select></label>' +
    sw('shared', v.shared, 'מכסה משותפת', 'השאלות והמוזיקה של כל חברי הקבוצה נספרים יחד, ולא לכל טלפון בנפרד') +
    '</div><div class="section-t">' + ic('shield') + ' נושאים מותרים בלבד לחברי הקבוצה</div>' +
    '<textarea name="topics" rows="2" maxlength="1000" placeholder="ריק = כמו בהגדרה הכללית">' + esc(v.topics || '') + '</textarea>' +
    '<p class="hint">הגבלה טכנית: אחרי כל תשובה, מודל נפרד בודק שהשאלה והתשובה בנושאים האלה. אם לא, המתקשר שומע רק שאפשר לשאול על הנושאים האלה. גם חיפוש באינטרנט, גלישה ומוזיקה לא זמינים לו. ריק = בלי הגבלה.</p>' +
    '<div class="section-t">' + ic('spark') + ' הנחיות ל-AI לחברי הקבוצה</div>' +
    '<textarea name="instructions" rows="3" maxlength="8000">' + esc(v.instructions) + '</textarea>' +
    '<div class="seg" style="margin-top:8px"><label class="row" style="padding:5px 10px;cursor:pointer"><input type="radio" name="instr_mode" value="add"' + (v.instr_mode !== 'replace' ? ' checked' : '') + '> בנוסף להנחיות הכלליות</label>' +
    '<label class="row" style="padding:5px 10px;cursor:pointer"><input type="radio" name="instr_mode" value="replace"' + (v.instr_mode === 'replace' ? ' checked' : '') + '> במקום ההנחיות הכלליות</label></div>' +
    '<p class="err" id="gerr"></p></form>' +
    (id ? '<div class="section-t">' + ic('users') + ' חברי הקבוצה (' + v.members.length + ')</div>' +
      '<div class="row" style="margin-bottom:10px"><input id="gadd" list="gphones" dir="ltr" class="grow" placeholder="מספר טלפון להוספה" inputmode="tel"><datalist id="gphones">' +
      phones.filter((p) => !memberSet.has(p.phone)).map((p) => '<option value="' + esc(p.phone) + '">' + esc(p.name) + '</option>').join('') + '</datalist>' +
      '<button class="btn" id="gaddb">' + ic('plus') + ' הוספה</button></div>' +
      (v.members.length ? '<div class="card" style="margin:0">' + v.members.map((m) => '<div class="msg row"><span class="grow">' + phoneLabel(m.phone, m.name) + '</span><button class="btn ghost sm danger" data-rm="' + esc(m.phone) + '">' + ic('x') + ' הוצאה</button></div>').join('') + '</div>'
        : '<p class="muted small">עדיין אין חברים. מוסיפים כאן, או בחלון של כל טלפון.</p>') : '<p class="hint">אחרי השמירה אפשר להוסיף חברים.</p>'),
    '<button class="btn primary" id="gsave">' + ic('check') + ' שמירה</button>' +
    (id ? '<button class="btn" id="greset">' + ic('reset') + ' איפוס המונה המשותף</button><button class="btn danger" id="gdel">' + ic('trash') + ' מחיקת הקבוצה</button>' : ''));
  wirePer(d);
  $('#gsave').onclick = async () => {
    const f = new FormData($('#gfm'));
    const body = { name: f.get('name'), status: f.get('status'), max_q: f.get('max_q'), per: readPer(d, 'gp') || null, per_call: f.get('per_call'), music_per_day: f.get('music_per_day'), offer_cut: f.get('offer_cut') === '' ? null : f.get('offer_cut') === '1',
      shared: f.has('shared'), instructions: f.get('instructions'), instr_mode: f.get('instr_mode'), topics: f.get('topics') || '' };
    try {
      const r = await api(id ? 'groups/' + id : 'groups', { method: id ? 'PUT' : 'POST', body });
      toast('נשמר'); viewGroups().catch(fail);
      if (!id) openGroup(r.id); else d.close();
    } catch (e) { $('#gerr').textContent = e.message; }
  };
  if (!id) return;
  const addMember = async () => {
    try { await api('groups/' + id + '/members', { method: 'POST', body: { phone: $('#gadd').value.trim() } }); toast('נוסף'); openGroup(id); viewGroups().catch(fail); } catch (e) { fail(e); }
  };
  $('#gaddb').onclick = addMember;
  $('#gadd').onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); addMember(); } };
  $$('[data-rm]', d).forEach((b) => { b.onclick = async () => {
    try { await api('groups/' + id + '/members/' + encodeURIComponent(b.dataset.rm), { method: 'DELETE' }); toast('הוצא מהקבוצה'); openGroup(id); viewGroups().catch(fail); } catch (e) { fail(e); }
  }; });
  $('#greset').onclick = async () => {
    if (!(await ask({ title: 'איפוס המונה המשותף', text: 'מעכשיו הקבוצה יכולה לשאול שוב את כל המכסה המשותפת. ההיסטוריה נשארת.', ok: 'איפוס' }))) return;
    try { await api('groups/' + id + '/reset', { method: 'POST' }); toast('המונה אופס'); viewGroups().catch(fail); } catch (e) { fail(e); }
  };
  $('#gdel').onclick = async () => {
    if (!(await ask({ title: 'מחיקת הקבוצה', text: 'החברים יישארו, בלי קבוצה, ויחזרו להגדרות הכלליות או האישיות שלהם.', ok: 'מחיקה', danger: true }))) return;
    try { await api('groups/' + id, { method: 'DELETE' }); d.close(); toast('הקבוצה נמחקה'); viewGroups().catch(fail); } catch (e) { fail(e); }
  };
}

// ------------------------------------------------------------------ rules (general limits and instructions), in sections
const sw = (name, on, title, sub) => '<label class="switch"><input type="checkbox" name="' + name + '"' + (on ? ' checked' : '') + '><div><b>' + title + '</b><span>' + sub + '</span></div></label>';
const RULES = [['access', 'גישה וניהול', 'key'], ['quota', 'מכסות', 'week'], ['ai', 'הנחיות ונושאים', 'spark'], ['phone', 'מה שומעים', 'phone'], ['mail', 'מיילים', 'mail']];

async function viewRules() {
  state.rules = RULES.some((x) => x[0] === state.rules) ? state.rules : (RULES.some((x) => x[0] === store.get('ai_rules')) ? store.get('ai_rules') : 'access');
  syncHash();
  const main = $('#main');
  main.innerHTML = '<div class="seg" id="rulesNav" style="margin-bottom:14px">' + RULES.map((x) => '<button data-sec="' + x[0] + '"' + (x[0] === state.rules ? ' class="on"' : '') + '>' + ic(x[2], ' style="width:15px;height:15px;vertical-align:-3px"') + ' ' + x[1] + '</button>').join('') + '</div><div id="rulesBody"><div class="card"><div class="card-b"><div class="skel"></div></div></div></div>';
  $('#rulesNav').onclick = (e) => { const b = e.target.closest('[data-sec]'); if (!b) return; state.rules = b.dataset.sec; store.set('ai_rules', state.rules); viewRules().catch(fail); };
  const { config: c, defaults } = await api('config');
  const body = $('#rulesBody');
  const form = (id, title, icon, inner, note) => '<form id="' + id + '" class="card"><div class="card-h"><h3>' + ic(icon) + ' ' + title + '</h3></div><div class="card-b">' + inner + '</div>' +
    '<div class="save-bar"><button class="btn primary">' + ic('check') + ' שמירה</button><span class="muted small">' + (note || 'חל מהשיחה הבאה') + '</span></div></form>';
  const onSave = (id, read) => { $('#' + id).onsubmit = async (e) => { e.preventDefault(); try { await saveCfg(read(new FormData(e.target))); } catch (err) { fail(err); } }; };

  if (state.rules === 'access') {
    body.innerHTML = form('rAccess', 'מי יכול להשתמש', 'shield',
      '<div class="grid2">' + sw('enabled', c.enabled, 'הקו פתוח', 'כשסגור, מתקשרים שומעים "השירות סגור כעת"') +
      '<label class="f">מי מורשה<select name="access"><option value="all"' + (c.access === 'all' ? ' selected' : '') + '>כל מספר מזוהה, חוץ מחסומים</option><option value="list"' + (c.access === 'list' ? ' selected' : '') + '>רק מספרים שסומנו "מורשה"</option></select></label></div>' +
      '<p class="hint">מספר חסוי לא יכול להשתמש, כי ההגבלות נספרות לפי מספר הטלפון. מורשים וחסומים מסמנים בכרטיס הלקוח.</p>' +
      '<div class="section-t">' + ic('key') + ' מנהלים</div><div class="grid2">' +
      '<label class="f">טלפונים של מנהל (מופרדים בפסיק)<input name="adminPhones" dir="ltr" value="' + esc((c.adminPhones || []).join(', ')) + '" placeholder="0501234567"></label>' +
      '<label class="f">שם המנהל (כך ה-AI קורא לו)<input name="adminName" maxlength="40" value="' + esc(c.adminName || '') + '" placeholder="מנהל השלוחה"></label></div>' +
      '<p class="hint">ממספרים אלה אפשר לבקש בשיחה פעולות ניהול ("תחסום את 050...", "תן ל-050... עשרים שאלות ביום", "כמה שאלות היו היום"), והם לא מוגבלים במכסה. מספר מתקשר אפשר לזייף, ולכן כדאי לכתוב כאן רק מספרים שבשימושך בלבד.</p>');
    onSave('rAccess', (f) => ({ enabled: f.has('enabled'), access: f.get('access'), adminPhones: String(f.get('adminPhones') || '').split(/[\s,;]+/).filter(Boolean), adminName: f.get('adminName') || '' }));
  } else if (state.rules === 'quota') {
    body.innerHTML = form('rQuota', 'כמה שאלות', 'week',
      '<div class="grid2"><label class="f">שאלות לכל טלפון (0 = ללא הגבלה)<input name="maxQ" type="number" min="0" max="99999" value="' + c.maxQ + '"></label>' +
      '<label class="f">בכל<span>' + perPicker('gper', c.per, false) + '</span></label>' +
      '<label class="f">שאלות בשיחה אחת<input name="perCall" type="number" min="1" max="100" value="' + c.perCall + '"></label></div>' +
      '<div class="grid2" style="margin-top:14px">' + sw('sayRemaining', c.sayRemaining, 'להשמיע כמה שאלות נותרו', 'בתחילת השיחה: "נותרו לכם 7 שאלות היום"') + '</div>' +
      '<p class="hint">שאלה נספרת רק כשהתקבלה עליה תשובה, ותקלה לא נספרת. ללקוח או לקבוצה אפשר לקבוע מכסה אחרת. כשהשאלות בשיחה נגמרות מתחילה שיחה חדשה מעצמה, כל עוד המכסה מאפשרת.</p>');
    wirePer(body);
    onSave('rQuota', (f) => ({ maxQ: f.get('maxQ'), per: readPer(body, 'gper'), perCall: f.get('perCall'), sayRemaining: f.has('sayRemaining') }));
  } else if (state.rules === 'ai') {
    body.innerHTML = form('rAi', 'הנחיות ל-AI (לכל המתקשרים)', 'spark',
      '<textarea name="instructions" rows="12" maxlength="8000">' + esc(c.instructions) + '</textarea>' +
      '<p class="hint">נשלחות ל-Gemini בכל שאלה, כהוראות מערכת: על מה לדבר, באיזה סגנון, ומה לומר על נושא אסור. ללקוח אפשר להוסיף הנחיות או להחליף אותן. <button type="button" class="link" id="defi">החזרת ברירת המחדל</button></p>' +
      '<div class="section-t">' + ic('shield') + ' נושאים מותרים בלבד</div>' +
      '<textarea name="topics" rows="2" maxlength="1000" placeholder="ריק = בלי הגבלה. למשל: מערכות טלפוניות בימות המשיח, שלוחות, קבצים">' + esc(c.topics || '') + '</textarea>' +
      '<div class="grid2" style="margin-top:10px">' + sw('allowService', c.allowService !== false, 'שאלות על השירות מותרות תמיד', 'כמה שאלות נותרו, המכסה, מה אפשר לשאול') + '</div>' +
      '<p class="hint">הגבלה טכנית: אחרי כל תשובה, מודל נפרד בודק שהשאלה והתשובה בנושאים האלה. אם לא, המתקשר שומע רק שאפשר לשאול עליהם, וגם חיפוש, גלישה ומוזיקה לא זמינים לו. מנהל לא מוגבל.</p>');
    $('#defi').onclick = () => { $('[name=instructions]').value = defaults.instructions; };
    onSave('rAi', (f) => ({ instructions: f.get('instructions'), topics: f.get('topics') || '', allowService: f.has('allowService') }));
  } else if (state.rules === 'phone') {
    body.innerHTML = form('rPhone', 'מה שומעים בטלפון', 'phone',
      '<label class="f">פתיח בתחילת השיחה<textarea name="greeting" rows="2" maxlength="500">' + esc(c.greeting) + '</textarea></label>' +
      '<label class="f" style="margin-top:12px">אחרי כל תשובה<textarea name="nextPrompt" rows="2" maxlength="500">' + esc(c.nextPrompt) + '</textarea></label>' +
      '<div class="grid2" style="margin-top:14px">' + sw('offerCut', c.offerCut !== false, 'להציע תשובה שלא נשמעה', 'מי שניתק לפני ששמע את כל התשובה, שומע בשיחה הבאה (עד יום אחרי): "ניתקתם לפני ששמעתם את התשובה על ..."') + '</div>' +
      '<p class="hint">ההודעות האלה מוקראות בכל שיחה. לפני מעבר לשלוחה אחרת (למשל הרשמה לצינתוקים) ההודעה "אחרי כל תשובה" לא נאמרת. את הקול ואת המוזיקה בהמתנה קובעים בחיבור והגדרות ← שמיעה וקול.</p>');
    onSave('rPhone', (f) => ({ greeting: f.get('greeting'), nextPrompt: f.get('nextPrompt'), offerCut: f.has('offerCut') }));
  } else {
    body.innerHTML = form('rMail', 'מיילים מכתובות לא רשומות', 'mail',
      '<div class="grid2"><label class="f">מה עונים לכתובת שאינה של לקוח<select name="mailUnknown"><option value="reply"' + (c.mailUnknown !== 'silent' ? ' selected' : '') + '>תשובה קבועה שהכתובת לא רשומה</option><option value="silent"' + (c.mailUnknown === 'silent' ? ' selected' : '') + '>לא עונים בכלל</option></select></label>' +
      sw('mailUnknownVerified', c.mailUnknownVerified !== false, 'לענות רק לשולח מאומת', 'מייל שלא עבר אימות (DKIM/DMARC) לא מקבל תשובה, כדי לא לענות למי שזייפו את הכתובת שלו') + '</div>' +
      '<label class="f" style="margin-top:12px">התשובה לכתובת לא רשומה<textarea name="mailUnknownText" rows="2" maxlength="1000">' + esc(c.mailUnknownText || '') + '</textarea></label>' +
      '<p class="hint">מייל מכתובת שאינה של לקוח לא נשלח ל-Gemini ולא עולה כסף. משייכים כתובת ללקוח בכרטיס הלקוח.</p>' +
      '<div class="section-t">' + ic('shield') + ' הגנה מהצפה</div><div class="grid2">' +
      '<label class="f">על מי חלה ההגבלה<select name="mailFloodScope"><option value="unknown"' + (c.mailFloodScope !== 'all' ? ' selected' : '') + '>רק כתובות לא רשומות (ולקוח שלא אומת)</option><option value="all"' + (c.mailFloodScope === 'all' ? ' selected' : '') + '>כל השולחים, חוץ ממנהל מאומת</option></select></label>' +
      '<label class="f">יותר מכמה מיילים (0 = בלי הגבלה)<input name="mailFloodMax" type="number" min="0" max="1000" value="' + c.mailFloodMax + '"></label>' +
      '<label class="f">בתוך כמה דקות<input name="mailFloodMin" type="number" min="1" max="10080" value="' + c.mailFloodMin + '"></label>' +
      '<label class="f">חסימה לכמה שעות<input name="mailBlockHours" type="number" min="1" max="720" value="' + c.mailBlockHours + '"></label></div>' +
      '<label class="f" style="margin-top:12px">ההודעה בזמן החסימה ({hours} = מספר השעות)<textarea name="mailBlockText" rows="2" maxlength="1000">' + esc(c.mailBlockText || '') + '</textarea></label>' +
      '<p class="hint">כתובת שעוברת את המספר מקבלת את ההודעה הזו פעם אחת, ועד סוף החסימה לא עונים לה. את החסימות רואים ומשחררים למטה.</p>', 'חל מהמייל הבא') +
      '<div class="card" id="mg"></div>';
    onSave('rMail', (f) => ({ mailUnknown: f.get('mailUnknown'), mailUnknownVerified: f.has('mailUnknownVerified'), mailUnknownText: f.get('mailUnknownText') || '',
      mailFloodScope: f.get('mailFloodScope'), mailFloodMax: f.get('mailFloodMax'), mailFloodMin: f.get('mailFloodMin'), mailBlockHours: f.get('mailBlockHours'), mailBlockText: f.get('mailBlockText') || '' }));
    drawMailGuard().catch(fail);
  }
}

// the mail guard: blocks in force, and the unknown addresses that wrote lately
async function drawMailGuard() {
  const box = $('#mg');
  if (!box) return;
  const g = await api('mail-guard');
  const left = (u) => { const h = Math.max(0, u - g.now) / 3600; return h >= 1 ? 'עוד ' + Math.ceil(h) + ' שע׳' : 'עוד ' + Math.max(1, Math.ceil(h * 60)) + ' דק׳'; };
  const blocked = new Set(g.blocks.map((b) => b.addr));
  box.innerHTML = '<div class="card-h"><h3>' + ic('ban') + ' מיילים חסומים ושולחים לא רשומים</h3></div><div class="card-b">' +
    '<div class="section-t">חסומים עכשיו</div>' +
    (g.blocks.length ? '<div class="table-wrap"><table><thead><tr><th>כתובת</th><th>מיילים</th><th>נחסם</th><th>החסימה</th><th></th></tr></thead><tbody>' + g.blocks.map((b) =>
      '<tr><td dir="ltr">' + esc(b.addr) + (b.known ? ' <span class="chip">לקוח</span>' : '') + '</td><td>' + num(b.hits) + '</td><td>' + ago(b.at) + '</td><td>' + left(b.until) + '</td>' +
      '<td><button class="btn sm" data-unblock="' + esc(b.addr) + '">' + ic('check') + ' שחרור</button></td></tr>').join('') + '</tbody></table></div>'
      : '<p class="muted small">אין חסימות פעילות.</p>') +
    '<div class="grid2" style="margin-top:10px"><label class="f">חסימה ידנית של כתובת<input id="mgAddr" dir="ltr" placeholder="name@example.com"></label>' +
    '<label class="f">לכמה שעות<input id="mgHours" type="number" min="1" max="87600" placeholder="ברירת המחדל"></label></div>' +
    '<button class="btn sm" id="mgBlock">' + ic('ban') + ' חסימה</button>' +
    '<div class="section-t">כתובות לא רשומות שכתבו (30 יום)</div>' +
    (g.unknown.length ? '<div class="table-wrap"><table><thead><tr><th>כתובת</th><th>מיילים</th><th>אחרון</th><th>נושא</th><th></th></tr></thead><tbody>' + g.unknown.map((u) =>
      '<tr><td dir="ltr">' + esc(u.addr) + '</td><td>' + num(u.n) + '</td><td>' + ago(u.last) + '</td><td>' + esc(u.subject || '') + '</td>' +
      '<td>' + (blocked.has(u.addr) ? '<span class="chip warn">חסום</span>' : '<button class="btn ghost sm" data-block="' + esc(u.addr) + '">' + ic('ban') + ' חסימה</button>') + '</td></tr>').join('') + '</tbody></table></div>'
      : '<p class="muted small">לא כתבו כתובות לא רשומות.</p>') +
    '<p class="hint">כדי לתת לכתובת גישה, מוסיפים אותה ללקוח בלשונית "לקוחות".</p></div>';
  const block = async (addr, hours) => {
    try { await api('mail-guard/block', { method: 'POST', body: { addr: addr, hours: hours || undefined } }); toast('נחסם'); drawMailGuard().catch(fail); } catch (e) { fail(e); }
  };
  $$('[data-unblock]', box).forEach((b) => { b.onclick = async () => {
    try { await api('mail-guard/' + encodeURIComponent(b.dataset.unblock), { method: 'DELETE' }); toast('שוחרר'); drawMailGuard().catch(fail); } catch (e) { fail(e); }
  }; });
  $$('[data-block]', box).forEach((b) => { b.onclick = () => block(b.dataset.block); });
  $('#mgBlock').onclick = () => block(String($('#mgAddr').value || '').trim(), Number($('#mgHours').value) || 0);
}

// ------------------------------------------------------------------ test
const testChat = [];
let testSession = 's' + Date.now(); // one browser per test conversation, closed on "new conversation"
async function viewTest() {
  const main = $('#main');
  const draw = () => {
    $('#chat').innerHTML = testChat.length ? testChat.map((m) => '<div class="bubble q">' + esc(m.question) + '</div>' +
      (m.error ? '<div class="bubble e">' + esc(m.error) + '</div>' : m.answer == null ? '<div class="bubble a muted">חושב…</div>' : '<div class="bubble a">' + esc(m.answer) + '<span class="meta">' + (m.ms / 1000).toFixed(1) + ' שנ׳ · ' + m.answer.length + ' תווים</span></div>')).join('')
      : '<div class="empty">' + ic('spark') + 'כתבו שאלה כדי לבדוק איך השלוחה תענה, עם ההנחיות וההגדרות השמורות</div>';
  };
  main.innerHTML = '<div class="card"><div class="card-h"><h3>' + ic('spark') + ' בדיקה מהדפדפן</h3>' +
    '<label class="row small muted">בתור הטלפון<input id="tph" dir="ltr" inputmode="tel" placeholder="כללי" style="width:140px" value="' + esc(store.get('ai_test_phone') || '') + '"></label>' +
    '<button class="btn sm" id="tclear">' + ic('reset') + ' שיחה חדשה</button></div><div class="card-b"><div class="chat" id="chat"></div>' +
    '<form id="tf" class="row"><input id="tq" class="grow" placeholder="השאלה, כמו שהמתקשר היה אומר אותה" autocomplete="off"><button class="btn primary">' + ic('send') + ' שליחה</button></form>' +
    '<p class="hint">הבדיקה לא נרשמת בשיחות ולא נספרת במכסה. עם מספר טלפון, נשלחות גם ההנחיות האישיות שלו. <button class="link" id="tsys">מה נשלח ל-AI?</button></p></div></div>' +
    '<div class="card" style="margin-top:16px"><div class="card-h"><h3>' + ic('sliders') + ' הפעלת כלי ידנית</h3></div><div class="card-b">' +
    '<p class="hint">כאן מפעילים בעצמכם את אותם כלים שה-AI מפעיל בשיחה, בלי ה-AI. בחרו טלפון של לקוח כדי לעבוד עם המערכות וההרשאות שלו. פעולה אמיתית (העלאה, מייל, צינתוק) באמת מתבצעת.</p>' +
    '<div class="row" style="flex-wrap:wrap;gap:8px"><label class="row small muted">טלפון הלקוח<input id="rph" dir="ltr" inputmode="tel" style="width:140px" value="' + esc(store.get('ai_test_phone') || '') + '"></label>' +
    '<label class="row small muted"><input type="checkbox" id="radm"> עם כלי מנהל</label><button class="btn sm" id="rload">' + ic('reset') + ' טעינת הכלים</button>' +
    '<select id="rtool" class="grow"><option value="">בחרו כלי…</option></select></div>' +
    '<p class="hint" id="rdesc"></p><div id="rform"></div><div class="row"><button class="btn primary" id="rrun" disabled>' + ic('send') + ' הפעלה</button></div><div id="rout"></div></div></div>';
  draw();
  initRunner();
  $('#tclear').onclick = () => {
    api('test/end', { method: 'POST', body: { session: testSession } }).catch(() => {});
    testSession = 's' + Date.now(); testChat.length = 0; draw();
  };
  $('#tph').onchange = (e) => store.set('ai_test_phone', e.target.value.trim() || null);
  let lastSystem = '';
  $('#tsys').onclick = () => dialog(ic('info') + ' ההוראות שנשלחות ל-Gemini', lastSystem ? '<pre style="direction:rtl;text-align:right">' + esc(lastSystem) + '</pre>' : '<p class="muted">שלחו שאלה קודם.</p>');
  $('#tf').onsubmit = async (e) => {
    e.preventDefault();
    const question = $('#tq').value.trim();
    if (!question) return;
    $('#tq').value = '';
    const history = testChat.filter((m) => m.answer).map((m) => ({ question: m.question, answer: m.answer }));
    const item = { question, answer: null };
    testChat.push(item); draw();
    try {
      const r = await api('test', { method: 'POST', body: { question, history, phone: $('#tph').value.trim() || null, session: testSession } });
      Object.assign(item, { answer: r.answer + ((r.actions || []).length ? '\n\n[בוצע: ' + r.actions.map((x) => x.name).join(', ') + ']' : ''), ms: r.ms }); lastSystem = r.system;
      if (r.allowed === false) toast('שימו לב: למספר הזה אין הרשאה בשלוחה', true);
    } catch (err) { item.error = err.message; }
    draw();
  };
}

// ------------------------------------------------------------------ the tool runner (the AI's tools by hand)
const T_KIND = { STRING: 'טקסט', NUMBER: 'מספר', INTEGER: 'מספר שלם', BOOLEAN: 'כן / לא', OBJECT: 'JSON', ARRAY: 'רשימה (JSON)' };
function initRunner() {
  let decls = [];
  const load = async () => {
    const ph = $('#rph').value.trim();
    try {
      const r = await api('tools?phone=' + encodeURIComponent(ph) + ($('#radm').checked ? '&admin=1' : ''));
      decls = r.declarations || [];
      $('#rtool').innerHTML = '<option value="">בחרו כלי… (' + decls.length + ')</option>' + decls.map((d) => '<option value="' + esc(d.name) + '">' + esc(d.name) + ' – ' + esc(String(d.description || '').slice(0, 70)) + '</option>').join('');
      $('#rform').innerHTML = ''; $('#rdesc').textContent = ''; $('#rrun').disabled = true;
    } catch (e) { fail(e); }
  };
  const field = (k, p, req) => {
    const t = p.type || 'STRING';
    const lab = '<b dir="ltr">' + esc(k) + '</b>' + (req ? ' <span class="muted">(חובה)</span>' : '') + ' <span class="muted small">' + (T_KIND[t] || t) + (p.description ? ' · ' + esc(p.description) : '') + '</span>';
    let inp;
    if (p.enum) inp = '<select data-k="' + esc(k) + '" data-t="' + t + '"><option value=""></option>' + p.enum.map((v) => '<option>' + esc(v) + '</option>').join('') + '</select>';
    else if (t === 'BOOLEAN') inp = '<select data-k="' + esc(k) + '" data-t="BOOLEAN"><option value=""></option><option value="true">כן</option><option value="false">לא</option></select>';
    else if (t === 'OBJECT' || t === 'ARRAY') inp = '<textarea dir="ltr" rows="3" data-k="' + esc(k) + '" data-t="' + t + '" placeholder="' + (t === 'ARRAY' ? '[ ]' : '{ }') + '"></textarea>';
    else inp = '<input dir="auto" data-k="' + esc(k) + '" data-t="' + t + '"' + (t === 'NUMBER' || t === 'INTEGER' ? ' inputmode="decimal"' : '') + '>';
    return '<label class="fld" style="display:block;margin:8px 0">' + lab + '<div>' + inp + '</div></label>';
  };
  const pick = () => {
    const d = decls.find((x) => x.name === $('#rtool').value);
    $('#rout').innerHTML = '';
    if (!d) { $('#rform').innerHTML = ''; $('#rdesc').textContent = ''; $('#rrun').disabled = true; return; }
    $('#rdesc').textContent = d.description || '';
    const props = (d.parameters && d.parameters.properties) || {}, req = (d.parameters && d.parameters.required) || [];
    const keys = Object.keys(props).sort((a, b) => (req.includes(b) ? 1 : 0) - (req.includes(a) ? 1 : 0));
    $('#rform').innerHTML = keys.length ? keys.map((k) => field(k, props[k], req.includes(k))).join('') : '<p class="muted">לכלי הזה אין פרטים למלא.</p>';
    $('#rrun').disabled = false;
  };
  const args = () => {
    const out = {};
    for (const el of $$('#rform [data-k]')) {
      const v = el.value.trim(), t = el.dataset.t;
      if (v === '') continue;
      if (t === 'NUMBER' || t === 'INTEGER') { if (isNaN(Number(v))) throw new Error(el.dataset.k + ': צריך מספר'); out[el.dataset.k] = Number(v); }
      else if (t === 'BOOLEAN') out[el.dataset.k] = v === 'true';
      else if (t === 'OBJECT' || t === 'ARRAY') { try { out[el.dataset.k] = JSON.parse(v); } catch { throw new Error(el.dataset.k + ': JSON לא תקין'); } }
      else out[el.dataset.k] = v;
    }
    return out;
  };
  $('#rload').onclick = load;
  $('#rph').onchange = load;
  $('#radm').onchange = load;
  $('#rtool').onchange = pick;
  $('#rrun').onclick = async () => {
    let a;
    try { a = args(); } catch (e) { return fail(e); }
    const name = $('#rtool').value;
    if (!confirm('להפעיל את ' + name + '?\n' + JSON.stringify(a, null, 1))) return;
    $('#rrun').disabled = true;
    $('#rout').innerHTML = '<p class="muted">רץ… (עבודה עם מוזיקה לוקחת כדקה)</p>';
    try {
      const r = await api('tools/run', { method: 'POST', body: { phone: $('#rph').value.trim() || null, admin: $('#radm').checked, name, args: a } });
      $('#rout').innerHTML = '<p class="' + (r.ok ? 'ok' : 'danger') + '">' + (r.ok ? 'בוצע' : 'נכשל') + ' · ' + (r.ms / 1000).toFixed(1) + ' שנ׳</p>' +
        '<pre dir="auto" style="white-space:pre-wrap;text-align:start">' + esc(r.ok ? JSON.stringify(r.result, null, 2) : r.error) + '</pre>';
    } catch (e) { $('#rout').innerHTML = '<p class="danger">' + esc(e.message) + '</p>'; }
    $('#rrun').disabled = false;
  };
  load();
}

// ------------------------------------------------------------------ audio from free text
// ------------------------------------------------------------------ connected systems, clients, drafts and audio jobs
const OVERWRITE = [['ask', 'לשאול לפני דריסה'], ['never', 'אף פעם לא לדרוס'], ['allow', 'מותר לדרוס']];
const lines = (t) => String(t || '').split(/[\n,;]+/).map((x) => x.trim()).filter(Boolean);
const target = (d) => '/' + (d.target_folder ? d.target_folder + '/' : '') + d.target_file;

const SYS_NAV = [['over', 'סקירה', 'home'], ['activity', 'כל הפעולות', 'reset'], ['uploads', 'העלאות', 'send'], ['list', 'המערכות', 'phone']];
const SVIA = { email: 'מייל', phone: 'טלפון', admin: 'ממשק' };
// each kind of action: its name, icon and color
const ACT = {
  upload: ['הועלה', 'send', 'ok'], draft: ['נוצרה טיוטה', 'chat', 'gold'], discard: ['טיוטה בוטלה', 'x', ''], error: ['נכשל', 'alert', 'danger'],
  list: ['צפייה בשלוחה', 'search', ''], tzintuk: ['צינתוק לרשימה', 'bell', 'gold'], tzfail: ['צינתוק נכשל', 'alert', 'danger'], access: ['שינוי ברשימת תפוצה', 'shield', 'gold'], aiissue: ['תקלה ב-AI', 'alert', 'danger'], form: ['הקמת טופס', 'list', ''], keys: ['מקשים בקובץ', 'list', ''], check: ['בדיקה לפני העלאה', 'shield', ''], play: ['השמעה מהמערכת', 'phone', ''],
};
const ACT_KINDS = [['', 'הכל'], ['upload', 'העלאות'], ['draft', 'טיוטות'], ['error', 'כשלונות'], ['look', 'צפיות והשמעות'], ['tzintuk', 'צינתוקים']];

/** One line of the activity log, in words. */
function actWhat(a) {
  let req = {}; try { req = JSON.parse(a.request || '{}'); } catch {}
  if (a.kind === 'upload') { let r = {}; try { r = JSON.parse(a.detail); } catch {} return (r.uploaded || []).join(', ') + (req.publish ? ' · מטיוטה ' + req.publish + (req.overwrite ? ', עם דריסה' : '') : ''); }
  if (a.kind === 'draft') {
    let r = []; try { r = JSON.parse(a.detail); } catch {}
    const what = [req.source && 'מקור: ' + req.source, req.start != null && 'מ-' + req.start, req.end != null && 'עד ' + req.end, req.split_every && 'חלקים של ' + req.split_every, req.music && 'עם מוזיקה', req.effects && req.effects.length && 'עם אפקטים'].filter(Boolean).join(' · ');
    return (Array.isArray(r) ? r.map((x) => x.target).join(', ') : '') + (what ? ' — ' + what : '');
  }
  if (a.kind === 'error') return a.detail + (req.folder ? ' (יעד: ' + req.folder + ')' : '');
  return a.detail;
}
function actRow(a) {
  const k = ACT[a.kind] || [a.kind, 'info', ''];
  const t = new Date(a.at * 1000);
  return '<div class="act"><div class="act-ic ' + k[2] + '">' + ic(k[1]) + '</div><div class="grow"><div class="msg-h"><b>' + k[0] + '</b>' +
    (a.system ? '<span class="chip accent">' + esc(a.system) + '</span>' : '') + '<span class="chip">' + (SVIA[a.via] || esc(a.via || '')) + '</span>' +
    '<span>' + esc(a.name || a.who || '') + (a.name && a.who && a.who !== 'admin' ? ' <span dir="ltr" class="muted">' + esc(a.who) + '</span>' : '') + '</span>' +
    '<span class="muted">' + String(t.getHours()).padStart(2, '0') + ':' + String(t.getMinutes()).padStart(2, '0') + '</span></div>' +
    (a.kind === 'upload' ? (() => { let r = {}; try { r = JSON.parse(a.detail); } catch {} return (r.uploaded || []).map((p) => '<button class="btn ghost sm" style="float:left" data-fplay="' + a.system_id + '" data-fpath="' + esc(p) + '">' + ic('send') + ' השמעה <span dir="ltr">' + esc(p) + '</span></button>').join(''); })() : '') +
    '<div class="small' + (a.kind === 'error' ? ' err' : '') + '">' + (/^(list|check|play|discard)$/.test(a.kind) ? '<span dir="ltr">' + esc(actWhat(a)) + '</span>' : esc(actWhat(a)).replace(/(^|[\s,(])(\/[\w\/.*-]*)/g, '$1<span dir="ltr">$2</span>').replace(/(ext:[\w\/.-]+)/g, '<span dir="ltr">$1</span>')) + '</div></div></div>';
}
/** The log grouped by day. */
function actList(items) {
  let day = '', out = '';
  for (const a of items) {
    const d = new Date(a.at * 1000).toLocaleDateString('he-IL', { weekday: 'long', day: 'numeric', month: 'long' });
    if (d !== day) { day = d; out += '<div class="act-day">' + esc(d) + '</div>'; }
    out += actRow(a);
  }
  return out;
}

async function viewSystems() {
  state.systems = SYS_NAV.some((x) => x[0] === state.systems) ? state.systems : 'over';
  state.act = state.act || {};
  if (state.systems === 'uploads') state.act.kind = 'upload';
  if (state.systems === 'over' || state.systems === 'list') state.act = {};
  syncHash();
  const main = $('#main');
  main.innerHTML = '<div class="seg" id="sysNav" style="margin-bottom:14px">' + SYS_NAV.map((x) => '<button data-sec="' + x[0] + '"' + (x[0] === state.systems ? ' class="on"' : '') + '>' + ic(x[2], ' style="width:15px;height:15px;vertical-align:-3px"') + ' ' + x[1] + '</button>').join('') + '</div><div id="sysBody"><div class="card"><div class="card-b"><div class="skel"></div></div></div></div>';
  $('#sysNav').onclick = (e) => { const b = e.target.closest('[data-sec]'); if (!b) return; state.systems = b.dataset.sec; state.act = {}; viewSystems().catch(fail); };
  const body = $('#sysBody');
  if (state.systems === 'over') return sysOverview(body);
  if (state.systems === 'list') return sysList(body);
  return sysActivity(body);
}

async function sysOverview(body) {
  const [systems, drafts, recent] = await Promise.all([api('systems'), api('drafts'), api('systems/activity')]);
  const waiting = drafts.filter((d) => d.status === 'draft');
  const host = location.hostname.replace(/^www\./, '');
  body.innerHTML =
    '<div class="sys-grid">' + (systems.length ? systems.map((x) => '<div class="card sys-card click" data-go="' + x.id + '"><div class="card-b">' +
      '<div class="msg-h"><b style="font-size:1.05em">' + ic('phone') + ' ' + esc(x.name) + '</b><span class="muted small">פעילות אחרונה: ' + (x.last ? ago(x.last) : 'אין עדיין') + '</span></div>' +
      '<div class="sys-stats"><div><b>' + x.uploads + '</b><span>העלאות</span></div><div><b>' + x.waiting + '</b><span>טיוטות מחכות</span></div><div><b>' + x.errors + '</b><span>כשלונות</span></div><div><b>' + x.looks + '</b><span>צפיות</span></div></div>' +
      '<div class="muted small">' + (x.clients.length ? 'לקוחות: ' + x.clients.map((c) => esc(c.name || c.phone)).join(', ') : 'אין לקוחות משויכים') + ' · ב-30 הימים האחרונים</div></div></div>').join('')
      : '<div class="card"><div class="empty">' + ic('phone') + 'עדיין לא חוברו מערכות. מחברים בלשונית "המערכות".</div></div>') + '</div>' +

    '<div class="card"><div class="card-h"><h3>' + ic('chat') + ' טיוטות</h3><span class="chip">' + waiting.length + ' מחכות</span></div><div class="card-b" id="allDrafts"><div class="skel"></div></div></div>' +

    '<div class="card"><div class="card-h"><h3>' + ic('reset') + ' מה קרה לאחרונה</h3><button class="btn ghost sm" id="allAct">כל הפעולות ←</button></div><div class="card-b">' +
    (recent.items.length ? actList(recent.items.slice(0, 12)) : '<div class="empty">' + ic('reset') + 'עדיין לא בוצעו פעולות</div>') + '</div></div>' +
    '<p class="hint">מייל ל-<b dir="ltr">ai@' + esc(host) + '</b> עם קובץ שמע, או שיחה מהטלפון של לקוח, יוצרים קודם טיוטה: שומעים אותה, ורק אחרי אישור היא עולה לשלוחה.</p>';
  $$('[data-go]', body).forEach((c) => { c.onclick = () => { state.systems = 'activity'; state.act = { system: c.dataset.go }; viewSystems().catch(fail); }; });
  $('#allAct').onclick = () => { state.systems = 'activity'; state.act = {}; viewSystems().catch(fail); };
  drawDrafts($('#allDrafts', body), null, waiting.length ? 'draft' : '').catch(fail);
}

document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-fplay]');
  if (b) playUrl(b, 'systems/' + b.dataset.fplay + '/file?path=' + encodeURIComponent(b.dataset.fpath), 'הקובץ שהועלה', b.dataset.fpath);
});
function draftButtons(main, reload) {
  reload = reload || (() => viewSystems().catch(fail));
  $$('[data-dplay]', main).forEach((b) => { b.onclick = () => playUrl(b, 'drafts/' + b.dataset.dplay + '/audio', 'טיוטה ' + b.dataset.dplay); });
  $$('[data-ddel]', main).forEach((b) => { b.onclick = async () => {
    if (!(await ask({ title: 'ביטול הטיוטה', text: 'הטיוטה לא תעלה למערכת ותימחק.', ok: 'ביטול הטיוטה', danger: true }))) return;
    try { await api('drafts/' + b.dataset.ddel, { method: 'DELETE' }); toast('בוטלה'); reload(); } catch (e) { fail(e); }
  }; });
  $$('[data-dpub]', main).forEach((b) => { b.onclick = async () => {
    const id = b.dataset.dpub;
    try {
      let r = await api('drafts/' + id + '/publish', { method: 'POST', body: {} });
      const p = (r.problems || [])[0];
      if (p && p.needs_confirmation) {
        if (!(await ask({ title: 'דריסת קובץ קיים', text: esc(p.problem) + '<br><br>להעלות ולדרוס?', ok: 'לדרוס ולהעלות', danger: true }))) return;
        r = await api('drafts/' + id + '/publish', { method: 'POST', body: { overwrite: true } });
      }
      if ((r.problems || []).length) throw new Error(r.problems[0].problem);
      toast('הועלה: ' + r.published.map((x) => x.uploaded).join(', ')); reload();
    } catch (e) { fail(e); }
  }; });
}

async function sysActivity(body) {
  const f = state.act;
  const qs = new URLSearchParams();
  for (const k of ['system', 'kind', 'via', 'q', 'offset']) if (f[k]) qs.set(k, f[k]);
  const [systems, r] = await Promise.all([api('systems'), api('systems/activity?' + qs)]);
  const uploads = state.systems === 'uploads';
  body.innerHTML = '<div class="card"><div class="card-b"><div class="filters">' +
    '<select id="afSys"><option value="">כל המערכות</option>' + systems.map((x) => '<option value="' + x.id + '"' + (String(x.id) === String(f.system || '') ? ' selected' : '') + '>' + esc(x.name) + '</option>').join('') + '</select>' +
    (uploads ? '' : '<select id="afKind">' + ACT_KINDS.map(([k, t]) => '<option value="' + k + '"' + ((f.kind || '') === k ? ' selected' : '') + '>' + t + '</option>').join('') + '</select>') +
    '<select id="afVia"><option value="">מכל הדרכים</option>' + Object.keys(SVIA).map((k) => '<option value="' + k + '"' + (f.via === k ? ' selected' : '') + '>' + SVIA[k] + '</option>').join('') + '</select>' +
    '<input id="afQ" type="search" placeholder="חיפוש שלוחה, קובץ או לקוח" value="' + esc(f.q || '') + '">' +
    '</div></div></div>' +
    '<div class="card"><div class="card-b">' + (r.items.length ? actList(r.items) : '<div class="empty">' + ic(uploads ? 'send' : 'reset') + (uploads ? 'אין העלאות' : 'אין פעולות') + ' לפי הסינון הזה</div>') + '</div>' +
    ((r.offset || r.more) ? '<div class="save-bar">' + (r.offset ? '<button class="btn ghost sm" id="aPrev">→ חדשות יותר</button>' : '') + (r.more ? '<button class="btn ghost sm" id="aNext">ישנות יותר ←</button>' : '') + '</div>' : '') + '</div>';
  const go = (patch) => { state.act = Object.assign({}, state.act, { offset: 0 }, patch); viewSystems().then(() => window.scrollTo(0, 0)).catch(fail); };
  $('#afSys').onchange = (e) => go({ system: e.target.value });
  if ($('#afKind')) $('#afKind').onchange = (e) => go({ kind: e.target.value });
  $('#afVia').onchange = (e) => go({ via: e.target.value });
  let tm; $('#afQ').oninput = (e) => { clearTimeout(tm); tm = setTimeout(() => go({ q: e.target.value.trim() }), 400); };
  if ($('#aPrev')) $('#aPrev').onclick = () => go({ offset: Math.max(0, (f.offset || 0) - 50) });
  if ($('#aNext')) $('#aNext').onclick = () => go({ offset: (f.offset || 0) + 50 });
}

async function sysList(body) {
  const systems = await api('systems');
  body.innerHTML = '<div class="card"><div class="card-h"><h3>' + ic('phone') + ' המערכות המחוברות</h3><button class="btn primary" id="adds">' + ic('plus') + ' חיבור מערכת</button></div>' +
    (systems.length ? '<div class="table-wrap"><table><thead><tr><th>מערכת</th><th class="hide-sm">חיבור</th><th>שלוחות מותרות</th><th>חסום</th><th class="hide-sm">דריסה</th><th class="hide-sm">לקוחות</th></tr></thead><tbody>' +
      systems.map((x) => { let r = {}; try { r = JSON.parse(x.rules || '{}'); } catch {}
        return '<tr class="click" data-s="' + x.id + '"><td><b>' + esc(x.name) + '</b></td><td class="hide-sm small" dir="ltr">' + esc(x.token_hint) + '</td><td dir="ltr" class="small">' + esc((r.allow || []).join(', ') || 'הכל') + '</td><td dir="ltr" class="small">' + esc((r.deny || []).join(', ') || '–') + '</td><td class="hide-sm small">' + esc((OVERWRITE.find((o) => o[0] === (r.overwrite || 'ask')) || [])[1] || '') + '</td><td class="hide-sm small">' + x.clients.length + '</td></tr>'; }).join('') +
      '</tbody></table></div>' : '<div class="empty">' + ic('phone') + 'עדיין לא חוברו מערכות</div>') + '</div>' +
    '<p class="hint">את המערכות משייכים ל<b>לקוחות</b> (בלשונית "לקוחות"). לכל מערכת קובעים כללים: לאילו שלוחות מותר להעלות, מה חסום תמיד (למשל <span dir="ltr">/M1000</span>), ואם מותר לדרוס קבצים קיימים.</p>';
  $('#adds').onclick = () => openSystem(null);
  $$('[data-s]', body).forEach((tr) => { tr.onclick = () => openSystem(systems.find((x) => x.id === +tr.dataset.s)); });
}

function openSystem(x) {
  const v = x || { name: '', token: '', rules: '{}' };
  let r = {}; try { r = JSON.parse(v.rules || '{}'); } catch {}
  const d = dialog(x ? ic('phone') + ' ' + esc(v.name) : ic('plus') + ' חיבור מערכת',
    '<form id="sfm"><div class="grid2">' +
    '<label class="f">שם המערכת<input name="name" required maxlength="60" value="' + esc(v.name) + '"></label>' +
    '<label class="f">טוקן (מספר מערכת:סיסמה, או מפתח API)<span class="row" style="gap:6px"><input name="token" id="stok" type="password" required dir="ltr" autocomplete="off" style="flex:1" value="' + esc(v.token || '') + '"><button type="button" class="btn ghost sm" id="stokShow">הצגה</button></span></label>' +
    '</div><div class="section-t">' + ic('shield') + ' כללים</div><div class="grid2">' +
    '<label class="f">שלוחות מותרות (שורה לכל אחת; ריק = הכל)<textarea name="allow" rows="4" dir="ltr" placeholder="/\n3\n4/*">' + esc((r.allow || []).join('\n')) + '</textarea></label>' +
    '<label class="f">חסום תמיד (שלוחה או קובץ, שורה לכל אחד)<textarea name="deny" rows="4" dir="ltr" placeholder="/M1000\n9/*">' + esc((r.deny || []).join('\n')) + '</textarea></label>' +
    '<label class="f">קובץ קיים באותו שם<select name="overwrite">' + OVERWRITE.map(([k, t]) => '<option value="' + k + '"' + ((r.overwrite || 'ask') === k ? ' selected' : '') + '>' + t + '</option>').join('') + '</select></label>' +
    sw('systemMessages', r.systemMessages !== false, 'מותר להעלות הודעות מערכת', 'קבצי M, למשל M0000 (הפתיח של השלוחה)') +
    sw('tzintuk', r.tzintuk === true, 'מותר ללקוחות להוציא צינתוקים', 'לרשימות הצינתוקים של המערכת, רק אחרי שהלקוח אישר בשיחה') +
    sw('forms', r.forms === true, 'מותר לבנות במערכת טפסים והרשמות', 'רק ללקוחות שיש להם את ההרשאה המיוחדת בכרטיס שלהם') +
    '</div><div class="section-t">' + ic('phone') + ' קו בתוך מערכת אחרת (לא חובה)</div><div class="grid2">' +
    '<label class="f">שלוחת הבסיס של הקו<input name="root" dir="ltr" placeholder="למשל 6" value="' + esc(r.root || '') + '"></label>' +
    '<label class="f">זיהוי יוצא לצינתוקים<input name="callerId" dir="ltr" inputmode="tel" placeholder="למשל 0775256592" value="' + esc(r.callerId || '') + '"></label>' +
    '<label class="f">רשימות הצינתוקים של הקו (ריק = כל הרשימות)<input name="lists" dir="ltr" placeholder="6" value="' + esc((r.lists || []).join(', ')) + '"></label>' +
    '<label class="f">רשימות תפוצה שהלקוחות יכולים להוסיף ולהסיר בהן מספרים (מספר הרשימה במערכת; ריק = אף אחת)<input name="templates" dir="ltr" placeholder="11" value="' + esc((r.templates || []).join(', ')) + '"></label>' +
    '</div><p class="hint">לקו שיש לו מספר משלו אבל הוא בעצם שלוחה בתוך מערכת אחרת: מחברים אותו כמערכת נפרדת עם אותו טוקן, וכותבים כאן את השלוחה שלו. כל השלוחות של הקו נכתבות ביחס אליו (שלוחה 1 של הקו היא 6/1 במערכת), והעוזר לא יוצא ממנה. הזיהוי היוצא נשלח עם כל צינתוק של המערכת הזו (גם בלי שלוחת בסיס).</p>' +
    '<div class="section-t">' + ic('info') + ' הנחיות ומבנה המערכת</div>' +
    '<label class="f">מה ה-AI צריך לדעת על המערכת הזו, ומה עושים בה בכל סוג עבודה<textarea name="guide" rows="6" maxlength="4000" placeholder="למשל:\nשלוחה 1/1 היא הודעות לגברים, 1/2 הודעות לנשים.\nהודעה לכולם: להעלות גם ל-1/1 וגם ל-1/2, ואז צינתוק לרשימה 1 ולרשימה 3.\nשיעור יומי: רק לשלוחה 4, וצינתוק לרשימה 4.">' + esc(r.guide || '') + '</textarea></label>' +
    '<p class="hint">לפני כל עבודה במערכת ה-AI בודק את ההנחיות. אם הן דורשות עוד צעדים (עוד שלוחה, צינתוק), הוא אומר אותם ושואל לפני שמבצע.</p>' +
    '<p class="hint"><span dir="ltr">/</span> היא השלוחה הראשית. <span dir="ltr">*</span> פירושו כל דבר: <span dir="ltr">4/*</span> הוא כל השלוחות שבתוך 4, ו-<span dir="ltr">*/M1000</span> הוא M1000 בכל שלוחה. כלל חסימה הוא סופי: לא עוקפים אותו גם כשמבקשים.</p>' +
    '<p class="hint">הטוקן נבדק מול ימות המשיח לפני השמירה.</p><p class="err" id="serr"></p></form>',
    '<button class="btn primary" id="ssave">' + ic('check') + ' שמירה ובדיקה</button>' + (x ? '<button class="btn danger" id="sdel">' + ic('trash') + ' ניתוק המערכת</button>' : ''));
  $('#stokShow').onclick = () => { const i = $('#stok'), show = i.type === 'password'; i.type = show ? 'text' : 'password'; $('#stokShow').textContent = show ? 'הסתרה' : 'הצגה'; };
  $('#ssave').onclick = async () => {
    const f = new FormData($('#sfm'));
    const btn = $('#ssave'); btn.disabled = true;
    try {
      await api(x ? 'systems/' + x.id : 'systems', { method: x ? 'PUT' : 'POST', body: { name: f.get('name'), token: f.get('token'),
        rules: { allow: lines(f.get('allow')), deny: lines(f.get('deny')), overwrite: f.get('overwrite'), systemMessages: f.has('systemMessages'), tzintuk: f.has('tzintuk'), forms: f.has('forms'), guide: f.get('guide'), root: f.get('root'), callerId: f.get('callerId'), lists: lines(f.get('lists')), templates: lines(f.get('templates')) } } });
      d.close(); toast('נשמר'); viewSystems().catch(fail);
    } catch (e) { $('#serr').textContent = e.message; btn.disabled = false; }
  };
  if (x) $('#sdel').onclick = async () => {
    if (!(await ask({ title: 'ניתוק המערכת', text: 'הלקוחות המשויכים לא יוכלו יותר לעבוד עליה. הקבצים בימות המשיח לא נמחקים.', ok: 'ניתוק', danger: true }))) return;
    try { await api('systems/' + x.id, { method: 'DELETE' }); d.close(); toast('נותק'); viewSystems().catch(fail); } catch (e) { fail(e); }
  };
}


// ------------------------------------------------------------------ setup
// Yemot's built-in hold-music names (any system), and the system's own default.
const HOLD = [['ztomao', 'צמאה (מוזיקה בלבד)'], ['ztomao+patiach', 'צמאה עם "שיחתכם חשובה לנו"'], ['Vocal', 'מנגינה ווקאלית חב"ד'], ['Vocal_ani_maamin', 'אני מאמין (ווקאלי)'],
  ['Vocal_torato_magen_lanu', 'תורתו מגן לנו (ווקאלי)'], ['TokerFM', 'טוקר FM'], ['Quiet', 'שקט (של ימות המשיח)']];
function holdOptions(c) {
  const sel = c.holdMusic === 'off' ? 'off' : c.holdMusic === 'default' ? 'default' : HOLD.some((h) => h[0] === c.holdName) ? c.holdName : 'other';
  return [['default', 'המוזיקה בהמתנה של המערכת'], ...HOLD, ['other', 'מוזיקה אחרת לפי שם…'], ['off', 'בלי מוזיקה']]
    .map(([v, t]) => '<option value="' + esc(v) + '"' + (v === sel ? ' selected' : '') + '>' + esc(t) + '</option>').join('');
}
function holdValue(v, other) {
  if (v === 'off' || v === 'default') return { holdMusic: v };
  return { holdMusic: 'custom', holdName: v === 'other' ? String(other || '').trim() : v };
}
// mail sending (Resend): the key and the sender address, kept in this line's own settings
// ------------------------------------------------------------------ connection and settings (sections, each saved on its own)
const SETUP = [['conn', 'חיבורים', 'key'], ['ext', 'השלוחה בימות', 'phone'], ['model', 'המודל והתשובות', 'spark'], ['voice', 'שמיעה וקול', 'chat'], ['create', 'יצירה וכלים', 'today'], ['sec', 'אבטחה ונתונים', 'lock']];
const okChip = (t) => '<span class="chip ok">' + ic('check', ' style="width:12px;height:12px"') + ' ' + t + '</span>';
const badChip = (t, kind) => '<span class="chip ' + (kind || 'danger') + '">' + t + '</span>';

async function viewSetup() {
  const sec = SETUP.some((x) => x[0] === state.setup) ? state.setup : (store.get('ai_setup') || 'conn');
  state.setup = SETUP.some((x) => x[0] === sec) ? sec : 'conn';
  syncHash();
  const main = $('#main');
  main.innerHTML = '<div class="seg" id="setupNav" style="margin-bottom:14px">' + SETUP.map((x) => '<button data-sec="' + x[0] + '"' + (x[0] === state.setup ? ' class="on"' : '') + '>' + ic(x[2], ' style="width:15px;height:15px;vertical-align:-3px"') + ' ' + x[1] + '</button>').join('') + '</div><div id="setupBody"><div class="card"><div class="card-b"><div class="skel"></div></div></div></div>';
  $('#setupNav').onclick = (e) => { const b = e.target.closest('[data-sec]'); if (!b) return; state.setup = b.dataset.sec; store.set('ai_setup', state.setup); viewSetup().catch(fail); };
  await ({ conn: setupConn, ext: setupExt, model: setupModel, voice: setupVoice, create: setupCreate, sec: setupSec })[state.setup]();
}
const setupBody = () => $('#setupBody');
/** Saves only this section's fields; returns the saved config. */
async function saveCfg(body) { const r = await api('config', { method: 'PUT', body: body }); toast('נשמר'); return r.config; }

// ---- connections: Gemini, Yemot, mail
async function setupConn() {
  const [{ config: c }, g, y, m] = await Promise.all([api('config'), api('gemini'), api('yemot'), api('mail-settings')]);
  setupBody().innerHTML =
    '<div class="card"><div class="card-h"><h3>' + ic('key') + ' מפתח Gemini</h3>' + (g.has_key ? okChip('מוגדר ' + esc(g.masked) + (g.source === 'env' ? ' (מהגדרות השרת)' : '')) : badChip('לא מוגדר')) + '</div><div class="card-b">' +
    '<p class="hint" style="margin-top:0">מפתח API של Google AI Studio (aistudio.google.com ← Get API key). משמש את הקו, את המיילים ואת הצ׳אט. נשמר בשרת ולא מוצג שוב בשלמותו.</p>' +
    '<form id="gForm" class="row" style="margin-top:10px"><input id="gk" class="grow" dir="ltr" placeholder="' + (g.has_key ? 'להחלפה בלבד' : 'AIza…') + '" autocomplete="off"><button class="btn primary">' + ic('check') + ' שמירה</button>' +
    (g.source === 'db' ? '<button type="button" class="btn danger" id="gdel">' + ic('trash') + ' מחיקה</button>' : '') + '</form></div></div>' +

    '<div class="card"><div class="card-h"><h3>' + ic('phone') + ' ימות המשיח</h3>' + (y.has_token ? okChip('מחובר ' + esc(y.masked)) : badChip('לא מחובר', c.listenMode === 'voice' ? '' : 'danger')) + '</div><div class="card-b">' +
    '<p class="hint" style="margin-top:0">החיבור למערכת של קו ה-AI: הורדת הקלטות השאלות, קול של Gemini, צינתוקים, וניהול השלוחה ישירות מכאן. כותבים <code>מספר מערכת:סיסמה</code> או מפתח API של ימות המשיח.</p>' +
    '<form id="yForm" class="row" style="margin-top:10px"><input id="yt" class="grow" dir="ltr" placeholder="' + (y.has_token ? 'להחלפה בלבד' : '0771234567:password') + '" autocomplete="off"><button class="btn primary">' + ic('check') + ' שמירה ובדיקה</button>' +
    (y.source === 'db' ? '<button type="button" class="btn danger" id="ydel">' + ic('trash') + ' ניתוק</button>' : '') + '</form></div></div>' +

    '<form class="card" id="mailForm"><div class="card-h"><h3>' + ic('mail') + ' מיילים</h3>' + (m.ready ? okChip('מוגדר') : badChip('לא מוגדר')) + '</div><div class="card-b">' +
    '<div class="grid2"><label class="f">מפתח Resend' + (m.has_key ? ' (שמור: ' + esc(m.key_hint) + ')' : '') + '<input name="resend_key" dir="ltr" autocomplete="off" placeholder="' + (m.has_key ? 'להחלפה בלבד' : 're_...') + '"></label>' +
    '<label class="f">השולח: שם וכתובת (הדומיין מאומת ב-Resend)<input name="mail_from" value="' + esc(m.mail_from || '') + '" placeholder="שיחה עם AI &lt;ai@smti.uk&gt;"></label></div>' +
    '<p class="hint">המיילים יוצאים בשם ומהכתובת שכאן, והתשובות חוזרות אליה. מיילים שנשלחים ל-<b dir="ltr">ai@' + esc(m.domain || 'הדומיין') + '</b> מגיעים לקו. את הסינון של מי מותר לכתוב קובעים בלשונית "הגבלות והנחיות".</p>' +
    '<div class="row" style="gap:8px;margin-top:8px"><button class="btn primary sm">' + ic('check') + ' שמירה</button><button type="button" class="btn sm" id="mtest">' + ic('send') + ' מייל בדיקה למנהל</button></div></div></form>';
  $('#gForm').onsubmit = async (e) => {
    e.preventDefault();
    try { await api('gemini', { method: 'PUT', body: { key: $('#gk').value.trim() } }); toast('המפתח נשמר'); setupConn().catch(fail); } catch (err) { fail(err); }
  };
  if ($('#gdel')) $('#gdel').onclick = async () => {
    if (!(await ask({ title: 'מחיקת המפתח', text: 'בלי מפתח הקו, המיילים והצ׳אט לא יוכלו לענות.', ok: 'מחיקה', danger: true }))) return;
    try { await api('gemini', { method: 'DELETE' }); toast('נמחק'); setupConn().catch(fail); } catch (err) { fail(err); }
  };
  $('#yForm').onsubmit = async (e) => {
    e.preventDefault();
    const btn = e.target.querySelector('button'); btn.disabled = true;
    try { await api('yemot', { method: 'PUT', body: { token: $('#yt').value.trim() } }); toast('נשמר ונבדק'); setupConn().catch(fail); } catch (err) { fail(err); btn.disabled = false; }
  };
  if ($('#ydel')) $('#ydel').onclick = async () => {
    if (!(await ask({ title: 'ניתוק מימות המשיח', text: 'במצב הקלטה הקו לא יוכל לענות, וגם צינתוקים וקול של Gemini יפסיקו.', ok: 'ניתוק', danger: true }))) return;
    try { await api('yemot', { method: 'DELETE' }); toast('נותק'); setupConn().catch(fail); } catch (err) { fail(err); }
  };
  $('#mailForm').onsubmit = async (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    try { await api('mail-settings', { method: 'PUT', body: { resend_key: String(f.get('resend_key') || '').trim(), mail_from: String(f.get('mail_from') || '').trim() } }); toast('נשמר'); setupConn().catch(fail); } catch (err) { fail(err); }
  };
  $('#mtest').onclick = async () => {
    try { const r = await api('mail-settings/test', { method: 'POST', body: {} }); toast('נשלח ל-' + r.to.join(', ')); } catch (err) { fail(err); }
  };
}

// ---- the extension in Yemot: checked against the settings, applied directly
async function setupExt() {
  const x = await api('extension');
  const state_ = !x.has_token ? badChip('אין חיבור לימות המשיח (בחיבורים)')
    : !x.path ? badChip('לא ידועה השלוחה', 'warn')
    : !x.found ? badChip('לא נמצא ext.ini בשלוחה ' + esc(x.path))
    : x.in_sync ? okChip('השלוחה מעודכנת בכל ההגדרות')
    : badChip('השלוחה לא מעודכנת', 'warn');
  setupBody().innerHTML =
    '<div class="card"><div class="card-h"><h3>' + ic('phone') + ' שלוחת ה-AI בימות המשיח</h3>' + state_ + '</div><div class="card-b">' +
    '<div class="row" style="gap:10px;align-items:flex-end;flex-wrap:wrap"><label class="f" style="flex:0 1 220px">השלוחה במערכת<input id="extPath" dir="ltr" value="' + esc(x.path || '') + '" placeholder="למשל 10"></label>' +
    '<button class="btn sm" id="extPathSave">' + ic('check') + ' שמירת השלוחה</button>' +
    (x.found && !x.in_sync ? '<button class="btn primary" id="extApply">' + ic('check') + ' עדכון השלוחה עכשיו</button>' : '') +
    (!x.found && x.has_token && x.path ? '<button class="btn primary" id="extApply">' + ic('plus') + ' הגדרת השלוחה עכשיו</button>' : '') + '</div>' +
    (x.found && !x.in_sync ? '<div class="note-box warn" style="margin-top:12px">' + ic('alert') + '<div>חסר בשלוחה: <code dir="ltr">' + x.missing.map(esc).join('</code> · <code dir="ltr">') + '</code>. הלחיצה על "עדכון השלוחה" כותבת את ההגדרות ישירות בימות המשיח, ושאר השורות בשלוחה (כמו title) נשארות.</div></div>' : '') +
    (x.found ? '<div class="row" style="gap:8px;margin-top:12px;align-items:center;flex-wrap:wrap"><span class="muted small">כתובת:</span><code dir="ltr" class="small" style="word-break:break-all">' + esc(x.link || '(אין)') + '</code>' + (x.link_ok ? okChip('נכונה') : badChip('ישנה', 'warn')) + '</div>' : '') +
    '<p class="hint">השלוחה נלמדת אוטומטית מכל שיחה שנכנסת. שינויים במוזיקה בהמתנה או במפתח הגישה מתעדכנים בשלוחה אוטומטית.</p></div></div>' +

    (x.found ? '<div class="card"><div class="card-h"><h3>' + ic('edit') + ' עריכה ישירה של ext.ini</h3><span class="muted small" dir="ltr">ivr2:' + esc(x.path) + '/ext.ini</span></div><div class="card-b">' +
      '<textarea id="extIni" dir="ltr" rows="9" spellcheck="false" style="width:100%;font-family:ui-monospace,Consolas,monospace;font-size:13px">' + esc(x.ini) + '</textarea>' +
      '<div class="row" style="gap:8px;margin-top:8px"><button class="btn sm" id="extSave">' + ic('check') + ' שמירה בימות המשיח</button><button class="btn sm ghost" id="extExpected">' + ic('copy') + ' הצגת ההגדרה המומלצת</button></div>' +
      '<pre id="extExp" hidden style="margin-top:10px">' + esc(x.expected) + '</pre></div></div>' : '') +

    '<div class="card"><div class="card-h"><h3>' + ic('lock') + ' מפתח הגישה של השלוחה</h3></div><div class="card-b row" style="flex-wrap:wrap;gap:10px"><span class="grow muted small">רק בקשות עם המפתח הזה מקבלות תשובה. אם הוא דלף מחליפים אותו, והשלוחה מתעדכנת אוטומטית.</span><button class="btn sm danger" id="rot">' + ic('reset') + ' החלפת המפתח</button></div></div>';
  const apply = async (btn) => {
    if (btn) btn.disabled = true;
    try { const r = await api('extension/apply', { method: 'POST', body: {} }); toast('השלוחה ' + r.path + ' עודכנה'); setupExt().catch(fail); } catch (err) { fail(err); if (btn) btn.disabled = false; }
  };
  if ($('#extApply')) $('#extApply').onclick = (e) => apply(e.currentTarget);
  $('#extPathSave').onclick = async () => {
    try { await api('tzintuk/settings', { method: 'PUT', body: { ai_ext: $('#extPath').value.trim() } }); toast('נשמר'); setupExt().catch(fail); } catch (err) { fail(err); }
  };
  if ($('#extSave')) $('#extSave').onclick = async () => {
    if (!(await ask({ title: 'שמירת ext.ini', text: 'הקובץ יוחלף בשלוחה ' + x.path + ' בימות המשיח. טעות כאן יכולה להשבית את הקו.', ok: 'שמירה' }))) return;
    try { await api('ext-ini', { method: 'PUT', body: { ini: $('#extIni').value } }); toast('נשמר בימות המשיח'); setupExt().catch(fail); } catch (err) { fail(err); }
  };
  if ($('#extExpected')) $('#extExpected').onclick = () => { $('#extExp').hidden = !$('#extExp').hidden; };
  $('#rot').onclick = async () => {
    if (!(await ask({ title: 'החלפת מפתח הגישה', text: x.found ? 'המפתח יוחלף והשלוחה תתעדכן מיד.' : 'המפתח יוחלף. השלוחה לא נמצאה, ולכן צריך לעדכן אותה.', ok: 'החלפה', danger: true }))) return;
    try { await api('setup/rotate', { method: 'POST' }); if (x.found) await api('extension/apply', { method: 'POST', body: {} }); toast(x.found ? 'המפתח הוחלף והשלוחה עודכנה' : 'המפתח הוחלף'); setupExt().catch(fail); } catch (err) { fail(err); }
  };
}

// ---- the model and the answers
async function setupModel() {
  const [{ config: c }, g] = await Promise.all([api('config'), api('gemini')]);
  setupBody().innerHTML = '<form id="fModel" class="card"><div class="card-h"><h3>' + ic('spark') + ' המודל והתשובות בקו</h3></div><div class="card-b"><div class="grid2">' +
    '<label class="f">מודל<span class="row"><select name="model" id="msel" class="grow" dir="ltr"><option value="' + esc(c.model) + '">' + esc(c.model) + '</option></select>' +
    '<button type="button" class="btn sm" id="mload"' + (g.has_key ? '' : ' disabled title="קודם שומרים מפתח"') + '>' + ic('reset') + '</button></span><span class="hint" id="mhint" style="margin:0"></span></label>' +
    '<label class="f">מודל גיבוי כשהמודל איטי (ריק = כבוי)<select name="backupModel" id="bsel" dir="ltr"><option value="">ללא</option>' + (c.backupModel ? '<option selected>' + esc(c.backupModel) + '</option>' : '') + '</select></label>' +
    '<label class="f">אחרי כמה שניות לשאול גם את הגיבוי<input name="backupAfterSec" type="number" min="0" max="50" value="' + c.backupAfterSec + '"></label>' +
    '<label class="f">זמן המתנה מקסימלי לתשובה (שניות)<input name="timeoutSec" type="number" min="3" max="60" value="' + c.timeoutSec + '"></label>' +
    '<label class="f">אורך תשובה מקסימלי (תווים)<input name="maxChars" type="number" min="50" max="4000" value="' + c.maxChars + '"></label>' +
    '<label class="f">יצירתיות (0 עד 2)<input name="temperature" type="number" min="0" max="2" step="0.1" value="' + c.temperature + '"></label>' +
    '</div><div class="grid2" style="margin-top:14px">' +
    sw('noThinking', c.noThinking, 'תשובה מהירה', 'בלי שלב "חשיבה", או עם חשיבה מינימלית. מומלץ בטלפון') +
    sw('history', c.history, 'זיכרון בתוך השיחה', 'ה-AI רואה את השאלות והתשובות הקודמות באותה שיחה') +
    sw('webSearch', c.webSearch, 'חיפוש באינטרנט', 'מזג אוויר, חדשות, שעות פתיחה. עולה בנפרד ב-Gemini מעבר למכסה החינמית') +
    '</div><p class="hint">ההגדרות כאן הן לקו הטלפוני ולמיילים. לצ׳אט החופשי יש הגדרות משלו (בצ׳אט ← הגדרות).</p></div><div class="save-bar"><button class="btn primary">' + ic('check') + ' שמירה</button></div></form>';
  const loadModels = async (quiet) => {
    const btn = $('#mload'); btn.disabled = true;
    try {
      const list = await api('models');
      const fill = (sel, cur, none) => {
        const ids = list.map((x) => x.id);
        const l = cur && !ids.includes(cur) ? [{ id: cur, name: 'הנוכחי' }].concat(list) : list;
        sel.innerHTML = (none ? '<option value="">ללא</option>' : '') + l.map((x) => '<option value="' + esc(x.id) + '"' + (x.id === cur ? ' selected' : '') + '>' + esc(x.id) + (x.name && x.name !== x.id ? ' · ' + esc(x.name) : '') + '</option>').join('');
      };
      fill($('#msel'), $('#msel').value, false);
      fill($('#bsel'), $('#bsel').value, true);
      $('#mhint').textContent = list.length + ' מודלים זמינים במפתח';
    } catch (err) { $('#mhint').textContent = err.message; if (!quiet) fail(err); }
    btn.disabled = false;
  };
  $('#mload').onclick = () => loadModels(false);
  if (g.has_key) loadModels(true);
  $('#fModel').onsubmit = async (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    try { await saveCfg({ model: String(f.get('model') || '').trim(), backupModel: String(f.get('backupModel') || '').trim(), backupAfterSec: f.get('backupAfterSec'), timeoutSec: f.get('timeoutSec'), maxChars: f.get('maxChars'), temperature: f.get('temperature'), noThinking: f.has('noThinking'), history: f.has('history'), webSearch: f.has('webSearch') }); } catch (err) { fail(err); }
  };
}

// ---- hearing the question, the voice of the answer, music on hold
async function setupVoice() {
  const [{ config: c }, voices, y] = await Promise.all([api('config'), api('voices'), api('yemot')]);
  const vopt = (g, label) => '<optgroup label="' + label + '">' + voices.filter((v) => v.gender === g).map((v) => '<option value="' + esc(v.name) + '"' + (c.ttsVoice === v.name ? ' selected' : '') + '>' + esc(v.name + ' · ' + v.sound) + '</option>').join('') + '</optgroup>';
  setupBody().innerHTML = '<form id="fVoice" class="card"><div class="card-h"><h3>' + ic('phone') + ' קבלת השאלה</h3></div><div class="card-b"><div class="grid2">' +
    '<label class="f">איך מקבלים את השאלה<select name="listenMode" id="lm"><option value="record"' + (c.listenMode !== 'voice' ? ' selected' : '') + '>הקלטה ושליחה ל-Gemini (בלי יחידות)</option><option value="voice"' + (c.listenMode === 'voice' ? ' selected' : '') + '>זיהוי דיבור של ימות המשיח (עולה יחידות)</option></select></label>' +
    '<label class="f">אורך שאלה מקסימלי (שניות)<input name="maxRecordSec" type="number" min="5" max="120" value="' + c.maxRecordSec + '"></label>' +
    '<label class="f vonly">שפת הזיהוי<select name="lang">' + [['he-IL', 'עברית'], ['en-US', 'אנגלית'], ['ar-IL', 'ערבית'], ['ru-RU', 'רוסית'], ['fr-FR', 'צרפתית']].map(([v, t]) => '<option value="' + v + '"' + (c.lang === v ? ' selected' : '') + '>' + t + '</option>').join('') + '</select></label>' +
    '<label class="f vonly">שקט שמסיים את השאלה (שניות)<input name="silenceSec" type="number" min="1" max="10" value="' + c.silenceSec + '"></label>' +
    '</div><div class="grid2" style="margin-top:14px">' + sw('keepRecordings', c.keepRecordings, 'לשמור את הקלטות השאלות', 'נשמרות בימות המשיח (תיקייה aiq) ואפשר לשמוע אותן בשיחות. כבוי: נמחקות מיד') + '</div>' +
    (y.has_token || c.listenMode === 'voice' ? '' : '<div class="note-box danger" style="margin-top:12px">' + ic('alert') + '<div>במצב הקלטה צריך חיבור לימות המשיח (בחיבורים).</div></div>') +
    '</div>' +
    '<div class="card-h" style="border-top:1px solid var(--line-2)"><h3>' + ic('chat') + ' הקול של התשובה</h3></div><div class="card-b"><div class="grid2">' +
    '<label class="f">מי מקריא<select name="voice"><option value="yemot"' + (c.voice !== 'gemini' ? ' selected' : '') + '>ההקראה של ימות המשיח (מהיר)</option><option value="gemini"' + (c.voice === 'gemini' ? ' selected' : '') + '>קול טבעי של Gemini (כמה שניות יותר)</option></select></label>' +
    '<label class="f">קול של Gemini<span class="row"><select name="ttsVoice" id="tv" class="grow">' + vopt('גבר', 'קולות גברים') + vopt('אישה', 'קולות נשים') + '</select><button type="button" class="btn sm" id="tplay" title="השמעה">' + ic('send') + '</button></span></label>' +
    '<label class="f">מודל הקול<input name="ttsModel" dir="ltr" value="' + esc(c.ttsModel) + '"></label>' +
    '</div><p class="hint">בקול של Gemini התשובה נוצרת כקובץ ועולה לימות המשיח. אם זה נכשל, ימות המשיח מקריאים את הטקסט.</p></div>' +
    '<div class="card-h" style="border-top:1px solid var(--line-2)"><h3>' + ic('today') + ' מוזיקה בזמן שה-AI חושב</h3></div><div class="card-b"><div class="grid2">' +
    '<label class="f">מה שומעים<select name="hold" id="hm">' + holdOptions(c) + '</select></label>' +
    '<label class="f" id="hnw"' + (c.holdMusic === 'custom' && !HOLD.some((h) => h[0] === c.holdName) ? '' : ' hidden') + '>שם המוזיקה בימות המשיח<input name="holdName" maxlength="60" dir="ltr" value="' + esc(c.holdMusic === 'custom' && !HOLD.some((h) => h[0] === c.holdName) ? c.holdName : '') + '"></label>' +
    sw('holdContinue', c.holdContinue, 'להמשיך מאיפה שנעצרה', 'בכל שאלה בשיחה המוזיקה ממשיכה ולא מתחילה מההתחלה') +
    '</div><p class="hint">המוזיקה מוגדרת בשלוחה עצמה, והיא מתעדכנת שם אוטומטית בשמירה.</p></div>' +
    '<div class="save-bar"><button class="btn primary">' + ic('check') + ' שמירה</button></div></form>';
  const vonly = () => $$('.vonly').forEach((el) => { el.hidden = $('#lm').value !== 'voice'; });
  $('#lm').onchange = vonly; vonly();
  $('#hm').onchange = (e) => { $('#hnw').hidden = e.target.value !== 'other'; };
  $('#tplay').onclick = async () => {
    const btn = $('#tplay'); btn.disabled = true;
    try {
      const res = await fetch(API + 'voice-test', { method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
        body: JSON.stringify({ ttsVoice: $('#tv').value, ttsModel: $('[name=ttsModel]').value.trim(), text: 'שלום, כך תישמע התשובה בטלפון. אפשר לשאול אותי כל שאלה.' }) });
      if (!res.ok) throw new Error(((await res.json().catch(() => ({}))).error) || 'שגיאה');
      playBlob(await res.blob(), 'בדיקת קול', $('#tv').value, 'voice-test.wav');
    } catch (err) { fail(err); }
    btn.disabled = false;
  };
  const holdKey = (x) => [x.holdMusic, x.holdName, !!x.holdContinue].join('|');
  $('#fVoice').onsubmit = async (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    try {
      const saved = await saveCfg({ listenMode: f.get('listenMode'), maxRecordSec: f.get('maxRecordSec'), lang: f.get('lang'), silenceSec: f.get('silenceSec'), keepRecordings: f.has('keepRecordings'),
        voice: f.get('voice'), ttsVoice: f.get('ttsVoice'), ttsModel: String(f.get('ttsModel') || '').trim(), ...holdValue(f.get('hold'), f.get('holdName')), holdContinue: f.has('holdContinue') });
      if (holdKey(saved) !== holdKey(c)) {
        try { await api('extension/apply', { method: 'POST', body: {} }); toast('נשמר, והמוזיקה עודכנה בשלוחה'); }
        catch (err) { toast('נשמר. את השלוחה לא הצלחתי לעדכן: ' + err.message, true); }
      }
      Object.assign(c, saved);
    } catch (err) { fail(err); }
  };
}

// ---- music, browsing, the chat page
async function setupCreate() {
  const { config: c } = await api('config');
  setupBody().innerHTML = '<form id="fCreate" class="card"><div class="card-h"><h3>' + ic('today') + ' יצירת מוזיקה בשיחה</h3></div><div class="card-b"><div class="grid2">' +
    sw('musicEnabled', c.musicEnabled, 'מתקשרים יכולים לבקש מוזיקה', 'נוצרת ברקע בערך דקה; אפשר לבקש צינתוק כשהיא מוכנה') +
    '<label class="f">שירה<select name="musicVocals">' + [['both', 'קול גבר, וזמרת רק כשמבקשים'], ['male', 'קול גבר בלבד'], ['none', 'בלי שירה']].map(([v, t]) => '<option value="' + v + '"' + (c.musicVocals === v ? ' selected' : '') + '>' + t + '</option>').join('') + '</select></label>' +
    '<label class="f">קטעים לטלפון ביום<input name="musicPerDay" type="number" min="0" max="100" value="' + c.musicPerDay + '"></label>' +
    '</div></div><div class="card-h" style="border-top:1px solid var(--line-2)"><h3>' + ic('search') + ' גלישה באתרים</h3></div><div class="card-b"><div class="grid2">' +
    '<label class="f">גלישה, כולל כניסה עם שם משתמש וסיסמה<select name="browse">' + [['admin', 'רק מטלפון של מנהל'], ['all', 'לכל המתקשרים'], ['off', 'כבוי']].map(([v, t]) => '<option value="' + v + '"' + (c.browse === v ? ' selected' : '') + '>' + t + '</option>').join('') + '</select></label>' +
    '</div></div><div class="save-bar"><button class="btn primary">' + ic('check') + ' שמירה</button></div></form>' +
    '<div class="card"><div class="card-h"><h3>' + ic('spark') + ' צ׳אט AI ויצירת אודיו</h3></div><div class="card-b row" style="flex-wrap:wrap;gap:10px"><span class="grow muted small">שיחה חופשית עם AI ויצירת קטעי אודיו בקול של Gemini, בעמוד נפרד עם אותה כניסה.</span><a class="btn primary sm" href="chat" style="text-decoration:none">' + ic('spark') + ' פתיחת הצ׳אט</a></div></div>';
  $('#fCreate').onsubmit = async (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    try { await saveCfg({ musicEnabled: f.has('musicEnabled'), musicVocals: f.get('musicVocals'), musicPerDay: f.get('musicPerDay'), browse: f.get('browse') }); } catch (err) { fail(err); }
  };
}

// ---- password and history
async function setupSec() {
  setupBody().innerHTML = '<form id="pwf" class="card"><div class="card-h"><h3>' + ic('lock') + ' סיסמת הכניסה</h3></div><div class="card-b"><div class="grid2">' +
    '<label class="f">הסיסמה הנוכחית<input name="current" type="password" required autocomplete="current-password"></label>' +
    '<label class="f">סיסמה חדשה<input name="next" type="password" required minlength="4" autocomplete="new-password"></label>' +
    '</div><p class="hint">אותה סיסמה לממשק הניהול ולצ׳אט. אחרי ההחלפה, מי שמחובר במכשיר אחר יתנתק.</p><button class="btn primary">' + ic('check') + ' החלפה</button></div></form>' +
    '<div class="card"><div class="card-h"><h3>' + ic('trash') + ' מחיקת היסטוריה</h3></div><div class="card-b row" style="flex-wrap:wrap;gap:10px"><span class="grow muted small">מוחק את כל השאלות והתשובות של הקו. המונים של כל הטלפונים מתאפסים. שיחות הצ׳אט לא נמחקות.</span><button class="btn danger" id="wipe">מחיקת כל השיחות</button></div></div>';
  $('#pwf').onsubmit = async (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    try { token = (await api('password', { method: 'POST', body: { current: f.get('current'), next: f.get('next') } })).token; store.set('ai_token', token); e.target.reset(); toast('הסיסמה הוחלפה'); } catch (err) { fail(err); }
  };
  $('#wipe').onclick = async () => {
    if (!(await ask({ title: 'מחיקת כל השיחות', text: 'כל השאלות והתשובות של הקו יימחקו לצמיתות.', ok: 'מחיקת הכל', danger: true }))) return;
    try { await api('messages?all=1', { method: 'DELETE' }); toast('נמחק'); } catch (err) { fail(err); }
  };
}

render();
</script>
</body>
</html>
`;
