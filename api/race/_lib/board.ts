import type { IBoardRow, TBoardScope } from '../../../src/race/contracts.js';

// Keys: a hash of display names by account id, a sorted set per board, a short lived marker per account for the rate limit.
export const NAMES_KEY = 'race:names';
const ALL_KEY = 'race:board:all';
export const limitKey = (id: string): string => `race:limit:${id}`;

export const TOP_ROWS = 20;
// A week's board outlives its week by five weeks at most, then Redis deletes it.
export const WEEK_TTL_S = 35 * 86_400;
const DAY_MS = 86_400_000;

// One score orders a board by points, then the faster time, then the better place: exact in a double below 2^53.
const POINTS_UNIT = 1e8;
const TIME_UNIT = 100;
const MS_CEILING = 999_999;
const PLACE_CEILING = 99;

export interface IBoardEntry {
  readonly points: number;
  readonly ms: number;
  readonly position: number;
}

export const encodeScore = ({ points, ms, position }: IBoardEntry): number =>
  points * POINTS_UNIT + (MS_CEILING - Math.round(ms)) * TIME_UNIT + (PLACE_CEILING - position);

export const decodeScore = (score: number): IBoardEntry => {
  const points = Math.floor(score / POINTS_UNIT);
  const rest = score - points * POINTS_UNIT;
  return { points, ms: MS_CEILING - Math.floor(rest / TIME_UNIT), position: PLACE_CEILING - (rest % TIME_UNIT) };
};

/** ISO week of a UTC time, '2026-W50': weeks start on Monday 00:00 UTC. */
export const weekKey = (nowMs: number): string => {
  const date = new Date(nowMs);
  const midnight = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
  const thursday = midnight + (3 - ((date.getUTCDay() + 6) % 7)) * DAY_MS;
  const year = new Date(thursday).getUTCFullYear();
  const week = 1 + Math.floor((thursday - Date.UTC(year, 0, 1)) / (7 * DAY_MS));
  return `${year}-W${String(week).padStart(2, '0')}`;
};

export const boardKey = (scope: TBoardScope, nowMs: number): string => (scope === 'all' ? ALL_KEY : `race:board:week:${weekKey(nowMs)}`);

/** Race time as the HUD shows it, '1:52.318'. */
export const formatTime = (ms: number): string => {
  const whole = Math.round(ms);
  const seconds = Math.floor(whole / 1000) % 60;
  return `${Math.floor(whole / 60_000)}:${String(seconds).padStart(2, '0')}.${String(whole % 1000).padStart(3, '0')}`;
};

// A row whose name was deleted on request still ranks until its races go too.
const FALLBACK_NAME = 'Driver';

export const boardRow = (rank: number, name: unknown, score: number, you: boolean): IBoardRow => {
  const { points, ms, position } = decodeScore(score);
  return { rank, name: typeof name === 'string' ? name : FALLBACK_NAME, points, time: formatTime(ms), position, you };
};
