import type { IBoardRow } from '../../src/race/contracts.js';
import { boardKey, boardRow, NAMES_KEY, TOP_ROWS } from './_lib/board.js';
import { fail, handle, json } from './_lib/http.js';
import type { TRedisCommand } from './_lib/redis.js';
import { readSession } from './_lib/session.js';

/** GET /api/race/board?scope=week|all: { rows, me }, the top 20 and, when signed in and outside them, the caller's best. */
export function GET(request: Request): Promise<Response> {
  return handle(request, async ({ redis }) => {
    const scope = new URL(request.url).searchParams.get('scope');
    if (scope !== 'week' && scope !== 'all') return fail(400, 'scope');
    const nowMs = Date.now();
    const key = boardKey(scope, nowMs);
    const id = await readSession(request, redis, nowMs);
    const commands: TRedisCommand[] = [['ZREVRANGE', key, 0, TOP_ROWS - 1, 'WITHSCORES']];
    if (id) commands.push(['ZREVRANK', key, id], ['ZSCORE', key, id]);
    const [top, myRank, myScore] = await redis.pipeline(commands);
    const flat = Array.isArray(top) ? top : [];
    const ids: string[] = [];
    const scores: number[] = [];
    for (let i = 0; i + 1 < flat.length; i += 2) {
      ids.push(String(flat[i]));
      scores.push(Number(flat[i + 1]));
    }
    const outside = id !== null && typeof myRank === 'number' && myRank >= TOP_ROWS && myScore !== null;
    const lookup = outside ? [...ids, id] : ids;
    const names = lookup.length > 0 ? await redis.run(['HMGET', NAMES_KEY, ...lookup]) : [];
    const nameAt = (i: number): unknown => (Array.isArray(names) ? names[i] : null);
    const rows: IBoardRow[] = ids.map((member, i) => boardRow(i + 1, nameAt(i), scores[i] ?? 0, member === id));
    const me = outside ? boardRow(myRank + 1, nameAt(ids.length), Number(myScore), true) : null;
    return json({ rows, me });
  });
}
