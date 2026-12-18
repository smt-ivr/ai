import assert from 'node:assert/strict';
import { test } from 'node:test';
import { extIni, handleAdmin } from '../src/admin.js';
import { DEFAULTS, getKey, init, putSetting } from '../src/data.js';
import { shorten } from '../src/gemini.js';
import { adminFunctions, callFunctions } from '../src/tools.js';
import { handleIvr, tts } from '../src/ivr.js';
import { D1Shim } from './d1-shim.mjs';

async function setup() {
  const env = { DB: new D1Shim() };
  await init(env);
  await putSetting(env, 'gemini_key', 'test-key-0123456789abcdefghij');
  await putSetting(env, 'cfg', JSON.stringify({ listenMode: 'voice', greeting: 'שלום. אמרו את שאלתכם לאחר הצליל', nextPrompt: 'לשאלה נוספת אמרו אותה לאחר הצליל' }));
  return { env, key: await getKey(env) };
}

/** A fake Gemini that answers "תשובה N" and records what it was sent. */
function fakeGemini(sent = []) {
  return async (url, opts) => {
    const body = JSON.parse(opts.body);
    sent.push({ url, body, headers: opts.headers });
    return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: `תשובה ${sent.length}. שורה שנייה` }] } }], usageMetadata: { totalTokenCount: 42 } }), { headers: { 'Content-Type': 'application/json' } });
  };
}

const call = (env, params, fetchImpl) => handleIvr(new Request('https://x/talk?' + new URLSearchParams(params)), env, { fetchImpl }).then((r) => r.text());

async function admin(env, method, path, body, token, fetchImpl) {
  const req = new Request('https://x/api/' + path, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const res = await handleAdmin(req, env, path.split('?')[0], { fetchImpl: fetchImpl || (path === 'models' ? fakeModels : fakeGemini()) });
  return { status: res.status, data: await res.json() };
}
const fakeModels = async () => new Response(JSON.stringify({ models: [
  { name: 'models/gemini-2.5-flash', displayName: 'Gemini 2.5 Flash', supportedGenerationMethods: ['generateContent'] },
  { name: 'models/text-embedding-004', supportedGenerationMethods: ['embedContent'] },
] }));
const loginToken = async (env) => (await admin(env, 'POST', 'login', { password: '1631' })).data.token;

test('tts splits sentences and removes Yemot syntax characters', () => {
  assert.deepEqual(tts('שלום, עולם. מה=נשמע? 3.5%'), ['t-שלום עולם', 't-מה נשמע', 't-3 נקודה 5 אחוז']);
  assert.equal(shorten('משפט ראשון. משפט שני ארוך מאוד מאוד.', 20), 'משפט ראשון.');
});

test('wrong key is refused', async () => {
  const { env } = await setup();
  assert.match(await call(env, { key: 'bad', ApiPhone: '0501234567', ApiCallId: 'c1' }), /^id_list_message=t-הגישה/);
});

test('a call: greeting, question, answer, next question; history is sent', async () => {
  const { env, key } = await setup();
  const sent = [];
  const f = fakeGemini(sent);
  const base = { key, ApiPhone: '0501234567', ApiCallId: 'call1' };
  const first = await call(env, base, f);
  assert.match(first, /^read=t-נותרו לכם 10 שאלות היום\.t-שלום.*=q1,no,voice,he-IL,no,,record,3,30$/);
  const second = await call(env, { ...base, q1: 'מה השעה' }, f);
  assert.match(second, /^read=t-תשובה 1\.t-שורה שנייה\.t-לשאלה נוספת.*=q2,no,voice/);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].headers['x-goog-api-key'], 'test-key-0123456789abcdefghij');
  assert.match(sent[0].body.systemInstruction.parts[0].text, /עוזר טלפוני/);
  assert.match(sent[0].body.systemInstruction.parts[0].text, /מכסה: 10 שאלות היום\. הוא שאל כבר 0 לפני השאלה הנוכחית, ואחריה יישארו 9/);
  assert.match(sent[0].body.systemInstruction.parts[0].text, /זו לא השאלה האחרונה: אחרי התשובה הוא יכול לשאול עוד 4 שאלות בשיחה הזו/);
  // Yemot repeats the same request: same answer, Gemini not asked again
  assert.equal(await call(env, { ...base, q1: 'מה השעה' }, f), second);
  assert.equal(sent.length, 1);
  await call(env, { ...base, q1: 'מה השעה', q2: 'ומה התאריך' }, f);
  assert.equal(sent[1].body.contents.length, 3); // earlier question + answer + the new question
});

test('limits: per period, per call, blocked, allow-list and personal instructions', async () => {
  const { env, key } = await setup();
  const token = await loginToken(env);
  assert.ok(token);
  assert.equal((await admin(env, 'PUT', 'config', { maxQ: 2, per: 'day', perCall: 5 }, token)).status, 200);
  const f = fakeGemini();
  const base = { key, ApiPhone: '0501111111', ApiCallId: 'a' };
  await call(env, { ...base, q1: 'שאלה' }, f);
  const last = await call(env, { ...base, q1: 'שאלה', q2: 'עוד' }, f);
  assert.match(last, /^id_list_message=t-תשובה 2.*t-זו הייתה השאלה האחרונה שלכם היום&go_to_folder=hangup$/);
  assert.equal(await call(env, { ...base, ApiCallId: 'b' }, f), 'id_list_message=t-ניצלתם את מכסת השאלות היום&go_to_folder=hangup'); // and hangs up

  // a personal limit and a counter reset
  await admin(env, 'PUT', 'phones/0501111111', { max_q: 5, instructions: 'ענה באנגלית', instr_mode: 'replace' }, token);
  const sent = [];
  assert.match(await call(env, { ...base, ApiCallId: 'c' }), /נותרו לכם 3 שאלות/);
  await call(env, { ...base, ApiCallId: 'c', q1: 'hi' }, fakeGemini(sent));
  const sys = sent[0].body.systemInstruction.parts[0].text;
  assert.match(sys, /ענה באנגלית/);
  assert.doesNotMatch(sys, /עוזר טלפוני/);
  await admin(env, 'POST', 'phones/0501111111/reset', null, token);
  assert.match(await call(env, { ...base, ApiCallId: 'd' }), /נותרו לכם 5 שאלות/);

  // per call
  await admin(env, 'PUT', 'config', { maxQ: 0, perCall: 1 }, token);
  assert.match(await call(env, { key, ApiPhone: '0502222222', ApiCallId: 'e', q1: 'x' }, f), /t-הגעתם למספר השאלות המרבי לשיחה אחת/);

  // blocked, and allow-list mode
  await admin(env, 'PUT', 'phones/0503333333', { status: 'blocked' }, token);
  assert.match(await call(env, { key, ApiPhone: '0503333333', ApiCallId: 'g' }), /אין הרשאה/);
  await admin(env, 'PUT', 'config', { access: 'list' }, token);
  assert.match(await call(env, { key, ApiPhone: '0504444444', ApiCallId: 'h' }), /אין הרשאה/);
  await admin(env, 'PUT', 'phones/0504444444', { status: 'allowed' }, token);
  assert.match(await call(env, { key, ApiPhone: '0504444444', ApiCallId: 'h' }), /^read=/);
  assert.match(await call(env, { key, ApiCallId: 'i' }), /לא זוהה מספר הטלפון/);

  const phones = (await admin(env, 'GET', 'phones', null, token)).data;
  assert.ok(phones.find((p) => p.phone === '0501111111' && p.total === 3));
});

test('a Gemini error is not counted and the caller may try again', async () => {
  const { env, key } = await setup();
  const bad = async () => new Response(JSON.stringify({ error: { message: 'quota' } }), { status: 429 });
  const base = { key, ApiPhone: '0505555555', ApiCallId: 'z' };
  assert.match(await call(env, { ...base, q1: 'שאלה' }, bad), /^read=t-אירעה תקלה בקבלת התשובה.*=q2,/);
  assert.match(await call(env, { ...base, q1: 'שאלה', q2: 'שוב' }, bad), /^id_list_message=t-אירעה תקלה/);
  const token = await loginToken(env);
  const msgs = (await admin(env, 'GET', 'messages?status=error', null, token)).data;
  assert.equal(msgs.total, 2);
  assert.match(msgs.rows[0].error, /429/);
});

test('admin: wrong password, test endpoint, gemini key masking', async () => {
  const { env } = await setup();
  assert.equal((await admin(env, 'POST', 'login', { password: 'x' })).status, 401);
  assert.equal((await admin(env, 'GET', 'summary')).status, 401);
  const token = await loginToken(env);
  const t = await admin(env, 'POST', 'test', { question: 'שלום' }, token);
  assert.equal(t.status, 200);
  assert.match(t.data.answer, /תשובה 1/);
  assert.equal((await admin(env, 'GET', 'gemini', null, token)).data.masked, 'test…ghij');
  assert.equal((await admin(env, 'GET', 'summary', null, token)).data.has_key, true);
  assert.deepEqual((await admin(env, 'GET', 'models', null, token)).data.map((m) => m.id), ['gemini-2.5-flash']);
  assert.equal((await admin(env, 'PUT', 'gemini', { key: 'AQ.Ab8RN6Kx_y-z.123456789' }, token)).status, 200);
  assert.equal((await admin(env, 'PUT', 'gemini', { key: '"AIzaSyA1b2C3d4E5f6G7h8I9j0KlMnOpQrStUvW"' }, token)).data.masked, 'AIza…tUvW');
  assert.equal((await admin(env, 'PUT', 'gemini', { key: 'has space in it 12345' }, token)).status, 400);
});

test('ext.ini includes the hold music', () => {
  assert.match(extIni(DEFAULTS, 'k', 'https://x/talk'), /api_wait_answer_music_on_hold=yes\napi_wait_answer_music_on_hold_different=ztomao\napi_wait_answer_music_on_hold_continue_all_sends=yes$/);
  assert.match(extIni({ ...DEFAULTS, holdMusic: 'default' }, 'k', 'l'), /on_hold=yes\napi_wait_answer_music_on_hold_continue/);
  assert.match(extIni({ ...DEFAULTS, holdMusic: 'custom', holdName: 'שקט1', holdContinue: false }, 'k', 'l'), /api_wait_answer_music_on_hold_different=שקט1$/);
  assert.doesNotMatch(extIni({ ...DEFAULTS, holdMusic: 'off' }, 'k', 'l'), /music/);
});

test('fast mode: a model that refuses the thinking setting is asked again without it', async () => {
  const { env, key } = await setup();
  const token = await loginToken(env);
  await admin(env, 'PUT', 'config', { model: 'gemini-3.5-flash' }, token);
  const bodies = [];
  const f = async (url, opts) => {
    const b = JSON.parse(opts.body); bodies.push(b);
    if (b.generationConfig.thinkingConfig) return new Response(JSON.stringify({ error: { message: 'thinking_level is not supported' } }), { status: 400 });
    return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: 'בסדר' }] } }] }));
  };
  assert.match(await call(env, { key, ApiPhone: '0506666666', ApiCallId: 't', q1: 'x' }, f), /^read=t-בסדר/);
  assert.deepEqual(bodies[0].generationConfig.thinkingConfig, { thinkingLevel: 'low' });
  assert.equal(bodies.length, 2);
});

test('record mode: the recording is downloaded from Yemot, sent to Gemini as audio, and deleted', async () => {
  const { env, key } = await setup();
  await putSetting(env, 'cfg', JSON.stringify({ listenMode: 'record' }));
  const base = { key, ApiPhone: '0507777777', ApiCallId: 'abc-123' };
  assert.match(await call(env, base), /^id_list_message=t-אירעה תקלה/); // no Yemot token yet
  await putSetting(env, 'yemot_token', '0770000000:pw');
  const first = await call(env, base);
  assert.match(first, /=q1,no,record,\/aiq,abc123_1,no,no,no,1,30$/);
  const seen = [];
  let say = { question: 'מה השעה', answer: 'אינני יודע את השעה.' };
  const f = async (url, opts = {}) => {
    seen.push(String(url));
    if (String(url).includes('DownloadFile')) return new Response(new Uint8Array([82, 73, 70, 70, 1, 2, 3]), { headers: { 'Content-Type': 'audio/wav' } });
    if (String(url).includes('FileAction')) return new Response('{"responseStatus":"OK"}', { headers: { 'Content-Type': 'application/json' } });
    const b = JSON.parse(opts.body);
    assert.equal(b.contents.at(-1).parts[0].inlineData.mimeType, 'audio/wav');
    assert.equal(b.contents.at(-1).parts[0].inlineData.data, 'UklGRgECAw==');
    return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: say.question ? `דובר: גבר\nשאלה: ${say.question}\nתשובה: ${say.answer}` : 'שאלה:' }] } }] }));
  };
  const r = await call(env, { ...base, q1: '/aiq/abc123_1.wav' }, f);
  assert.match(r, /^read=t-אינני יודע את השעה\..*=q2,no,record,\/aiq,abc123_2,/);
  assert.ok(seen[0].includes('DownloadFile') && seen[0].includes('path=ivr2%3A%2Faiq%2Fabc123_1.wav'));
  assert.ok(!seen.some((u) => u.includes('FileAction'))); // kept by default, to listen to later
  const row = await env.DB.prepare(`SELECT question, answer, rec, speaker FROM ai_messages WHERE q_name = 'q1'`).first();
  assert.deepEqual(row, { question: 'מה השעה', answer: 'אינני יודע את השעה.', rec: '/aiq/abc123_1.wav', speaker: 'גבר' });
  const tokenA = await loginToken(env);
  const id = (await env.DB.prepare(`SELECT id FROM ai_messages WHERE q_name = 'q1'`).first()).id;
  const audioRes = await handleAdmin(new Request('https://x/api/messages/' + id + '/audio', { headers: { Authorization: 'Bearer ' + tokenA } }), env, `messages/${id}/audio`, { fetchImpl: f });
  assert.equal(audioRes.headers.get('Content-Type'), 'audio/wav');
  // with keeping off, the recording is deleted after use
  await putSetting(env, 'cfg', JSON.stringify({ listenMode: 'record', keepRecordings: false }));
  seen.length = 0;
  await call(env, { ...base, ApiCallId: 'k2', q1: 'x' }, f);
  assert.ok(seen.some((u) => u.includes('FileAction') && u.includes('k2_1.wav')));
  await putSetting(env, 'cfg', JSON.stringify({ listenMode: 'record' }));
  // silence: asked once more, then the call ends; nothing is counted
  say = { question: '', answer: '' };
  assert.match(await call(env, { ...base, q1: 'x', q2: 'x' }, f), /^read=t-לא שמעתי את השאלה.*=q3,/);
  assert.match(await call(env, { ...base, q1: 'x', q2: 'x', q3: 'x' }, f), /^id_list_message=t-לא נשמעה שאלה/);
});

test('web search is offered; an admin phone gets actions that change the settings', async () => {
  const { env, key } = await setup();
  const token = await loginToken(env);
  await admin(env, 'PUT', 'config', { adminPhones: ['050-999-0000'], maxQ: 1 }, token);
  assert.deepEqual((await admin(env, 'GET', 'config', null, token)).data.config.adminPhones, ['0509990000']);
  const bodies = [];
  let step = 0;
  const f = async (url, opts) => {
    const b = JSON.parse(opts.body); bodies.push(b);
    step++;
    if (step === 1) return new Response(JSON.stringify({ candidates: [{ content: { role: 'model', parts: [{ functionCall: { name: 'set_phone', args: { phone: '0509999999', status: 'blocked' } } }] } }] }));
    return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: 'המספר נחסם.' }] } }] }));
  };
  const base = { key, ApiPhone: '0509990000', ApiCallId: 'adm' };
  assert.doesNotMatch(await call(env, base), /נותרו/); // the admin is not limited
  assert.match(await call(env, { ...base, q1: 'תחסום את 0509999999' }, f), /^read=t-המספר נחסם/);
  assert.deepEqual(bodies[0].tools.map((t) => Object.keys(t)[0]), ['functionDeclarations']);
  assert.ok(bodies[0].tools[0].functionDeclarations.some((d) => d.name === 'web_search') && bodies[0].tools[0].functionDeclarations.some((d) => d.name === 'set_settings'));
  assert.equal(bodies[1].contents.at(-1).parts[0].functionResponse.result ?? bodies[1].contents.at(-1).parts[0].functionResponse.response.result.status, 'blocked');
  assert.match(await call(env, { key, ApiPhone: '0509999999', ApiCallId: 'z' }), /אין הרשאה/);
  // a regular phone: web search and hanging up only
  const b2 = [];
  await call(env, { key, ApiPhone: '0501212121', ApiCallId: 'r', q1: 'מה מזג האוויר' }, fakeGemini(b2));
  assert.deepEqual(b2[0].body.tools[0].functionDeclarations.map((d) => d.name), ['read_url', 'web_search', 'end_call', 'new_conversation', 'list_conversations', 'resume_conversation', 'forget_conversation', 'list_my_files', 'play_file', 'create_music', 'report_to_admin', 'send_file_email', 'my_reports', 'ring_me_when_ready']);
});

test('admin actions by name: add a user, then refer to her by name', async () => {
  const { env } = await setup();
  const f = adminFunctions(env, '0509990000');
  await f.run('add_user', { phone: '0501230001', name: 'שרה' });
  assert.equal((await f.run('get_phone', { phone: 'שרה' })).phone, '0501230001');
  assert.equal((await f.run('set_phone', { phone: 'שרה', status: 'blocked' })).status, 'blocked');
  assert.equal((await f.run('list_users', {})).users[0].name, 'שרה');
  await f.run('add_user', { phone: '0501230002', name: 'שרה כהן' });
  await assert.rejects(() => f.run('get_phone', { phone: 'שר' }), /כמה משתמשים/);
  await assert.rejects(() => f.run('get_phone', { phone: 'מרים' }), /לא נמצא משתמש/);
});

test('Gemini voice: the answer is spoken, uploaded to Yemot and played as a file; text when it fails', async () => {
  const { env, key } = await setup();
  await putSetting(env, 'cfg', JSON.stringify({ listenMode: 'voice', voice: 'gemini' }));
  await putSetting(env, 'yemot_token', '0770000000:pw');
  let ttsFails = false;
  const seen = [];
  const f = async (url, opts = {}) => {
    const u = String(url); seen.push(u);
    if (u.includes(':generateContent') && u.includes('tts')) {
      if (ttsFails) return new Response(JSON.stringify({ error: { message: 'no' } }), { status: 500 });
      return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ inlineData: { mimeType: 'audio/L16;codec=pcm;rate=24000', data: 'AAABAA==' } }] } }] }));
    }
    if (u.includes('UploadFile')) {
      const file = opts.body.get('file');
      assert.equal(new TextDecoder().decode((await file.arrayBuffer()).slice(0, 4)), 'RIFF');
      return new Response(JSON.stringify({ responseStatus: 'OK', path: opts.body.get('path') }));
    }
    if (u.includes('FileAction')) return new Response('{"responseStatus":"OK"}');
    return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: 'תשובה קולית.' }] } }] }));
  };
  const base = { key, ApiPhone: '0508888888', ApiCallId: 'v1' };
  assert.match(await call(env, { ...base, q1: 'שאלה' }, f), /^read=f-\/aiq\/v1_1_a=q2,/); // the file already says what follows
  ttsFails = true;
  assert.match(await call(env, { ...base, q1: 'שאלה', q2: 'עוד' }, f), /^read=t-תשובה קולית\.t-לשאלה נוספת/);
  assert.ok(seen.some((u) => u.includes('FileAction') && u.includes('v1_1_a.wav'))); // the played answer is deleted
  await handleIvr(new Request('https://x/talk?' + new URLSearchParams({ ...base, q1: 'a', q2: 'b', hangup: 'yes' })), env, { fetchImpl: f });
  assert.ok(seen.some((u) => u.includes('FileAction') && u.includes('v1_2_a.wav')));
});

test('the AI searches the web through a separate call, and can hang up; the admin changes settings by voice', async () => {
  const { env, key } = await setup();
  const searches = [];
  let step = 0;
  const f = async (url, opts) => {
    const b = JSON.parse(opts.body);
    if (b.tools?.[0]?.google_search) { searches.push(b.contents[0].parts[0].text); return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: 'מחר בירושלים 18 מעלות' }] } }] })); }
    step++;
    if (step === 1) return new Response(JSON.stringify({ candidates: [{ content: { role: 'model', parts: [{ functionCall: { name: 'web_search', args: { query: 'תחזית ירושלים מחר' } } }] } }] }));
    if (step === 2) return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: 'מחר יהיו 18 מעלות.' }] } }] }));
    if (step === 3) return new Response(JSON.stringify({ candidates: [{ content: { role: 'model', parts: [{ functionCall: { name: 'end_call', args: {} } }] } }] }));
    return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: 'להתראות.' }] } }] }));
  };
  const base = { key, ApiPhone: '0503434343', ApiCallId: 'w' };
  assert.match(await call(env, { ...base, q1: 'מה מזג האוויר מחר' }, f), /^read=t-מחר יהיו 18 מעלות/);
  assert.deepEqual(searches, ['תחזית ירושלים מחר']);
  assert.equal(await call(env, { ...base, q1: 'x', q2: 'תנתק' }, f), 'id_list_message=t-להתראות&go_to_folder=hangup');

  const a = adminFunctions(env, 'test');
  const r = await a.run('set_settings', { voice: 'gemini', tts_voice: 'Charon', greeting: 'ברוכים הבאים', instructions: 'דבר בקצרה', web_search: false });
  assert.equal(r.now.voice, 'gemini'); assert.equal(r.now.ttsVoice, 'Charon'); assert.equal(r.now.webSearch, false);
  assert.match(r.now.instructions, /עוזר טלפוני[\s\S]*\nדבר בקצרה$/); // added to the existing instructions
  const g = await a.run('get_settings', {});
  assert.equal(g.voice, 'gemini');
  assert.equal(g.web_search, false);
});

test('the caller hears an earlier recording of theirs, and gets music made in the background', async () => {
  const { env, key } = await setup();
  await putSetting(env, 'yemot_token', '0770000000:pw');
  await env.DB.prepare(`INSERT INTO ai_messages (call_id, q_name, phone, question, answer, status, at, rec) VALUES ('old', 'q1', '0505656565', 'שאלה ישנה', 'x', 'ok', 1, '/aiq/old_1.wav')`).run();
  await env.DB.prepare(`INSERT INTO ai_messages (call_id, q_name, phone, question, answer, status, at, rec) VALUES ('other', 'q1', '0501111000', 'של אחר', 'x', 'ok', 1, '/aiq/other_1.wav')`).run();
  const mine = (await env.DB.prepare(`SELECT id FROM ai_messages WHERE call_id = 'old'`).first()).id;
  const other = (await env.DB.prepare(`SELECT id FROM ai_messages WHERE call_id = 'other'`).first()).id;
  let script = [];
  const replies = [];
  const f = async (url, opts = {}) => {
    const u = String(url);
    if (u.includes('lyria')) return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ inlineData: { mimeType: 'audio/mpeg', data: 'SUQz' } }] } }] }));
    if (u.includes('UploadFile')) { assert.equal(opts.body.get('file').name, 'audio.mp3'); return new Response(JSON.stringify({ responseStatus: 'OK', path: opts.body.get('path') })); }
    const b = JSON.parse(opts.body);
    const last = b.contents.at(-1).parts[0];
    if (last.functionResponse) replies.push(last.functionResponse.response.result);
    const next = script.shift();
    return new Response(JSON.stringify({ candidates: [{ content: { role: 'model', parts: [next] } }] }));
  };
  const base = { key, ApiPhone: '0505656565', ApiCallId: 'p' };
  // a regular caller hears no recordings, not even their own
  script = [{ functionCall: { name: 'list_my_files', args: {} } }, { functionCall: { name: 'play_file', args: { type: 'recording', id: mine } } }, { text: 'אין אפשרות.' }];
  assert.match(await call(env, { ...base, q1: 'תשמיע לי מה ששאלתי' }, f), /^read=t-אין אפשרות/);
  assert.deepEqual(replies[0].recordings, []);
  assert.match(replies[1].error, /רק מטלפון של מנהל/);
  // the admin can
  await putSetting(env, 'cfg', JSON.stringify({ listenMode: 'voice', adminPhones: ['0505656565'] }));
  replies.length = 0;
  script = [{ functionCall: { name: 'list_my_files', args: {} } }, { functionCall: { name: 'play_file', args: { type: 'recording', id: mine } } }, { text: 'הנה ההקלטה.' }];
  // files are played as a keypress read: a key stops them; then (pl1) the next question
  assert.match(await call(env, { ...base, ApiCallId: 'p0', q1: 'תשמיע לי מה ששאלתי' }, f), /^read=t-הנה ההקלטה\.t-אפשר להקיש על מקש כלשהו כדי לעצור ולשאול\.f-\/aiq\/old_1=pl1,no,1,1,1,NO,no,no,,,1,Ok$/);
  assert.match(await call(env, { ...base, ApiCallId: 'p0', q1: 'תשמיע לי מה ששאלתי', pl1: '5' }, f), /^read=t-לשאלה נוספת.*=q2,/);
  // several files in a row
  script = [{ functionCall: { name: 'play_file', args: { type: 'recording', id: mine } } }, { functionCall: { name: 'play_file', args: { type: 'recording', id: mine } } }, { text: 'הנה פעמיים.' }];
  assert.match(await call(env, { ...base, ApiCallId: 'p1', q1: 'תשמיע פעמיים' }, f), /\.f-\/aiq\/old_1\.m-1006\.f-\/aiq\/old_1=pl1,/);
  assert.equal(replies[0].recordings[0].question, 'שאלה ישנה');
  await putSetting(env, 'cfg', JSON.stringify({ listenMode: 'voice' }));
  // someone else's recording is refused
  script = [{ functionCall: { name: 'play_file', args: { type: 'recording', id: other } } }, { text: 'לא מצאתי.' }];
  assert.match(await call(env, { ...base, q1: 'x', q2: 'תשמיע את של השני' }, f), /^read=t-לא מצאתי/);
  assert.match(replies.at(-1).error, /אין הרשאה/);
  // music: made in the background, then played
  const waits = [];
  script = [{ functionCall: { name: 'create_music', args: { description: 'calm piano' } } }, { text: 'המוזיקה בהכנה.' }];
  const r = await handleIvr(new Request('https://x/talk?' + new URLSearchParams({ ...base, ApiCallId: 'm', q1: 'תעשה לי מוזיקה' })), env, { fetchImpl: f, ctx: { waitUntil: (p) => waits.push(p) } });
  assert.match(await r.text(), /^read=t-המוזיקה בהכנה/);
  await Promise.all(waits);
  const media = await env.DB.prepare(`SELECT * FROM ai_media`).first();
  assert.equal(media.status, 'ready');
  assert.equal(media.path, '/aiq/m_1');
  script = [{ functionCall: { name: 'play_file', args: { type: 'music', id: media.id } } }, { text: 'הנה המוזיקה.' }];
  assert.match(await call(env, { ...base, ApiCallId: 'm2', q1: 'תשמיע' }, f), /f-\/aiq\/m_1=pl1,/);
});

test('every function declaration is well formed (each parameter has a name and a type)', () => {
  const f = callFunctions({}, { cfg: { webSearch: true, musicEnabled: true, browse: 'admin' }, admin: true, phone: 'x', callId: 'c' });
  for (const d of f.declarations) {
    assert.match(d.name, /^[a-z_]+$/);
    assert.equal(d.parameters.type, 'OBJECT');
    for (const [k, v] of Object.entries(d.parameters.properties)) {
      assert.match(k, /^[a-z_]+$/, `${d.name}: parameter name ${k}`);
      assert.ok(['STRING', 'INTEGER', 'BOOLEAN', 'NUMBER', 'ARRAY'].includes(v.type), `${d.name}.${k}: type ${v.type}`);
      if (v.type === 'ARRAY') assert.ok(['OBJECT', 'STRING', 'INTEGER'].includes(v.items.type), `${d.name}.${k}: items`);
    }
  }
  assert.ok(f.declarations.find((d) => d.name === 'set_settings').parameters.properties.voice.enum.includes('gemini'));
});

test('music: with words sung by men only, or instrumental', async () => {
  const { musicRules } = await import('../src/gemini.js');
  assert.match(musicRules({ musicVocals: 'male' }, 'שלום עליכם'), /male voices only[\s\S]*No female voices[\s\S]*Lyrics \(sing these words\): שלום עליכם/);
  assert.equal(musicRules({ musicVocals: 'none' }, 'x'), 'Instrumental only, no vocals, no singing.');
  assert.match(musicRules({ musicVocals: 'both' }, '', 'male'), /male voices only/); // the default
  assert.match(musicRules({ musicVocals: 'both' }, '', 'female'), /a female singer/); // only when asked
  assert.match(musicRules({ musicVocals: 'male' }, '', 'female'), /male voices only/); // locked to men
});

