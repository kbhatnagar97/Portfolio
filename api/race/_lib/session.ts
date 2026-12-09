import { fromBase64Url, hmac, hmacVerify, toBase64Url } from './crypto.js';
import { raceKeys } from './keys.js';
import type { IRedis } from './redis.js';

export const SESSION_COOKIE = 'race_session';
export const SESSION_DAYS = 30;
const SESSION_S = SESSION_DAYS * 86_400;
// Sent only to the board's functions, never to the pages or the analytics tag.
const ATTRIBUTES = 'Path=/api/race; HttpOnly; Secure; SameSite=Lax';
const ACCOUNT_ID = /^[A-Za-z0-9_-]{22}$/;

/** The board's id for a Google account: keyed, so a stored id never reveals the Google account id. */
export const accountId = async (accountKey: string, subject: string): Promise<string> =>
  toBase64Url((await hmac(accountKey, `account|${subject}`)).subarray(0, 16));

export const sessionCookie = async (sessionKey: string, id: string, nowS: number): Promise<string> => {
  const payload = `${id}.${Math.floor(nowS) + SESSION_S}`;
  const signature = toBase64Url(await hmac(sessionKey, `session|${payload}`));
  return `${SESSION_COOKIE}=${payload}.${signature}; Max-Age=${SESSION_S}; ${ATTRIBUTES}`;
};

export const CLEAR_COOKIE = `${SESSION_COOKIE}=; Max-Age=0; ${ATTRIBUTES}`;

const cookieValue = (request: Request): string | null => {
  for (const part of (request.headers.get('cookie') ?? '').split(';')) {
    const at = part.indexOf('=');
    if (at > 0 && part.slice(0, at).trim() === SESSION_COOKIE) return part.slice(at + 1).trim();
  }
  return null;
};

export const hasSessionCookie = (request: Request): boolean => cookieValue(request) !== null;

/** Signs in a Google account whose token the caller verified: its board id and the cookie that carries it. */
export const startSession = async (redis: IRedis, subject: string, nowMs: number): Promise<{ readonly id: string; readonly cookie: string }> => {
  const keys = await raceKeys(redis, nowMs);
  const id = await accountId(keys.account, subject);
  return { id, cookie: await sessionCookie(keys.session, id, nowMs / 1000) };
};

/** The account id of a genuine, unexpired session cookie, else null; a request without a well formed cookie reads no key. */
export const readSession = async (request: Request, redis: IRedis, nowMs: number): Promise<string | null> => {
  const parts = (cookieValue(request) ?? '').split('.');
  if (parts.length !== 3) return null;
  const [id, expires, signature] = parts as [string, string, string];
  if (!ACCOUNT_ID.test(id) || !/^\d{1,12}$/.test(expires) || Number(expires) <= nowMs / 1000) return null;
  const bytes = fromBase64Url(signature);
  if (!bytes) return null;
  const { session } = await raceKeys(redis, nowMs);
  return (await hmacVerify(session, `session|${id}.${expires}`, bytes)) ? id : null;
};
