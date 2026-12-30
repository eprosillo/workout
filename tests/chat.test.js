import test from 'node:test';
import assert from 'node:assert/strict';
import { handle } from '../server/src/handle.js';

globalThis.location = { hostname: 'example.com' };
const { turns } = await import('../app/chat.js');

const env = { ALLOWED_ORIGIN: 'https://ok.example', PASSCODE: 'long passcode é%', DAILY_MESSAGES: '5' };
const call = (body, { origin = env.ALLOWED_ORIGIN, code = env.PASSCODE, method = 'POST', e = env, take = async () => true, ask = async () => ({ reply: 'hi', changes: [] }) } = {}) =>
  handle(new Request('https://s.example', { method, headers: { Origin: origin, Authorization: `Bearer ${encodeURIComponent(code)}` }, ...(method === 'POST' ? { body: typeof body === 'string' ? body : JSON.stringify(body) } : {}) }), e, { ask, take }).then(r => r.status);
const good = { context: {}, turns: [{ role: 'user', text: 'hi' }] };

test('the server lets in only her app with the right passcode', async () => {
  assert.equal(await call(good), 200);
  assert.equal(await call({ check: true }), 200);
  assert.equal(await call(good, { origin: 'https://evil.example' }), 403);
  assert.equal(await call(good, { code: 'nope' }), 401);
  assert.equal(await call(good, { code: '' }), 401);
  assert.equal(await call(good, { method: 'GET' }), 405);
  assert.equal(await call(good, { code: 'short', e: { ...env, PASSCODE: 'short' } }), 500);
  assert.equal(await call(good, { code: '', e: { ...env, PASSCODE: '' } }), 500);
});
test('nothing reaches the AI over the limit or when the request is wrong', async () => {
  let asked = 0; const ask = async () => { asked++; return null; };
  assert.equal(await call(good, { ask, take: async () => false }), 429);
  for (const t of [[], [{ role: 'assistant', text: 'x' }], [{ role: 'user', text: ' ' }], [{ role: 'user', text: 'x'.repeat(2001) }], [{ role: 'system', text: 'x' }], Array(31).fill({ role: 'user', text: 'x' })]) assert.equal(await call({ context: {}, turns: t }, { ask }), 400);
  assert.equal(await call('nope', { ask }), 400);
  assert.equal(await call('x'.repeat(60001), { ask }), 413);
  assert.equal(asked, 0);
  assert.equal(await call(good, { ask }), 502);
  assert.equal(await call(good, { ask: async () => { throw new Error('x'); } }), 503);
});
test('long chats are trimmed to something the server accepts', async () => {
  const m = []; for (let i = 0; i < 20; i++) m.push({ role: 'user', text: 'u'.repeat(1500) }, { role: 'assistant', text: 'a'.repeat(9000), changes: [{ type: 'skip' }], status: i % 2 ? 'applied' : 'passed' });
  m.push({ role: 'user', text: 'last' });
  const t = turns(m);
  assert.equal(t[0].role, 'user'); assert.match(t.at(-1).text, /^\(She applied those changes\.\) last$/);
  assert.equal(await call({ context: { a: 'x'.repeat(14000) }, turns: t }), 200);
  assert.deepEqual(turns([{ role: 'user', text: 'hi' }]), [{ role: 'user', text: 'hi' }]);
});
