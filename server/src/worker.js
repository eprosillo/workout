import { DurableObject } from 'cloudflare:workers';
import { ask } from './ai.js';
import { handle } from './handle.js';

export class Counter extends DurableObject {
  // Adds one to today's count unless the limit is reached. Runs one call at a time.
  async take(day, limit) {
    const now = await this.ctx.storage.get('count');
    const n = now?.day === day ? now.n : 0;
    if (n >= limit) return false;
    await this.ctx.storage.put('count', { day, n: n + 1 });
    return true;
  }
}

export default {
  fetch: (request, env) => handle(request, env, {
    ask,
    take: (day, limit) => env.COUNTER.get(env.COUNTER.idFromName('messages')).take(day, limit),
  }),
};