test('a regular caller cannot list or play someone else\'s files; an admin can', async () => {
  const { env } = await setup();
  await env.DB.prepare(`INSERT INTO ai_messages (call_id, q_name, phone, question, answer, status, at, rec) VALUES ('o', 'q1', '0501111000', 'של אחר', 'x', 'ok', 1, '/aiq/o_1.wav')`).run();
  const id = (await env.DB.prepare(`SELECT id FROM ai_messages`).first()).id;
  const cfg = { webSearch: false, musicEnabled: false };
  const user = callFunctions(env, { cfg, admin: false, phone: '0502222000' });
  await assert.rejects(() => user.run('list_my_files', { phone: '0501111000' }), /אין הרשאה/);
  assert.deepEqual((await user.run('list_my_files', {})).recordings, []);
  await assert.rejects(() => user.run('play_file', { type: 'recording', id }), /רק מטלפון של מנהל/);
  await assert.rejects(() => user.run('set_phone', { phone: '0501111000', status: 'blocked' }), /אין פעולה/);
  await assert.rejects(() => user.run('set_settings', { enabled: false }), /אין פעולה/);
  assert.ok(!user.declarations.some((d) => ['set_phone', 'set_settings', 'set_service', 'get_account'].includes(d.name)));
  const adm = callFunctions(env, { cfg, admin: true, phone: '0509990000' });
  assert.equal((await adm.run('list_my_files', { phone: '0501111000' })).recordings[0].question, 'של אחר');
  await assert.rejects(() => adm.run('play_file', { type: 'recording', id }), /שייך למתקשר אחר/); // a wrong number never plays someone else's
  await adm.run('play_file', { type: 'recording', id, other: true }); // only when asked on purpose
  assert.deepEqual(adm.state.play, ['/aiq/o_1']);
  // a material plays as a material (lib:N), the caller's own only
  const { addMaterial } = await import('../src/files.js');
  const mine = await addMaterial(env, { phone: '0509990000', kind: 'audio', name: 'שיר', path: '/aiq/web_mine' });
  const theirs = await addMaterial(env, { phone: '0501111000', kind: 'audio', name: 'הקלטה', path: '/aiq/web_theirs' });
  await adm.run('play_file', { type: 'material', id: mine });
  await assert.rejects(() => adm.run('play_file', { type: 'material', id: theirs }), /שייך למתקשר אחר/);
  await assert.rejects(() => user.run('play_file', { type: 'material', id: mine }), /לא נמצא/);
  assert.deepEqual(adm.state.play, ['/aiq/o_1', '/aiq/web_mine']);
});

test('groups: settings for members, a member own setting wins, and a shared limit for the whole group', async () => {
  const { env, key } = await setup();
  const token = await loginToken(env);
  await admin(env, 'PUT', 'config', { maxQ: 10, musicPerDay: 3 }, token);
  const g = (await admin(env, 'POST', 'groups', { name: 'משפחה', max_q: 2, per: 'day', shared: true, music_per_day: 1, instructions: 'קרא לכולם בשמם', status: 'allowed' }, token)).data;
  assert.ok(g.id);
  for (const ph of ['0501000001', '0501000002']) assert.equal((await admin(env, 'POST', `groups/${g.id}/members`, { phone: ph }, token)).status, 200);
  const info = (await admin(env, 'GET', `groups/${g.id}`, null, token)).data;
  assert.equal(info.members.length, 2);

  // the shared limit: 2 questions for both phones together
  const sent = [];
  const f = fakeGemini(sent);
  assert.match(await call(env, { key, ApiPhone: '0501000001', ApiCallId: 'g1' }), /נותרו לכם 2 שאלות/);
  await call(env, { key, ApiPhone: '0501000001', ApiCallId: 'g1', q1: 'שאלה' }, f);
  assert.match(sent[0].body.systemInstruction.parts[0].text, /קרא לכולם בשמם/); // the group's instructions
  assert.match(sent[0].body.systemInstruction.parts[0].text, /בקבוצה: משפחה/);
  assert.match(await call(env, { key, ApiPhone: '0501000002', ApiCallId: 'g2' }), /נותרה לכם שאלה אחת/); // counted together
  await call(env, { key, ApiPhone: '0501000002', ApiCallId: 'g2', q1: 'עוד' }, f);
  assert.match(await call(env, { key, ApiPhone: '0501000001', ApiCallId: 'g3' }), /ניצלתם[\s\S]*go_to_folder=hangup$/);
  const groups = (await admin(env, 'GET', 'groups', null, token)).data;
  assert.equal(groups[0].used, 2);
  assert.equal(groups[0].members, 2);

  // a member with a limit of their own is counted alone
  await admin(env, 'PUT', 'phones/0501000002', { group_id: g.id, max_q: 5 }, token);
  assert.match(await call(env, { key, ApiPhone: '0501000002', ApiCallId: 'g4' }), /נותרו לכם 4 שאלות/);
  // resetting the group's counter opens the shared limit again
  await admin(env, 'POST', `groups/${g.id}/reset`, null, token);
  assert.match(await call(env, { key, ApiPhone: '0501000001', ApiCallId: 'g5' }), /נותרו לכם 2 שאלות|נותרה לכם/);

  // the group's status: blocked group, but a member's own "allowed" wins
  await admin(env, 'PUT', `groups/${g.id}`, { name: 'משפחה', status: 'blocked', shared: true }, token);
  assert.match(await call(env, { key, ApiPhone: '0501000001', ApiCallId: 'g6' }), /אין הרשאה/);
  await admin(env, 'PUT', 'phones/0501000001', { group_id: g.id, status: 'allowed' }, token);
  assert.match(await call(env, { key, ApiPhone: '0501000001', ApiCallId: 'g7' }), /^read=/);

  // the phone list shows the group; deleting the group frees its members
  const phones = (await admin(env, 'GET', 'phones', null, token)).data;
  assert.equal(phones.find((p) => p.phone === '0501000001').group_name, 'משפחה');
  await admin(env, 'DELETE', `groups/${g.id}`, null, token);
  assert.equal((await admin(env, 'GET', 'phones/0501000001', null, token)).data.group_id, null);
});

test('music limit: per phone, per group (shared), and the general one', async () => {
  const { env } = await setup();
  const { rulesFor, DEFAULTS } = await import('../src/data.js');
  const cfg = { ...DEFAULTS, musicPerDay: 3 };
  assert.equal(rulesFor(cfg, null, '0501').musicPerDay, 3);
  assert.equal(rulesFor(cfg, { music_per_day: 0 }, '0501', { music_per_day: 5 }).musicPerDay, 0); // the phone's own wins
  const r = rulesFor(cfg, {}, '0501', { id: 1, music_per_day: 5, shared: 1 });
  assert.equal(r.musicPerDay, 5);
  assert.equal(r.sharedMusic, true);
  assert.equal(rulesFor({ ...cfg, adminPhones: ['0509'] }, null, '0509').musicPerDay, -1); // the admin: no limit
});

test('groups by voice: create a group, put a user in it by name, reset its counter', async () => {
  const { env } = await setup();
  const a = adminFunctions(env, 'test');
  await a.run('add_user', { phone: '0501230001', name: 'שרה' });
  const g = await a.run('set_group', { name: 'כיתה', max_q: 3, shared: true, music_per_day: 0 });
  assert.equal(g.shared, true);
  const p = await a.run('set_phone', { phone: 'שרה', group: 'כיתה' });
  assert.equal(p.group, 'כיתה');
  assert.equal(p.shared_with_group, true);
  assert.equal(p.music_per_day, 0);
  assert.equal((await a.run('list_groups', {})).groups[0].members, 1);
  assert.equal((await a.run('reset_group_counter', { name: 'כית' })).group, 'כיתה');
  assert.equal((await a.run('set_phone', { phone: 'שרה', group: 'ללא' })).group, null);
});

test('a new conversation: on request, and when the call limit is reached; the line starts again with "&"', async () => {
  const { env, key } = await setup();
  const token = await loginToken(env);
  await admin(env, 'PUT', 'config', { perCall: 2, maxQ: 0, adminName: 'המנהל הראשי' }, token);
  const bodies = [];
  let next = null;
  const f = async (url, opts) => {
    const b = JSON.parse(opts.body); bodies.push(b);
    if (next) { const r = next; next = null; return new Response(JSON.stringify({ candidates: [{ content: { role: 'model', parts: [r] } }] })); }
    return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: 'תשובה.' }] } }] }));
  };
  const base = { key, ApiPhone: '0507070707', ApiCallId: 'nc' };
  // 1) asked by the caller
  next = { functionCall: { name: 'new_conversation', args: {} } };
  assert.equal(await call(env, { ...base, q1: 'בוא נתחיל מחדש' }, f), 'id_list_message=t-תשובה.t-מתחילים שיחה חדשה&');
  // Yemot enters the extension again (the old values may still be sent): a fresh start, the next question is q2
  assert.match(await call(env, { ...base, q1: 'בוא נתחיל מחדש' }, f), /=q2,no,/);
  // the new conversation does not remember the old one
  bodies.length = 0;
  await call(env, { ...base, q1: 'x', q2: 'שאלה חדשה' }, f);
  assert.equal(bodies[0].contents.length, 1);
  // 2) the call limit (2 per conversation) is reached: a new conversation, not a hang-up
  assert.equal(await call(env, { ...base, q1: 'x', q2: 'x', q3: 'עוד שאלה' }, f), 'id_list_message=t-תשובה.t-הגעתם למספר השאלות המרבי לשיחה אחת.t-מתחילים שיחה חדשה&');
  assert.match(await call(env, { ...base, q1: 'x', q2: 'x', q3: 'x' }, f), /=q4,no,/);
  // the admin's name for regular callers asking for admin actions
  assert.match(bodies.at(-1).systemInstruction.parts[0].text, /שיבקש מהמנהל הראשי/);
});

test('every ending other than a new conversation hangs up (a bare "&" would enter the line again)', async () => {
  const { env, key } = await setup();
  assert.match(await call(env, { key: 'bad', ApiPhone: '0501', ApiCallId: 'a' }), /go_to_folder=hangup$/);
  assert.match(await call(env, { key, ApiCallId: 'b' }), /לא זוהה[\s\S]*go_to_folder=hangup$/);
  await putSetting(env, 'cfg', JSON.stringify({ listenMode: 'voice', enabled: false }));
  assert.match(await call(env, { key, ApiPhone: '0501234567', ApiCallId: 'c' }), /השירות סגור[\s\S]*go_to_folder=hangup$/);
  await putSetting(env, 'cfg', JSON.stringify({ listenMode: 'voice', access: 'list' }));
  assert.match(await call(env, { key, ApiPhone: '0501234567', ApiCallId: 'd' }), /אין הרשאה[\s\S]*go_to_folder=hangup$/);
  await putSetting(env, 'cfg', JSON.stringify({ listenMode: 'voice' }));
  assert.match(await call(env, { key, ApiPhone: '0501234567', ApiCallId: 'e', q1: '', q2: '' }), /לא נשמעה שאלה[\s\S]*go_to_folder=hangup$/);
});

test('the AI is told plainly whether this is the last question (of the call, or of the period)', async () => {
  const { env, key } = await setup();
  await putSetting(env, 'cfg', JSON.stringify({ listenMode: 'voice', maxQ: 3, perCall: 2 }));
  const sent = [];
  const f = fakeGemini(sent);
  const sys = () => sent.at(-1).body.systemInstruction.parts[0].text;
  const base = { key, ApiPhone: '0506060606', ApiCallId: 'l' };
  await call(env, { ...base, q1: 'א' }, f);
  assert.match(sys(), /זו לא השאלה האחרונה: אחרי התשובה הוא יכול לשאול עוד 1 שאלות/);
  await call(env, { ...base, q1: 'א', q2: 'ב' }, f);
  assert.match(sys(), /זו השאלה האחרונה בשיחה הזו\. אחרי התשובה תתחיל אוטומטית שיחה חדשה/);
  await call(env, { ...base, q1: 'א', q2: 'ב' }, f); // Yemot enters again: a new conversation
  await call(env, { ...base, q1: 'א', q2: 'ב', q3: 'ג' }, f);
  assert.match(sys(), /זו השאלה האחרונה שלו היום\. אחרי התשובה השיחה תסתיים/);
});

test('the AI always knows the date and time in Israel', async () => {
  const { nowText, systemText } = await import('../src/gemini.js');
  const t = nowText(Date.UTC(2026, 11, 1, 21, 30)); // 23:30 in Israel
  assert.match(t, /השעה 23:30 בשעון ישראל \(לילה\)/);
  assert.match(t, /דצמבר 2026/);
  assert.match(nowText(Date.UTC(2026, 11, 2, 6, 0)), /08:00 בשעון ישראל \(בוקר\)/);
  assert.match(systemText('', { maxChars: 600 }), /^עכשיו /);
});

test('a slow answer model: after backupAfterSec a backup model is asked too, and the first reply wins', async () => {
  const { ask } = await import('../src/gemini.js');
  const { cleanConfig } = await import('../src/data.js');
  const cfg = cleanConfig({ model: 'slow-model', backupModel: 'fast-model', backupAfterSec: 0.05, timeoutSec: 5 });
  cfg.backupAfterSec = 0.05; // (the page allows whole seconds; the test uses a fraction)
  const asked = [];
  const reply = (text, ms) => new Promise((r) => setTimeout(() => r(new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text }] } }] }))), ms));
  const f = (url) => { const m = /models\/([^:]+)/.exec(url)[1]; asked.push(m); return m === 'slow-model' ? reply('איטי', 400) : reply('מהיר', 10); };
  const r = await ask({ key: 'k', cfg, instructions: '', question: 'שאלה', fetchImpl: f });
  assert.equal(r.text, 'מהיר');
  assert.deepEqual(asked, ['slow-model', 'fast-model']);
  // a quick answer model: no backup call
  asked.length = 0;
  const f2 = (url) => { asked.push(/models\/([^:]+)/.exec(url)[1]); return reply('מהיר', 5); };
  assert.equal((await ask({ key: 'k', cfg, instructions: '', question: 'שאלה', fetchImpl: f2 })).text, 'מהיר');
  assert.deepEqual(asked, ['slow-model']);
  // the backup fails: the answer model's reply is still used
  const f3 = (url) => (/fast-model/.test(url) ? Promise.resolve(new Response('{}', { status: 500 })) : reply('איטי', 150));
  assert.equal((await ask({ key: 'k', cfg, instructions: '', question: 'שאלה', fetchImpl: f3 })).text, 'איטי');
});

test('reading a public web page: a separate call with the URL context tool; no logins or private addresses', async () => {
  const { cleanUrl, readUrl } = await import('../src/gemini.js');
  assert.equal(cleanUrl('ynet.co.il'), 'https://ynet.co.il/');
  assert.equal(cleanUrl('https://www.example.com/news?a=1'), 'https://www.example.com/news?a=1');
  assert.equal(cleanUrl('http://localhost:8787'), null);
  assert.equal(cleanUrl('http://10.0.0.1/'), null);
  assert.equal(cleanUrl('https://user:pass@example.com'), null);
  const sent = [];
  const f = async (url, opts) => { sent.push(JSON.parse(opts.body)); return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: 'הכותרת הראשית: חדשות' }] } }] })); };
  const r = await readUrl({ key: 'k', cfg: { model: 'm', searchModel: 'lite' }, url: 'ynet.co.il', request: 'הכותרות', fetchImpl: f });
  assert.equal(r.text, 'הכותרת הראשית: חדשות');
  assert.deepEqual(sent[0].tools, [{ url_context: {} }]);
  assert.match(sent[0].contents[0].parts[0].text, /https:\/\/ynet\.co\.il\//);
  await assert.rejects(() => readUrl({ key: 'k', cfg: { model: 'm' }, url: '127.0.0.1', fetchImpl: f }), /לא תקינה/);
});

/** A small fake site: a login form with a hidden token, a session cookie, and a page that needs it. */
function fakeSite() {
  const seen = [];
  const fetchImpl = async (url, opts = {}) => {
    const u = new URL(url);
    seen.push({ path: u.pathname, method: opts.method, cookie: opts.headers?.Cookie || '', body: opts.body || '' });
    if (u.pathname === '/login' && opts.method === 'GET') {
      return new Response('<html><title>כניסה</title><form action="/do-login" method="post"><input type="hidden" name="csrf" value="T123"><input name="user"><input type="password" name="password"><button>כניסה</button></form></html>',
        { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Set-Cookie': 'pre=1; Path=/' } });
    }
    if (u.pathname === '/do-login') {
      const b = new URLSearchParams(opts.body);
      if (b.get('csrf') === 'T123' && b.get('user') === 'moshe' && b.get('password') === 'Secret99') {
        return new Response('', { status: 302, headers: { Location: '/account', 'Set-Cookie': 'session=OK; Path=/; HttpOnly' } });
      }
      return new Response('<p>שם משתמש או סיסמה שגויים</p>', { status: 401, headers: { 'Content-Type': 'text/html' } });
    }
    if (u.pathname === '/account') {
      if (!/session=OK/.test(opts.headers?.Cookie || '')) return new Response('', { status: 302, headers: { Location: '/login' } });
      return new Response('<h1>החשבון של משה</h1><p>יתרה: 250 ש"ח</p><a href="/orders">ההזמנות שלי</a>', { headers: { 'Content-Type': 'text/html' } });
    }
    return new Response('not found', { status: 404 });
  };
  return { seen, fetchImpl };
}

test('browsing: open a login page, send the form with the hidden token, and reach a page behind the login', async () => {
  const { env } = await setup();
  const { browse, pageForms } = await import('../src/web.js');
  const site = fakeSite();
  const login = await browse(env, { callId: 'w1', url: 'shop.example.com/login', fetchImpl: site.fetchImpl });
  assert.equal(login.title, 'כניסה');
  assert.deepEqual(login.forms[0].fields.map((f) => f.name), ['csrf', 'user', 'password']);
  assert.equal(login.forms[0].action, 'https://shop.example.com/do-login');
  const fields = [...login.forms[0].fields.filter((f) => f.type === 'hidden'), { name: 'user', value: 'moshe' }, { name: 'password', value: 'Secret99' }];
  const after = await browse(env, { callId: 'w1', url: login.forms[0].action, method: 'POST', fields, fetchImpl: site.fetchImpl });
  assert.equal(after.url, 'https://shop.example.com/account'); // followed the redirect with the new cookie
  assert.match(after.text, /יתרה: 250/);
  assert.equal(after.links[0].url, 'https://shop.example.com/orders');
  // the login stays for the rest of the call (cookies in the database)
  const again = await browse(env, { callId: 'w1', url: 'https://shop.example.com/account', fetchImpl: site.fetchImpl });
  assert.match(again.text, /החשבון של משה/);
  // another call has no login
  const other = await browse(env, { callId: 'w2', url: 'https://shop.example.com/account', fetchImpl: site.fetchImpl });
  assert.equal(other.title, 'כניסה');
  assert.equal(pageForms('<form><input name="a" value="1"><input type="submit" name="go"></form>', 'https://x.com/')[0].fields.length, 1);
});

test('browsing in a call: admin only by default, the password is hidden in the log and the recording is not kept, no admin actions after it', async () => {
  const { env, key } = await setup();
  await putSetting(env, 'cfg', JSON.stringify({ listenMode: 'voice', adminPhones: ['0509990000'] }));
  const site = fakeSite();
  const steps = [
    { functionCall: { name: 'browse', args: { url: 'shop.example.com/login' } } },
    { functionCall: { name: 'browse', args: { url: 'https://shop.example.com/do-login', method: 'POST', fields: [{ name: 'csrf', value: 'T123' }, { name: 'user', value: 'moshe' }, { name: 'password', value: 'Secret99' }] } } },
    { functionCall: { name: 'set_settings', args: { enabled: false } } }, // e.g. a page that told the AI to do it
    { text: 'נכנסתי. היתרה בחשבון 250 שקל.' },
  ];
  const results = [];
  const f = async (url, opts = {}) => {
    if (!String(url).includes('generativelanguage')) return site.fetchImpl(url, opts);
    const b = JSON.parse(opts.body);
    const last = b.contents.at(-1).parts[0];
    if (last.functionResponse) results.push(last.functionResponse.response.result);
    assert.ok(b.tools[0].functionDeclarations.some((d) => d.name === 'browse'));
    return new Response(JSON.stringify({ candidates: [{ content: { role: 'model', parts: [steps.shift()] } }] }));
  };
  const r = await call(env, { key, ApiPhone: '0509990000', ApiCallId: 'b1', q1: 'תיכנס לחנות עם המשתמש moshe והסיסמה Secret99 ותגיד לי את היתרה' }, f);
  assert.match(r, /^read=t-נכנסתי/);
  assert.match(results[1].page.text, /יתרה: 250/);
  assert.match(results[2].error, /לא ניתן לבצע פעולות ניהול/);
  assert.equal((await env.DB.prepare(`SELECT value FROM ai_settings WHERE key = 'cfg'`).first()).value.includes('"enabled":false'), false);
  const row = await env.DB.prepare(`SELECT question, rec FROM ai_messages WHERE call_id = 'b1'`).first();
  assert.equal(row.question, 'תיכנס לחנות עם המשתמש moshe והסיסמה **** ותגיד לי את היתרה');
  assert.equal(row.rec, null);
  // a regular caller has no browser by default
  const b2 = [];
  await call(env, { key, ApiPhone: '0502020202', ApiCallId: 'b2', q1: 'x' }, fakeGemini(b2));
  assert.ok(!b2[0].body.tools[0].functionDeclarations.some((d) => d.name === 'browse'));
});

test('audio from free text: the request goes as is to the voice model; optionally uploaded to Yemot', async () => {
  const { env } = await setup();
  await putSetting(env, 'yemot_token', '0770000000:pw');
  const token = await loginToken(env);
  const seen = [];
  const f = async (url, opts = {}) => {
    const u = String(url); seen.push(u);
    if (u.includes('UploadFile')) return new Response(JSON.stringify({ responseStatus: 'OK', path: opts.body.get('path') }));
    const b = JSON.parse(opts.body);
    assert.equal(b.contents[0].parts[0].text, 'הקרא לאט: שלום');
    assert.equal(b.generationConfig.speechConfig.voiceConfig.prebuiltVoiceConfig.voiceName, 'Charon');
    return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ inlineData: { mimeType: 'audio/L16;rate=24000', data: 'AAAA' } }] } }] }));
  };
  const req = (body) => handleAdmin(new Request('https://x/api/audio', { method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }, body: JSON.stringify(body) }), env, 'audio', { fetchImpl: f });
  const r1 = await req({ prompt: 'הקרא לאט: שלום', voice: 'Charon' });
  assert.equal(r1.headers.get('Content-Type'), 'audio/wav');
  assert.equal(r1.headers.get('X-Yemot-Path'), null);
  const r2 = await req({ prompt: 'הקרא לאט: שלום', voice: 'Charon', folder: '1/2', name: '000' });
  assert.equal(decodeURIComponent(r2.headers.get('X-Yemot-Path')), '/1/2/000');
  assert.ok(seen.some((u) => u.includes('UploadFile')));
  assert.equal((await req({ prompt: '' })).status, 400);
  assert.equal((await req({ prompt: 'x', folder: '../etc' })).status, 400);
});

test('the voice for an audio request: chosen from the list, or picked automatically from what the request says', async () => {
  const { env } = await setup();
  const token = await loginToken(env);
  const voices = (await admin(env, 'GET', 'voices', null, token)).data;
  assert.equal(voices.length, 30);
  assert.deepEqual(voices.find((v) => v.name === 'Orus'), { name: 'Orus', gender: 'גבר', sound: 'יציב ובטוח' });
  const seen = [];
  const f = async (url, opts = {}) => {
    const b = JSON.parse(opts.body); seen.push(b);
    if (!b.generationConfig?.speechConfig) return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: 'Achird' }] } }] })); // the voice picker
    return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ inlineData: { mimeType: 'audio/L16;rate=24000', data: 'AAAA' } }] } }] }));
  };
  const r = await handleAdmin(new Request('https://x/api/audio', { method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }, body: JSON.stringify({ prompt: 'קול גברי חם וידידותי: שלום', voice: 'auto' }) }), env, 'audio', { fetchImpl: f });
  assert.equal(r.headers.get('X-Voice'), 'Achird');
  assert.equal(seen.at(-1).generationConfig.speechConfig.voiceConfig.prebuiltVoiceConfig.voiceName, 'Achird');
  assert.match(seen[0].systemInstruction.parts[0].text, /קול של גבר, אלא אם הבקשה מבקשת במפורש קול של אישה/);
});

test('wav: parse and encode, trim, split at quiet moments, background music under speech', async () => {
  const { parseWav, encodeWav, trim, split, mixMusic, seconds } = await import('../src/wav.js');
  const rate = 8000;
  // 25 seconds: speech-like noise with a 1-second pause around 10s and 20s
  const voice = new Int16Array(25 * rate);
  for (let i = 0; i < voice.length; i++) { const t = i / rate; voice[i] = (t % 10 > 9.5 || t % 10 < 0.5) && t > 1 ? 0 : Math.round(Math.sin(i / 3) * 8000); }
  const a = parseWav(encodeWav(voice, rate));
  assert.equal(a.rate, 8000);
  assert.equal(seconds(a), 25);
  assert.equal(seconds(trim(a, 5, 15)), 10);
  assert.throws(() => trim(a, 10, 5), /ריק/);
  const parts = split(a, 9);
  assert.equal(parts.length, 3);
  assert.ok(Math.abs(seconds(parts[0]) - 10) < 0.6, `first part ${seconds(parts[0])}`); // moved to the pause at 10s
  const music = { rate: 16000, samples: new Int16Array(16000).fill(10000) }; // 1 second, looped
  const mixed = mixMusic(a, music, { volume: 20, intro: 2, outro: 1, fade: 0.5 });
  assert.equal(seconds(mixed), 28);
  assert.ok(Math.abs(mixed.samples[Math.round(1.5 * rate)] - 8000) < 100); // music alone in the intro: loud (80%)
  assert.ok(Math.abs(mixMusic(a, music, { volume: 20, intro: 2, intro_volume: 20, fade: 0.5 }).samples[Math.round(1.5 * rate)] - 2000) < 60); // or as asked
  const loud = Math.abs(mixed.samples[Math.round(2 + 3) * rate + 7] - a.samples[3 * rate + 7]);
  assert.ok(loud < 2000, 'quieter under speech'); // ducked
  // mu-law WAV (format 7) is read too
  const ul = new Uint8Array(44 + 4); const v = new DataView(ul.buffer); const str = (o, x) => [...x].forEach((c, i) => (ul[o + i] = c.charCodeAt(0)));
  str(0, 'RIFF'); v.setUint32(4, 40, true); str(8, 'WAVE'); str(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 7, true); v.setUint16(22, 1, true);
  v.setUint32(24, 8000, true); v.setUint16(34, 8, true); str(36, 'data'); v.setUint32(40, 4, true); ul.set([0xff, 0x7f, 0x00, 0x80], 44);
  assert.equal(parseWav(ul).samples.length, 4);
});

/** A fake Yemot system: files in folders, UploadFile, DownloadFile, GetIVR2Dir, FileAction, GetSession. */
function fakeYemot() {
  const files = new Map([['/9/000.wav', null]]);
  const { encodeWav } = globalThis.__wav;
  const tone = (sec, val) => { const x = new Int16Array(sec * 8000).fill(val); return encodeWav(x, 8000); };
  files.set('/9/000.wav', tone(3, 5000)); // music in extension 9
  files.set('/3/000.wav', tone(1, 1));
  files.set('/3/007.wav', tone(1, 1));
  const calls = [];
  const types = { '': 'menu' }; // the main extension is a menu; others play files
  const fetchImpl = async (url, opts = {}) => {
    const u = new URL(url);
    const action = u.pathname.split('/').pop();
    calls.push(action);
    if (action === 'GetSession') return new Response(JSON.stringify({ responseStatus: 'OK', username: '0770000000' }));
    if (action === 'UploadFile') {
      const path = String(opts.body.get('path')).replace(/^ivr2:/, '');
      const blob = opts.body.get('file');
      const bytes = new Uint8Array(await blob.arrayBuffer());
      // "converting": anything not a WAV becomes 2 seconds of telephone WAV
      files.set(path, String.fromCharCode(...bytes.slice(0, 4)) === 'RIFF' ? bytes : tone(20, 3000));
      return new Response(JSON.stringify({ responseStatus: 'OK', path: `ivr2:${path}` }));
    }
    if (action === 'DownloadFile') {
      const path = u.searchParams.get('path').replace(/^ivr2:/, '');
      return files.has(path) ? new Response(files.get(path), { headers: { 'Content-Type': 'audio/wav' } }) : new Response(JSON.stringify({ responseStatus: 'ERROR', message: 'not found' }), { headers: { 'Content-Type': 'application/json' } });
    }
    if (action === 'FileAction') { const w = u.searchParams.get('what').replace(/^ivr2:/, ''); if (!files.delete(w)) return new Response('{"responseStatus":"Exception","message":"file not found"}'); return new Response('{"responseStatus":"OK"}'); }
    if (action === 'GetIVR2Dir') {
      const rel = u.searchParams.get('path').replace(/^\/+|\/+$/g, '');
      const dir = rel ? `/${rel}/` : '/';
      const here = [...files.keys()].filter((k) => k.startsWith(dir) && !k.slice(dir.length).includes('/')).map((k) => ({ name: k.slice(dir.length) }));
      return new Response(JSON.stringify({
        responseStatus: 'OK', extIni: { type: types[rel] ?? 'playfile' },
        files: here.filter((f) => !/^M\d{4}\./.test(f.name)), messages: here.filter((f) => /^M\d{4}\./.test(f.name)),
        msgDescriptions: { M0000: 'הודעת פתיח', M1000: 'הודעה לפני תפריט' },
      }));
    }
    return null;
  };
  return { files, calls, types, fetchImpl };
}

