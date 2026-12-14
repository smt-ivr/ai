import assert from 'node:assert/strict';
import { test } from 'node:test';
import worker, { mailAuthOk } from '../src/worker.js';
import { D1Shim } from './d1-shim.mjs';

test('the Worker serves the page and the API under /ai, and at the root of workers.dev', async () => {
  const env = { AI_DB: new D1Shim(), BASE_PATH: '/ai' };
  const r1 = await worker.fetch(new Request('https://smti.uk/ai'), env, {});
  assert.equal(r1.status, 301);
  assert.equal(r1.headers.get('Location'), 'https://smti.uk/ai/');
  const r2 = await worker.fetch(new Request('https://smti.uk/ai/'), env, {});
  assert.match(await r2.text(), /שיחה עם AI/);
  const r3 = await worker.fetch(new Request('https://smti.uk/ai/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password: '1631' }) }), env, {});
  assert.ok((await r3.json()).token);
  const r4 = await worker.fetch(new Request('https://ai.example.workers.dev/'), env, {});
  assert.match(await r4.text(), /שיחה עם AI/);
});

test('mail sender checks: DKIM or DMARC pass for the sender domain only', () => {
  const h = (v) => new Headers({ 'authentication-results': v });
  assert.equal(mailAuthOk(h('mx.cloudflare.net; dkim=pass header.d=example.com; dmarc=pass header.from=example.com'), 'a@example.com'), true);
  assert.equal(mailAuthOk(h('mx.cloudflare.net; dkim=pass header.d=other.com; dmarc=fail header.from=example.com'), 'a@example.com'), false);
  assert.equal(mailAuthOk(new Headers(), 'a@example.com'), false);
});

test('the chat page: same login, conversations kept, the answer streamed and saved', async () => {
  const env = { AI_DB: new D1Shim(), BASE_PATH: '/ai' };
  const page = await worker.fetch(new Request('https://smti.uk/ai/chat'), env, {});
  assert.match(await page.text(), /צ׳אט AI/);
  const { token } = await (await worker.fetch(new Request('https://smti.uk/ai/api/login', { method: 'POST', body: JSON.stringify({ password: '1631' }) }), env, {})).json();
  const call = (path, method = 'GET', body) => worker.fetch(new Request('https://smti.uk/ai/chat/api/' + path, { method, headers: { Authorization: 'Bearer ' + token }, body: body && JSON.stringify(body) }), env, {});
  assert.equal((await worker.fetch(new Request('https://smti.uk/ai/chat/api/chats'), env, {})).status, 401);
  // a key, and a fake Gemini that streams two pieces
  await env.AI_DB.prepare(`INSERT INTO ai_settings (key, value) VALUES ('gemini_key', 'k')`).run();
  const real = globalThis.fetch;
  let sent;
  globalThis.fetch = async (url, opt) => {
    if (!String(url).includes('streamGenerateContent')) return real(url, opt);
    sent = JSON.parse(opt.body);
    const sse = ['{"candidates":[{"content":{"parts":[{"text":"שלום "}]}}]}', '{"candidates":[{"content":{"parts":[{"text":"וברכה"}]},"finishReason":"STOP","groundingMetadata":{"groundingChunks":[{"web":{"uri":"https://example.com","title":"דוגמה"}}]}}],"usageMetadata":{"totalTokenCount":9}}']
      .map((d) => `data: ${d}\r\n\r\n`).join('');
    return new Response(sse, { headers: { 'Content-Type': 'text/event-stream' } });
  };
  try {
    const { id } = await (await call('chats', 'POST')).json();
    const res = await call(`chats/${id}/send`, 'POST', { text: 'מה נשמע?', search: true });
    const out = await res.text();
    assert.match(out, /"t":"שלום "/);
    assert.match(out, /"done":true/);
    assert.ok(sent.tools[0].google_search);
    assert.equal(sent.contents.at(-1).parts[0].text, 'מה נשמע?');
    const th = await (await call(`chats/${id}`)).json();
    assert.equal(th.chat.title, 'מה נשמע?');
    assert.deepEqual(th.rows.map((r) => [r.role, r.text]), [['user', 'מה נשמע?'], ['model', 'שלום וברכה']]);
    assert.equal(th.rows[1].sources[0].url, 'https://example.com');
    // the next question carries the conversation
    await (await call(`chats/${id}/send`, 'POST', { text: 'ועוד?', search: false })).text();
    assert.equal(sent.contents.length, 3);
    assert.equal(sent.tools, undefined);
    assert.equal((await (await call('chats')).json()).rows.length, 1);
    await call(`chats/${id}`, 'DELETE');
    assert.equal((await (await call('chats')).json()).rows.length, 0);
  } finally { globalThis.fetch = real; }
});
