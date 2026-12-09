import type { IBoardRow } from '../contracts';

// A board that does not answer in time is treated as absent, never as a hang.
const TIMEOUT_MS = 5000;

type TParse<T> = (body: unknown) => T | null;

export interface IBoardApi {
  get<T>(path: string, parse: TParse<T>): Promise<T | null>;
  post<T>(path: string, body: unknown, parse: TParse<T>): Promise<T | null>;
  remove(path: string): Promise<boolean>;
  abortAll(): void;
}

/** Same origin JSON requests that resolve null on any failure: network, timeout, status or shape. */
export const createBoardApi = (): IBoardApi => {
  const live = new Set<AbortController>();
  const request = async <T>(path: string, init: RequestInit, parse: TParse<T>): Promise<T | null> => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    live.add(controller);
    try {
      const response = await fetch(path, { ...init, signal: controller.signal });
      return response.ok ? parse(await response.json()) : null;
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
      live.delete(controller);
    }
  };
  return {
    get: (path, parse) => request(path, { method: 'GET' }, parse),
    post: (path, body, parse) =>
      request(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }, parse),
    remove: async (path) => (await request(path, { method: 'DELETE' }, () => true)) === true,
    abortAll: () => {
      for (const controller of live) controller.abort();
      live.clear();
    },
  };
};

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;

export const parseConfig: TParse<{ clientId: string }> = (body) =>
  isRecord(body) && body.enabled === true && typeof body.clientId === 'string' && body.clientId ? { clientId: body.clientId } : null;

export const parseName: TParse<{ name: string | null }> = (body) =>
  isRecord(body) && (typeof body.name === 'string' || body.name === null) ? { name: body.name } : null;

export const parseSubmit: TParse<{ rank: number; best: boolean }> = (body) =>
  isRecord(body) && Number.isInteger(body.rank) && typeof body.best === 'boolean' ? { rank: body.rank as number, best: body.best } : null;

const isRow = (value: unknown): value is IBoardRow =>
  isRecord(value) &&
  typeof value.rank === 'number' &&
  typeof value.name === 'string' &&
  typeof value.points === 'number' &&
  typeof value.time === 'string' &&
  typeof value.position === 'number' &&
  typeof value.you === 'boolean';

export const parseBoard: TParse<{ rows: IBoardRow[]; me: IBoardRow | null }> = (body) =>
  isRecord(body) && Array.isArray(body.rows) ? { rows: body.rows.filter(isRow), me: isRow(body.me) ? body.me : null } : null;