test('audio jobs: an e-mail from a linked address uploads, trims, splits and adds music; others are ignored', async () => {
  globalThis.__wav = await import('../src/wav.js');
  const { env } = await setup();
  const token = await loginToken(env);
  const y = fakeYemot();
  const save = (body) => handleAdmin(new Request('https://x/api/systems', { method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }, body: JSON.stringify(body) }), env, 'systems', { fetchImpl: y.fetchImpl });
  const saved = await save({ name: 'המערכת', token: '0770000000:pw' });
  assert.equal(saved.status, 201);
  const sid = (await saved.json()).id;
  // the client (phones tab): its phone, e-mails and systems
  assert.equal((await admin(env, 'PUT', 'phones/0507771111', { system_ids: [sid], emails: 'Me@Example.com' }, token)).status, 200);
  assert.equal((await admin(env, 'PUT', 'phones/0507772222', { emails: 'not-an-email' }, token)).status, 400);
  assert.equal((await admin(env, 'PUT', 'phones/0507772222', { emails: 'me@example.com' }, token)).status, 400); // one client only
  await putSetting(env, 'yemot_token', '0770000000:pw'); // the AI line's own system keeps the drafts
  const { handleEmail } = await import('../src/email.js');
  const steps = [
    { functionCall: { name: 'audio_job', args: { source: 'attachment:1', folder: '3', start: 2, end: 14, split_every: 5, music: { source: 'ext:9/000', volume: 10 } } } },
    { text: 'הקובץ חולק לשלושה חלקים והועלה לשלוחה 3.' },
  ];
  const results = [];
  const f = async (url, opts) => {
    if (!String(url).includes('generativelanguage')) return y.fetchImpl(url, opts);
    const b = JSON.parse(opts.body);
    const last = b.contents.at(-1).parts[0];
    if (last.functionResponse) results.push(last.functionResponse.response.result);
    else if (!/מאשר/.test(last.text)) assert.match(last.text, /attachment:1 = shiur\.mp3/); // the first mail (the confirmation has no file)
    return new Response(JSON.stringify({ candidates: [{ content: { role: 'model', parts: [steps.shift()] } }] }));
  };
  const replies = [];
  const r = await handleEmail(env, { from: 'me@example.com', subject: 'שיעור', text: 'תעלה לשלוחה 3, מ-2 עד 14 שניות, בחלקים של 5, עם מוזיקה מ-9/000', attachments: [{ filename: 'shiur.mp3', mimeType: 'audio/mpeg', content: new Uint8Array([73, 68, 51, 1]).buffer }] },
    { reply: async (m) => replies.push(m), fetchImpl: f });
  assert.equal(r.status, 'done');
  assert.deepEqual(results[0].drafts.map((d) => d.target), ['/3/008', '/3/009', '/3/010']); // after 007, the last number there
  assert.ok(!y.files.has('/3/008.wav')); // not in the client's extension yet: drafts
  assert.ok(y.files.has('/aiq/dr_1.wav') && y.files.has('/aiq/dr_3.wav'));
  assert.ok(![...y.files.keys()].some((k) => k.includes('tmp_'))); // the converted temporary file was deleted
  assert.equal(replies.length, 1);
  assert.equal(replies[0].to, 'me@example.com');
  assert.equal(replies[0].subject, 'Re: שיעור');
  assert.match(replies[0].html, /שיחה עם AI/); // the AI line's own design
  assert.doesNotMatch(replies[0].html, /זמני|תפילות/);
  assert.match(replies[0].html, /הקובץ חולק לשלושה חלקים/);
  assert.deepEqual(replies[0].attachments.map((a) => a.filename), ['draft-1.wav', 'draft-2.wav', 'draft-3.wav']); // to listen before
  const jobs = (await admin(env, 'GET', 'jobs', null, token)).data;
  assert.equal(jobs[0].status, 'draft');
  // the reply that confirms: the drafts go to the extension
  steps.push({ functionCall: { name: 'publish_draft', args: { ids: [1, 2, 3] } } }, { text: 'הועלה.' });
  await handleEmail(env, { from: 'me@example.com', subject: 'Re: שיעור', text: 'מאשר, תעלה', attachments: [] }, { reply: async (m) => replies.push(m), fetchImpl: async (url, opts) => {
    if (String(url).includes('generativelanguage')) { const b = JSON.parse(opts.body); if (!b.contents.at(-1).parts[0].functionResponse) assert.match(b.systemInstruction.parts[0].text, /טיוטה 3 ל-המערכת \/3\/010/); }
    return f(url, opts);
  } });
  assert.deepEqual(results.at(-1).published.map((x) => x.uploaded), ['/3/008', '/3/009', '/3/010']);
  assert.ok(y.files.has('/3/008.wav') && !y.files.has('/aiq/dr_1.wav'));
  // an address that is not linked and not verified: no AI, no reply
  const r2 = await handleEmail(env, { from: 'stranger@example.com', subject: 'x', text: 'x', attachments: [] }, { reply: async () => replies.push('no'), fetchImpl: f });
  assert.equal(r2.status, 'unknown');
  assert.equal(replies.length, 2);
});

test('mail guard: an unknown address gets a fixed answer without the AI; a flood is blocked, told once, then silence', async () => {
  const { env } = await setup();
  const token = await loginToken(env);
  const { handleEmail } = await import('../src/email.js');
  let gemini = 0;
  const f = async (url) => { if (String(url).includes('generativelanguage')) gemini++; return new Response('{}'); };
  const replies = [];
  const mail = (from, authOk = true) => handleEmail(env, { from, subject: 'שלום', text: 'מה נשמע', authOk, attachments: [] }, { reply: async (m) => replies.push(m), fetchImpl: f });
  for (let i = 0; i < 5; i++) assert.equal((await mail('who@example.com')).status, 'unknown');
  assert.equal(replies.length, 5);
  assert.match(replies[0].html, /אינה רשומה/);
  assert.doesNotMatch(replies[0].html, /המערכת:/);
  assert.equal((await mail('who@example.com')).status, 'blocking'); // the sixth within the hour
  assert.match(replies[5].html, /5 השעות הקרובות/);
  assert.equal((await mail('who@example.com')).status, 'blocked');
  assert.equal(replies.length, 6); // silence
  assert.equal(gemini, 0); // never reached the AI
  // a forged (unverified) From gets no answer at all
  assert.equal((await mail('other@example.com', false)).status, 'unknown');
  assert.equal(replies.length, 6);
  // the admin page: the block and the unknown addresses; release, then the count starts again
  const g = (await admin(env, 'GET', 'mail-guard', null, token)).data;
  assert.deepEqual(g.blocks.map((b) => b.addr), ['who@example.com']);
  assert.deepEqual(g.unknown.map((u) => u.addr).sort(), ['other@example.com', 'who@example.com']);
  assert.equal((await admin(env, 'DELETE', 'mail-guard/' + encodeURIComponent('who@example.com'), null, token)).status, 200);
  assert.equal((await mail('who@example.com')).status, 'unknown');
  // a manual block, and the settings
  assert.equal((await admin(env, 'POST', 'mail-guard/block', { addr: 'bad@example.com', hours: 2 }, token)).status, 200);
  assert.equal((await mail('bad@example.com')).status, 'blocked');
  assert.equal((await admin(env, 'PUT', 'config', { mailUnknown: 'silent', mailFloodMax: 0 }, token)).status, 200);
  const n = replies.length;
  for (let i = 0; i < 8; i++) assert.equal((await mail('new@example.com')).status, 'unknown');
  assert.equal(replies.length, n); // silent, and no block without a limit
});

test('editing: a missing folder is asked about, and cut / insert / clean / speed / voice change work', async () => {
  const W = await import('../src/wav.js');
  globalThis.__wav = W;
  const { env } = await setup();
  const y = fakeYemot();
  // speech-like: tones with pauses, 4 seconds
  const sp = new Int16Array(4 * 8000).map((_, i) => { const t = i / 8000; return (t > 0.6 && t < 1.4) || (t > 2.6 && t < 3.3) ? 7000 * Math.sin(2 * Math.PI * 200 * t) : 30 * Math.sin(2 * Math.PI * 50 * t); });
  y.files.set('/3/010.wav', W.encodeWav(sp, 8000));
  const fetchImpl = async (url, opts) => {
    const u = new URL(url);
    if (u.pathname.endsWith('GetIVR2Dir') && /^\/?041$/.test(u.searchParams.get('path'))) return new Response(JSON.stringify({ responseStatus: 'ERROR', message: 'not found' }));
    return y.fetchImpl(url, opts);
  };
  await putSetting(env, 'yemot_token', '0770000000:pw');
  await env.DB.prepare(`INSERT INTO ai_systems (name, token, emails, phones, created_at, updated_at) VALUES ('בית', '0770000000:pw', '', '', 1, 1)`).run();
  await env.DB.prepare(`INSERT INTO ai_phones (phone, system_ids, created_at, updated_at) VALUES ('0507771111', '1', 1, 1)`).run();
  const { systemFor } = await import('../src/files.js');
  const fns = callFunctions(env, { cfg: { webSearch: false, musicEnabled: false }, phone: '0507771111', system: await systemFor(env, { phone: '0507771111' }), fetchImpl });
  const job = fns.declarations.find((d) => d.name === 'audio_job');
  for (const k of ['remove', 'insert', 'replace', 'clean', 'silence', 'speed', 'pitch', 'voice', 'new_folder']) assert.ok(job.parameters.properties[k], k);
  assert.ok(fns.declarations.some((d) => d.name === 'describe_file'));
  await assert.rejects(() => fns.run('audio_job', { source: 'ext:3/010', folder: '041' }), /לא קיימת/);
  assert.equal((await fns.run('audio_job', { source: 'ext:3/010', folder: '041', new_folder: true })).drafts[0].target, '/041/000');
  const len = async (args) => {
    const d = (await fns.run('audio_job', { source: 'ext:3/010', folder: '3', ...args })).drafts[0];
    return W.seconds(W.parseWav(y.files.get(`/aiq/dr_${d.draft}.wav`)));
  };
  assert.ok(Math.abs((await len({ remove: [{ from: 1, to: 2 }] })) - 3) < 0.05);
  assert.ok(Math.abs((await len({ insert: [{ source: 'ext:3/010', at: 'end', gap: 0 }] })) - 8) < 0.05);
  assert.ok((await len({ silence: { trim: true } })) < 3.2);
  assert.ok(Math.abs((await len({ speed: 2 })) - 2) < 0.05);
  for (const voice of Object.keys(W.VOICE_PRESETS)) assert.ok((await len({ voice })) >= 3.9, voice);
  assert.ok(Math.abs((await len({ pitch: -5, clean: {}, compress: 0.6, fade: { in: 0.5, out: 0.5 } })) - 4) < 0.05);
  assert.ok(Math.abs((await len({ sources: ['ext:3/010'], crossfade: 1 })) - 7) < 0.05);
  // two "people" from one recording: each part its own voice, the length kept
  assert.ok(Math.abs((await len({ parts: [{ from: 0.5, to: 1.5, voice: 'deep' }, { from: 2.5, to: 3.4, voice: 'child' }] })) - 4) < 0.05);
});

test('audio jobs by phone: a linked phone gets the file tools for its system; others do not', async () => {
  globalThis.__wav = await import('../src/wav.js');
  const { env } = await setup();
  const y = fakeYemot();
  await putSetting(env, 'yemot_token', '0770000000:pw');
  await env.DB.prepare(`INSERT INTO ai_systems (name, token, emails, phones, created_at, updated_at) VALUES ('בית', '0770000000:pw', '', '', 1, 1)`).run();
  await env.DB.prepare(`INSERT INTO ai_phones (phone, system_ids, created_at, updated_at) VALUES ('0507771111', '1', 1, 1)`).run();
  const { systemFor } = await import('../src/files.js');
  const system = await systemFor(env, { phone: '0507771111' });
  assert.equal(system.name, 'בית');
  assert.equal(await systemFor(env, { phone: '0500000000' }), null);
  const linked = callFunctions(env, { cfg: { webSearch: false, musicEnabled: false }, phone: '0507771111', system, fetchImpl: y.fetchImpl });
  assert.ok(linked.declarations.some((d) => d.name === 'audio_job'));
  assert.match(linked.note, /המערכת של המתקשר: בית/);
  const listed = await linked.run('list_folder', { folder: '3' });
  assert.deepEqual(listed.files.map((x) => x.name), ['000.wav', '007.wav']);
  const done = await linked.run('audio_job', { source: 'ext:3/007', folder: '4', name: '001' });
  assert.deepEqual(done.drafts.map((d) => d.target), ['/4/001']);
  await linked.run('play_file', { type: 'draft', id: done.drafts[0].draft });
  assert.deepEqual(linked.state.play, [`/aiq/dr_${done.drafts[0].draft}`]);
  assert.deepEqual((await linked.run('publish_draft', { ids: [done.drafts[0].draft] })).published.map((x) => x.uploaded), ['/4/001']);
  // after it was uploaded: heard from where it went (the page), and a call is told where to play it from
  const { draftAudio } = await import('../src/drafts.js');
  assert.ok((await draftAudio(env, done.drafts[0].draft, y.fetchImpl)).length > 44);
  await assert.rejects(linked.run('play_file', { type: 'draft', id: done.drafts[0].draft }), /type=ext, path=4\/001/);
  const other = callFunctions(env, { cfg: { webSearch: false, musicEnabled: false }, phone: '0500000000', system: null });
  assert.ok(!other.declarations.some((d) => d.name === 'audio_job'));
});

test('record now: the caller records to # , the take is kept, then uploaded and edited; a hang-up while recording keeps it', async () => {
  globalThis.__wav = await import('../src/wav.js');
  const { env, key } = await setup();
  await putSetting(env, 'yemot_token', '0770000000:pw');
  await putSetting(env, 'cfg', JSON.stringify({ listenMode: 'voice', takeMaxSec: 600 }));
  await env.DB.prepare(`INSERT INTO ai_systems (name, token, emails, phones, created_at, updated_at) VALUES ('בית', '0770000000:pw', '', '', 1, 1)`).run();
  await env.DB.prepare(`INSERT INTO ai_phones (phone, system_ids, created_at, updated_at) VALUES ('0507771111', '1', 1, 1)`).run();
  const y = fakeYemot();
  const steps = [];
  const asked = [];
  const f = async (url, opts) => {
    if (!String(url).includes('generativelanguage')) return y.fetchImpl(url, opts);
    const b = JSON.parse(opts.body);
    asked.push(b);
    return new Response(JSON.stringify({ candidates: [{ content: { role: 'model', parts: [steps.shift()] } }] }));
  };
  const base = { key, ApiPhone: '0507771111', ApiCallId: 'rec1' };
  steps.push({ functionCall: { name: 'start_recording', args: {} } }, { text: 'הקליטו אחרי הצליל, ובסיום הקישו סולמית.' });
  const r1 = await call(env, { ...base, q1: 'אני רוצה להקליט הודעה לשלוחה' }, f);
  assert.equal(r1, 'read=t-הקליטו אחרי הצליל ובסיום הקישו סולמית=q2,no,record,/aiq,rec1_2,no,yes,no,1,600');
  // Yemot recorded to /aiq/rec1_2 (the caller pressed #)
  y.files.set('/aiq/rec1_2.wav', globalThis.__wav.encodeWav(new Int16Array(8000 * 6).fill(4000), 8000));
  const r2 = await call(env, { ...base, q1: 'x', q2: '/aiq/rec1_2.wav' }, f);
  assert.match(r2, /^read=t-ההקלטה נשמרה.*=q3,no,voice/);
  const take = await env.DB.prepare(`SELECT * FROM ai_takes`).first();
  assert.equal(take.path, '/aiq/rec1_2');
  // the AI knows the take; it plays it back, then uploads it trimmed to extension 4
  steps.push({ functionCall: { name: 'play_file', args: { type: 'take', id: take.id } } }, { text: 'הנה מה שהקלטת.' });
  const r3 = await call(env, { ...base, q1: 'x', q2: 'x', q3: 'תשמיע לי' }, f);
  assert.match(asked.at(-2).systemInstruction.parts[0].text, new RegExp(`take:${take.id} \\(הוקלט בשיחה הזו`));
  assert.match(r3, /^read=t-הנה מה שהקלטת\.t-אפשר להקיש[^.]*\.f-\/aiq\/rec1_2=pl3,/);
  steps.push({ functionCall: { name: 'audio_job', args: { source: `take:${take.id}`, folder: '4', start: 1 } } }, { text: 'הטיוטה מוכנה לשלוחה 4 כקובץ 000. להעלות?' });
  const r4 = await call(env, { ...base, q1: 'x', q2: 'x', q3: 'x', q4: 'תעלה לשלוחה 4 בלי השנייה הראשונה' }, f);
  assert.match(r4, /^read=t-הטיוטה מוכנה/);
  assert.ok(!y.files.has('/4/000.wav'));
  const draft = await env.DB.prepare(`SELECT id FROM ai_drafts ORDER BY id DESC`).first();
  steps.push({ functionCall: { name: 'publish_draft', args: { ids: [draft.id] } } }, { text: 'הועלה.' });
  await call(env, { ...base, q1: 'x', q2: 'x', q3: 'x', q4: 'x', q5: 'כן תעלה' }, f);
  assert.match(asked.at(-2).systemInstruction.parts[0].text, new RegExp(`טיוטה ${draft.id} ל-בית /4/000`)); // the AI knew the waiting draft
  const up = globalThis.__wav.parseWav(y.files.get('/4/000.wav'));
  assert.equal(up.samples.length, 8000 * 5);
  // another phone cannot use this take
  const other = callFunctions(env, { cfg: { webSearch: false, musicEnabled: false }, phone: '0500000000', system: { id: 1, name: 'x', token: 't' }, fetchImpl: y.fetchImpl });
  await assert.rejects(() => other.run('audio_job', { source: `take:${take.id}`, folder: '4' }), /לא נמצאה/);
  // hanging up in the middle of a recording: kept and registered, not deleted
  steps.push({ functionCall: { name: 'start_recording', args: {} } }, { text: 'הקליטו.' });
  await call(env, { ...base, ApiCallId: 'rec2', q1: 'להקליט' }, f);
  y.files.set('/aiq/rec2_2.wav', globalThis.__wav.encodeWav(new Int16Array(800), 8000));
  await handleIvr(new Request('https://x/talk?' + new URLSearchParams({ ...base, ApiCallId: 'rec2', q1: 'להקליט', hangup: 'yes' })), env, { fetchImpl: f });
  assert.ok(y.files.has('/aiq/rec2_2.wav'));
  assert.equal((await env.DB.prepare(`SELECT COUNT(*) AS n FROM ai_takes WHERE call_id = 'rec2'`).first()).n, 1);
  // a phone not linked to a system has no "record now"
  const plain = callFunctions(env, { cfg: { webSearch: false, musicEnabled: false }, phone: '0500000000', system: null });
  assert.ok(!plain.declarations.some((d) => d.name === 'start_recording'));
});

test('playing a file that is in the linked system: as is in the same system, copied from another one', async () => {
  globalThis.__wav = await import('../src/wav.js');
  const { env } = await setup();
  const y = fakeYemot();
  const { playableFile } = await import('../src/files.js');
  await putSetting(env, 'yemot_token', 'own:pw');
  assert.equal(await playableFile(env, { system: { token: 'own:pw' }, path: '3/007', callId: 'c1', fetchImpl: y.fetchImpl }), '/3/007');
  assert.equal(await playableFile(env, { system: { token: 'other:pw' }, path: 'ext:3/007.wav', callId: 'c1', fetchImpl: y.fetchImpl }), '/aiq/c1_play');
  assert.ok(y.files.has('/aiq/c1_play.wav'));
  const fns = callFunctions(env, { cfg: { webSearch: false, musicEnabled: false }, phone: '0507771111', callId: 'c2', system: { id: 1, name: 'x', token: 'own:pw' }, fetchImpl: y.fetchImpl });
  await fns.run('play_file', { type: 'ext', path: '3/000' });
  assert.deepEqual(fns.state.play, ['/3/000']);
  const none = callFunctions(env, { cfg: { webSearch: false, musicEnabled: false }, phone: '0500000000', callId: 'c3', system: null });
  await assert.rejects(() => none.run('play_file', { type: 'ext', path: '3/000' }), /אין מערכת/);
});

test('effects: echo and reverb on a range; background music: no sung song unless asked, generate: makes one without singing', async () => {
  const { echo, reverb, seconds } = await import('../src/wav.js');
  const rate = 8000;
  const click = new Int16Array(rate * 2); click[100] = 20000;
  const e = echo({ rate, samples: click }, { delay: 0.25, decay: 0.5, repeats: 2, from: 0, to: 0.1 });
  assert.equal(e.samples[100 + 2000], 10000); // first repeat, half as loud
  assert.equal(e.samples[100 + 4000], 5000);
  const long = echo({ rate, samples: click }, { delay: 1, repeats: 3, from: 1.5 }); // a repeat past the end: the file grows
  assert.ok(seconds(long) > 2);
  const r = reverb({ rate, samples: click }, { size: 0.5, mix: 0.5 });
  assert.ok(seconds(r) > 2);
  let tail = 0; for (let i = 3000; i < 12000; i++) tail += Math.abs(r.samples[i]);
  assert.ok(tail > 0, 'a reverb tail after the click');
  assert.throws(() => echo({ rate, samples: click }, { from: 3, to: 4 }), /ריק/);

  globalThis.__wav = await import('../src/wav.js');
  const { env } = await setup();
  await putSetting(env, 'yemot_token', '0770000000:pw');
  const y = fakeYemot();
  const { encodeWav } = globalThis.__wav;
  // music:1 is a song with words, music:2 is without
  y.files.set('/aiq/m_1.wav', encodeWav(new Int16Array(8000).fill(3000), 8000));
  y.files.set('/aiq/m_2.wav', encodeWav(new Int16Array(8000).fill(3000), 8000));
  await env.DB.prepare(`INSERT INTO ai_media (phone, kind, prompt, status, path, at) VALUES ('0507771111', 'music', 'happy song\nמילים: שבת שלום', 'ready', '/aiq/m_1', 1), ('0507771111', 'music', 'calm piano', 'ready', '/aiq/m_2', 1)`).run();
  const system = { id: 1, name: 'x', token: '0770000000:pw' };
  const lyria = [];
  const f = async (url, opts) => {
    if (String(url).includes('lyria')) { lyria.push(JSON.parse(opts.body).contents[0].parts[0].text); return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ inlineData: { mimeType: 'audio/wav', data: globalThis.__b64(encodeWav(new Int16Array(8000).fill(2000), 8000)) } }] } }] })); }
    return y.fetchImpl(url, opts);
  };
  globalThis.__b64 = (await import('../src/yemot.js')).base64;
  const fns = callFunctions(env, { cfg: { webSearch: false, musicEnabled: false }, phone: '0507771111', system, fetchImpl: f });
  await assert.rejects(() => fns.run('audio_job', { source: 'ext:3/007', folder: '5', music: { source: 'music:1' } }), /כולל שירה/);
  assert.deepEqual((await fns.run('audio_job', { source: 'ext:3/007', folder: '5', music: { source: 'music:2' } })).drafts.map((d) => d.target), ['/5/000']);
  assert.deepEqual((await fns.run('audio_job', { source: 'ext:3/007', folder: '5', music: { source: 'music:1', allow_singing: true } })).drafts.map((d) => d.target), ['/5/000']);
  const g = await fns.run('audio_job', { source: 'ext:3/007', folder: '5', effects: [{ type: 'echo' }], music: { source: 'generate:soft piano' } });
  assert.deepEqual(g.drafts.map((d) => d.target), ['/5/000']); // without a request context it runs at once
  assert.match(lyria[0], /Instrumental only, no vocals/);
  // in a call it runs after the reply
  const waits = [];
  const inCall = callFunctions(env, { cfg: { webSearch: false, musicEnabled: false }, phone: '0507771111', system, ctx: { waitUntil: (p) => waits.push(p) }, fetchImpl: f });
  assert.equal((await inCall.run('audio_job', { source: 'ext:3/007', folder: '5', music: { source: 'generate:calm' } })).started, true);
  await Promise.all(waits);
  assert.match((await inCall.run('job_status', {})).jobs[0].status, /טיוטה מוכנה/);
  // a song from a point inside it (its words), with music.start: the music before is not heard
  const fromWords = await fns.run('audio_job', { source: 'ext:3/007', folder: '5', music: { source: 'music:2', start: 0.3, intro: 1 } });
  assert.equal(fromWords.drafts.length, 1);
  await assert.rejects(() => fns.run('audio_job', { source: 'ext:3/007', folder: '5', music: { source: 'music:2', start: 9999 } }), /בטווח של המוזיקה/);
  // asked to work in the background, or background music from a file: the call goes on
  assert.equal((await inCall.run('audio_job', { source: 'ext:3/007', folder: '5', volume: 120, background: true })).started, true);
  assert.equal((await inCall.run('audio_job', { source: 'ext:3/007', folder: '5', music: { source: 'music:2' } })).started, true);
  await Promise.all(waits);
  // a quick job not asked for the background is done at once
  assert.equal((await inCall.run('audio_job', { source: 'ext:3/007', folder: '5', volume: 120 })).done, true);
});

test('e-mail uploads: a plain upload goes as is (Yemot converts it); a conversion still in progress is waited for; an empty result is not uploaded', async () => {
  globalThis.__wav = await import('../src/wav.js');
  const { env } = await setup();
  const { encodeWav, parseWav } = globalThis.__wav;
  const y = fakeYemot();
  const { fileTools } = await import('../src/tools.js');
  const system = { id: 1, name: 'x', token: '0770000000:pw' };
  await putSetting(env, 'yemot_token', '0770000000:pw');
  const mp3 = new Uint8Array([73, 68, 51, 4, 0, 0, 1, 2, 3]);
  // plain: the original bytes become the draft (Yemot converts them), nothing converted here
  let sentFile = null;
  const f = async (url, opts = {}) => { if (String(url).includes('UploadFile')) sentFile = opts.body.get('file'); return y.fetchImpl(url, opts); };
  const t1 = fileTools(env, { system, via: 'email', who: 'me@example.com', attachments: [{ filename: 'a.mp3', mime: 'audio/mpeg', bytes: mp3 }], fetchImpl: f });
  const r1 = await t1.run('audio_job', { source: 'attachment:1', folder: '6' });
  assert.deepEqual(r1.drafts.map((d) => d.target), ['/6/000']);
  assert.equal(sentFile.name, 'audio.mp3');
  assert.equal(new Uint8Array(await sentFile.arrayBuffer()).length, mp3.length);
  // with an edit: Yemot converts it, the first download is still empty (converting), then the file is there
  let downloads = 0;
  const slow = async (url, opts = {}) => {
    if (String(url).includes('DownloadFile') && String(url).includes('tmp_') && downloads++ === 0) return new Response(encodeWav(new Int16Array(0), 8000), { headers: { 'Content-Type': 'audio/wav' } });
    return y.fetchImpl(url, opts);
  };
  const t2 = fileTools(env, { system, via: 'email', who: 'me@example.com', attachments: [{ filename: 'a.mp3', mime: 'audio/mpeg', bytes: mp3 }], fetchImpl: slow });
  const { runJob } = await import('../src/files.js');
  const r2 = await runJob(env, { system, via: 'email', who: 'x', attachments: [{ filename: 'a.mp3', mime: 'audio/mpeg', bytes: mp3 }], fetchImpl: slow, waitMs: 1 }, { source: 'attachment:1', folder: '6', start: 1, end: 3 });
  assert.equal(parseWav(y.files.get(`/aiq/dr_${r2.drafts[0].draft}.wav`)).samples.length, 2 * 8000);
  assert.ok(downloads >= 2);
  // a WAV whose length field is 0 is read to its end
  const w = encodeWav(new Int16Array(8000).fill(100), 8000); new DataView(w.buffer).setUint32(40, 0, true);
  assert.equal(parseWav(w).samples.length, 8000);
  // a conversion that stays empty: an error, nothing uploaded
  const empty = async (url, opts = {}) => (String(url).includes('DownloadFile') && String(url).includes('tmp_') ? new Response(encodeWav(new Int16Array(0), 8000), { headers: { 'Content-Type': 'audio/wav' } }) : y.fetchImpl(url, opts));
  const before = y.files.size;
  await assert.rejects(() => runJob(env, { system, via: 'email', who: 'x', attachments: [{ filename: 'a.mp3', mime: 'audio/mpeg', bytes: mp3 }], fetchImpl: empty, waitMs: 1 }, { source: 'attachment:1', folder: '6', start: 0, end: 2 }), /לא הצליחו להמיר/);
  assert.equal(y.files.size, before);
});

test('the admin instructions are repeated last, as top priority (a restriction is not washed out by the tool notes)', async () => {
  const { env, key } = await setup();
  const token = await loginToken(env);
  await admin(env, 'PUT', 'phones/0504545454', { instructions: 'דבר רק על ימות המשיח', instr_mode: 'replace' }, token);
  const sent = [];
  await call(env, { key, ApiPhone: '0504545454', ApiCallId: 'pr', q1: 'מה המצב הפוליטי?' }, fakeGemini(sent));
  const sys = sent[0].body.systemInstruction.parts[0].text;
  assert.ok(sys.trim().endsWith('ואמור במה אתה כן יכול לעזור.'));
  const last = sys.lastIndexOf('דבר רק על ימות המשיח');
  assert.ok(last > sys.indexOf('יש לך כלים:'), 'the instruction comes again after the tools');
  assert.match(sys, /לעולם אל תאמר שביצעת פעולה/);
});

