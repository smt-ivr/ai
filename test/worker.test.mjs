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
