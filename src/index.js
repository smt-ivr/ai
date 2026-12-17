// "שיחה עם AI": a phone line where callers speak a question and Google Gemini answers it, read back by
// text-to-speech; with an admin page for the limits (questions per phone and period, per call, who may
// call) and the instructions sent to the AI, for everyone or for a specific phone.
// Self-contained: no imports from outside this folder, its own ai_* tables, so it can move to its own Worker.
//
//   <prefix>/            admin page
//   <prefix>/api/...     admin JSON API
//   <prefix>/talk        phone: the conversation (Yemot type=api)
//   <prefix>/chat        a plain chat with the AI (same login), its API at <prefix>/chat/api/...
import { handleAdmin } from './admin.js';
import { handleChat } from './chat.js';
import { CHAT_PAGE } from './chatui.js';
import { init } from './data.js';
import { handleIvr, readParams } from './ivr.js';
import { handleForm } from './forms.js';
import { PAGE } from './ui.js';

/** `sub` is the path after this project's prefix ('', '/', '/talk', '/api/login' …). */
export async function handle(request, env, sub, ctx) {
  const url = new URL(request.url);
  if (sub === '') return Response.redirect(`${url.origin}${url.pathname}/${url.search}`, 301);
  globalThis.__aiBase = `${url.origin}${url.pathname.slice(0, url.pathname.length - sub.length)}`; // links of forms
  if (sub === '/talk') return handleIvr(request, env, { ctx });
  if (sub === '/form') { await init(env); return handleForm(request, env, await readParams(request)); }
  if (sub.startsWith('/api/')) {
    await init(env);
    return handleAdmin(request, env, sub.slice(5), { ctx });
  }
  if (sub.startsWith('/chat/api/')) {
    await init(env);
    return handleChat(request, env, sub.slice('/chat/api/'.length), { ctx });
  }
  if (sub === '/chat' || sub === '/chat/') {
    return new Response(CHAT_PAGE, { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'no-referrer' } });
  }
  if (sub === '/' || sub === '/index.html') {
    // the page knows which deploy it came from, so it can offer the newer one (never forced)
    return new Response(PAGE.replace('__PAGE_BUILD__', String(env.CF_VERSION_METADATA?.id || '').replace(/[^\w-]/g, '')), { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'no-referrer' } });
  }
  return new Response('Not found', { status: 404 });
}

/** Standalone Worker entry, for when this folder becomes its own project (served at the root). */
export default {
  fetch: (request, env, ctx) => {
    const path = new URL(request.url).pathname;
    return handle(request, env, path === '/' ? '/' : path.replace(/\/$/, '') || '/', ctx);
  },
};