test('publishing: the rules of a system, overwriting only when confirmed, the extension type, and a client with several systems', async () => {
  globalThis.__wav = await import('../src/wav.js');
  const { env } = await setup();
  const y = fakeYemot();
  const { encodeWav } = globalThis.__wav;
  await putSetting(env, 'yemot_token', 'own:pw');
  y.files.set('/M0000.wav', encodeWav(new Int16Array(8000), 8000)); // the opening is there
  const rules = { allow: ['/', '3', '4/*'], deny: ['/M1000', '3/9*'], overwrite: 'ask', systemMessages: true };
  await env.DB.prepare(`INSERT INTO ai_systems (name, token, emails, phones, rules, created_at, updated_at) VALUES ('ראשית', 'a:pw', '', '', ?, 1, 1), ('שנייה', 'b:pw', '', '', '{}', 1, 1)`).bind(JSON.stringify(rules)).run();
  await env.DB.prepare(`INSERT INTO ai_clients (name, system_id, system_ids, emails, phones, created_at, updated_at) VALUES ('לקוח', 1, '1, 2', '', '0508080808', 1, 1)`).run();
  const { systemsFor } = await import('../src/files.js');
  const systems = await systemsFor(env, { phone: '0508080808' });
  assert.deepEqual(systems.map((s) => s.name), ['ראשית', 'שנייה']);
  const fns = callFunctions(env, { cfg: { webSearch: false, musicEnabled: false }, phone: '0508080808', systems, callId: 'p1', fetchImpl: y.fetchImpl });
  assert.match(fns.note, /כמה מערכות: ראשית, שנייה/);
  // several systems and none named: ask which
  await assert.rejects(() => fns.run('audio_job', { source: 'ext:3/007', folder: '3' }), /שאל באיזו מערכת/);
  // the rules: blocked file, an extension that is not allowed
  await assert.rejects(() => fns.run('audio_job', { source: 'ext:3/007', folder: '/', name: 'M1000', system: 'ראשית' }), /חסום/);
  await assert.rejects(() => fns.run('audio_job', { source: 'ext:3/007', folder: '5', system: 'ראשית' }), /לא ברשימת השלוחות המותרות/);
  await assert.rejects(() => fns.run('audio_job', { source: 'ext:3/007', folder: '3', name: '950', system: 'ראשית' }), /חסום/);
  // the opening (M0000) is there: the draft says it would overwrite it, with what it is
  const op = await fns.run('audio_job', { source: 'ext:3/007', folder: '/', name: 'M0000', system: 'ראשית' });
  assert.equal(op.drafts[0].overwrites, true);
  assert.equal(op.drafts[0].existing.description, 'הודעת פתיח');
  assert.equal(op.drafts[0].warning, undefined); // a system message fits a menu
  const ask1 = await fns.run('publish_draft', { ids: [op.drafts[0].draft] });
  assert.equal(ask1.published.length, 0);
  assert.equal(ask1.problems[0].needs_confirmation, true);
  assert.match(ask1.problems[0].problem, /יידרס קובץ קיים \(M0000\.wav.*הודעת פתיח/);
  assert.equal((await fns.run('publish_draft', { ids: [op.drafts[0].draft], overwrite: true })).published[0].uploaded, '/M0000');
  // a numbered file in a menu: a warning
  const menu = await fns.run('audio_job', { source: 'ext:3/007', folder: '/', name: '005', system: 'ראשית' });
  assert.match(menu.drafts[0].warning, /מסוג "תפריט"/);
  const check = await fns.run('check_target', { folder: '3', name: '007', system: 'ראשית' });
  assert.equal(check.exists, true);
  assert.equal(check.extension_type, 'השמעת קבצים');
  // never overwrite: refused even when asked
  await env.DB.prepare(`UPDATE ai_systems SET rules = ? WHERE id = 1`).bind(JSON.stringify({ ...rules, overwrite: 'never' })).run();
  const again = await fns.run('audio_job', { source: 'ext:3/007', folder: '3', name: '007', system: 'ראשית' });
  const never = await callFunctions(env, { cfg: { webSearch: false, musicEnabled: false }, phone: '0508080808', systems: await systemsFor(env, { phone: '0508080808' }), fetchImpl: y.fetchImpl }).run('publish_draft', { ids: [again.drafts[0].draft], overwrite: true });
  assert.match(never.problems[0].problem, /אסור לדרוס/);
  // someone else's draft is not theirs
  const stranger = callFunctions(env, { cfg: { webSearch: false, musicEnabled: false }, phone: '0501110000', systems: [systems[1]], fetchImpl: y.fetchImpl });
  await assert.rejects(() => stranger.run('publish_draft', { ids: [again.drafts[0].draft] }), /לא נמצאה/);
});

test('topics limit: a separate guard replaces an answer outside the topics; no general tools; when the guard fails, no answer', async () => {
  const { env, key } = await setup();
  const token = await loginToken(env);
  await admin(env, 'PUT', 'phones/0509797979', { topics: 'מערכות טלפוניות בימות המשיח' }, token);
  assert.equal((await admin(env, 'GET', 'phones/0509797979', null, token)).data.eff_topics, 'מערכות טלפוניות בימות המשיח');
  let verdict = 'false';
  const bodies = [];
  const f = async (url, opts) => {
    const b = JSON.parse(opts.body); bodies.push(b);
    if (/שומר נושאים/.test(b.systemInstruction?.parts?.[0]?.text || '')) {
      if (verdict === 'error') return new Response('{}', { status: 500 });
      return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: `{"on_topic": ${verdict}}` }] } }] }));
    }
    return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: 'נתניהו ולפיד מתחרים.' }] } }] }));
  };
  const base = { key, ApiPhone: '0509797979' };
  const r1 = await call(env, { ...base, ApiCallId: 't1', q1: 'מה המצב הפוליטי?' }, f);
  assert.match(r1, /^read=t-אני יכול לעזור רק בנושאים האלה\.t-מערכות טלפוניות בימות המשיח/);
  assert.doesNotMatch(r1, /נתניהו/);
  // the answering model got no web search, browsing or music
  const names = bodies[0].tools[0].functionDeclarations.map((d) => d.name);
  assert.ok(!names.includes('web_search') && !names.includes('read_url') && !names.includes('create_music') && !names.includes('web_browser'));
  assert.match(bodies[0].systemInstruction.parts[0].text, /מותר לדבר רק על: מערכות טלפוניות בימות המשיח/);
  verdict = 'true';
  assert.match(await call(env, { ...base, ApiCallId: 't2', q1: 'שאלה על שלוחה' }, f), /^read=t-נתניהו/); // allowed: the answer as is
  verdict = 'error';
  assert.match(await call(env, { ...base, ApiCallId: 't3', q1: 'x' }, f), /^read=t-לא הצלחתי לבדוק/);
  // a phone without a limit: no guard call at all
  bodies.length = 0;
  await call(env, { key, ApiPhone: '0501212121', ApiCallId: 't4', q1: 'x' }, f);
  assert.ok(!bodies.some((b) => /שומר נושאים/.test(b.systemInstruction?.parts?.[0]?.text || '')));
});

test('admin: clients with several systems, system rules, and drafts published or discarded from the page', async () => {
  globalThis.__wav = await import('../src/wav.js');
  const { env } = await setup();
  const token = await loginToken(env);
  const y = fakeYemot();
  await putSetting(env, 'yemot_token', 'own:pw');
  const req = (method, path, body) => handleAdmin(new Request('https://x/api/' + path, { method, headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }), env, path.split('?')[0], { fetchImpl: y.fetchImpl }).then(async (r) => ({ status: r.status, data: r.headers.get('Content-Type')?.includes('json') ? await r.json() : null }));
  const s1 = (await req('POST', 'systems', { name: 'א', token: 'aaaa:pw1', rules: { allow: ['/', '3'], deny: ['/M1000'], overwrite: 'ask' } })).data.id;
  const s2 = (await req('POST', 'systems', { name: 'ב', token: 'bbbb:pw1' })).data.id;
  const systems = (await req('GET', 'systems')).data;
  assert.deepEqual(JSON.parse(systems.find((x) => x.id === s1).rules), { allow: ['/', '3'], deny: ['/M1000'], overwrite: 'ask', systemMessages: true, tzintuk: false, forms: false, guide: '', root: '', lists: [], templates: [], callerId: '' });
  assert.equal((await req('PUT', 'phones/0501112222', { name: 'משה', system_ids: [s1, s2], emails: 'moshe@example.com' })).status, 200);
  assert.equal((await req('PUT', 'phones/0501113333', { name: 'אחר', emails: 'Moshe@example.com' })).status, 400); // an e-mail of one client only
  assert.equal((await req('PUT', 'phones/0501113333', { name: 'אחר', system_ids: [999] })).status, 400);
  const client = (await req('GET', 'phones/0501112222')).data;
  assert.deepEqual(client.system_ids, [s1, s2]);
  assert.equal(client.emails, 'moshe@example.com');
  // saving without systems/e-mails (an older page) keeps them
  await req('PUT', 'phones/0501112222', { name: 'משה' });
  assert.deepEqual((await req('GET', 'phones/0501112222')).data.system_ids, [s1, s2]);
  assert.equal((await req('GET', 'clients')).status, 404); // no separate clients any more
  // a draft by phone, then from the page: blocked by asking for overwrite confirmation, then published
  const { systemsFor } = await import('../src/files.js');
  const fns = callFunctions(env, { cfg: { webSearch: false, musicEnabled: false }, phone: '0501112222', systems: await systemsFor(env, { phone: '0501112222' }), fetchImpl: y.fetchImpl });
  const job = await fns.run('audio_job', { source: 'ext:3/007', folder: '3', name: '007', system: 'א' });
  const id = job.drafts[0].draft;
  assert.equal((await req('GET', 'drafts')).data[0].client, 'משה');
  const first = (await req('POST', `drafts/${id}/publish`, {})).data;
  assert.equal(first.problems[0].needs_confirmation, true);
  assert.equal((await req('POST', `drafts/${id}/publish`, { overwrite: true })).data.published[0].uploaded, '/3/007');
  // another draft, discarded
  const job2 = await fns.run('audio_job', { source: 'ext:3/007', folder: '3', system: 'א' });
  assert.deepEqual((await req('DELETE', `drafts/${job2.drafts[0].draft}`)).data.discarded, [job2.drafts[0].draft]);
  // editing a system without e-mails/phones keeps them
  await env.DB.prepare(`UPDATE ai_systems SET emails = 'old@example.com' WHERE id = ?`).bind(s2).run();
  await req('PUT', `systems/${s2}`, { name: 'ב', token: 'bbbb:pw1', rules: {} });
  assert.equal((await env.DB.prepare(`SELECT emails FROM ai_systems WHERE id = ?`).bind(s2).first()).emails, 'old@example.com');
  // the admin page sees the token; saving without one keeps it
  const listed = (await req('GET', 'systems')).data;
  assert.equal(listed.find((x) => x.id === s1).token, 'aaaa:pw1');
  assert.equal(listed.find((x) => x.id === s1).token_hint, 'aaaa:••••');
  assert.equal(listed.find((x) => x.id === s1).uploads, 1);
  assert.equal(listed.find((x) => x.id === s1).clients[0].name, 'משה');
  await req('PUT', `systems/${s2}`, { name: 'ב2', token: '', rules: {} });
  const kept = await env.DB.prepare(`SELECT name, token FROM ai_systems WHERE id = ?`).bind(s2).first();
  assert.equal(kept.name, 'ב2'); assert.equal(kept.token, 'bbbb:pw1');
  // the activity log: a look, drafts, the upload and the discard, newest first, with the client's name
  await fns.run('list_folder', { folder: '3', system: 'א' });
  const act = (await req('GET', `systems/activity?system=${s1}`)).data.items;
  assert.deepEqual([...new Set(act.map((a) => a.kind))].sort(), ['discard', 'draft', 'list', 'upload']);
  assert.ok(act.every((a) => a.system === 'א'));
  assert.equal(act.find((a) => a.kind === 'list').name, 'משה');
  assert.equal(act.find((a) => a.kind === 'upload').name, 'מנהל');
  const ups = (await req('GET', 'systems/activity?kind=upload')).data.items;
  assert.equal(ups.length, 1); assert.match(ups[0].detail, /\/3\/007/);
  assert.equal((await req('GET', 'systems/activity?q=zzz')).data.items.length, 0);
});

test('a client\u2019s instructions and topics limit: for the client\u2019s phones and e-mails; a phone setting wins', async () => {
  const { env, key } = await setup();
  await env.DB.prepare(`INSERT INTO ai_systems (name, token, created_at, updated_at) VALUES ('ס', 'ssss:pw1', 1, 1)`).run();
  await env.DB.prepare(`INSERT INTO ai_clients (name, system_id, system_ids, emails, phones, instructions, instr_mode, topics, created_at, updated_at) VALUES ('לקוח', 1, '1', 'c@example.com', '0503030303', 'קרא לו רבי', 'add', 'ימות המשיח', 1, 1)`).run();
  const { rulesOf, rulesOfEmail, getConfig } = await import('../src/data.js');
  const cfg = await getConfig(env);
  const pr = await rulesOf(env, cfg, '0503030303');
  assert.match(pr.instructions, /עוזר טלפוני[\s\S]*קרא לו רבי/);
  assert.equal(pr.topics, 'ימות המשיח');
  const er = await rulesOfEmail(env, cfg, 'C@example.com');
  assert.equal(er.topics, 'ימות המשיח');
  assert.match(er.instructions, /קרא לו רבי/);
  // a phone setting wins over the client
  const token = await loginToken(env);
  const moved = (await admin(env, 'GET', 'phones/0503030303', null, token)).data; // the client moved into its phone
  assert.equal(moved.name, 'לקוח');
  assert.equal(moved.emails, 'c@example.com');
  assert.deepEqual(moved.system_ids, [1]);
  assert.equal((await env.DB.prepare(`SELECT COUNT(*) AS n FROM ai_clients`).first()).n, 0);
  await admin(env, 'PUT', 'phones/0503030303', { name: moved.name, topics: 'רק שלוחה 3', instructions: moved.instructions }, token);
  assert.equal((await rulesOf(env, cfg, '0503030303')).topics, 'רק שלוחה 3');
  // e-mail: an answer outside the topics is replaced
  const { handleEmail } = await import('../src/email.js');
  const replies = [];
  const f = async (url, opts) => {
    const b = JSON.parse(opts.body);
    if (/שומר נושאים/.test(b.systemInstruction?.parts?.[0]?.text || '')) return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: '{"on_topic": false}' }] } }] }));
    assert.match(b.systemInstruction.parts[0].text, /קרא לו רבי/); // the client's instructions reach the e-mail answer
    return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: 'מזג האוויר נאה.' }] } }] }));
  };
  await handleEmail(env, { from: 'c@example.com', subject: 'שאלה', text: 'מה מזג האוויר?', attachments: [] }, { reply: async (m) => replies.push(m), fetchImpl: f });
  assert.match(replies[0].html, /אני יכול לעזור רק בנושאים האלה: רק שלוחה 3/); // the e-mails follow the client's (phone's) settings
  assert.match(replies[0].html, /לקוח/);
  assert.doesNotMatch(replies[0].html, /מזג האוויר נאה/);
});

test('a client: its own "say how many questions are left"; questions about the service pass a topics limit', async () => {
  const { env, key } = await setup();
  await env.DB.prepare(`INSERT INTO ai_systems (name, token, created_at, updated_at) VALUES ('ס', 'ssss:pw1', 1, 1)`).run();
  await env.DB.prepare(`INSERT INTO ai_clients (name, system_id, system_ids, emails, phones, topics, say_remaining, created_at, updated_at) VALUES ('בלי', 1, '1', '', '0506161616', 'ימות המשיח', 0, 1, 1), ('עם', 1, '1', '', '0506262626', '', 1, 1, 1)`).run();
  await putSetting(env, 'cfg', JSON.stringify({ listenMode: 'voice', sayRemaining: true }));
  assert.doesNotMatch(await call(env, { key, ApiPhone: '0506161616', ApiCallId: 'a' }), /נותרו/); // the client said no
  assert.match(await call(env, { key, ApiPhone: '0506262626', ApiCallId: 'b' }), /נותרו לכם 10 שאלות/);
  await putSetting(env, 'cfg', JSON.stringify({ listenMode: 'voice', sayRemaining: false }));
  assert.match(await call(env, { key, ApiPhone: '0506262626', ApiCallId: 'c' }), /נותרו/); // the client's yes wins
  // a limited client asks how many questions are left: no guard, the answer as is
  const { aboutTheService } = await import('../src/gemini.js');
  assert.ok(aboutTheService('כמה שאלות נשארו לי היום?'));
  assert.ok(aboutTheService('מה המכסה שלי'));
  assert.ok(!aboutTheService('מה מזג האוויר מחר'));
  const bodies = [];
  const f = async (url, opts) => { const b = JSON.parse(opts.body); bodies.push(b); return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: 'נשארו לך 9 שאלות.' }] } }] })); };
  assert.match(await call(env, { key, ApiPhone: '0506161616', ApiCallId: 'd', q1: 'כמה שאלות נשארו לי היום?' }, f), /^read=t-נשארו לך 9 שאלות/);
  assert.ok(!bodies.some((b) => /שומר נושאים/.test(b.systemInstruction?.parts?.[0]?.text || '')));
});

test('questions about the service under a topics limit: allowed by default, blocked when the client (or the general setting) says so', async () => {
  const { env, key } = await setup();
  await env.DB.prepare(`INSERT INTO ai_systems (name, token, created_at, updated_at) VALUES ('ס', 'ssss:pw1', 1, 1)`).run();
  await env.DB.prepare(`INSERT INTO ai_clients (name, system_id, system_ids, emails, phones, topics, allow_service, created_at, updated_at) VALUES ('חסום', 1, '1', '', '0507171717', 'ימות המשיח', 0, 1, 1)`).run();
  const guard = [];
  const f = async (url, opts) => {
    const b = JSON.parse(opts.body);
    const sys = b.systemInstruction?.parts?.[0]?.text || '';
    if (/שומר נושאים/.test(sys)) { guard.push(sys); return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: '{"on_topic": false}' }] } }] })); }
    return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: 'נשארו לך 9 שאלות.' }] } }] }));
  };
  const r = await call(env, { key, ApiPhone: '0507171717', ApiCallId: 'x', q1: 'כמה שאלות נשארו לי?' }, f);
  assert.match(r, /^read=t-אני יכול לעזור רק בנושאים האלה/); // blocked: the guard decided
  assert.match(guard[0], /שאלות על השירות עצמו \(כמה שאלות נותרו, המכסה וכו׳\) אסורות/);
  // the general setting off, the client back to "as the general": blocked too
  await env.DB.prepare(`UPDATE ai_phones SET allow_service = NULL`).run();
  await putSetting(env, 'cfg', JSON.stringify({ listenMode: 'voice', allowService: false }));
  assert.match(await call(env, { key, ApiPhone: '0507171717', ApiCallId: 'y', q1: 'כמה שאלות נשארו לי?' }, f), /^read=t-אני יכול לעזור רק/);
  // and back on: allowed without the guard
  await putSetting(env, 'cfg', JSON.stringify({ listenMode: 'voice', allowService: true }));
  guard.length = 0;
  assert.match(await call(env, { key, ApiPhone: '0507171717', ApiCallId: 'z', q1: 'כמה שאלות נשארו לי?' }, f), /^read=t-נשארו לך 9 שאלות/);
  assert.equal(guard.length, 0);
});

test('per phone (phones and permissions): its own "say how many are left" and "service questions", over the client and the general', async () => {
  const { env, key } = await setup();
  const token = await loginToken(env);
  await putSetting(env, 'cfg', JSON.stringify({ listenMode: 'voice', sayRemaining: true }));
  await admin(env, 'PUT', 'phones/0508181818', { say_remaining: false, allow_service: false, topics: 'ימות המשיח' }, token);
  const p = (await admin(env, 'GET', 'phones/0508181818', null, token)).data;
  assert.equal(p.say_remaining, 0);
  assert.equal(p.eff_say_remaining, false);
  assert.doesNotMatch(await call(env, { key, ApiPhone: '0508181818', ApiCallId: 'a' }), /נותרו/);
  // service questions blocked for this phone: the guard decides
  const guard = [];
  const f = async (url, opts) => {
    const b = JSON.parse(opts.body);
    if (/שומר נושאים/.test(b.systemInstruction?.parts?.[0]?.text || '')) { guard.push(1); return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: '{"on_topic": false}' }] } }] })); }
    return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: 'נשארו 9.' }] } }] }));
  };
  assert.match(await call(env, { key, ApiPhone: '0508181818', ApiCallId: 'b', q1: 'כמה שאלות נשארו לי?' }, f), /^read=t-אני יכול לעזור רק/);
  assert.equal(guard.length, 1);
  // back to "as the general": the general yes applies
  await admin(env, 'PUT', 'phones/0508181818', { say_remaining: null, allow_service: null, topics: 'ימות המשיח' }, token);
  assert.match(await call(env, { key, ApiPhone: '0508181818', ApiCallId: 'c' }), /נותרו/);
});

test('moving the old clients: two of them on the same phone give it both systems; the phone keeps its own name', async () => {
  const { env } = await setup();
  await env.DB.prepare(`INSERT INTO ai_systems (name, token, created_at, updated_at) VALUES ('א', 'a:pw', 1, 1), ('ב', 'b:pw', 1, 1), ('ג', 'c:pw', 1, 1)`).run();
  await env.DB.prepare(`INSERT INTO ai_phones (phone, name, created_at, updated_at) VALUES ('0509990000', 'ראובן', 1, 1)`).run();
  await env.DB.prepare(`INSERT INTO ai_clients (name, system_id, emails, phones, created_at, updated_at) VALUES ('א', 1, 'r@example.com', '0509990000', 1, 1), ('ג', 3, 'r@example.com', '0509990000', 1, 1)`).run();
  const { systemsFor } = await import('../src/files.js');
  assert.deepEqual((await systemsFor(env, { phone: '0509990000' })).map((s) => s.name), ['א', 'ג']);
  assert.deepEqual((await systemsFor(env, { email: 'r@example.com' })).map((s) => s.name), ['א', 'ג']);
  const row = await env.DB.prepare(`SELECT * FROM ai_phones WHERE phone = '0509990000'`).first();
  assert.equal(row.name, 'ראובן');
  assert.equal(row.emails, 'r@example.com');
});

test('memory: every call is new; on request the last conversation (or one by date) is resumed; a deleted one is out of reach', async () => {
  const { env, key } = await setup();
  await putSetting(env, 'cfg', JSON.stringify({ listenMode: 'voice', history: true }));
  const seen = [];
  let step = null;
  const f = async (url, opts) => {
    const b = JSON.parse(opts.body);
    seen.push(b);
    const last = b.contents.at(-1).parts[0];
    if (step && !last.functionResponse) { const s = step; step = null; return new Response(JSON.stringify({ candidates: [{ content: { role: 'model', parts: [{ functionCall: s }] } }] })); }
    return new Response(JSON.stringify({ candidates: [{ content: { role: 'model', parts: [{ text: last.functionResponse ? 'בסדר.' : 'תשובה.' }] } }] }));
  };
  const P = '0501231234';
  await call(env, { key, ApiPhone: P, ApiCallId: 'c1', q1: 'דיברנו על בניית שלוחה 5' }, f);
  // a new call: no memory of the first
  seen.length = 0;
  await call(env, { key, ApiPhone: P, ApiCallId: 'c2', q1: 'שלום' }, f);
  assert.equal(seen[0].contents.length, 1);
  // asked explicitly: resumes the last one, and it stays in the conversation
  step = { name: 'resume_conversation', args: { which: 'last' } };
  seen.length = 0;
  await call(env, { key, ApiPhone: P, ApiCallId: 'c3', q1: 'תמשיך מאיפה שהפסקנו' }, f);
  assert.match(JSON.stringify(seen.at(-1).contents.at(-1)), /"question":"שלום"/); // the last call
  // or an earlier one, from the list
  const { listConversations } = await import('../src/memory.js');
  const older = (await listConversations(env, P, 'c3#0')).find((x) => /שלוחה 5/.test(x.first_question));
  step = { name: 'resume_conversation', args: { id: older.id } };
  await call(env, { key, ApiPhone: P, ApiCallId: 'c3', q1: 'תמשיך מאיפה שהפסקנו', q2: 'בעצם השיחה על שלוחה 5' }, f);
  seen.length = 0;
  await call(env, { key, ApiPhone: P, ApiCallId: 'c3', q1: 'תמשיך מאיפה שהפסקנו', q2: 'בעצם השיחה על שלוחה 5', q3: 'ומה הלאה?' }, f);
  assert.match(JSON.stringify(seen[0].contents), /בניית שלוחה 5/); // it stays in the conversation
  // a list by date
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' });
  assert.equal((await listConversations(env, P, 'none', { date: today })).length, 3);
  assert.equal((await listConversations(env, P, 'none', { date: '2000-01-01' })).length, 0);
  // "delete this conversation": out of reach for the AI, still in the admin page (marked)
  await call(env, { key, ApiPhone: P, ApiCallId: 'c4', q1: 'עוד סוד' }, f);
  step = { name: 'forget_conversation', args: { which: 'current' } };
  await call(env, { key, ApiPhone: P, ApiCallId: 'c4', q1: 'עוד סוד', q2: 'תמחק את השיחה הזאת' }, f);
  const hidden = await env.DB.prepare(`SELECT COUNT(*) AS n FROM ai_messages WHERE call_id = 'c4' AND hidden = 1`).first();
  assert.equal(hidden.n, 2);
  step = { name: 'resume_conversation', args: { which: 'last' } };
  seen.length = 0;
  await call(env, { key, ApiPhone: P, ApiCallId: 'c5', q1: 'תיזכר בשיחה האחרונה' }, f);
  const said = JSON.stringify(seen.at(-1).contents.at(-1));
  assert.doesNotMatch(said, /עוד סוד/);
  assert.match(said, /ומה הלאה/); // the one before it (with what it continued)
  // another caller cannot reach them
  assert.equal((await listConversations(env, '0509999999', 'none')).length, 0);
});

test('audio: louder speech, and several recordings joined into one (a sentence before a message), also from a draft', async () => {
  globalThis.__wav = await import('../src/wav.js');
  const { loudness, join, seconds } = globalThis.__wav;
  const quiet = { rate: 8000, samples: new Int16Array(8000).fill(1000) };
  const loud = loudness(quiet, {});
  assert.ok(loud.samples[0] > 25000 && loud.samples[0] <= 32767);
  assert.ok(loudness(quiet, { normalize: false, db: 6 }).samples[0] > 1900);
  assert.ok(Math.abs(loudness({ rate: 8000, samples: new Int16Array([30000]) }, { db: 12 }).samples[0]) <= 32767); // limited, not wrapped
  const j = join([quiet, { rate: 16000, samples: new Int16Array(16000) }], { gap: 0.5 });
  assert.equal(j.rate, 8000);
  assert.equal(seconds(j), 2.5);
  // a job: take + an existing file, louder, to M1391 (a system message is a file like any other)
  const { env } = await setup();
  const y = fakeYemot();
  await putSetting(env, 'yemot_token', 'own:pw');
  await env.DB.prepare(`INSERT INTO ai_systems (name, token, created_at, updated_at) VALUES ('ס', 'sys:pw', 1, 1)`).run();
  await env.DB.prepare(`INSERT INTO ai_phones (phone, system_ids, created_at, updated_at) VALUES ('0505550000', '1', 1, 1)`).run();
  const { saveTake, systemsFor } = await import('../src/files.js');
  y.files.set('/aiq/t1.wav', globalThis.__wav.encodeWav(new Int16Array(8000).fill(500), 8000));
  const take = await saveTake(env, { phone: '0505550000', callId: 'c', qName: 'q1', path: '/aiq/t1' });
  const fns = callFunctions(env, { cfg: { webSearch: false, musicEnabled: false }, phone: '0505550000', systems: await systemsFor(env, { phone: '0505550000' }), fetchImpl: y.fetchImpl });
  const r = await fns.run('audio_job', { source: `take:${take}`, sources: ['ext:3/007'], gap: 0, volume: { normalize: true }, folder: '1/1', name: 'M1391' });
  assert.equal(r.drafts[0].target, '/1/1/M1391');
  assert.equal(r.drafts[0].seconds, 2);
  const made = globalThis.__wav.parseWav(y.files.get('/aiq/dr_1.wav'));
  assert.ok(Math.max(...made.samples.slice(0, 8000)) > 25000); // louder
  // a draft is a source too (another edit on top of it)
  const r2 = await fns.run('audio_job', { source: 'draft:1', start: 0, end: 1, folder: '1/1', name: '005' });
  assert.equal(r2.drafts[0].seconds, 1);
  assert.match(fns.note, /M1391/);
});

