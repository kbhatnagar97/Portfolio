import { NAMES_KEY } from './_lib/board.js';
import { verifyGoogleIdToken } from './_lib/google.js';
import { fail, handle, json, readJson, sameOrigin } from './_lib/http.js';
import { defaultName } from './_lib/names.js';
import { CLEAR_COOKIE, startSession } from './_lib/session.js';

/** POST /api/race/session { credential }: signs in with a Google ID token; stores no email and no Google name. */
export function POST(request: Request): Promise<Response> {
  return handle(request, async ({ env, redis }) => {
    const body = await readJson(request);
    if (body instanceof Response) return body;
    if (typeof body.credential !== 'string') return fail(400, 'credential');
    const nowMs = Date.now();
    const subject = await verifyGoogleIdToken(body.credential, env.clientId, nowMs);
    if (!subject) return fail(401, 'token');
    const { id, cookie } = await startSession(redis, subject, nowMs);
    const [, name] = await redis.pipeline([
      ['HSETNX', NAMES_KEY, id, defaultName()],
      ['HGET', NAMES_KEY, id],
    ]);
    if (typeof name !== 'string') return fail(503, 'storage');
    return json({ name }, 200, { 'set-cookie': cookie });
  });
}

/** DELETE /api/race/session: signs out; works even after the board was switched off. */
export function DELETE(request: Request): Response {
  return sameOrigin(request) ? json({ ok: true }, 200, { 'set-cookie': CLEAR_COOKIE }) : fail(403, 'origin');
}
