// Upstash's REST API through fetch: one command per POST, or several in one POST to /pipeline.
export type TRedisArg = string | number;
export type TRedisCommand = readonly TRedisArg[];
export type TRedisReply = string | number | null | readonly TRedisReply[];

export class RedisError extends Error {
  name = 'RedisError';
}

export interface IRedis {
  run(command: TRedisCommand): Promise<TRedisReply>;
  pipeline(commands: readonly TRedisCommand[]): Promise<TRedisReply[]>;
}

const TIMEOUT_MS = 5000;
const MAX_ERROR_CHARS = 120;

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;

const unwrap = (reply: unknown): TRedisReply => {
  if (isObject(reply) && typeof reply.error === 'string') throw new RedisError(reply.error.slice(0, MAX_ERROR_CHARS));
  if (isObject(reply) && 'result' in reply) return reply.result as TRedisReply;
  throw new RedisError('malformed reply');
};

export const createRedis = (url: string, token: string): IRedis => {
  const post = async (path: string, body: unknown): Promise<unknown> => {
    const response = await fetch(`${url}${path}`, {
      method: 'POST',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    }).catch(() => null);
    if (!response) throw new RedisError('unreachable');
    const reply: unknown = await response.json().catch(() => null);
    if (!response.ok && !(isObject(reply) && typeof reply.error === 'string')) throw new RedisError(`status ${response.status}`);
    return reply;
  };
  // Strings, so a score such as 130000092999 reaches Redis as exact digits, never in exponent form.
  const strings = (command: TRedisCommand): string[] => command.map(String);
  return {
    run: async (command) => unwrap(await post('', strings(command))),
    pipeline: async (commands) => {
      const replies = await post('/pipeline', commands.map(strings));
      if (!Array.isArray(replies) || replies.length !== commands.length) throw new RedisError('malformed pipeline reply');
      return replies.map(unwrap);
    },
  };
};