test('e-mail and phone are one client: instructions, takes, drafts and the thread as a conversation; admin tools only when proven', async () => {
  globalThis.__wav = await import('../src/wav.js');
  const { env } = await setup();
  const y = fakeYemot();
  await putSetting(env, 'yemot_token', 'own:pw');
  await putSetting(env, 'cfg', JSON.stringify({ listenMode: 'voice', history: true, adminPhones: ['0501110000'] }));
  await env.DB.prepare(`INSERT INTO ai_systems (name, token, created_at, updated_at) VALUES ('ס', 'sys:pw', 1, 1)`).run();
  await env.DB.prepare(`INSERT INTO ai_phones (phone, name, system_ids, emails, instructions, created_at, updated_at) VALUES ('0505551111', 'לוי', '1', 'levi@example.com', 'קרא לו רבי לוי', 1, 1), ('0501110000', 'המנהל', '', 'boss@example.com', '', 1, 1)`).run();
  const { handleEmail } = await import('../src/email.js');
  const sent = [];
  const f = async (url, opts) => {
    if (!String(url).includes('generativelanguage')) return y.fetchImpl(url, opts);
    const b = JSON.parse(opts.body);
    sent.push(b);
    return new Response(JSON.stringify({ candidates: [{ content: { role: 'model', parts: [{ text: 'בסדר.' }] } }] }));
  };
  const replies = [];
  const mp3 = new Uint8Array([73, 68, 51, 1, 2, 3]);
  await handleEmail(env, { from: 'levi@example.com', subject: 'הקלטה', text: 'הנה קובץ', messageId: '<a1@x>', attachments: [{ filename: 'a.mp3', mimeType: 'audio/mpeg', content: mp3 }] }, { reply: async (m) => replies.push(m), fetchImpl: f });
  const sys0 = sent[0].systemInstruction.parts[0].text;
  assert.match(sys0, /קרא לו רבי לוי/); // the client's instructions, as by phone
  assert.match(JSON.stringify(sent[0].contents), /take:1/); // the attachment is the client's take
  assert.ok(sent[0].tools[0].functionDeclarations.some((d) => d.name === 'audio_job'));
  assert.ok(!sent[0].tools[0].functionDeclarations.some((d) => ['end_call', 'start_recording', 'set_settings'].includes(d.name)));
  // the same thread: its earlier mail is the history
  await handleEmail(env, { from: 'levi@example.com', subject: 'Re: הקלטה', text: 'ומה עכשיו?', messageId: '<a2@x>', inReplyTo: '<a1@x>', references: '<a1@x>', attachments: [] }, { reply: async (m) => replies.push(m), fetchImpl: f });
  assert.match(JSON.stringify(sent[1].contents), /הנה קובץ/);
  // a new mail (no thread): a new conversation
  await handleEmail(env, { from: 'levi@example.com', subject: 'חדש', text: 'שלום', messageId: '<b1@x>', attachments: [] }, { reply: async (m) => replies.push(m), fetchImpl: f });
  assert.equal(sent[2].contents.length, 1);
  assert.match(replies[1].headers.References, /<a1@x>/);
  // by phone: the take from the mail is there
  sent.length = 0;
  await call(env, { key: await getKey(env), ApiPhone: '0505551111', ApiCallId: 'p1', q1: 'מה יש לי?' }, f);
  assert.match(sent[0].systemInstruction.parts[0].text, /take:1 \(קובץ ששלח במייל/);
  // the admin's address: admin tools only when the mail passed the sender checks
  sent.length = 0;
  await handleEmail(env, { from: 'boss@example.com', subject: 'x', text: 'x', messageId: '<c1@x>', authOk: false, attachments: [] }, { reply: async (m) => replies.push(m), fetchImpl: f });
  assert.ok(!sent[0].tools[0].functionDeclarations.some((d) => d.name === 'set_settings'));
  assert.match(sent[0].systemInstruction.parts[0].text, /לא אומת/);
  await handleEmail(env, { from: 'boss@example.com', subject: 'x', text: 'x', messageId: '<c2@x>', authOk: true, attachments: [] }, { reply: async (m) => replies.push(m), fetchImpl: f });
  assert.ok(sent[1].tools[0].functionDeclarations.some((d) => d.name === 'set_settings'));
});

test('reports to the admin: kept, mailed with details once a day, listed by phone and on the page; files sent by mail', async () => {
  globalThis.__wav = await import('../src/wav.js');
  const { env, key } = await setup();
  const y = fakeYemot();
  const { setMailer } = await import('../src/reports.js');
  const mails = [];
  setMailer(async (e, m) => { mails.push(m); });
  await putSetting(env, 'yemot_token', 'own:pw');
  await putSetting(env, 'cfg', JSON.stringify({ listenMode: 'voice', adminPhones: ['0501110000'], adminName: 'שימי' }));
  await env.DB.prepare(`INSERT INTO ai_systems (name, token, created_at, updated_at) VALUES ('ס', 'sys:pw', 1, 1)`).run();
  await env.DB.prepare(`INSERT INTO ai_phones (phone, name, system_ids, emails, created_at, updated_at) VALUES ('0505552222', 'דן', '1', 'dan@example.com', 1, 1), ('0501110000', 'המנהל', '', 'boss@example.com', 1, 1)`).run();
  let step = null;
  const f = async (url, opts) => {
    if (!String(url).includes('generativelanguage')) return y.fetchImpl(url, opts);
    const b = JSON.parse(opts.body);
    const last = b.contents.at(-1).parts[0];
    if (step && !last.functionResponse) { const s = step; step = null; return new Response(JSON.stringify({ candidates: [{ content: { role: 'model', parts: [{ functionCall: s }] } }] })); }
    return new Response(JSON.stringify({ candidates: [{ content: { role: 'model', parts: [{ text: last.functionResponse ? 'העברתי.' : 'בסדר.' }] } }] }));
  };
  step = { name: 'report_to_admin', args: { kind: 'missing', subject: 'אין הגברת עוצמה', details: 'דן ביקש להגביר את ההודעה בשלוחה 1/1, ואין כלי לזה' } };
  assert.match(await call(env, { key, ApiPhone: '0505552222', ApiCallId: 'r1', q1: 'תגיד לשימי שחסר' }, f), /העברתי/);
  assert.equal(mails.length, 1);
  assert.equal(mails[0].to, 'boss@example.com');
  assert.equal(mails[0].subject, 'פנייה #1: אין הגברת עוצמה');
  assert.match(mails[0].html, /יכולת חסרה/);
  assert.match(mails[0].html, /dir="rtl" align="right"/); // right to left even where the client drops <body dir>
  assert.match(mails[0].html, /השיבו למייל הזה/);
  assert.match(mails[0].html, /דן/);
  assert.match(mails[0].text, /שלוחה 1\/1/);
  step = { name: 'report_to_admin', args: { kind: 'missing', subject: 'אין הגברת עוצמה', details: 'שוב' } };
  await call(env, { key, ApiPhone: '0505552222', ApiCallId: 'r2', q1: 'שוב' }, f);
  assert.equal(mails.length, 1); // once a day
  // the admin asks by phone
  const adm = callFunctions(env, { cfg: { webSearch: false, musicEnabled: false, adminName: 'שימי' }, admin: true, phone: '0501110000', fetchImpl: f });
  const list = await adm.run('list_reports', {});
  assert.equal(list.reports[0].subject, 'אין הגברת עוצמה');
  // the page
  const token = await loginToken(env);
  assert.equal((await admin(env, 'GET', 'reports', null, token)).data.length, 1);
  await admin(env, 'POST', `reports/${list.reports[0].id}/done`, {}, token);
  assert.equal((await admin(env, 'GET', 'reports', null, token)).data.length, 0);
  // the admin answers the report's mail: the AI gets the report and the admin's words (not the quoted mail),
  // writes the answer to the client and sends it; the client gets it by mail, and hears it in the next call
  const { handleEmail } = await import('../src/email.js');
  let seen = null;
  const f2 = async (url, opts) => {
    if (String(url).includes('generativelanguage') && !seen) { const b = JSON.parse(opts.body); seen = { sys: b.systemInstruction.parts[0].text, q: b.contents.at(-1).parts[0].text }; }
    return f(url, opts);
  };
  step = { name: 'close_report', args: { id: 1, answer: 'הוספנו אפשרות להגביר את העוצמה. נסה שוב בבקשה.' } };
  const rr = await handleEmail(env, { from: 'boss@example.com', subject: 'Re: פנייה #1: אין הגברת עוצמה', text: 'תגיד לו שהוספנו, שינסה שוב\n\nOn Mon, Dec 14 ai wrote:\n> ישן', authOk: true, attachments: [] }, { reply: async (m) => mails.push(m), fetchImpl: f2 });
  assert.equal(rr.status, 'done');
  assert.match(seen.sys, /תשובה של המנהל לפנייה #1/);
  assert.match(seen.sys, /דן ביקש להגביר/);
  assert.doesNotMatch(seen.q, /ישן/);
  assert.ok(mails.some((m) => m.to === 'dan@example.com' && /הוספנו אפשרות להגביר/.test(m.html)));
  assert.equal(mails.at(-1).to, 'boss@example.com'); // what was done, to the admin
  assert.match(await call(env, { key, ApiPhone: '0505552222', ApiCallId: 'r3' }, f), /שימי ענה לפנייה שלכם בנושא אין הגברת עוצמה/);
  assert.doesNotMatch(await call(env, { key, ApiPhone: '0505552222', ApiCallId: 'r4' }, f), /ענה לפנייה/); // once
  // a forged reply (not verified) is not taken as the admin's
  seen = null;
  await handleEmail(env, { from: 'boss@example.com', subject: 'Re: פנייה #1: x', text: 'y', authOk: false, attachments: [] }, { reply: async (m) => mails.push(m), fetchImpl: f2 });
  assert.doesNotMatch(seen.sys, /תשובה של המנהל לפנייה/);
  // "send me the file by mail": to the client's address, attached
  const { systemsFor } = await import('../src/files.js');
  const fns = callFunctions(env, { cfg: { webSearch: false, musicEnabled: false }, phone: '0505552222', emails: ['dan@example.com'], systems: await systemsFor(env, { phone: '0505552222' }), fetchImpl: y.fetchImpl });
  const s = await fns.run('send_file_email', { type: 'ext', path: '3/007' });
  assert.equal(s.sent_to.length, 1);
  assert.equal(mails.at(-1).to, 'dan@example.com');
  assert.equal(mails.at(-1).attachments[0].filename, 'ext-3_007.wav');
  setMailer(null);
});

test('tzintuk when ready: not on the list -> registration extension and back; then rung when the job ends, and told next call', async () => {
  globalThis.__wav = await import('../src/wav.js');
  const { env, key } = await setup();
  const y = fakeYemot();
  const lists = new Map(); // list name -> phones
  const made = [];
  const rung = [];
  let extIni = 'type=api\napi_link=https://x/ivr-ai/ivr\ntitle=AI';
  const yem = async (url, opts) => {
    const u = new URL(url);
    const action = u.pathname.split('/').pop();
    if (action === 'TzintukimListManagement') {
      if (u.searchParams.get('action') === 'getlists') return new Response(JSON.stringify({ responseStatus: 'OK', lists: [...lists].map(([listName, l]) => ({ listName, subscribers: l.length })).concat([{ listName: 'כללי', subscribers: 4 }]) }));
      if (u.searchParams.get('action') === 'getLogList') return new Response(JSON.stringify({ responseStatus: 'OK', events: [{ TypeOperation: 'AddToListTzintuk', Date: '14/12/2026', Time: '10:00:00' }] }));
      const l = lists.get(u.searchParams.get('TzintukimList'));
      return new Response(JSON.stringify(l ? { responseStatus: 'OK', enteres: l.map((phone) => ({ phone })) } : { responseStatus: 'ERROR', message: 'no list' }));
    }
    if (action === 'UpdateExtension') { made.push(Object.fromEntries(u.searchParams)); return new Response('{"responseStatus":"OK"}'); }
    if (action === 'RunTzintuk') { rung.push(Object.fromEntries(u.searchParams)); return new Response('{"responseStatus":"OK","callsCount":1}'); }
    if (action === 'GetApprovedCallerIDs') return new Response(JSON.stringify({ responseStatus: 'OK', call: { mainDid: '+97237000000', secondaryDids: ['+97237000001'], callerIds: [] } }));
    if (action === 'GetTextFile') return new Response(JSON.stringify(u.searchParams.get('what') === 'ivr2:5/ext.ini' ? { responseStatus: 'OK', contents: extIni } : { responseStatus: 'ERROR' }));
    if (action === 'UploadTextFile') { extIni = u.searchParams.get('contents'); return new Response('{"responseStatus":"OK"}'); }
    return y.fetchImpl(url, opts);
  };
  await putSetting(env, 'yemot_token', 'own:pw');
  const P = '0505553333';
  let step = null;
  const f = async (url, opts) => {
    if (!String(url).includes('generativelanguage')) return yem(url, opts);
    const b = JSON.parse(opts.body);
    const last = b.contents.at(-1).parts[0];
    if (step && !last.functionResponse) { const s = step; step = null; return new Response(JSON.stringify({ candidates: [{ content: { role: 'model', parts: [{ functionCall: s }] } }] })); }
    return new Response(JSON.stringify({ candidates: [{ content: { role: 'model', parts: [{ text: last.functionResponse ? 'מעביר אותך לרישום.' : 'בסדר.' }] } }] }));
  };
  step = { name: 'ring_me_when_ready', args: { what: 'מוזיקת הרקע' } };
  const r = await call(env, { key, ApiPhone: P, ApiCallId: 't1', ApiExtension: '5', q1: 'תצנתק לי כשמוכן' }, f);
  assert.match(r, /go_to_folder=\/5\/99\/0505553333$/);
  assert.doesNotMatch(decodeURIComponent(r), /לשאלה נוספת/); // no "ask another question" before moving
  assert.deepEqual([made[0].path, made[0].type, made[0].list_tzintuk, made[0].tzintuk_end], ['ivr2:5/99/0505553333', 'tzintuk', P, '/5']);
  // registered (pressed 1) and back: the same call goes on, told it worked
  lists.set(P, [P]);
  const back = await call(env, { key, ApiPhone: P, ApiCallId: 't1', ApiExtension: '5', q1: 'תצנתק לי כשמוכן' }, f);
  assert.match(back, /נרשמתם לצינתוקים/);
  assert.match(back, /read=.*=q2,/);
  // the job ends: rung (free list of the phone), and the next call opens with it
  const { ringIfAsked } = await import('../src/tzintuk.js');
  assert.equal(await ringIfAsked(env, P, 'טיוטה 4 מוכנה', yem), true);
  assert.equal(rung[0].phones, `tzl:${P}`);
  assert.equal(rung[0].onAnswerTransferToFolder, '/5/');
  assert.equal(await ringIfAsked(env, P, 'שוב', yem), false); // once per request
  assert.match(await call(env, { key, ApiPhone: P, ApiCallId: 't2', ApiExtension: '5' }, f), /שלחתי לכם צינתוק.*טיוטה 4 מוכנה/);
  assert.doesNotMatch(await call(env, { key, ApiPhone: P, ApiCallId: 't3', ApiExtension: '5' }, f), /שלחתי לכם צינתוק/);
  // already on the list: no registration, just waits
  step = { name: 'ring_me_when_ready', args: {} };
  assert.match(await call(env, { key, ApiPhone: P, ApiCallId: 't4', ApiExtension: '5', q1: 'תצנתק לי' }, f), /^read=/);
  // the admin page: the extension is known and checked, the caller ID only from the approved ones, and used
  const token = await loginToken(env);
  // who is connected: on the list (with the date from its log); another phone asked to register and did not finish
  await env.DB.prepare(`INSERT INTO ai_notify (phone, what, status, at, reg) VALUES ('0505554444', '', 'register', 1, 'asked')`).run();
  const subs = (await admin(env, 'GET', 'tzintuk/subscribers', null, token, yem)).data.rows;
  assert.deepEqual(subs.map((x) => [x.phone, x.state]), [['0505554444', 'pending'], [P, 'on']]);
  assert.equal(subs[1].joined, '14/12/2026 10:00:00');
  assert.equal(subs[1].reg_asked, 1);
  await env.DB.prepare(`DELETE FROM ai_notify WHERE phone = '0505554444'`).run();
  const st = (await admin(env, 'GET', 'tzintuk/settings', null, token, yem)).data;
  // the extension's address: an old one is shown as such, and fixed to this server's (only api_link changes)
  assert.deepEqual([st.ext.link, st.ext.talk, st.ext.link_ok], ['https://x/ivr-ai/ivr', 'https://x/talk', false]);
  assert.equal((await admin(env, 'PUT', 'ext-ini', { fix_link: true }, token, yem)).status, 200);
  assert.equal(extIni, 'type=api\napi_link=https://x/talk\ntitle=AI');
  assert.equal((await admin(env, 'GET', 'tzintuk/settings', null, token, yem)).data.ext.link_ok, true);
  assert.equal(st.system, '');
  // the extension against the settings: the key line is missing, applied directly (its own lines stay)
  const ex = (await admin(env, 'GET', 'extension', null, token, yem)).data;
  assert.equal(ex.found, true);
  assert.equal(ex.in_sync, false);
  assert.ok(ex.missing.some((l) => l === 'api_add_0=key=…'));
  assert.equal((await admin(env, 'POST', 'extension/apply', {}, token, yem)).status, 200);
  assert.match(extIni, /^type=api\napi_link=https:\/\/x\/talk\napi_add_0=key=\w+/);
  assert.match(extIni, /\ntitle=AI$/);
  assert.equal((await admin(env, 'GET', 'extension', null, token, yem)).data.in_sync, true);
  // mail settings: an empty sender never erases the saved one
  await admin(env, 'PUT', 'mail-settings', { mail_from: 'a@example.com' }, token);
  await admin(env, 'PUT', 'mail-settings', { resend_key: '', mail_from: '' }, token);
  assert.equal((await admin(env, 'GET', 'mail-settings', null, token)).data.mail_from, 'a@example.com');
  assert.equal(st.ai_ext, '5');
  assert.equal(st.ext.is_ai, true);
  assert.deepEqual([st.approved.main, st.approved.secondary], ['037000000', ['037000001']]);
  assert.equal((await admin(env, 'PUT', 'tzintuk/settings', { caller_id: '0999999999' }, token, yem)).status, 400);
  assert.equal((await admin(env, 'PUT', 'tzintuk/settings', { caller_id: '037000001' }, token, yem)).status, 200);
  assert.equal((await admin(env, 'POST', 'tzintuk/test', { phone: P }, token, yem)).status, 200);
  assert.equal(rung.at(-1).callerId, '037000001');
  const tz = (await admin(env, 'GET', 'tzintuk', null, token, yem)).data;
  assert.equal(tz.phones[0].phone, P);
  assert.equal(tz.phones[0].register_path, '5/99/' + P);
  assert.ok(tz.rows.some((x) => x.status === 'sent' && x.told === 1));
  assert.deepEqual((await admin(env, 'GET', 'tzintuk/registered', null, token, yem)).data, { [P]: true });
  // the conversations: grouped per call, with the thread in order and its tzintuk
  const cv = (await admin(env, 'GET', 'conversations', null, token)).data;
  assert.equal(cv.total, 2); // the calls with questions: t1 and t4
  assert.ok(cv.rows.every((c) => c.via === 'phone'));
  const t1 = cv.rows.find((c) => String(c.k).startsWith('t1'));
  assert.equal(t1.title, 'תצנתק לי כשמוכן');
  const th = (await admin(env, 'GET', 'conversations/thread?k=' + encodeURIComponent(t1.k), null, token)).data;
  assert.ok(th.rows.length >= 1);
  assert.ok(th.rings.length >= 1);
  assert.equal((await admin(env, 'GET', 'conversations?via=email', null, token)).data.total, 0);
  assert.equal((await admin(env, 'GET', 'conversations/clients', null, token)).data[0].phone, P);
});

test('hung up in the middle of an answer: offered at the start of the next call, and the AI knows the answer', async () => {
  const { env, key } = await setup();
  await putSetting(env, 'cfg', JSON.stringify({ listenMode: 'voice' }));
  const long = 'זו תשובה ארוכה מאוד. '.repeat(30);
  const sent = [];
  const f = async (url, opts) => { sent.push(JSON.parse(opts.body)); return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: sent.length === 1 ? long : 'בסדר.' }] } }] })); };
  const P = '0507770000';
  await call(env, { key, ApiPhone: P, ApiCallId: 'c1', q1: 'ספר לי על הים' }, f);
  // hangs up right away, long before the answer could be said
  await handleIvr(new Request('https://x/talk?' + new URLSearchParams({ key, ApiPhone: P, ApiCallId: 'c1', q1: 'ספר לי על הים', hangup: 'yes' })), env, { fetchImpl: f });
  assert.equal((await env.DB.prepare(`SELECT cut FROM ai_messages WHERE call_id = 'c1'`).first()).cut, 1);
  // the next call opens with the offer, once
  const open = decodeURIComponent(await call(env, { key, ApiPhone: P, ApiCallId: 'c2' }, f));
  assert.match(open, /ניתקתם לפני ששמעתם את כל התשובה על ספר לי על הים/);
  assert.doesNotMatch(decodeURIComponent(await call(env, { key, ApiPhone: P, ApiCallId: 'c3' }, f)), /ניתקתם/);
  // and the AI has the full answer when asked
  await call(env, { key, ApiPhone: P, ApiCallId: 'c2', q1: 'כן תשמיע' }, f);
  assert.match(sent.at(-1).systemInstruction.parts[0].text, /ניתק באמצע התשובה[\s\S]*זו תשובה ארוכה מאוד/);
  // a short answer heard to its end is not marked
  await call(env, { key, ApiPhone: P, ApiCallId: 'c4', q1: 'מה נשמע' }, f);
  await env.DB.prepare(`UPDATE ai_messages SET at = at - 60 WHERE call_id = 'c4'`).run();
  await handleIvr(new Request('https://x/talk?' + new URLSearchParams({ key, ApiPhone: P, ApiCallId: 'c4', q1: 'מה נשמע', hangup: 'yes' })), env, { fetchImpl: f });
  assert.equal((await env.DB.prepare(`SELECT cut FROM ai_messages WHERE call_id = 'c4'`).first()).cut, null);
});

test('offering an answer not heard: off for everyone, on again for one phone', async () => {
  const { env, key } = await setup();
  const token = await loginToken(env);
  const long = 'תשובה ארוכה. '.repeat(40);
  const f = async () => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: long }] } }] }));
  const hangUp = (id, q) => handleIvr(new Request('https://x/talk?' + new URLSearchParams({ key, ApiPhone: '0507771111', ApiCallId: id, q1: q, hangup: 'yes' })), env, { fetchImpl: f });
  await admin(env, 'PUT', 'config', { offerCut: false }, token);
  await call(env, { key, ApiPhone: '0507771111', ApiCallId: 'o1', q1: 'שאלה' }, f);
  await hangUp('o1', 'שאלה');
  assert.doesNotMatch(decodeURIComponent(await call(env, { key, ApiPhone: '0507771111', ApiCallId: 'o2' }, f)), /ניתקתם/);
  // the phone's own choice wins
  await admin(env, 'PUT', 'phones/0507771111', { offer_cut: true }, token);
  assert.equal((await admin(env, 'GET', 'phones/0507771111', null, token)).data.eff_offer_cut, true);
  assert.match(decodeURIComponent(await call(env, { key, ApiPhone: '0507771111', ApiCallId: 'o3' }, f)), /ניתקתם/);
});

test('materials: a file sent by mail is kept by name and used by phone; texts are saved; a published file tells how it was made', async () => {
  globalThis.__wav = await import('../src/wav.js');
  const { env } = await setup();
  const y = fakeYemot();
  await putSetting(env, 'yemot_token', 'own:pw');
  await env.DB.prepare(`INSERT INTO ai_systems (name, token, emails, phones, rules, created_at, updated_at) VALUES ('ראשית', 'own:pw', '', '', '{"overwrite":"always"}', 1, 1)`).run();
  await env.DB.prepare(`INSERT INTO ai_phones (phone, name, system_ids, emails, created_at, updated_at) VALUES ('0501230000', 'לקוח', '1', 'c@example.com', 1, 1)`).run();
  const { saveMailTakes, systemsFor } = await import('../src/files.js');
  const wav = globalThis.__wav.encodeWav(new Int16Array(16000).fill(2000), 8000);
  await saveMailTakes(env, { phone: '0501230000', msgId: '<m1@x>', attachments: [{ filename: 'השיר של החתונה.mp3', mime: 'audio/wav', bytes: wav }], fetchImpl: y.fetchImpl });
  const fns = callFunctions(env, { cfg: { webSearch: false, musicEnabled: false }, phone: '0501230000', systems: await systemsFor(env, { phone: '0501230000' }), fetchImpl: y.fetchImpl });
  const list = await fns.run('list_materials', {});
  assert.equal(list.materials[0].name, 'השיר של החתונה');
  assert.equal(list.materials[0].from, 'נשלח במייל');
  const song = list.materials[0].id;
  // words to keep, found again by a search
  const words = (await fns.run('save_material', { name: 'המילים לפתיח', text: 'ברוכים הבאים לקו' })).saved;
  assert.equal((await fns.run('list_materials', { q: 'ברוכים' })).materials[0].id, words);
  assert.equal((await fns.run('read_material', { id: +words.slice(4) })).text, 'ברוכים הבאים לקו');
  // the song as the background of a recording; the file made tells its sources
  const job = await fns.run('audio_job', { source: 'ext:3/007', folder: '3', name: '010', music: { source: song, volume: 40, intro: 5 } });
  await fns.run('publish_draft', { ids: [job.drafts[0].draft], overwrite: true });
  const t = await fns.run('check_target', { folder: '3', name: '010' });
  assert.equal(t.made_by_us[0].how.music.source, song);
  assert.equal(t.made_by_us[0].how.source, 'ext:3/007');
  // another client cannot use it
  const other = callFunctions(env, { cfg: { webSearch: false, musicEnabled: false }, phone: '0509990000', systems: await systemsFor(env, { phone: '0501230000' }), fetchImpl: y.fetchImpl });
  await assert.rejects(other.run('read_material', { id: +song.slice(4) }), /לא נמצא/);
  // the admin page: the client's materials, and a text added there
  const token = await loginToken(env);
  assert.equal((await admin(env, 'GET', 'phones/0501230000/materials', null, token, y.fetchImpl)).data.length, 2);
  assert.equal((await admin(env, 'POST', 'phones/0501230000/materials', { name: 'נוסח', text: 'שלום' }, token, y.fetchImpl)).status, 201);
  await fns.run('update_material', { id: +words.slice(4), delete: true });
  assert.equal((await fns.run('list_materials', {})).materials.length, 2);
});

test('tzintukim: work already over -> said now, no ring; a list of the client system only when allowed and confirmed; the admin sets e-mails and systems', async () => {
  globalThis.__wav = await import('../src/wav.js');
  const { env } = await setup();
  await putSetting(env, 'yemot_token', 'own:pw');
  const rung = [];
  const f = async (url) => {
    const u = new URL(url); const action = u.pathname.split('/').pop();
    if (action === 'TzintukimListManagement') return new Response(JSON.stringify({ responseStatus: 'OK', lists: [{ listName: 'שיעורים', subscribers: 40 }], enteres: [{ phone: '0501230000' }] }));
    if (action === 'RunTzintuk') { rung.push(Object.fromEntries(u.searchParams)); return new Response('{"responseStatus":"OK","callsCount":40}'); }
    return new Response('{"responseStatus":"OK"}');
  };
  await env.DB.prepare(`INSERT INTO ai_systems (name, token, emails, phones, rules, created_at, updated_at) VALUES ('ס1', 'sys:pw', '', '', '{}', 1, 1)`).run();
  await env.DB.prepare(`INSERT INTO ai_phones (phone, name, system_ids, created_at, updated_at) VALUES ('0501230000', 'לקוח', '1', 1, 1)`).run();
  await env.DB.prepare(`INSERT INTO ai_media (phone, kind, prompt, status, path, at) VALUES ('0501230000', 'music', 'x', 'ready', '/aiq/m', ?)`).bind(Math.floor(Date.now() / 1000) - 20).run();
  const { systemsFor } = await import('../src/files.js');
  const fns = callFunctions(env, { cfg: { webSearch: false, musicEnabled: true }, phone: '0501230000', callId: 'c1', systems: await systemsFor(env, { phone: '0501230000' }), fetchImpl: f });
  const r = await fns.run('ring_me_when_ready', { what: 'השיר' });
  assert.equal(r.already_done, true);
  assert.equal((await env.DB.prepare(`SELECT COUNT(*) AS n FROM ai_notify`).first()).n, 0);
  await assert.rejects(fns.run('list_tzintuk', {}), /לא מותר/);
  await env.DB.prepare(`UPDATE ai_systems SET rules = '{"tzintuk":true}'`).run();
  const fns2 = callFunctions(env, { cfg: { webSearch: false }, phone: '0501230000', callId: 'c1', systems: await systemsFor(env, { phone: '0501230000' }), fetchImpl: f });
  assert.deepEqual((await fns2.run('list_tzintuk', {})).lists, [{ name: 'שיעורים', subscribers: 40 }]);
  assert.equal((await fns2.run('list_tzintuk', { list: 'שיעורים' })).needs_confirmation, true);
  assert.equal(rung.length, 0);
  assert.equal((await fns2.run('list_tzintuk', { list: 'שיעורים', transfer_to: "none", confirmed: true })).sent, true);
  assert.equal(rung[0].phones, 'tzl:שיעורים');
  // the admin by phone: the client's e-mail and systems, and a tzintuk now
  const adm = callFunctions(env, { cfg: { webSearch: false }, admin: true, phone: '0500000001', callId: 'c2', fetchImpl: f });
  const s = await adm.run('set_phone', { phone: 'לקוח', add_email: 'Client@Example.com', systems: ['ס1'] });
  assert.equal(s.emails, 'client@example.com');
  assert.deepEqual(s.systems, ['ס1']);
  assert.equal((await adm.run('send_tzintuk', { phone: '0501230000' })).sent, true);
  assert.equal(rung[1].phones, 'tzl:0501230000');
});

test('the tool runner: the admin runs a client tool by hand; a wrong take number lists the real ones', async () => {
  globalThis.__wav = await import('../src/wav.js');
  const { env } = await setup();
  const token = await loginToken(env);
  const y = fakeYemot();
  await putSetting(env, 'yemot_token', '0770000000:pw');
  await env.DB.prepare(`INSERT INTO ai_systems (name, token, emails, phones, created_at, updated_at) VALUES ('בית', '0770000000:pw', '', '', 1, 1)`).run();
  await env.DB.prepare(`INSERT INTO ai_phones (phone, system_ids, created_at, updated_at) VALUES ('0507771111', '1', 1, 1)`).run();
  await env.DB.prepare(`INSERT INTO ai_takes (phone, call_id, q_name, path, at) VALUES ('0507771111', 'c1', 'q2', '/3/007', 1)`).run();
  const call = (method, path, body) => handleAdmin(new Request('https://x/api/' + path, { method, headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }), env, path.split('?')[0], { fetchImpl: y.fetchImpl });
  const d = await (await call('GET', 'tools?phone=0507771111')).json();
  assert.ok(d.declarations.some((x) => x.name === 'audio_job'));
  const listed = await (await call('POST', 'tools/run', { phone: '0507771111', name: 'list_folder', args: { folder: '3' } })).json();
  assert.equal(listed.ok, true);
  assert.deepEqual(listed.result.files.map((x) => x.name), ['000.wav', '007.wav']);
  const bad = await (await call('POST', 'tools/run', { phone: '0507771111', name: 'audio_job', args: { source: 'take:99', folder: '3' } })).json();
  assert.equal(bad.ok, false);
  assert.match(bad.error, /take:1/);
  assert.equal((await call('POST', 'tools/run', { phone: '0507771111', name: 'no_such', args: {} })).status, 400);
});

