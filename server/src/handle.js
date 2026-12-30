// Checks each request before it can reach the AI: right website, right passcode,
// sensible size, and under the daily limit.
const MAX_BYTES = 60_000, MAX_TURNS = 30, MAX_TEXT = 2_000;

async function samePasscode(a, b) {
  const hash = async s => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
  const [x, y] = await Promise.all([hash(a), hash(b)]);
  return x.reduce((d, v, i) => d | (v ^ y[i]), 0) === 0; // same time for any guess
}

// The app encodes the passcode so that any character can travel in a header.
const decode = s => { try { return decodeURIComponent(s); } catch { return ''; } };

function readTurns(list) {
  if (!Array.isArray(list) || !list.length || list.length > MAX_TURNS) return null;
  const ok = list.every((t, i) => t && t.role === (i % 2 ? 'assistant' : 'user') && typeof t.text === 'string' && t.text.trim() && t.text.length <= MAX_TEXT * (i % 2 ? 4 : 1));
  return ok && list.at(-1).role === 'user' ? list : null;
}

export async function handle(request, env, { ask, take }) {
  const origin = request.headers.get('Origin'), allowed = !!origin && env.ALLOWED_ORIGIN.split(',').includes(origin);
  const headers = { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', Vary: 'Origin', ...(allowed ? { 'Access-Control-Allow-Origin': origin } : {}) };
  const reply = (status, body) => new Response(JSON.stringify(body), { status, headers });

  if (!allowed) return reply(403, { error: 'origin' });
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: { ...headers, 'Access-Control-Allow-Methods': 'POST', 'Access-Control-Allow-Headers': 'Authorization, Content-Type', 'Access-Control-Max-Age': '86400' } });
  if (request.method !== 'POST') return reply(405, { error: 'method' });
  if (!env.PASSCODE || env.PASSCODE.length < 12) return reply(500, { error: 'setup' }); // too easy to guess
  if (!await samePasscode(decode((request.headers.get('Authorization') || '').replace(/^Bearer /, '')), env.PASSCODE)) return reply(401, { error: 'passcode' });

  let body;
  try {
    const raw = await request.text();
    if (raw.length > MAX_BYTES) return reply(413, { error: 'size' });
    body = JSON.parse(raw);
  } catch { return reply(400, { error: 'request' }); }
  if (body?.check === true) return reply(200, { ok: true }); // only testing the passcode
  const turns = readTurns(body?.turns);
  if (!turns || !body.context || typeof body.context !== 'object') return reply(400, { error: 'request' });

  if (!await take(new Date().toISOString().slice(0, 10), Number(env.DAILY_MESSAGES) || 40)) return reply(429, { error: 'limit' });
  try {
    const answer = await ask(env, turns, body.context);
    return answer ? reply(200, answer) : reply(502, { error: 'answer' });
  } catch (e) {
    console.error('AI request failed:', e?.status ?? '', e?.name); // never log what she wrote
    return reply(503, { error: 'ai' });
  }
}
