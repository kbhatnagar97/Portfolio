import { fromBase64Url, utf8 } from './crypto.js';

// Google signs its ID tokens with RS256 keys published here, rotated every few days.
const CERTS_URL = 'https://www.googleapis.com/oauth2/v3/certs';
const ISSUERS: ReadonlySet<string> = new Set(['accounts.google.com', 'https://accounts.google.com']);
const RS256 = { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' };
const TIMEOUT_MS = 5000;
const CLOCK_SKEW_S = 300;
// Google's ID tokens live an hour; an older iat is a replayed token.
const MAX_TOKEN_AGE_S = 7200;
// An unknown kid refetches the keys at most this often, so forged kids cannot flood Google.
const REFETCH_MS = 60_000;
const DEFAULT_MAX_AGE_S = 3600;
const MAX_TOKEN_CHARS = 4096;

interface IKeySet {
  readonly byKid: ReadonlyMap<string, CryptoKey>;
  readonly expiresMs: number;
}

let keySet: IKeySet | null = null;
let loading: Promise<IKeySet | null> | null = null;
let forcedAtMs = Number.NEGATIVE_INFINITY;

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;

const maxAgeMs = (cacheControl: string | null): number => {
  const seconds = Number(/max-age=(\d+)/.exec(cacheControl ?? '')?.[1] ?? DEFAULT_MAX_AGE_S);
  return Math.min(Math.max(seconds, 60), 86_400) * 1000;
};

const fetchKeys = async (nowMs: number): Promise<IKeySet | null> => {
  const response = await fetch(CERTS_URL, { signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!response.ok) return null;
  const body: unknown = await response.json();
  const byKid = new Map<string, CryptoKey>();
  for (const jwk of isRecord(body) && Array.isArray(body.keys) ? (body.keys as unknown[]) : []) {
    if (!isRecord(jwk) || jwk.kty !== 'RSA' || typeof jwk.kid !== 'string' || typeof jwk.n !== 'string' || typeof jwk.e !== 'string') continue;
    try {
      byKid.set(jwk.kid, await crypto.subtle.importKey('jwk', { kty: 'RSA', n: jwk.n, e: jwk.e, alg: 'RS256', ext: true }, RS256, false, ['verify']));
    } catch {
      // a key this runtime cannot import verifies nothing; the others still do
    }
  }
  return byKid.size > 0 ? { byKid, expiresMs: nowMs + maxAgeMs(response.headers.get('cache-control')) } : null;
};

const refresh = async (nowMs: number): Promise<void> => {
  loading ??= fetchKeys(nowMs).catch(() => null);
  const fresh = await loading;
  loading = null;
  if (fresh) keySet = fresh;
};

const keyFor = async (kid: string, nowMs: number): Promise<CryptoKey | null> => {
  if (!keySet || keySet.expiresMs <= nowMs) await refresh(nowMs);
  let key = keySet?.byKid.get(kid);
  if (!key && nowMs - forcedAtMs > REFETCH_MS) {
    forcedAtMs = nowMs;
    await refresh(nowMs);
    key = keySet?.byKid.get(kid);
  }
  return key ?? null;
};

const decodePart = (part: string): Record<string, unknown> | null => {
  const bytes = fromBase64Url(part);
  if (!bytes) return null;
  try {
    const value: unknown = JSON.parse(new TextDecoder().decode(bytes));
    return isRecord(value) ? value : null;
  } catch {
    return null;
  }
};

/** The Google account id (sub) of a genuine, current ID token issued to this site's client id, else null. */
export const verifyGoogleIdToken = async (token: string, clientId: string, nowMs: number): Promise<string | null> => {
  const parts = token.split('.');
  if (token.length > MAX_TOKEN_CHARS || parts.length !== 3) return null;
  const [headerPart, payloadPart, signaturePart] = parts as [string, string, string];
  const header = decodePart(headerPart);
  const payload = decodePart(payloadPart);
  const signature = fromBase64Url(signaturePart);
  if (!header || !payload || !signature || header.alg !== 'RS256' || typeof header.kid !== 'string') return null;
  const key = await keyFor(header.kid, nowMs);
  if (!key || !(await crypto.subtle.verify(RS256, key, signature, utf8(`${headerPart}.${payloadPart}`)))) return null;
  const nowS = nowMs / 1000;
  const { iss, aud, exp, iat, sub } = payload;
  if (typeof iss !== 'string' || !ISSUERS.has(iss) || aud !== clientId) return null;
  if (typeof exp !== 'number' || exp <= nowS) return null;
  if (typeof iat !== 'number' || iat > nowS + CLOCK_SKEW_S || iat < nowS - MAX_TOKEN_AGE_S || iat >= exp) return null;
  return typeof sub === 'string' && /^[A-Za-z0-9_-]{1,255}$/.test(sub) ? sub : null;
};