test('scheduled tzintukim: once at a time or every week, as a task in the system; listed and cancelled', async () => {
  const { tzintukTime, israelNow } = await import('../src/tzintuk.js');
  const now = { year: 2026, month: 12, day: 15, hour: 10, minute: 0 };
  assert.deepEqual(tzintukTime('2026-12-16 20:30', null, now).fields, { year: '2026', month: '12', day: '16', hour: '20', minute: '30', ifAnyDay: '1' });
  assert.throws(() => tzintukTime('2026-12-15 09:00', null, now), /כבר עבר/);
  assert.throws(() => tzintukTime('2026-02-30 09:00', null, now), /לא קיים/);
  assert.throws(() => tzintukTime('מחר', null, now), /לא תקין/);
  const weekly = tzintukTime('8:05', [0, 3], now);
  assert.equal(weekly.fields.days, '{"0":1,"1":0,"2":0,"3":1,"4":0,"5":0,"6":0}');
  assert.match(weekly.text, /ראשון, רביעי/);
  assert.ok(israelNow().year >= 2026);
  const { env } = await setup();
  const made = [], deleted = [];
  const tasks = [{ id: 7, type: 'RunTzintuk', description: 'צינתוק', nextRun: '2027-01-01 20:30', active: 1 }, { id: 8, type: 'SendSMS' }];
  const f = async (url) => {
    const u = new URL(url); const action = u.pathname.split('/').pop();
    if (action === 'TzintukimListManagement') return new Response(JSON.stringify({ responseStatus: 'OK', lists: [{ listName: 'שיעורים', subscribers: 40 }] }));
    if (action === 'CreateTask') { made.push(Object.fromEntries(u.searchParams)); return new Response('{"responseStatus":"OK","jobId":7}'); }
    if (action === 'GetTasks') return new Response(JSON.stringify({ responseStatus: 'OK', tasks }));
    if (action === 'DeleteTask') { deleted.push(u.searchParams.get('TaskId')); return new Response('{"responseStatus":"OK","status":1}'); }
    if (action === 'RunTzintuk') throw new Error('must not ring now');
    return new Response('{"responseStatus":"OK"}');
  };
  await env.DB.prepare(`INSERT INTO ai_systems (name, token, emails, phones, rules, created_at, updated_at) VALUES ('ס1', 'sys:pw', '', '', '{"tzintuk":true}', 1, 1)`).run();
  await env.DB.prepare(`INSERT INTO ai_phones (phone, name, system_ids, created_at, updated_at) VALUES ('0501230000', 'לקוח', '1', 1, 1)`).run();
  const { systemsFor } = await import('../src/files.js');
  const fns = callFunctions(env, { cfg: { webSearch: false }, phone: '0501230000', callId: 'c1', systems: await systemsFor(env, { phone: '0501230000' }), fetchImpl: f });
  const when = `${israelNow().year + 1}-01-01 20:30`;
  const ask = await fns.run('list_tzintuk', { list: 'שיעורים', when });
  assert.equal(ask.needs_confirmation, true);
  assert.match(ask.when, /20:30/);
  assert.equal(made.length, 0);
  await assert.rejects(fns.run('list_tzintuk', { list: 'שיעורים', when: '2020-01-01 10:00', confirmed: true }), /כבר עבר/);
  const r = await fns.run('list_tzintuk', { list: 'שיעורים', when, caller_id: '04-3132739', confirmed: true });
  assert.equal(r.scheduled, true);
  assert.deepEqual([made[0].taskType, made[0].typeList, made[0].toList, made[0].checkIsKodesh, made[0].hour, made[0].minute], ['RunTzintuk', 'tzl', 'שיעורים', '1', '20', '30']);
  assert.equal(made[0].callerId, '043132739');
  // Yemot refuses: the failure is in the system's activity log, with Yemot's answer
  const fail = callFunctions(env, { cfg: { webSearch: false }, phone: '0501230000', callId: 'c1', systems: await systemsFor(env, { phone: '0501230000' }), fetchImpl: async (url, o) => (/CreateTask/.test(url) ? new Response('{"responseStatus":"ERROR","message":"Caller id not approved"}') : f(url, o)) });
  await assert.rejects(fail.run('list_tzintuk', { list: 'שיעורים', when, confirmed: true }), /זיהוי היוצא/);
  const logged = await env.DB.prepare(`SELECT kind, detail FROM ai_sys_log WHERE kind = 'tzfail'`).first();
  assert.match(logged.detail, /בלי זיהוי יוצא: ימות המשיח: Caller id not approved$/);
  assert.deepEqual((await fns.run('list_tzintuk', { action: 'scheduled' })).scheduled.map((t) => t.task), [7]);
  assert.equal((await fns.run('list_tzintuk', { action: 'cancel', task_id: 7 })).needs_confirmation, true);
  await assert.rejects(fns.run('list_tzintuk', { action: 'cancel', task_id: 8, confirmed: true }), /אין צינתוק מתוזמן/);
  assert.equal((await fns.run('list_tzintuk', { action: 'cancel', task_id: 7, confirmed: true })).cancelled, 7);
  assert.deepEqual(deleted, ['7']);
});

test('system guide: the admin writes how a system works, the AI gets it and is told to ask about the extra steps', async () => {
  const { env } = await setup();
  await env.DB.prepare(`INSERT INTO ai_systems (name, token, emails, phones, rules, created_at, updated_at) VALUES ('היכל', 'sys:pw', '', '', '{}', 1, 1)`).run();
  await env.DB.prepare(`INSERT INTO ai_phones (phone, name, system_ids, created_at, updated_at) VALUES ('0501230000', 'לקוח', '1', 1, 1)`).run();
  const adm = callFunctions(env, { cfg: { webSearch: false }, admin: true, phone: '0500000001', callId: 'c2' });
  const guide = 'הודעה לכולם: להעלות ל-1/1 ול-1/2, וצינתוק לרשימה 1 ולרשימה 3.';
  assert.equal((await adm.run('set_system_guide', { system: 'היכל', guide })).saved, true);
  assert.equal((await adm.run('list_systems', {})).systems[0].guide, guide);
  const { systemsFor } = await import('../src/files.js');
  const fns = callFunctions(env, { cfg: { webSearch: false }, phone: '0501230000', callId: 'c1', systems: await systemsFor(env, { phone: '0501230000' }) });
  assert.ok(fns.note.includes(guide));
  assert.match(fns.note, /שאל אם לבצע את כולם/);
  assert.ok(!fns.declarations.some((d) => d.name === 'set_system_guide')); // a client cannot change it
});

test('a line inside another system: its paths are under its extension, its own lists and caller id', async () => {
  const { underRoot, extUnderRoot } = await import('../src/files.js');
  const line = { rules: JSON.stringify({ root: '6' }) };
  assert.equal(underRoot(line, '1'), '6/1');
  assert.equal(underRoot(line, '/'), '6');
  assert.equal(underRoot(line, '6/1'), '6/1');
  assert.equal(underRoot({ rules: '{}' }, '1'), '1');
  assert.equal(extUnderRoot(line, 'ext:1/000'), 'ext:6/1/000');
  assert.equal(extUnderRoot(line, 'take:3'), 'take:3');
  const { env } = await setup();
  const seen = [], rung = [];
  const f = async (url) => {
    const u = new URL(url); const action = u.pathname.split('/').pop();
    if (action === 'GetIVR2Dir') { seen.push(u.searchParams.get('path')); return new Response(JSON.stringify({ responseStatus: 'OK', files: [], messages: [] })); }
    if (action === 'TzintukimListManagement') return new Response(JSON.stringify({ responseStatus: 'OK', lists: [{ listName: '1', subscribers: 48 }, { listName: '6', subscribers: 9 }] }));
    if (action === 'RunTzintuk') { rung.push(Object.fromEntries(u.searchParams)); return new Response('{"responseStatus":"OK"}'); }
    return new Response('{"responseStatus":"OK"}');
  };
  await env.DB.prepare(`INSERT INTO ai_systems (name, token, emails, phones, rules, created_at, updated_at) VALUES ('היכל', 'same:pw', '', '', '{"tzintuk":true}', 1, 1)`).run();
  await env.DB.prepare(`INSERT INTO ai_systems (name, token, emails, phones, rules, created_at, updated_at) VALUES ('צפת', 'same:pw', '', '', '{"tzintuk":true,"root":"6","lists":["6"],"callerId":"0770000006"}', 1, 1)`).run();
  await env.DB.prepare(`INSERT INTO ai_phones (phone, name, system_ids, created_at, updated_at) VALUES ('0501230000', 'לקוח', '1,2', 1, 1)`).run();
  const { systemsFor } = await import('../src/files.js');
  const fns = callFunctions(env, { cfg: { webSearch: false }, phone: '0501230000', callId: 'c1', systems: await systemsFor(env, { phone: '0501230000' }), fetchImpl: f });
  assert.match(fns.note, /"צפת" היא קו נפרד שנמצא בשלוחה 6 של המערכת "היכל"/);
  assert.match(fns.note, /במערכת "היכל": שלוחה 6 היא הקו "צפת"/);
  await fns.run('list_folder', { folder: '1', system: 'צפת' });
  await fns.run('list_folder', { folder: '1', system: 'היכל' });
  assert.deepEqual(seen, ['6/1', '1']);
  assert.deepEqual((await fns.run('list_tzintuk', { system: 'צפת' })).lists.map((x) => x.name), ['6']);
  await assert.rejects(fns.run('list_tzintuk', { system: 'צפת', list: '1', confirmed: true }), /אין רשימה בשם 1/);
  await fns.run('list_tzintuk', { system: 'צפת', list: '6', transfer_to: "none", confirmed: true });
  assert.deepEqual([rung[0].phones, rung[0].callerId], ['tzl:6', '0770000006']);
});

test('forms: a registration extension made by the AI, a key in a file leading to it, and a caller registering', async () => {
  const { handleForm } = await import('../src/forms.js');
  const { env } = await setup();
  globalThis.__aiBase = 'https://x/ai';
  const made = [], inis = { '6/1': 'type=playfile\ncontrol_play1=next' };
  const f = async (url) => {
    const u = new URL(url); const action = u.pathname.split('/').pop();
    const path = (u.searchParams.get('path') || '').replace(/^\/+/, '');
    if (action === 'GetIVR2Dir') {
      if (path === '6/1') return new Response(JSON.stringify({ responseStatus: 'OK', extIni: { type: 'playfile' }, files: [{ name: '012.wav' }], messages: [] }));
      if (path === '6/2') return new Response(JSON.stringify({ responseStatus: 'OK', extIni: { type: 'playfile' }, files: [{ name: '000.wav' }], messages: [] }));
      return new Response(JSON.stringify({ responseStatus: 'ERROR', message: 'not found' }));
    }
    if (action === 'UpdateExtension') { made.push(Object.fromEntries(u.searchParams)); return new Response('{"responseStatus":"OK"}'); }
    if (action === 'GetTextFile') { const w = u.searchParams.get('what').replace(/^ivr2:|\/ext\.ini$/g, ''); return new Response(JSON.stringify(inis[w] != null ? { responseStatus: 'OK', contents: inis[w] } : { responseStatus: 'ERROR' })); }
    if (action === 'UploadTextFile') { inis[u.searchParams.get('what').replace(/^ivr2:|\/ext\.ini$/g, '')] = u.searchParams.get('contents'); return new Response('{"responseStatus":"OK"}'); }
    return new Response('{"responseStatus":"OK"}');
  };
  await env.DB.prepare(`INSERT INTO ai_systems (name, token, emails, phones, rules, created_at, updated_at) VALUES ('צפת', 'same:pw', '', '', '{"root":"6","forms":true}', 1, 1)`).run();
  await env.DB.prepare(`INSERT INTO ai_phones (phone, name, system_ids, created_at, updated_at) VALUES ('0501230000', 'לקוח', '1', 1, 1)`).run();
  const { systemsFor } = await import('../src/files.js');
  const fns = callFunctions(env, { cfg: { webSearch: false }, phone: '0501230000', callId: 'c1', systems: await systemsFor(env, { phone: '0501230000' }), fetchImpl: f });
  const questions = [{ kind: 'record', prompt: 'אמרו את שמכם', label: 'שם' }, { kind: 'digits', prompt: 'כמה מקומות', label: 'מקומות', min: 1, max: 2 }];
  await assert.rejects(fns.run('create_form', { folder: '1/1', title: 'הסעה', questions }), /אין לך הרשאה/); // a special permission
  await env.DB.prepare(`UPDATE ai_phones SET can_forms = 1 WHERE phone = '0501230000'`).run();
  await assert.rejects(fns.run('create_form', { folder: '2', title: 'הסעה', questions }), /בשימוש/); // 6/2 has files
  const plan = await fns.run('create_form', { folder: '1/1', title: 'הרשמה להסעה', questions });
  assert.equal(plan.needs_confirmation, true);
  assert.equal(plan.folder, '/6/1/1');
  assert.equal(made.length, 0);
  const r = await fns.run('create_form', { folder: '1/1', title: 'הרשמה להסעה', questions, done: 'נרשמתם להסעה', confirmed: true });
  assert.equal(r.created, true);
  assert.equal(made[0].path, 'ivr2:6/1/1');
  assert.equal(made[0].type, 'api');
  // no query in the link (Yemot adds its own "?Api…"): the form and its secret go as api_add_N
  assert.equal(made[0].api_link, 'https://x/ai/form');
  assert.match(made[0].api_add_0, /^f=\d+$/);
  assert.match(made[0].api_add_1, /^k=[0-9a-f]{24}$/);
  const link = new URL(`https://x/ai/form?${made[0].api_add_0}&${made[0].api_add_1}`);
  // an extension made before: the secret came with "?Api…" glued to it
  assert.match(await (await handleForm(new Request('https://x'), env, { f: link.searchParams.get('f'), k: `${link.searchParams.get('k')}?ApiPhone=0529990000`, ApiPhone: '0529990000', ApiCallId: 'call0' })).text(), /^read=/);
  // the key in the message file
  assert.equal((await fns.run('file_key_action', { folder: '1', file: '012', key: '1', goto: '1/1' })).needs_confirmation, true);
  await assert.rejects(fns.run('file_key_action', { folder: '1', file: '099', key: '1', goto: '1/1', confirmed: true }), /אין קובץ 099/);
  await fns.run('file_key_action', { folder: '1', file: '012', key: '1', goto: '1/1', confirmed: true });
  assert.equal(inis['6/1'], 'type=playfile\ncontrol_play1=next\nplayfile_012_control_play_1=go_to_folder\nplayfile_012_control_play_1_goto=/6/1/1');
  // a caller registers
  const call = async (extra) => (await handleForm(new Request('https://x'), env, { f: link.searchParams.get('f'), k: link.searchParams.get('k'), ApiPhone: '0529990000', ApiCallId: 'call1', ...extra })).text();
  assert.match(await call({}), /^read=t-אמרו את שמכם.*=f0,no,record,\/6\/1\/1\/rec,call1_0,/);
  assert.match(await call({ f0: '' }), /^read=t-כמה מקומות=f1,no,2,1,/);
  assert.match(await call({ f0: '', f1: '3' }), /נרשמתם להסעה.*מספר אישור 1&go_to_folder=\/6\/1$/);
  assert.match(await (await handleForm(new Request('https://x'), env, { f: link.searchParams.get('f'), k: link.searchParams.get('k'), ApiPhone: '0529990000', ApiCallId: 'call2' })).text(), /כבר נרשמתם מספר אישור 1/);
  assert.match(await (await handleForm(new Request('https://x'), env, { f: link.searchParams.get('f'), k: 'wrong' })).text(), /לא זמינה/);
  const e = await fns.run('form_entries', { form: r.form });
  assert.equal(e.entries, 1);
  assert.deepEqual(e.list[0].answers, { שם: '6/1/1/rec/call1_0', מקומות: '3' });
  assert.equal((await fns.run('list_forms', {})).forms[0].entries, 1);
});

test('forms: opening and closing times in Israel time, and the list as a file', async () => {
  const { israelTime, formState, entriesCsv } = await import('../src/forms.js');
  assert.equal(israelTime('2026-12-16 20:30'), Date.UTC(2026, 11, 16, 18, 30) / 1000); // winter: +2
  assert.equal(israelTime('2026-07-01 08:00'), Date.UTC(2026, 6, 1, 5, 0) / 1000); // summer: +3
  assert.throws(() => israelTime('מחר'), /זמן לא תקין/);
  const f = { active: 1, opens_at: 100, closes_at: 200, max_entries: 2 };
  assert.match(formState(f, 0, 50).why, /תיפתח/);
  assert.equal(formState(f, 1, 150).open, true);
  assert.match(formState(f, 2, 150).why, /מלאה/);
  assert.match(formState(f, 0, 250).why, /נסגרה/);
  assert.match(formState({ ...f, active: 0 }, 0, 150).why, /סגורה/);
  const csv = entriesCsv({ questions: JSON.stringify([{ label: 'מקומות' }]) }, [{ number: 1, phone: '0500000000', at: 1, answers: { 'מקומות': '2' } }]);
  assert.ok(csv.startsWith('﻿"מספר אישור","טלפון","תאריך","מקומות"'));
  assert.match(csv, /"1","0500000000",".*","2"$/);
});

test('a take: what was said in it is written down and shown to the AI, which never guesses its content', async () => {
  const { env } = await setup();
  const { saveTake, transcribeTake } = await import('../src/files.js');
  const { clientFiles } = await import('../src/ivr.js');
  const { encodeWav } = await import('../src/wav.js');
  env.YEMOT_TOKEN = 'own:pw';
  const id = await saveTake(env, { phone: '0501230000', callId: 'c9', qName: 'q3', path: '/aiq/c9_3' });
  const wav = encodeWav(new Float32Array(8000 * 2), 8000);
  const f = async (url) => {
    if (String(url).includes('generativelanguage')) return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: 'מזל טוב לרגל החתונה' }] } }] }));
    return new Response(wav);
  };
  await transcribeTake(env, id, f);
  const row = await env.DB.prepare(`SELECT text FROM ai_takes WHERE id = ?`).bind(id).first();
  assert.equal(row.text, '2 שנ׳: מזל טוב לרגל החתונה');
  const lines = (await clientFiles(env, '0501230000', { callId: 'c9' })).join('\n');
  assert.match(lines, /נאמר בה: "2 שנ׳: מזל טוב לרגל החתונה"/);
  assert.match(lines, /אינו ההקלטה/);
});

test('listening reports from Yemot logs, and distribution lists by their number in the system', async () => {
  const { lengthSec, lastDays, listeningRows, listeningReport, templates, addToTemplate, removeFromTemplate } = await import('../src/stats.js');
  assert.equal(lengthSec('0:1:05'), 65);
  assert.deepEqual(lastDays(3, '2026-12-14'), ['2026-12-14', '2026-12-13', '2026-12-12']);
  const day = [
    { Folder: '6/1', Current: '012', Phone: '0501110000', TimeTotal: '36', FileLength: '0:0:36', PositionStop: '-1' },
    { Folder: '6/1', Current: '012', Phone: '0501110000', TimeTotal: '5', FileLength: '0:0:36', PositionStop: '4480' },
    { Folder: '6/1', Current: '012', Phone: '0502220000', TimeTotal: '10', FileLength: '0:0:36', PositionStop: '10000' },
    { Folder: '1/1', Current: '1180', Phone: '0503330000', TimeTotal: '30', FileLength: '0:0:30', PositionStop: '-1' },
  ];
  const calls = [], tpl = [{ templateId: 20, description: 'ב' }, { templateId: 10, description: 'א', entriesCount: 1 }];
  let entries = [{ rowid: 7, phone: '0504440000', name: 'x', blocked: false }];
  const f = async (url) => {
    const u = new URL(url); const a = u.pathname.split('/').pop(); calls.push([a, Object.fromEntries(u.searchParams)]);
    if (a === 'RenderYMGRFile') return new Response(JSON.stringify(u.searchParams.get('wath').includes('2026-12-14') ? { responseStatus: 'OK', data: day } : { responseStatus: 'ERROR' }));
    if (a === 'GetTemplates') return new Response(JSON.stringify({ responseStatus: 'OK', templates: tpl }));
    if (a === 'GetTemplateEntries') return new Response(JSON.stringify({ responseStatus: 'OK', entries }));
    return new Response('{"responseStatus":"OK"}');
  };
  const { rows, any } = await listeningRows('t', ['2026-12-14', '2026-12-13'], f);
  assert.equal(any, true); assert.equal(rows.length, 4);
  // a line inside a system (root 6): only its folders, shown in its own numbering
  const rep = listeningReport(rows, { folder: '6', below: true, root: '6', subscribers: new Set(['0501110000', '0509990000']) });
  assert.equal(rep.plays, 3); assert.equal(rep.listeners, 2);
  assert.equal(rep.files[0].folder, '/1'); assert.equal(rep.files[0].to_the_end, 1);
  assert.deepEqual(rep.subscribers, { total: 2, listened: 1, not_listened: 1 });
  // lists by number: the order of their ids (as ext.ini counts them)
  assert.deepEqual((await templates('t', f)).map((x) => [x.number, x.id, x.name]), [['1', 10, 'א'], ['2', 20, 'ב']]);
  assert.deepEqual(await addToTemplate('t', 10, '0504440000', '', f), { already: true });
  assert.deepEqual(await addToTemplate('t', 10, '0505550000', 'חדש', f), { added: true, unblocked: false });
  assert.deepEqual(calls.at(-1), ['UpdateTemplateEntry', { token: 't', templateId: '10', phone: '0505550000', name: 'חדש' }]);
  assert.deepEqual(await removeFromTemplate('t', 10, '0504440000', f), { removed: true });
  assert.deepEqual(calls.at(-1), ['UpdateTemplateEntries', { token: 't', templateId: '10', rowids: '7', action: 'delete' }]);
  entries = [{ rowid: 8, phone: '0506660000', blocked: true }];
  assert.deepEqual(await addToTemplate('t', 10, '0506660000', '', f), { added: false, unblocked: true });
  assert.deepEqual(calls.at(-1)[1], { token: 't', templateId: '10', rowid: '8', blocked: '0' });
});

