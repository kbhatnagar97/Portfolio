import { boardKey, encodeScore, limitKey, WEEK_TTL_S } from './_lib/board.js';
import { fail, handle, json, readJson } from './_lib/http.js';
import { checkResult } from './_lib/plausibility.js';
import { readSession } from './_lib/session.js';

// A race takes at least 70 s, so one post per 20 s only slows scripts.
const LIMIT_S = 20;

/** POST /api/race/result: keeps the account's best race per board; answers its all time rank and whether this race is its new best. */
export function POST(request: Request): Promise<Response> {
  return handle(request, async ({ env, redis }) => {
    const body = await readJson(request);
    if (body instanceof Response) return body;
    const nowMs = Date.now();
    const id = await readSession(request, redis, nowMs);
    if (!id) return fail(401, 'signed-out');
    const check = checkResult(body, env.builds);
    if (!check.ok) return fail(check.status, check.error);
    if ((await redis.run(['SET', limitKey(id), '1', 'EX', LIMIT_S, 'NX'])) === null) return fail(429, 'wait');
    const { points, raceMs, position } = check.result;
    const score = encodeScore({ points, ms: raceMs, position });
    const all = boardKey('all', nowMs);
    const week = boardKey('week', nowMs);
    const [improved, , , rank] = await redis.pipeline([
      ['ZADD', all, 'GT', 'CH', score, id],
      ['ZADD', week, 'GT', 'CH', score, id],
      ['EXPIRE', week, WEEK_TTL_S],
      ['ZREVRANK', all, id],
    ]);
    if (typeof rank !== 'number') return fail(503, 'storage');
    return json({ rank: rank + 1, best: improved === 1 });
  });
}
