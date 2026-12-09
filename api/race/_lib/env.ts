// The functions run on Node, but the project carries no Node types: this is the one global they read.
declare const process: { readonly env: Readonly<Record<string, string | undefined>> };

export interface IRaceEnv {
  readonly clientId: string;
  readonly redisUrl: string;
  readonly redisToken: string;
  readonly builds: readonly string[] | null; // null accepts any build id
}

/** The board's settings, or null while any is missing: the board then stays off. */
export const readEnv = (): IRaceEnv | null => {
  const env = process.env;
  const clientId = env.RACE_GOOGLE_CLIENT_ID?.trim() ?? '';
  const redisUrl = (env.KV_REST_API_URL ?? env.UPSTASH_REDIS_REST_URL ?? '').trim().replace(/\/+$/, '');
  const redisToken = (env.KV_REST_API_TOKEN ?? env.UPSTASH_REDIS_REST_TOKEN ?? '').trim();
  if (!clientId || !redisUrl.startsWith('https://') || !redisToken) return null;
  const builds = (env.RACE_BUILD_IDS ?? '')
    .split(',')
    .map((id) => id.trim())
    .filter(Boolean);
  return { clientId, redisUrl, redisToken, builds: builds.length > 0 ? builds : null };
};