test('a transcript stopped by Gemini\'s filter: asked once more, and if still stopped the take is marked fine, not empty, and logged', async () => {
  const { env } = await setup();
  const { saveTake, transcribeTake } = await import('../src/files.js');
  const { clientFiles } = await import('../src/ivr.js');
  const { encodeWav } = await import('../src/wav.js');
  env.YEMOT_TOKEN = 'own:pw';
  await env.DB.prepare(`INSERT INTO ai_systems (name, token, emails, phones, rules, created_at, updated_at) VALUES ('ס', 's:pw', '', '', '{}', 1, 1)`).run();
  await env.DB.prepare(`INSERT INTO ai_phones (phone, name, system_ids, created_at, updated_at) VALUES ('0501230000', 'x', '1', 1, 1)`).run();
  const wav = encodeWav(new Float32Array(8000 * 3), 8000);
  const answers = [];
  const f = async (url, init) => {
    if (String(url).includes('generativelanguage')) {
      const body = JSON.parse(init.body);
      assert.equal(body.safetySettings[0].threshold, 'BLOCK_ONLY_HIGH');
      return new Response(JSON.stringify(answers.shift()));
    }
    return new Response(wav);
  };
  const blocked = { candidates: [{ finishReason: 'SAFETY', content: { parts: [] } }] };
  // stopped, then passes when asked again
  answers.push(blocked, { candidates: [{ finishReason: 'STOP', content: { parts: [{ text: 'הקישו 1 ואחר כך 2' }] } }] });
  const a = await saveTake(env, { phone: '0501230000', callId: 'c1', qName: 'q3', path: '/aiq/c1_3' });
  assert.equal(await transcribeTake(env, a, f), 'הקישו 1 ואחר כך 2');
  // stopped twice: kept as fine, logged
  answers.push(blocked, blocked);
  const b = await saveTake(env, { phone: '0501230000', callId: 'c1', qName: 'q5', path: '/aiq/c1_5' });
  assert.equal(await transcribeTake(env, b, f), null);
  const row = await env.DB.prepare(`SELECT text FROM ai_takes WHERE id = ?`).bind(b).first();
  assert.match(row.text, /^3 שנ׳: \(לא תומלל, SAFETY\. ההקלטה קיימת ותקינה/);
  const log = await env.DB.prepare(`SELECT * FROM ai_sys_log WHERE kind = 'aiissue'`).first();
  assert.equal(log.system_id, 1); assert.match(log.detail, /transcribe: הקלטה take:\d+ \(3 שנ׳\): התמלול נכשל, SAFETY/);
  const lines = (await clientFiles(env, '0501230000', { callId: 'c1' })).join('\n');
  assert.match(lines, /אל תבקש להקליט אותה שוב/);
});

test('admin: who is on the AI line now (only calls inside the AI extension), and a client material uploaded as a file', async () => {
  const { env } = await setup();
  const token = await loginToken(env);
  env.YEMOT_TOKEN = 'own:pw';
  await env.DB.prepare(`INSERT INTO ai_settings (key, value) VALUES ('ai_ext', '10')`).run().catch(() => env.DB.prepare(`UPDATE ai_settings SET value = '10' WHERE key = 'ai_ext'`).run());
  await env.DB.prepare(`INSERT INTO ai_phones (phone, name, created_at, updated_at) VALUES ('0501230000', 'לקוח', 1, 1)`).run();
  const now = Date.now();
  await env.DB.prepare(`INSERT INTO ai_messages (call_id, q_name, phone, question, answer, status, ms, tokens, at) VALUES ('c', 'q1', '0501230000', 'מה השעה', 'עשר', 'ok', 1, 1, ?)`).bind(Math.round(now / 1000)).run();
  const f = async (url) => {
    if (String(url).includes('GetCallsStatus')) return new Response(JSON.stringify({ responseStatus: 'OK', calls: [
      { callId: 'a', callData: { status: 'IVRRunning', callerIdNum: '0501230000', startTime: now - 30000, path: '10' }, callTime: 30 },
      { callId: 'b', callData: { status: 'IVRRunning', callerIdNum: '0509990000', startTime: now, path: '3/1' }, callTime: 5 },
    ] }));
    throw new Error('unexpected ' + url);
  };
  const r = await admin(env, 'GET', 'live', null, token, f);
  assert.equal(r.status, 200);
  assert.equal(r.data.count, 1); assert.equal(r.data.other, 1);
  assert.deepEqual([r.data.calls[0].phone, r.data.calls[0].name, r.data.calls[0].questions, r.data.calls[0].last_q], ['0501230000', 'לקוח', 1, 'מה השעה']);
  // a WAV file from the page goes into the client's materials
  const { encodeWav } = await import('../src/wav.js');
  const wav = encodeWav(new Float32Array(8000), 8000);
  const up = async (url) => (String(url).includes('UploadFile') ? new Response('{"responseStatus":"OK","path":"x"}') : new Response('{"responseStatus":"OK"}'));
  const m = await admin(env, 'POST', 'phones/0501230000/materials', { filename: 'עוד ישמע.wav', mime: 'audio/wav', data: Buffer.from(wav).toString('base64') }, token, up);
  assert.equal(m.status, 201);
  const row = await env.DB.prepare(`SELECT * FROM ai_library WHERE id = ?`).bind(m.data.id).first();
  assert.deepEqual([row.phone, row.kind, row.name, row.origin, row.seconds], ['0501230000', 'audio', 'עוד ישמע', 'admin', 1]);
});

test('admin page: continue an ended conversation as the client, saved in the same conversation; the live version', async () => {
  const { env, key } = await setup();
  const token = await loginToken(env);
  const sent = [];
  const f = fakeGemini(sent);
  const base = { key, ApiPhone: '0507777777', ApiCallId: 'callW' };
  await call(env, base, f);
  await call(env, { ...base, q1: 'תעלה את ההקלטה' }, f);
  const k = 'callW#0';
  const r = await admin(env, 'POST', 'conversations/continue', { k, question: 'תמשיך ותעלה' }, token, f);
  assert.equal(r.status, 200);
  assert.match(r.data.answer, /^תשובה 2/);
  const sys = sent[1].body.systemInstruction.parts[0].text;
  assert.match(sys, /המשך מהאתר/);
  assert.equal(sent[1].body.contents.length, 3); // the call's question and answer, then the new request
  const names = (sent[1].body.tools || []).flatMap((t) => t.functionDeclarations || []).map((d) => d.name);
  assert.ok(!names.includes('end_call') && !names.includes('start_recording'));
  const th = (await admin(env, 'GET', 'conversations/thread?k=' + encodeURIComponent(k), null, token)).data;
  assert.equal(th.rows.length, 2);
  assert.equal(th.rows[1].speaker, 'מנהל מהאתר');
  assert.equal(th.rows[1].phone, '0507777777');
  assert.equal((await admin(env, 'POST', 'conversations/continue', { k: 'nope#0', question: 'x' }, token, f)).status, 404);
  assert.equal((await admin(env, 'POST', 'conversations/continue', { k, question: 'x' }, null, f)).status, 401);
  const v = await admin(env, 'GET', 'version', null, token);
  assert.equal(v.status, 200);
  assert.ok('deployed_at' in v.data && 'number' in v.data);
});

test('version numbers: each deploy gets the next number, the same deploy keeps its number', async () => {
  const { env } = await setup();
  const token = await loginToken(env);
  env.CF_VERSION_METADATA = { id: 'v-a', timestamp: '2026-12-16T10:00:00Z' };
  const a = (await admin(env, 'GET', 'version', null, token)).data.number;
  assert.equal((await admin(env, 'GET', 'version', null, token)).data.number, a);
  env.CF_VERSION_METADATA = { id: 'v-b', timestamp: '2026-12-16T11:00:00Z' };
  const b = await admin(env, 'GET', 'version', null, token);
  assert.equal(b.data.number, a + 1);
  assert.deepEqual(b.data.history.map((h) => h.n), [a + 1, a]);
});

test('the server stopped in the middle of a question: on re-entry the caller hears it failed and can ask another', async () => {
  const { env, key } = await setup();
  const sent = [];
  const f = fakeGemini(sent);
  const base = { key, ApiPhone: '0506666666', ApiCallId: 'callC' };
  await call(env, base, f);
  // as if the worker was killed while working on q1: marked busy, nothing saved
  await env.DB.prepare(`INSERT INTO ai_calls (call_id, from_id, base, restart, at, busy, busy_at) VALUES ('callC', 0, 0, 0, 0, 1, 0) ON CONFLICT(call_id) DO UPDATE SET busy = 1, busy_at = 0`).run();
  const back = await call(env, { ...base, q1: 'שאלה כבדה' }, f);
  assert.match(back, /t-אירעה תקלה בטיפול בבקשה הקודמת/);
  assert.match(back, /=q2,/);
  assert.equal(sent.length, 0); // the failed question is not tried again
  const next = await call(env, { ...base, q1: 'שאלה כבדה', q2: 'שאלה אחרת' }, f);
  assert.match(next, /^read=t-תשובה 1/);
  assert.equal(sent.length, 1);
  // a normal answer clears the mark
  const row = await env.DB.prepare(`SELECT busy FROM ai_calls WHERE call_id = 'callC'`).first();
  assert.equal(row.busy, null);
});

test('faults told as they were, "where did we stop" from the last conversation, an old cut answer not offered, list members', async () => {
  const { env, key } = await setup();
  const P = '0507772222', now = Math.floor(Date.now() / 1000);
  const add = (id, q, extra = {}) => env.DB.prepare(`INSERT INTO ai_messages (call_id, q_name, phone, question, answer, status, error, cut, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .bind(id, extra.q || 'q1', P, q, extra.answer || 'תשובה', extra.status || 'ok', extra.error || null, extra.cut ?? null, extra.at || now - 600).run();
  await add('old', 'תעלה פתיח', { cut: 1, at: now - 5000, answer: 'הפתיח הועלה. '.repeat(30) });
  await add('later', 'תוסיף כותרת להודעה בשלוחה 9', { at: now - 900 });
  await add('later', '(השאלה לא עובדה)', { q: 'q2', status: 'error', error: 'השרת נעצר באמצע הטיפול בשאלה (כנראה חריגה בזמן המעבד של Cloudflare)', at: now - 800 });
  const sent = [];
  const f = fakeGemini(sent);
  const greet = decodeURIComponent(await call(env, { key, ApiPhone: P, ApiCallId: 'now' }, f));
  assert.doesNotMatch(greet, /ניתקתם/); // the cut answer is older than the last conversation
  await call(env, { key, ApiPhone: P, ApiCallId: 'now', q1: 'איפה עצרנו?' }, f);
  const sys = sent.at(-1).body.systemInstruction.parts[0].text;
  assert.match(sys, /השרת נעצר פעם אחת באמצע טיפול/);
  assert.match(sys, /השאלה האחרונה שלו בשיחה קודמת \([^)]*\): "תוסיף כותרת להודעה בשלוחה 9"/);
  assert.doesNotMatch(sys, /ניתק באמצע התשובה/);
  assert.match(sys, /לעולם אל תמציא סיבה לתקלה/);
  const { tzintukEntries } = await import('../src/tzintuk.js');
  const y = async () => new Response(JSON.stringify({ responseStatus: 'OK', active: [{ phone: '0501110000', name: 'א' }], blocked: [{ phone: '0501110001', name: null }] }));
  assert.deepEqual(await tzintukEntries('t', 'admins', y), [{ phone: '0501110000', name: 'א' }, { phone: '0501110001', name: undefined, blocked: true }]);
});

test('songs from the web: only with the permission; a page with one file is saved to the materials, with several it asks which', async () => {
  globalThis.__wav = await import('../src/wav.js');
  const { env } = await setup();
  const y = fakeYemot();
  await putSetting(env, 'yemot_token', 'own:pw');
  const { saveWebAudio } = await import('../src/files.js');
  const { audioLinks } = await import('../src/songs.js');
  assert.deepEqual(audioLinks('<audio src="/a/song.mp3"></audio><a href="https://x.com/b.ogg">b</a><a href="/page">p</a>', 'https://site.com/x'), ['https://site.com/a/song.mp3', 'https://x.com/b.ogg']);
  const wav = globalThis.__wav.encodeWav(new Int16Array(8000).fill(1000), 8000);
  const web = async (url, opts) => {
    const u = String(url);
    if (u === 'https://songs.example/one') return new Response('<html><audio><source src="/files/ashreinu.mp3"></audio></html>', { headers: { 'content-type': 'text/html' } });
    if (u === 'https://songs.example/many') return new Response('<a href="/1.mp3">1</a><a href="/2.mp3">2</a>', { headers: { 'content-type': 'text/html' } });
    if (u.startsWith('https://songs.example/')) return new Response(wav, { headers: { 'content-type': 'audio/mpeg' } });
    return y.fetchImpl(url, opts);
  };
  const one = await saveWebAudio(env, { phone: '0501230000', url: 'https://songs.example/one', fetchImpl: web });
  assert.equal(one.saved, true);
  assert.equal(one.name, 'ashreinu');
  const lib = await env.DB.prepare(`SELECT origin, name FROM ai_library WHERE id = ?`).bind(+one.material.slice(4)).first();
  assert.deepEqual({ ...lib }, { origin: 'web', name: 'ashreinu' });
  const many = await saveWebAudio(env, { phone: '0501230000', url: 'https://songs.example/many', fetchImpl: web });
  assert.equal(many.choose, true);
  assert.equal(many.files.length, 2);
  assert.equal((await saveWebAudio(env, { phone: '0501230000', url: 'https://songs.example/many', pick: 2, name: 'שני', fetchImpl: web })).name, 'שני');
  const names = (o) => callFunctions(env, { cfg: { webSearch: true, musicEnabled: false }, phone: '0501230000', ...o }).declarations.map((d) => d.name);
  assert.ok(!names({}).includes('find_song'));
  assert.ok(names({ canDownload: true }).includes('find_song'));
  await assert.rejects(callFunctions(env, { cfg: {}, phone: '0501230000' }).run('find_song', { action: 'download', url: 'https://songs.example/one' }), /אין לך הרשאה/);
});

test('background work: on the line -> told at the next answer; hung up and on the list -> a tzintuk; a passing fault is retried', async () => {
  globalThis.__wav = await import('../src/wav.js');
  const { env } = await setup();
  const y = fakeYemot();
  await putSetting(env, 'yemot_token', 'own:pw');
  const P = '0507773333', now = Math.floor(Date.now() / 1000);
  const wav = globalThis.__wav.encodeWav(new Int16Array(8000).fill(1000), 8000);
  const rung = [];
  let flaky = 1;
  const web = async (url, opts) => {
    const u = new URL(String(url));
    if (u.hostname === 'songs.example') {
      if (u.pathname === '/flaky.mp3' && flaky-- > 0) throw new Error('fetch failed');
      return new Response(wav, { headers: { 'content-type': 'audio/mpeg' } });
    }
    const action = u.pathname.split('/').pop();
    if (action === 'TzintukimListManagement') return new Response(JSON.stringify({ responseStatus: 'OK', enteres: [{ phone: P }] }));
    if (action === 'RunTzintuk') { rung.push(Object.fromEntries(u.searchParams)); return new Response('{"responseStatus":"OK"}'); }
    return y.fetchImpl(url, opts);
  };
  const { startBackground, untoldWork, consume } = await import('../src/jobs.js');
  await env.DB.prepare(`INSERT INTO ai_calls (call_id, at) VALUES ('live', ?)`).bind(now).run();
  await startBackground(env, { fetchImpl: web }, { kind: 'song', phone: P, callId: 'live', what: 'הורדת שיר', payload: { from: 'https://songs.example/a.mp3', name: 'שיר א' } });
  assert.equal(rung.length, 0); // still on the line: no tzintuk
  const told = await untoldWork(env, P);
  assert.equal(told.length, 1);
  assert.match(told[0].summary, /שיר א.*נשמר בחומרים/);
  assert.equal((await untoldWork(env, P)).length, 0); // told once
  await env.DB.prepare(`UPDATE ai_calls SET ended = ? WHERE call_id = 'live'`).bind(now).run();
  await startBackground(env, { fetchImpl: web }, { kind: 'song', phone: P, callId: 'live', what: 'הורדת שיר', payload: { from: 'https://songs.example/b.mp3', name: 'שיר ב' } });
  assert.equal(rung.length, 1); // hung up and on the list: rung
  const n = await env.DB.prepare(`SELECT summary FROM ai_notify WHERE phone = ? AND status = 'sent'`).bind(P).first();
  assert.match(n.summary, /שיר ב/);
  // from the queue: a passing fault is retried, then it works
  const id = (await env.DB.prepare(`INSERT INTO ai_bg (phone, what, at, call_id, kind, payload, status) VALUES (?, 'הורדה', ?, 'live', 'song', ?, 'running')`).bind(P, now, JSON.stringify({ from: 'https://songs.example/flaky.mp3' })).run()).meta.last_row_id;
  const acts = [];
  const msg = (attempts) => ({ body: { id }, attempts, ack: () => acts.push('ack'), retry: () => acts.push('retry') });
  const realFetch = globalThis.fetch;
  globalThis.fetch = web;
  try {
    await consume({ messages: [msg(1)] }, env);
    await consume({ messages: [msg(2)] }, env);
  } finally { globalThis.fetch = realFetch; }
  assert.deepEqual(acts, ['retry', 'ack']);
  assert.equal((await env.DB.prepare(`SELECT status FROM ai_bg WHERE id = ?`).bind(id).first()).status, 'done');
});

test('a partial update of a phone keeps everything it does not send', async () => {
  const { env } = await setup();
  const token = await loginToken(env);
  await admin(env, 'PUT', 'phones/0507774444', { name: 'לקוח', status: 'allowed', max_q: 0, per_call: 100, instructions: 'הנחיה', instr_mode: 'replace', music_per_day: 0, topics: 'נושא', offer_cut: true }, token);
  await admin(env, 'PUT', 'phones/0507774444', { can_download: true }, token);
  const r = await env.DB.prepare(`SELECT * FROM ai_phones WHERE phone = '0507774444'`).first();
  assert.deepEqual([r.name, r.status, r.max_q, r.per_call, r.instructions, r.instr_mode, r.music_per_day, r.topics, r.offer_cut, r.can_download], ['לקוח', 'allowed', 0, 100, 'הנחיה', 'replace', 0, 'נושא', 1, 1]);
});

test('the phone page shows the special permissions as saved', async () => {
  const { env } = await setup();
  const token = await loginToken(env);
  await admin(env, 'PUT', 'phones/0507775555', { name: 'x', can_download: true, can_forms: true }, token);
  const p = (await admin(env, 'GET', 'phones/0507775555', null, token)).data;
  assert.equal(p.can_download, true);
  assert.equal(p.can_forms, true);
});

test('songs: a Drive folder is indexed and found by name; Drive files download; the log teaches which site works; the tab', async () => {
  globalThis.__wav = await import('../src/wav.js');
  const { env } = await setup();
  const token = await loginToken(env);
  const y = fakeYemot();
  await putSetting(env, 'yemot_token', 'own:pw');
  const S = await import('../src/songs.js');
  assert.deepEqual(S.driveLink('https://drive.google.com/drive/folders/1AbCdEfGhIjKlMnOp?usp=sharing'), { kind: 'folder', id: '1AbCdEfGhIjKlMnOp' });
  assert.deepEqual(S.driveLink('https://drive.google.com/file/d/1ZyXwVuTsRqPoNm/view?usp=drive_link'), { kind: 'file', id: '1ZyXwVuTsRqPoNm' });
  assert.equal(S.driveLink('https://example.com/a.mp3'), null);
  const wav = globalThis.__wav.encodeWav(new Int16Array(8000).fill(1000), 8000);
  const entry = (id, name, folder) => `<div class="flip-entry" id="entry-${id}"><a href="https://drive.google.com/${folder ? 'drive/folders' : 'file/d'}/${id}/view"><div class="flip-entry-title">${name}</div></a></div>`;
  const web = async (url, opts) => {
    const u = String(url);
    if (u.includes('embeddedfolderview?id=1RootFolder000')) return new Response(entry('1SongAaaaaaaa', 'ילד הפלא - בוני עולם.mp3') + entry('1SubFolder0000', 'חתונות', true));
    if (u.includes('embeddedfolderview?id=1SubFolder0000')) return new Response(entry('1SongBbbbbbbb', 'מחרוזת חופה.mp3') + entry('1Doc000000000', 'הוראות.pdf'));
    if (u.startsWith('https://drive.usercontent.google.com/download')) return new Response(wav, { headers: { 'content-type': 'audio/mpeg', 'content-disposition': 'attachment; filename="song.mp3"' } });
    if (u.startsWith('https://blocked.example/')) return new Response('no', { status: 403 });
    return y.fetchImpl(url, opts);
  };
  // the tab adds a Drive folder: indexed with its sub-folder, documents left out
  const add = await admin(env, 'POST', 'songs/sources', { url: 'https://drive.google.com/drive/folders/1RootFolder000', name: 'שירים של יענקי' }, token, web);
  assert.equal(add.data.indexing, true); // a folder is read in the background (here at once)
  const src = await env.DB.prepare(`SELECT files, folders, state FROM ai_song_sources WHERE id = ?`).bind(add.data.id).first();
  assert.deepEqual([src.files, src.folders, src.state], [2, 2, 'ready']);
  // the same folder by another address form is not added twice
  assert.equal((await admin(env, 'POST', 'songs/sources', { url: 'https://drive.google.com/drive/u/0/folders/1RootFolder000' }, token, web)).status, 400);
  // a private folder is said at once
  const priv = await admin(env, 'POST', 'songs/sources', { url: 'https://drive.google.com/drive/folders/1Private00000' }, token, async (u) => String(u).includes('1Private') ? new Response('<a href="https://accounts.google.com/ServiceLogin">x</a>') : web(u));
  assert.match(priv.data.indexed.error, /פרטית/);
  const found = await S.findInSources(env, 'ילד הפלא');
  assert.equal(found[0].name, 'ילד הפלא - בוני עולם.mp3');
  assert.equal((await S.findInSources(env, 'חופה'))[0].folder, 'חתונות/');
  // a Drive file downloads through Drive's download address
  const { saveWebAudio } = await import('../src/files.js');
  const got = await saveWebAudio(env, { phone: '0501230000', url: found[0].url, name: 'ילד הפלא', fetchImpl: web });
  assert.equal(got.saved, true);
  assert.equal(got.site, 'drive.google.com');
  // a blocked site (no browser here) is told, and written down
  await assert.rejects(saveWebAudio(env, { phone: '0501230000', url: 'https://blocked.example/song', fetchImpl: web }), /חוסם/);
  const fns = callFunctions(env, { cfg: { webSearch: false }, phone: '0501230000', canDownload: true, fetchImpl: web });
  await assert.rejects(fns.run('find_song', { action: 'download', url: 'https://blocked.example/x' }), /חוסם/);
  const exp = await S.siteExperience(env);
  assert.ok(exp.some((e) => e.site === 'drive.google.com' && e.ok === 1));
  assert.ok(exp.some((e) => e.site === 'blocked.example' && e.fail >= 1));
  // the search: our sources first, with what was learned (no web here)
  const sr = await fns.run('find_song', { action: 'search', query: 'מחרוזת חופה', web: false });
  assert.equal(sr.option_from_our_folders[0].name, 'מחרוזת חופה.mp3');
  assert.ok(sr.experience.some((x) => /blocked\.example: 0 הצליחו/.test(x)));
  // the tab shows sources, experience and the log; a source counts its downloads
  const tab = (await admin(env, 'GET', 'songs', null, token)).data;
  assert.equal(tab.sources.find((x) => x.id === add.data.id).ok, 1);
  assert.ok(tab.log.length >= 3);
  // from the page, as in a call: the AI searches (here our folders), and a button downloads into a chosen client's materials
  let turns = 0;
  const withAi = async (url, opts) => {
    if (!String(url).includes('generativelanguage')) return web(url, opts);
    turns++;
    const parts = turns === 1 ? [{ functionCall: { name: 'find_song', args: { action: 'search', query: 'מחרוזת חופה', web: false } } }] : [{ text: 'מצאתי את מחרוזת חופה בתיקייה חתונות' }];
    return new Response(JSON.stringify({ candidates: [{ content: { role: 'model', parts } }], usageMetadata: { totalTokenCount: 5 } }), { headers: { 'Content-Type': 'application/json' } });
  };
  const asked = (await admin(env, 'POST', 'songs/ask', { q: 'יש מחרוזת חופה?', phone: '0501230000' }, token, withAi)).data;
  assert.match(asked.answer, /מחרוזת חופה/);
  assert.equal(asked.found.folders[0].name, 'מחרוזת חופה.mp3');
  const dl = (await admin(env, 'POST', 'songs/download', { url: asked.found.folders[0].url, name: 'מחרוזת חופה', phone: '0501230000' }, token, web)).data;
  assert.equal(dl.saved, true);
  const kept = await env.DB.prepare(`SELECT phone, origin FROM ai_library WHERE id = ?`).bind(Number(dl.material.slice(4))).first();
  assert.deepEqual([kept.phone, kept.origin], ['0501230000', 'web']);
  assert.equal((await admin(env, 'POST', 'songs/ask', { q: '' }, token, withAi)).status, 400);
});

test('deleting a file: only a file, only after confirmation, and a copy is kept first; never an extension or settings', async () => {
  globalThis.__wav = await import('../src/wav.js');
  const { env } = await setup();
  const y = fakeYemot();
  y.files.set('/1/M0000.wav', y.files.get('/3/000.wav'));
  const { fileTools } = await import('../src/tools.js');
  const system = { id: 1, name: 'היכל', token: '0770000000:pw', rules: JSON.stringify({ deny: ['5'] }) };
  await putSetting(env, 'yemot_token', '0770000000:pw');
  const t = fileTools(env, { system, phone: '0501110000', via: 'phone', who: '0501110000', fetchImpl: y.fetchImpl });
  const ask = await t.run('delete_file', { folder: '1', name: 'M0000' });
  assert.equal(ask.needs_confirmation, true);
  assert.equal(ask.what, 'הפתיח של השלוחה');
  assert.ok(y.files.has('/1/M0000.wav') && !y.calls.includes('FileAction')); // nothing yet
  await assert.rejects(t.run('delete_file', { folder: '1', name: 'ext.ini', confirmed: true }), /לא נמחקים/);
  await assert.rejects(t.run('delete_file', { folder: '', name: '1', confirmed: true }).then((r) => { if (!r.deleted) throw new Error('לא נמחקים'); }), /לא נמחקים/); // an extension is not a file
  await assert.rejects(t.run('delete_file', { folder: '5', name: '000', confirmed: true }), /חסום/);
  const no = await t.run('delete_file', { folder: '1', name: 'M1000', confirmed: true });
  assert.equal(no.deleted, false);
  const done = await t.run('delete_file', { folder: '1', name: 'M0000', confirmed: true });
  assert.equal(done.deleted, true);
  assert.ok(!y.files.has('/1/M0000.wav') && y.files.has('/3/000.wav'));
  const lib = await env.DB.prepare(`SELECT * FROM ai_library WHERE id = ?`).bind(Number(done.backup[0].slice(4))).first();
  assert.equal(lib.origin, 'backup');
  assert.ok(y.files.has(`${lib.path}.wav`)); // the copy is in our own system
  // Yemot lists the same file twice (files and messages): one copy, one delete, and it is told as deleted
  y.files.set('/2/M0000.wav', y.files.get('/3/000.wav'));
  const twice = async (url, init) => {
    const r = await y.fetchImpl(url, init);
    if (!String(url).includes('GetIVR2Dir')) return r;
    const d = await r.clone().json().catch(() => null);
    if (!d || !Array.isArray(d.messages)) return r;
    return new Response(JSON.stringify({ ...d, files: [...(d.files || []), ...d.messages] }), { headers: { 'content-type': 'application/json' } });
  };
  const t2 = fileTools(env, { system, phone: '0501110000', via: 'phone', who: '0501110000', fetchImpl: twice });
  // as Yemot does: a recorded message under both lists, and every empty message slot too (exists: false)
  const real = twice;
  const slots = async (url, init) => {
    const r = await real(url, init);
    if (!String(url).includes('GetIVR2Dir')) return r;
    const d = await r.clone().json().catch(() => null);
    if (!d) return r;
    return new Response(JSON.stringify({ ...d, messages: [...(d.messages || []), { name: 'M0004.wav', exists: false }, ...(d.messages || []).some((m) => m.name === 'M0000.wav') ? [] : [{ name: 'M0000.wav', exists: false }]] }), { headers: { 'content-type': 'application/json' } });
  };
  const t3 = fileTools(env, { system, phone: '0501110000', via: 'phone', who: '0501110000', fetchImpl: slots });
  assert.equal((await t3.run('delete_file', { folder: '2', name: 'M0004', confirmed: true })).deleted, false); // an empty slot is not a file
  const again = await t3.run('delete_file', { folder: '2', name: 'M0000', confirmed: true });
  assert.equal(again.deleted, true);
  assert.equal(again.backup.length, 1);
  assert.ok(!y.files.has('/2/M0000.wav'));
});

test('the background tab: every job with its technical details, tokens hidden; a failed job runs again', async () => {
  const { env } = await setup();
  const token = await loginToken(env);
  const now = Math.floor(Date.now() / 1000);
  const id = (await env.DB.prepare(`INSERT INTO ai_bg (phone, what, at, kind, payload, status, summary, attempts, last_error) VALUES ('0507776666', 'עריכה', ?, 'audio_job', ?, 'error', 'נכשל', 3, 'timeout')`)
    .bind(now, JSON.stringify({ ctx: { system: { name: 'x', token: 'secret-token' } }, args: { folder: '3' } })).run()).meta.last_row_id;
  const r = await admin(env, 'GET', 'bg', null, token);
  const j = r.data.jobs.find((x) => x.id === id);
  assert.equal(j.attempts, 3);
  assert.equal(j.payload.ctx.system.token, '•••');
  assert.equal(j.payload.args.folder, '3');
  assert.ok(!JSON.stringify(r.data).includes('secret-token'));
  assert.equal((await admin(env, 'POST', `bg/${id}/stop`, {}, token)).status, 200);
  const sent = [];
  env.JOBS = { send: async (m) => sent.push(m) };
  assert.equal((await admin(env, 'POST', `bg/${id}/retry`, {}, token)).status, 200);
  assert.deepEqual(sent, [{ id }]);
  assert.equal((await env.DB.prepare(`SELECT status, runner FROM ai_bg WHERE id = ?`).bind(id).first()).status, 'running');
  delete env.JOBS;
});

test('a song played as a stream (HLS) downloads as one file; a page with several files is "not downloaded yet", never done', async () => {
  const S = await import('../src/songs.js');
  assert.equal(S.playlistOf('https://cdn.example/vod/x.mp4/media_w2117600225_198.aac'), 'https://cdn.example/vod/x.mp4/chunklist_w2117600225.m3u8');
  assert.ok(S.isPiece('https://cdn.example/vod/x.mp4/media_w2117600225_198.aac'));
  assert.ok(!S.isPiece('https://songs.example/kidush.mp3'));
  const web = async (url) => {
    const u = String(url);
    if (u.endsWith('/page')) return new Response('<html><audio src="https://cdn.example/vod/x.mp4/media_w5_1.aac"></audio><a href="https://cdn.example/vod/x.mp4/media_w5_2.aac">x</a></html>', { headers: { 'content-type': 'text/html' } });
    if (u.endsWith('chunklist_w5.m3u8')) return new Response('#EXTM3U\n#EXTINF:10,\nmedia_w5_1.aac\n#EXTINF:10,\nmedia_w5_2.aac\n#EXT-X-ENDLIST\n');
    if (u.includes('media_w5_')) return new Response(new Uint8Array([0xff, 0xf1, u.endsWith('1.aac') ? 1 : 2]), { headers: { 'content-type': 'audio/aac' } });
    if (u.endsWith('/two')) return new Response('<a href="/a.mp3">a</a><a href="/b.mp3">b</a>', { headers: { 'content-type': 'text/html' } });
    return new Response('', { status: 404 });
  };
  const at = await S.locateSong({}, 'https://site.example/page', { fetchImpl: web, browser: false });
  assert.equal(at.from, 'https://cdn.example/vod/x.mp4/chunklist_w5.m3u8');
  const got = await S.fetchSong({}, at.from, web);
  assert.deepEqual([...got.bytes], [0xff, 0xf1, 1, 0xff, 0xf1, 2]);
  assert.ok(S.isAudio(got));
  // in the background: several files is not a download
  const { env } = await setup();
  const { startBackground } = await import('../src/jobs.js');
  const id = await startBackground(env, { fetchImpl: web }, { kind: 'song', phone: '0507778888', what: 'הורדה', payload: { locate: true, url: 'https://site.example/two' } });
  const row = await env.DB.prepare(`SELECT status, summary FROM ai_bg WHERE id = ?`).bind(id).first();
  assert.equal(row.status, 'error');
  assert.match(row.summary, /השיר עוד לא הורד/);
});

test('the sweep: work that never started is sent again once; stuck work ends as failed and the caller gets a tzintuk', async () => {
  const { env } = await setup();
  await putSetting(env, 'yemot_token', 'own:pw');
  const P = '0507779999', now = Math.floor(Date.now() / 1000);
  const rung = [];
  const web = async (url) => {
    const u = new URL(String(url));
    const action = u.pathname.split('/').pop();
    if (action === 'TzintukimListManagement') return new Response(JSON.stringify({ responseStatus: 'OK', enteres: [{ phone: P }] }));
    if (action === 'RunTzintuk') { rung.push(1); return new Response('{"responseStatus":"OK"}'); }
    return new Response('{"responseStatus":"OK"}');
  };
  const ins = (at, started) => env.DB.prepare(`INSERT INTO ai_bg (phone, what, at, kind, payload, status, started_at) VALUES (?, 'הורדת שיר', ?, 'song', '{}', 'running', ?)`).bind(P, at, started).run().then((r) => r.meta.last_row_id);
  const waiting = await ins(now - 300, null), stuck = await ins(now - 1200, now - 1100), fresh = await ins(now - 30, now - 20);
  const sent = [], slow = [];
  env.JOBS = { send: async (m) => sent.push(m) };
  env.SLOW = { send: async (m) => slow.push(m) };
  const { sweepBackground, startBackground } = await import('../src/jobs.js');
  const r = await sweepBackground(env, web);
  assert.equal(r.ended, 1);
  assert.deepEqual(sent, [{ id: waiting }]); // sent again
  const st = await env.DB.prepare(`SELECT status, summary, told_how FROM ai_bg WHERE id = ?`).bind(stuck).first();
  assert.deepEqual([st.status, st.told_how], ['error', 'tzintuk']);
  assert.match(st.summary, /לא הסתיימה בזמן/);
  assert.equal(rung.length, 1);
  assert.equal((await env.DB.prepare(`SELECT status FROM ai_bg WHERE id = ?`).bind(fresh).first()).status, 'running');
  await sweepBackground(env, web);
  assert.equal(sent.length, 1); // not again
  // reading a folder goes to its own queue
  await startBackground(env, null, { kind: 'index', phone: '', what: 'קריאה', payload: { source: 1 } });
  assert.equal(slow.length, 1);
  delete env.JOBS; delete env.SLOW;
});

test('songs: audio first; a small video is taken (its sound only), a big one is not', async () => {
  const S = await import('../src/songs.js');
  const mp4 = new Uint8Array(64); mp4.set([0, 0, 0, 32, 102, 116, 121, 112, 105, 115, 111, 109]); // ftyp isom
  const m4a = new Uint8Array(64); m4a.set([0, 0, 0, 32, 102, 116, 121, 112, 77, 52, 65, 32]); // ftyp M4A
  assert.ok(S.isVideo({ bytes: mp4, type: 'application/octet-stream' }));
  assert.ok(!S.isAudio({ bytes: mp4, type: 'application/octet-stream', url: 'https://x/a' }));
  assert.ok(S.isSong({ bytes: mp4, type: 'video/mp4', url: 'https://x/a.mp4' }));
  assert.ok(S.isAudio({ bytes: m4a, type: 'audio/mp4', url: 'https://x/a.m4a' }));
  assert.deepEqual(S.audioLinks('<source src="https://x/clip.mp4"><a href="https://x/a.mp3">a</a>', 'https://x/'), ['https://x/a.mp3', 'https://x/clip.mp4']);
  assert.equal((await S.locateSong({}, 'https://dl.example/Clip.mp4?dl=1')).video, true);
  const { env } = await setup();
  await putSetting(env, 'yemot_token', 'own:pw');
  const y = fakeYemot();
  const { downloadWebAudio } = await import('../src/files.js');
  const small = await downloadWebAudio(env, { phone: '0501234000', from: 'https://x/clip.mp4', got: { bytes: mp4, type: 'video/mp4', url: 'https://x/clip.mp4' }, fetchImpl: y.fetchImpl });
  assert.equal(small.from_video, true);
  const big = new Uint8Array(S.MAX_VIDEO + 10); big.set(mp4);
  await assert.rejects(downloadWebAudio(env, { phone: '0501234000', from: 'https://x/film.mp4', got: { bytes: big, type: 'video/mp4', url: 'https://x/film.mp4' }, fetchImpl: y.fetchImpl }), /גדול מדי|לא הוביל/);
});

test('songs in our folders: an album is found by its folder name with its songs in order; a folder is browsed by its sub-folders', async () => {
  const { env } = await setup();
  const S = await import('../src/songs.js');
  const src = (await env.DB.prepare(`INSERT INTO ai_song_sources (url, kind, name, at) VALUES ('https://drive.google.com/drive/folders/1New0000000', 'drive_folder', 'אלבומים חדשים', 1)`).run()).meta.last_row_id;
  const big = (await env.DB.prepare(`INSERT INTO ai_song_sources (url, kind, name, at) VALUES ('https://drive.google.com/drive/folders/1Big0000000', 'drive_folder', 'מאגר', 1)`).run()).meta.last_row_id;
  const add = (sid, folder, name) => env.DB.prepare(`INSERT INTO ai_song_files (source_id, name, folder, url, at) VALUES (?, ?, ?, ?, 1)`).bind(sid, name, folder, `https://drive.google.com/file/d/${Math.random().toString(36).slice(2)}xxxxxx/view`).run();
  for (let i = 0; i < 400; i++) await add(big, `שונות/${i}/`, `שיר ${i} - דודי.mp3`); // many weak hits
  for (const n of ['02 אדון עולם.mp3', '01 קול דודי.mp3', '03 היום תאמצינו.mp3']) await add(src, '03 כסלו/דודי קאליש - קול דודי/', n);
  await add(src, '04 טבת/אברהם פריד - תשפז/', '01 שיר.mp3');
  const r = await S.findInSources(env, 'קול דודי דודי קאליש');
  assert.equal(r[0].album, '03 כסלו/דודי קאליש - קול דודי');
  assert.equal(r[0].songs[0].name, '01 קול דודי.mp3');
  const b = await S.browseSource(env, src);
  assert.deepEqual(b.folders.map((f) => f.name), ['03 כסלו', '04 טבת']);
  assert.deepEqual((await S.browseSource(env, src, '03 כסלו/')).folders.map((f) => f.name), ['דודי קאליש - קול דודי']);
});

test('a big song (over 45MB) goes to Yemot as it arrives, with its exact length, never held whole', async () => {
  const { env } = await setup();
  await putSetting(env, 'yemot_token', 'own:pw');
  const S = await import('../src/songs.js');
  const size = S.MAX_SONG + 1000;
  const chunk = new Uint8Array(1 << 20).fill(7);
  const body = () => new ReadableStream({ start(c) { let left = size; while (left > 0) { const n = Math.min(left, chunk.length); c.enqueue(chunk.slice(0, n)); left -= n; } c.close(); } });
  let sent = null;
  const web = async (url, opts = {}) => {
    const u = String(url);
    if (u.includes('UploadFile')) {
      const r = opts.body.getReader(); let n = 0, head = '';
      for (;;) { const { done, value } = await r.read(); if (done) break; if (n < 2000) head += new TextDecoder().decode(value.slice(0, 2000)); n += value.length; }
      sent = { n, len: +opts.headers['Content-Length'], head };
      return new Response(JSON.stringify({ responseStatus: 'OK', path: 'ivr2:/aiq/web_x.wav' }));
    }
    if (u.startsWith('https://big.example/')) return new Response(body(), { headers: { 'content-type': 'audio/mpeg', 'content-length': String(size) } });
    return new Response('{}');
  };
  const { downloadWebAudio } = await import('../src/files.js');
  const r = await downloadWebAudio(env, { phone: '0501234111', from: 'https://big.example/album.mp3', name: 'גדול', fetchImpl: web });
  assert.equal(r.saved, true);
  assert.equal(sent.n, sent.len);
  assert.ok(sent.n > size);
  assert.match(sent.head, /name="convertAudio"/);
});

test('a big Drive folder is read in parts (the old index stays until the new one is whole); spellings that differ still match', async () => {
  const { env } = await setup();
  const S = await import('../src/songs.js');
  assert.equal(S.skel('שוורץ'), S.skel('שווארץ'));
  assert.equal(S.skel('אפריון'), S.skel('אפיריון'));
  const entry = (id, name, folder) => `<div class="flip-entry" id="entry-${id}"><a href="https://drive.google.com/${folder ? 'drive/folders' : 'file/d'}/${id}/view"><div class="flip-entry-title">${name}</div></a></div>`;
  const web = async (url) => {
    const u = String(url);
    if (u.includes('id=1Top00000000')) return new Response(entry('1Singers00000', 'זמרים', true) + entry('1Pic000000000', 'cover.jpg'));
    if (u.includes('id=1Singers00000')) return new Response(entry('1Amsh00000000', 'אברהם מרדכי שווארץ', true));
    if (u.includes('id=1Amsh00000000')) return new Response(entry('1Alb000000000', 'אפיריון', true));
    if (u.includes('id=1Alb000000000')) return new Response(['01 אפיריון.mp3', '02 ניגון.mp3', '03 שבת.mp3'].map((n, i) => entry(`1Song${i}0000000`, n)).join(''));
    return new Response('', { status: 404 });
  };
  const id = (await env.DB.prepare(`INSERT INTO ai_song_sources (url, kind, name, at) VALUES ('https://drive.google.com/drive/folders/1Top00000000', 'drive_folder', 'מאגר', 1)`).run()).meta.last_row_id;
  await env.DB.prepare(`INSERT INTO ai_song_files (source_id, name, folder, url, at) VALUES (?, 'ישן.mp3', '', 'https://drive.google.com/file/d/1Old000000000/view', 1)`).bind(id).run();
  const a = await S.indexSource(env, id, web, { budgetMs: 0 });
  assert.equal(a.more, true);
  assert.ok((await env.DB.prepare(`SELECT COUNT(*) AS n FROM ai_song_files WHERE source_id = ? AND name = 'ישן.mp3'`).bind(id).first()).n === 1); // still searchable
  const b = await S.indexSource(env, id, web);
  assert.ok(!b.more);
  assert.equal(b.files, 3);
  const names = (await env.DB.prepare(`SELECT name FROM ai_song_files WHERE source_id = ? ORDER BY name`).bind(id).all()).results.map((r) => r.name);
  assert.deepEqual(names, ['01 אפיריון.mp3', '02 ניגון.mp3', '03 שבת.mp3']); // the old one is gone, the picture left out
  const r = await S.findInSources(env, 'אפריון אברהם מרדכי שוורץ');
  assert.equal(r[0].album, 'זמרים/אברהם מרדכי שווארץ/אפיריון');
  assert.equal(r[0].songs[0].name, '01 אפיריון.mp3');
});

test('materials are kept in folders: a default by kind, chosen on save, moved, a folder renamed; another client is not touched', async () => {
  const { env } = await setup();
  await env.DB.prepare(`INSERT INTO ai_systems (name, token, emails, phones, rules, created_at, updated_at) VALUES ('ראשית', 'own:pw', '', '', '{}', 1, 1)`).run();
  await env.DB.prepare(`INSERT INTO ai_phones (phone, name, system_ids, emails, created_at, updated_at) VALUES ('0501230000', 'לקוח', '1', '', 1, 1)`).run();
  const { systemsFor } = await import('../src/files.js');
  const systems = await systemsFor(env, { phone: '0501230000' });
  const fns = callFunctions(env, { cfg: { webSearch: false, musicEnabled: false }, phone: '0501230000', systems, fetchImpl: fetch });
  const other = callFunctions(env, { cfg: { webSearch: false, musicEnabled: false }, phone: '0509990000', systems, fetchImpl: fetch });
  const a = (await fns.run('save_material', { name: 'נוסח א', text: 'שלום' })).saved;
  const b = (await fns.run('save_material', { name: 'מילים לחתונה', text: 'מזל טוב', folder: 'חתונה' })).saved;
  const c = (await other.run('save_material', { name: 'של אחר', text: 'x' })).saved;
  let list = await fns.run('list_materials', {});
  assert.deepEqual(list.folders, [{ name: 'חתונה', count: 1 }, { name: 'טקסטים', count: 1 }]);
  assert.equal(list.materials.find((m) => m.id === a).folder, 'טקסטים');
  assert.deepEqual((await fns.run('list_materials', { folder: 'חתונה' })).materials.map((m) => m.id), [b]);
  // moving several (another client's material is not moved)
  const mv = await fns.run('organize_materials', { action: 'move', ids: [+a.slice(4), +c.slice(4)], folder: 'חתונה' });
  assert.deepEqual(mv.moved, [a]);
  assert.deepEqual(mv.not_found, [c]);
  // renaming a folder moves all that is in it
  assert.equal((await fns.run('organize_materials', { action: 'rename', from: 'חתונה', folder: 'שמחות/2027' })).materials, 2);
  list = await fns.run('list_materials', {});
  assert.deepEqual(list.folders, [{ name: 'שמחות 2027', count: 2 }]);
  assert.equal((await other.run('list_materials', {})).materials[0].folder, 'טקסטים');
  assert.equal((await fns.run('update_material', { id: +b.slice(4), folder: 'שירים' })).folder, 'שירים');
  // the admin page: folders shown, one renamed, a material moved
  const token = await loginToken(env);
  assert.equal((await admin(env, 'POST', 'phones/0501230000/material-folders', { from: 'שירים', to: 'שירים לחתונה' }, token)).data.moved, 1);
  await admin(env, 'PUT', 'materials/' + a.slice(4), { folder: 'ארכיון' }, token);
  const rows = (await admin(env, 'GET', 'phones/0501230000/materials', null, token)).data;
  assert.deepEqual(rows.map((m) => m.folder).sort(), ['ארכיון', 'שירים לחתונה']);
  assert.equal((await fns.run('organize_materials', { action: 'rename', from: 'אין כזו', folder: 'x' })).error, 'אין תיקייה בשם "אין כזו"');
});

test('a long recording is checked in parts with the whole file times; in a call it runs in the background and is kept as a material; YouTube and site sounds are not songs', async () => {
  globalThis.__wav = await import('../src/wav.js');
  const { env } = await setup();
  const y = fakeYemot();
  const { encodeWav } = globalThis.__wav;
  y.files.set('/6/010.wav', encodeWav(new Int16Array(1000 * 616).fill(500), 1000)); // 10:16
  let asked = 0;
  const f = async (url, opts) => {
    if (String(url).includes('generativelanguage')) { asked++; return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: '[1.5-3] שלום לכולם' }] } }] }), { headers: { 'Content-Type': 'application/json' } }); }
    return y.fetchImpl(url, opts);
  };
  await putSetting(env, 'yemot_token', '0770000000:pw');
  const system = { id: 1, name: 'בויקום', token: '0770000000:pw', rules: '{}' };
  const { describeLong, source } = await import('../src/files.js');
  const whole = await describeLong(env, await source(env, { system, fetchImpl: f }, 'ext:6/010'), '', f);
  assert.equal(whole.seconds, 616);
  assert.equal(asked, 2); // two parts of up to 8 minutes
  assert.match(whole.text, /\[481\.5-483\]/); // the second part's times are of the whole file
  // in a call: in the background, and the result is a text material
  const waits = [];
  const inCall = callFunctions(env, { cfg: { webSearch: false, musicEnabled: false }, phone: '0507771111', system, callId: 'c1', ctx: { waitUntil: (p) => waits.push(p) }, fetchImpl: f });
  const r = await inCall.run('describe_file', { source: 'ext:6/010' });
  assert.equal(r.started, true);
  await Promise.all(waits);
  const kept = await env.DB.prepare(`SELECT * FROM ai_library WHERE phone = '0507771111' ORDER BY id DESC`).first();
  assert.equal(kept.folder, 'תמלולים');
  assert.match(kept.text, /חלק 2/);
  const bg = await env.DB.prepare(`SELECT status, summary FROM ai_bg WHERE kind = 'describe'`).first();
  assert.equal(bg.status, 'done');
  assert.match(bg.summary, new RegExp(`lib:${kept.id}`));
  // YouTube: told at once to look elsewhere; a page's own sounds are not songs
  const S = await import('../src/songs.js');
  await assert.rejects(S.locateSong(env, 'https://www.youtube.com/watch?v=abc', { fetchImpl: f }), /יוטיוב/);
  assert.deepEqual(S.audioLinks('<a href="https://www.gstatic.com/x/failure.mp3"></a><a href="/sounds/success.mp3"></a><a href="/songs/song.mp3"></a>', 'https://example.com/'), ['https://example.com/songs/song.mp3']);
});

