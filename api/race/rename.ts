import { NAMES_KEY } from './_lib/board.js';
import { fail, handle, json, readJson } from './_lib/http.js';
import { cleanName, isBlocked } from './_lib/names.js';
import { readSession } from './_lib/session.js';

/** POST /api/race/rename { name }: 3 to 20 letters, digits and spaces, not on the blocklist; answers the stored name. */
export function POST(request: Request): Promise<Response> {
  return handle(request, async ({ redis }) => {
    const body = await readJson(request);
    if (body instanceof Response) return body;
    const id = await readSession(request, redis, Date.now());
    if (!id) return fail(401, 'signed-out');
    const name = cleanName(body.name);
    if (!name) return fail(400, 'invalid');
    if (await isBlocked(name)) return fail(400, 'blocked');
    await redis.run(['HSET', NAMES_KEY, id, name]);
    return json({ name });
  });
}
