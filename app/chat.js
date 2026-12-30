// The AI chat: talking to the private server, and remembering the conversation.
// Kept apart from the workout data, so a backup never contains the passcode.
import { chatContext } from './logic.js';

// The address of the server in server/. While it's empty the chat stays hidden.
const SERVER = '';
// For tests with a stand-in server, open http://localhost:4173/?local
export const CHAT_URL = location.hostname === 'localhost' && location.search.includes('local') ? 'http://localhost:8788' : SERVER;

const KEY = 'workout-chat', KEEP = 40, SEND = 19;
const fresh = () => ({ code: '', notes: false, draft: '', messages: [] });
export let chat = fresh();
try { chat = { ...fresh(), ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch { /* start over */ }
export function saveChat() {
  chat.messages = chat.messages.slice(-KEEP);
  try { localStorage.setItem(KEY, JSON.stringify(chat)); } catch { /* the chat just won't be remembered */ }
}

export const ERRORS = {
  passcode: 'That passcode isn’t right.',
  limit: 'That’s all the messages for today. You can chat again tomorrow.',
  answer: 'The answer didn’t come through properly. Please try again.',
  offline: 'Couldn’t connect. Check your internet and try again.',
  other: 'The chat isn’t working right now. Please try again in a bit.',
};
async function post(body, code) {
  let res;
  try {
    res = await fetch(CHAT_URL, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${encodeURIComponent(code)}` }, body: JSON.stringify(body), signal: AbortSignal.timeout(100_000) });
  } catch { throw 'offline'; }
  const out = await res.json().catch(() => ({}));
  if (!res.ok) throw ERRORS[out.error] ? out.error : 'other';
  return out;
}
export const checkCode = code => post({ check: true }, code);

// What the AI gets for each message. Suggestions she didn't apply are said to be so.
export function turns(messages) {
  let list = messages.slice(-SEND);
  const size = l => l.reduce((n, m) => n + m.text.length + JSON.stringify(m.changes ?? '').length, 0);
  while (list.length > 1 && (list[0].role !== 'user' || size(list) > 24000)) list = list.slice(1);
  return list.map((m, i) => {
    if (m.role === 'assistant') { const full = JSON.stringify({ reply: m.text, changes: m.changes }); return { role: m.role, text: full.length > 8000 ? m.text.slice(0, 8000) : full }; }
    const last = list[i - 1], did = last?.changes.length ? (last.status === 'applied' ? '(She applied those changes.) ' : '(She did not apply those changes.) ') : '';
    return { role: m.role, text: did + m.text };
  });
}
export const sendChat = db => post({ context: chatContext(db, { notes: chat.notes, about: !!chat.about }), turns: turns(chat.messages) }, chat.code);
