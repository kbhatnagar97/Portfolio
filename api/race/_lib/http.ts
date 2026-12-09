import { readEnv, type IRaceEnv } from './env.js';
import { createRedis, RedisError, type IRedis } from './redis.js';

// A result with a ten minute trace is under 2 KB; anything far larger is not from the game.
const MAX_BODY_BYTES = 8192;

export const json = (body: unknown, status = 200, headers: Record<string, string> = {}): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers },
  });

export const fail = (status: number, error: string, headers?: Record<string, string>): Response => json({ error }, status, headers);

/** A browser always names the page's origin on a POST: a different one is another site acting with the visitor's cookie. */
export const sameOrigin = (request: Request): boolean => {
  const origin = request.headers.get('origin');
  if (!origin) return true;
  try {
    return new URL(origin).host === (request.headers.get('host') ?? new URL(request.url).host);
  } catch {
    return false;
  }
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** The JSON object a same origin request sent, or the response that refuses it. */
export const readJson = async (request: Request): Promise<Record<string, unknown> | Response> => {
  if (!sameOrigin(request)) return fail(403, 'origin');
  if (!(request.headers.get('content-type') ?? '').startsWith('application/json')) return fail(415, 'type');
  if (Number(request.headers.get('content-length') ?? 0) > MAX_BODY_BYTES) return fail(413, 'size');
  const text = await request.text();
  if (text.length > MAX_BODY_BYTES) return fail(413, 'size');
  try {
    const value: unknown = JSON.parse(text);
    return isRecord(value) ? value : fail(400, 'body');
  } catch {
    return fail(400, 'body');
  }
};

export interface IRaceContext {
  readonly env: IRaceEnv;
  readonly redis: IRedis;
}

/** Runs one board request: 404 while the board is not configured, 503 when storage fails. Logs never carry request data. */
export const handle = async (request: Request, work: (context: IRaceContext) => Promise<Response>): Promise<Response> => {
  const env = readEnv();
  if (!env) return fail(404, 'off');
  try {
    return await work({ env, redis: createRedis(env.redisUrl, env.redisToken) });
  } catch (error) {
    const storage = error instanceof RedisError;
    const detail = storage ? error.message : error instanceof Error ? error.name : typeof error;
    console.error(`race api ${new URL(request.url).pathname}: ${detail}`);
    return storage ? fail(503, 'storage') : fail(500, 'server');
  }
};