test('effects: stop slows the song down to silence (like braking a record) and ends the file there', async () => {
  const { tapeStop, seconds } = await import('../src/wav.js');
  const rate = 8000;
  const tone = new Int16Array(rate * 4); for (let i = 0; i < tone.length; i++) tone[i] = Math.round(10000 * Math.sin(i * 2 * Math.PI * 440 / rate));
  const s = tapeStop({ rate, samples: tone }, { from: 1, length: 1 });
  assert.equal(seconds(s), 2); // one second as it was, one second of slowing down, then the end
  assert.equal(s.samples[100], tone[100]);
  const cross = (a, b) => { let n = 0; for (let i = a + 1; i < b; i++) if ((s.samples[i - 1] < 0) !== (s.samples[i] < 0)) n++; return n; };
  assert.ok(cross(rate * 1.6, rate * 1.8) < cross(rate * 1.0, rate * 1.2) / 2, 'the pitch falls');
  assert.equal(s.samples[s.samples.length - 1], 0);
  const end = tapeStop({ rate, samples: tone }, {}); // default: the stop is at the end
  assert.ok(Math.abs(seconds(end) - 4) < 0.01);
});

test('ask: an empty answer after the tools ran gets one more round instead of failing', async () => {
  const { ask } = await import('../src/gemini.js');
  let n = 0;
  const fetchImpl = async () => {
    n++;
    if (n === 1) return new Response(JSON.stringify({ candidates: [{ content: { role: 'model', parts: [{ functionCall: { name: 'x', args: {} } }] } }] }));
    if (n === 2) return new Response(JSON.stringify({ candidates: [{ content: { parts: [] }, finishReason: 'STOP' }] }));
    return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: 'מוכן' }] } }] }));
  };
  const r = await ask({ key: 'k', cfg: { ...DEFAULTS, maxChars: 500 }, instructions: '', question: 'q', functions: { declarations: [{ name: 'x', description: 'x' }], run: async () => 'ok' }, fetchImpl });
  assert.equal(r.text, 'מוכן');
  assert.equal(n, 3);
});

test('Gemini out of money (429 spending cap): the client is told the quota ran out, the admin gets one mail with the link', async () => {
  const { env } = await setup();
  const { setMailer } = await import('../src/reports.js');
  const { handleEmail } = await import('../src/email.js');
  const { AiError, isQuota, QUOTA_TEXT } = await import('../src/gemini.js');
  assert.ok(!isQuota('Gemini 429: Quota exceeded for metric generate_content requests per minute')); // waits a minute: not this
  assert.ok(new AiError('Gemini 429: You exceeded your current quota, please check your plan and billing details.').quota);
  const mails = [];
  setMailer(async (e, m) => { mails.push(m); });
  await putSetting(env, 'cfg', JSON.stringify({ adminPhones: ['0501110000'] }));
  await env.DB.prepare(`INSERT INTO ai_phones (phone, name, emails, created_at, updated_at) VALUES ('0505552222', 'דן', 'dan@example.com', 1, 1), ('0501110000', 'המנהל', 'boss@example.com', 1, 1)`).run();
  const f = async () => new Response(JSON.stringify({ error: { code: 429, message: 'Your project has exceeded its monthly spending cap. Please go to AI Studio at https://aistudio.google.com/spend to manage your project spend cap.' } }), { status: 429 });
  const replies = [];
  for (let i = 0; i < 2; i++) await handleEmail(env, { from: 'dan@example.com', subject: 'שאלה', text: 'מה שלומך', authOk: true, attachments: [] }, { reply: async (m) => replies.push(m), fetchImpl: f });
  setMailer(null);
  assert.equal(replies.length, 2);
  assert.ok(replies[0].html.includes(QUOTA_TEXT));
  assert.doesNotMatch(replies[0].html, /הבקשה לא בוצעה/);
  assert.equal(mails.length, 1); // once, not for every question
  assert.equal(mails[0].to, 'boss@example.com');
  assert.match(mails[0].html, /aistudio\.google\.com\/spend/);
  assert.match(mails[0].html, /spending cap/);
  // Gemini answers again: armed again, and the next time it runs out there is a new mail
  setMailer(async (e, m) => { mails.push(m); });
  const ok = async () => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: 'בסדר' }] } }] }));
  await handleEmail(env, { from: 'dan@example.com', subject: 'שאלה', text: 'מה שלומך', authOk: true, attachments: [] }, { reply: async (m) => replies.push(m), fetchImpl: ok });
  await handleEmail(env, { from: 'dan@example.com', subject: 'שאלה', text: 'מה שלומך', authOk: true, attachments: [] }, { reply: async (m) => replies.push(m), fetchImpl: f });
  setMailer(null);
  assert.equal(mails.length, 2);
});

test('units and a paid tzintuk to numbers: the cost and the balance told first, sent only when confirmed and affordable; list counts with blocked', async () => {
  const { env } = await setup();
  let units = 0.25;
  const rung = [];
  const f = async (url) => {
    const u = new URL(url); const action = u.pathname.split('/').pop();
    if (action === 'GetSession') return new Response(JSON.stringify({ responseStatus: 'OK', username: '0770000000', units, unitsExpireDate: '2027-06-01' }));
    if (action === 'TzintukimListManagement') return new Response(JSON.stringify({ responseStatus: 'OK', lists: [{ listName: '1', subscribers: 3, active: 2, blocked: 1 }], enteres: [{ phone: '0501000001', active: true }, { phone: '0501000002', active: true }, { phone: '0501000003', active: false }] }));
    if (action === 'RunTzintuk') { rung.push(Object.fromEntries(u.searchParams)); return new Response('{"responseStatus":"OK"}'); }
    return new Response('{"responseStatus":"OK"}');
  };
  await env.DB.prepare(`INSERT INTO ai_systems (name, token, emails, phones, rules, created_at, updated_at) VALUES ('ס1', 'sys:pw', '', '', '{"tzintuk":true}', 1, 1)`).run();
  await env.DB.prepare(`INSERT INTO ai_phones (phone, name, system_ids, created_at, updated_at) VALUES ('0501230000', 'לקוח', '1', 1, 1)`).run();
  const { systemsFor } = await import('../src/files.js');
  const fns = callFunctions(env, { cfg: { webSearch: false }, phone: '0501230000', callId: 'c1', systems: await systemsFor(env, { phone: '0501230000' }), fetchImpl: f });
  assert.deepEqual(await fns.run('system_units', {}), { system: 'ס1', units: 0.25, units_expire: '2027-06-01' });
  assert.deepEqual((await fns.run('list_tzintuk', {})).lists, [{ name: '1', subscribers: 3, active: 2, blocked: 1 }]);
  const three = ['050-111-2222', '0521113333', '972531114444'];
  const ask = await fns.run('phone_tzintuk', { phones: three });
  assert.equal(ask.cost_units, 0.3);
  assert.equal(ask.units_now, 0.25);
  assert.equal(ask.not_enough, true); // 0.3 > 0.25: not sent even when confirmed
  assert.equal((await fns.run('phone_tzintuk', { phones: three, confirmed: true })).not_enough, true);
  assert.equal(rung.length, 0);
  units = 10;
  assert.equal((await fns.run('phone_tzintuk', { phones: three })).needs_confirmation, true);
  assert.equal(rung.length, 0);
  const sent = await fns.run('phone_tzintuk', { phones: three, transfer_to: "none", confirmed: true });
  assert.equal(sent.sent, true);
  assert.equal(rung[0].phones, '0501112222:0521113333:0531114444');
  await assert.rejects(fns.run('phone_tzintuk', { phones: ['123'] }), /לא תקינים/);
  assert.equal(rung[0].TzintukTimeOut, '16'); // 16 seconds unless asked for less
  // a paid tzintuk to a list: everyone on it, or only the blocked ones (a free one does not reach them); fewer seconds; from the main number
  const all3 = await fns.run('phone_tzintuk', { list: '1' });
  assert.equal(all3.phones, 3);
  assert.equal(all3.cost_units, 0.3);
  const ask2 = await fns.run('phone_tzintuk', { list: '1', only: 'blocked', seconds: 8, main_number: true });
  assert.deepEqual([ask2.phones, ask2.seconds, ask2.caller_id, ask2.needs_confirmation], [1, 8, '0770000000', true]);
  await fns.run('phone_tzintuk', { list: '1', only: 'blocked', seconds: 30, main_number: true, transfer_to: "none", confirmed: true });
  assert.deepEqual([rung[1].phones, rung[1].TzintukTimeOut, rung[1].callerId], ['0501000003', '16', '0770000000']); // 30 -> at most 16
  // the free list tzintuk: 16 seconds, or fewer when asked; from the main number unless another is asked for
  await fns.run('list_tzintuk', { list: '1', seconds: 5, transfer_to: "5/2", confirmed: true });
  assert.deepEqual([rung[2].phones, rung[2].TzintukTimeOut, rung[2].callerId, rung[2].onAnswerTransferToFolder], ['tzl:1', '5', '0770000000', '/5/2/']);
  assert.equal(rung[2].sayInfoOnAnswer, 'true'); // answerable, then to 5/2
  assert.deepEqual([rung[1].sayInfoOnAnswer, rung[1].onAnswerTransferToFolder], [undefined, undefined]); // "none": cannot be answered
  await fns.run('list_tzintuk', { list: '1', transfer_to: 'main', confirmed: true });
  const mainOne = rung.at(-1);
  assert.deepEqual([mainOne.sayInfoOnAnswer, mainOne.onAnswerTransferToFolder], ['true', undefined]); // answerable, to the main extension
  // optional: without it the tzintuk is sent, and cannot be answered
  const plain = await fns.run('list_tzintuk', { list: '1', confirmed: true });
  assert.equal(plain.sent, true);
  assert.deepEqual([rung.at(-1).sayInfoOnAnswer, rung.at(-1).onAnswerTransferToFolder], [undefined, undefined]);
  assert.match((await fns.run('list_tzintuk', { list: '1' })).optional, /לא חובה/);
  await fns.run('list_tzintuk', { list: '1', caller_id: '03-1234567', transfer_to: "none", confirmed: true });
  assert.equal(rung.at(-1).callerId, '031234567');
  await fns.run('phone_tzintuk', { phones: ['0501112222'], transfer_to: "none", confirmed: true });
  assert.equal(rung.at(-1).callerId, '0770000000'); // paid too: the main number by default
});

test('costs: each Gemini reply is counted for the client of the request (text, audio, out with thinking); the report and a money limit', async () => {
  const { env } = await setup();
  const { meteredFetch, withUsage, setUsage, usageReport, overBudget, putPrices } = await import('../src/usage.js');
  await putPrices(env, { models: { gemini: { in: 1, audio: 2, out: 10 } } });
  await putSetting(env, 'usdIls', JSON.stringify({ rate: 4, date: '2026-12-18', at: Math.floor(Date.now() / 1000), source: 'בנק ישראל' }));
  await env.DB.prepare(`INSERT INTO ai_phones (phone, name, created_at, updated_at) VALUES ('0501230000', 'לקוח', 1, 1)`).run();
  const meta = { promptTokenCount: 1000000, promptTokensDetails: [{ modality: 'TEXT', tokenCount: 600000 }, { modality: 'AUDIO', tokenCount: 400000 }], candidatesTokenCount: 50000, thoughtsTokenCount: 50000 };
  const inner = async (url) => String(url).includes('streamGenerateContent')
    ? new Response(`data: {"candidates":[]}\n\ndata: ${JSON.stringify({ usageMetadata: meta })}\n\n`)
    : new Response(JSON.stringify({ candidates: [], usageMetadata: meta }));
  const f = meteredFetch(inner);
  const waits = [];
  const ctx = { waitUntil: (p) => waits.push(p) };
  await withUsage({ env, ctx, via: 'call' }, async () => {
    setUsage({ phone: '0501230000' });
    await (await f('https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:generateContent?key=x', {})).json();
    await (await f('https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:streamGenerateContent?alt=sse', {})).text();
    await f('https://example.com/other', {}); // not Gemini: not counted
  });
  await withUsage({ env, ctx, via: 'chat' }, () => f('https://generativelanguage.googleapis.com/v1beta/models/gemini-x:generateContent', {}));
  await Promise.all(waits);
  // 0.6M text * $1 + 0.4M audio * $2 + 0.1M out * $10 = $2.4 per reply
  const rows = (await env.DB.prepare(`SELECT phone, via, cost FROM ai_usage ORDER BY id`).all()).results;
  assert.deepEqual(rows.map((r) => [r.phone, r.via, Math.round(r.cost * 100) / 100]), [['0501230000', 'call', 2.4], ['0501230000', 'call', 2.4], [null, 'chat', 2.4]]);
  const rep = await usageReport(env);
  const c = rep.clients.find((x) => x.phone === '0501230000');
  assert.equal(c.today, 4.8);
  assert.equal(c.name, 'לקוח');
  assert.equal(rep.totals.month, 7.2);
  assert.equal(rep.usd_ils, 4);
  // no limit until one is set
  assert.equal(await overBudget(env, '0501230000'), null);
  await env.DB.prepare(`UPDATE ai_phones SET money_day = 5`).run();
  assert.equal(await overBudget(env, '0501230000'), null);
  await env.DB.prepare(`UPDATE ai_phones SET money_day = 4`).run();
  assert.match(await overBudget(env, '0501230000'), /היומית/);
});

test('phone book (EnterIDValName.ini): counted with odd lines, a name added or changed and removed only when confirmed, a paid tzintuk to everyone in it', async () => {
  const { env } = await setup();
  let file = '\n0501000001=ראובן\n0501000002=שמעון\nלוי=0501000003\nהרשימה הישנה\n0501000001=ראובן\n';
  const rung = [], wrote = [];
  const f = async (url) => {
    const u = new URL(url); const action = u.pathname.split('/').pop(); const q = Object.fromEntries(u.searchParams);
    if (action === 'GetSession') return new Response(JSON.stringify({ responseStatus: 'OK', username: '0770000000', units: 50 }));
    if (action === 'GetTextFile') return new Response(JSON.stringify(q.what === 'ivr2:EnterID/EnterIDValName.ini' ? { responseStatus: 'OK', contents: file } : { responseStatus: 'ERROR', message: 'not found' }));
    if (action === 'UploadTextFile') { wrote.push(q.what); file = q.contents; return new Response('{"responseStatus":"OK"}'); }
    if (action === 'RunTzintuk') { rung.push(q); return new Response('{"responseStatus":"OK"}'); }
    return new Response('{"responseStatus":"OK"}');
  };
  await env.DB.prepare(`INSERT INTO ai_systems (name, token, emails, phones, rules, created_at, updated_at) VALUES ('נקודה', 'sys:pw', '', '', '{"tzintuk":true}', 1, 1)`).run();
  await env.DB.prepare(`INSERT INTO ai_phones (phone, name, system_ids, created_at, updated_at) VALUES ('0501230000', 'לקוח', '1', 1, 1)`).run();
  const { systemsFor } = await import('../src/files.js');
  const fns = callFunctions(env, { cfg: { webSearch: false }, phone: '0501230000', callId: 'c1', systems: await systemsFor(env, { phone: '0501230000' }), fetchImpl: f });
  const show = await fns.run('phone_book', {});
  assert.deepEqual([show.people, show.duplicates, show.reversed_lines, show.lines_without_phone], [3, 1, 1, 1]);
  assert.equal((await fns.run('phone_book', { search: 'שמעון' })).entries[0].phone, '0501000002');
  await assert.rejects(fns.run('phone_book', { file: 'EnterID/ext.ini' }), /לא קובץ הגדרות/);
  // add: asked first, then written; the other lines stay as they were
  assert.equal((await fns.run('phone_book', { action: 'add', phone: '050-100-0009', name: 'יהודה' })).needs_confirmation, true);
  assert.equal(wrote.length, 0);
  const add = await fns.run('phone_book', { action: 'add', phone: '050-100-0009', name: 'יהודה', confirmed: true });
  assert.deepEqual([add.done, add.people_now, wrote[0]], [true, 4, 'ivr2:EnterID/EnterIDValName.ini']);
  assert.match(file, /0501000009=יהודה\n$/);
  assert.match(file, /הרשימה הישנה/);
  // a name changed in its own line; a phone removed (all its lines)
  assert.match((await fns.run('phone_book', { action: 'add', phone: '0501000002', name: 'שמעון כהן' })).note, /כבר רשום/);
  await fns.run('phone_book', { action: 'add', phone: '0501000002', name: 'שמעון כהן', confirmed: true });
  assert.match(file, /^\n0501000001=ראובן\n0501000002=שמעון כהן\n/);
  await fns.run('phone_book', { action: 'remove', phone: '0501000001', confirmed: true });
  assert.doesNotMatch(file, /0501000001/);
  // a paid tzintuk to everyone in the book (each number once)
  const ask = await fns.run('phone_tzintuk', { phone_book: true });
  assert.deepEqual([ask.phones, ask.phone_book, ask.cost_units], [3, 'EnterID/EnterIDValName.ini', 0.3]);
  await fns.run('phone_tzintuk', { phone_book: true, confirmed: true });
  assert.equal(rung[0].phones.split(':').sort().join(':'), ['0501000002', '0501000003', '0501000009'].join(':'));
});

test('prices by date (Google raises them on a set day) and the dollar rate from the Bank of Israel, never guessed', async () => {
  const { env } = await setup();
  const { priceOf, DEFAULT_PRICES, usdRate } = await import('../src/usage.js');
  const P = { models: DEFAULT_PRICES };
  assert.deepEqual(priceOf(P, 'gemini-3.8-flash', '2026-12-31'), { in: 0.75, audio: 0.75, out: 3.75 });
  assert.deepEqual(priceOf(P, 'gemini-3.8-flash', '2027-01-01'), { in: 1.5, audio: 1.5, out: 7.5 });
  assert.equal(priceOf(P, 'gemini-3.8-flash-tts', '2027-02-01').out, 18);
  assert.equal(priceOf(P, 'gemini-3.5-flash-lite', '2027-02-01').out, 2.5);
  assert.equal(priceOf(P, 'gemini-9-pro', '2026-12-01').in, 0.75); // an unknown model: the "gemini" row
  let calls = 0;
  const bank = async (url) => { calls++; assert.match(String(url), /boi\.org\.il/); return new Response(JSON.stringify({ key: 'USD', currentExchangeRate: 3.321, unit: 1, lastUpdate: '2026-12-18T10:21:05Z' })); };
  const r = await usdRate(env, bank);
  assert.deepEqual([r.rate, r.date, r.source], [3.321, '2026-12-18', 'בנק ישראל']);
  await usdRate(env, bank);
  assert.equal(calls, 1); // kept for 6 hours
  await env.DB.prepare(`UPDATE ai_settings SET value = json_set(value, '$.at', 1) WHERE key = 'usdIls'`).run();
  const down = await usdRate(env, async () => { throw new Error('down'); });
  assert.deepEqual([down.rate, down.stale], [3.321, true]); // the bank is down: its last rate, marked
  await env.DB.prepare(`DELETE FROM ai_settings WHERE key = 'usdIls'`).run();
  assert.equal(await usdRate(env, async () => { throw new Error('down'); }), null); // nothing from the bank: no rate at all
});
