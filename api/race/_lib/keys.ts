import { toBase64Url } from './crypto.js';
import { RedisError, type IRedis } from './redis.js';

/** The board's two HMAC keys. They are made inside Redis on first use, so no person ever creates, sees or pastes a secret. */
export interface IRaceKeys {
  readonly session: string; // signs session cookies: deleting race:key:session signs everyone out and keeps every row
  readonly account: string; // turns Google account ids into board ids: deleting race:key:account detaches every player from their rows
}

export const SESSION_KEY = 'race:key:session';
export const ACCOUNT_KEY = 'race:key:account';
// Warm instances read the keys again after this long, so a deleted session key signs everyone out on every instance.
const REUSE_MS = 10 * 60_000;
const MIN_KEY_CHARS = 32;

let cache: { readonly keys: Promise<IRaceKeys>; readonly at: number } | null = null;

const newKey = (): string => toBase64Url(crypto.getRandomValues(new Uint8Array(32)));

const fetchKeys = async (redis: IRedis): Promise<IRaceKeys> => {
  // SET NX keeps the first key ever written, so instances starting together still agree on one pair.
  const [, , pair] = await redis.pipeline([
    ['SET', SESSION_KEY, newKey(), 'NX'],
    ['SET', ACCOUNT_KEY, newKey(), 'NX'],
    ['MGET', SESSION_KEY, ACCOUNT_KEY],
  ]);
  const [session, account] = Array.isArray(pair) ? pair : [];
  if (typeof session !== 'string' || typeof account !== 'string' || session.length < MIN_KEY_CHARS || account.length < MIN_KEY_CHARS)
    throw new RedisError('keys');
  return { session, account };
};

/** The keys, read from Redis at most once per ten minutes per instance; a failed read is retried by the next request. */
export const raceKeys = (redis: IRedis, nowMs: number): Promise<IRaceKeys> => {
  if (!cache || nowMs - cache.at >= REUSE_MS || nowMs < cache.at) {
    const keys = fetchKeys(redis);
    cache = { keys, at: nowMs };
    keys.catch(() => {
      if (cache?.keys === keys) cache = null;
    });
  }
  return cache.keys;
};
