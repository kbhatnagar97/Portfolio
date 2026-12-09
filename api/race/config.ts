import { readEnv } from './_lib/env.js';
import { json } from './_lib/http.js';

// The same answer for every visitor until the next deploy changes the env: browsers keep it a minute, the CDN five.
const CACHE = 'public, max-age=60, s-maxage=300';

/** GET /api/race/config: { enabled, clientId }; the client keeps the board off unless enabled is true. */
export function GET(): Response {
  const env = readEnv();
  return json(env ? { enabled: true, clientId: env.clientId } : { enabled: false, clientId: null }, 200, { 'cache-control': CACHE });
}
