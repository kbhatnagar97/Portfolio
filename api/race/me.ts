import { NAMES_KEY } from './_lib/board.js';
import { handle, json } from './_lib/http.js';
import { CLEAR_COOKIE, hasSessionCookie, readSession } from './_lib/session.js';

/** GET /api/race/me: { name }, with name null when signed out, so a signed out visit logs no failed request. */
export function GET(request: Request): Promise<Response> {
  return handle(request, async ({ redis }) => {
    const id = await readSession(request, redis, Date.now());
    const name = id ? await redis.run(['HGET', NAMES_KEY, id]) : null;
    if (typeof name === 'string') return json({ name });
    // an expired or forged cookie, or an account deleted on request: drop the cookie too
    return json({ name: null }, 200, hasSessionCookie(request) ? { 'set-cookie': CLEAR_COOKIE } : {});
  });
}
