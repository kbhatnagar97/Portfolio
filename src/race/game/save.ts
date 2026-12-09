// race:v1 (gdd 8.7), the visitor's progress. Storage may hold an older build's data, another tab's or a hand edit, so
// every field is checked on the way in and anything odd falls back to the empty save. Storage that throws (private
// mode, a full quota) keeps the lap playable: the progress then lives for this visit only.
import type { ISavedLap, ISaveV1, TAssistMode, TCameraMode, TGhostChoice, TMedal } from '../contracts';

const KEY = 'race:v1';
const MEDALS: readonly TMedal[] = ['none', 'bronze', 'silver', 'gold', 'author'];
const ASSISTS: readonly TAssistMode[] = ['cruise', 'assisted', 'pro'];
const CAMERAS: readonly TCameraMode[] = ['chase', 'tcam', 'cockpit'];
const GHOSTS: readonly TGhostChoice[] = ['off', 'best', 'owner'];
const MAX_CHARS = 200_000;

export const EMPTY_SAVE: ISaveV1 = {
  v: 1,
  set: [],
  trails: [],
  laps: 0,
  best: null,
  bestSectorsMs: [null, null, null],
  bestReactionMs: null,
  medal: 'none',
  finaleSeen: false,
  assist: 'cruise',
  camera: 'chase',
  ghost: 'off',
  calm: null,
};

type TRecord = Record<string, unknown>;

const isRecord = (value: unknown): value is TRecord => typeof value === 'object' && value !== null && !Array.isArray(value);
const oneOf = <T extends string>(value: unknown, options: readonly T[], fallback: T): T =>
  options.includes(value as T) ? (value as T) : fallback;
const positiveMs = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) && value > 0 && value < 3_600_000 ? value : null;
const ids = (value: unknown, known: ReadonlySet<string>) =>
  Array.isArray(value) ? [...new Set(value.filter((id): id is string => typeof id === 'string' && known.has(id)))] : [];

const savedLap = (value: unknown): ISavedLap | null => {
  if (!isRecord(value) || !Array.isArray(value.sectorsMs) || value.sectorsMs.length !== 3) return null;
  const ms = positiveMs(value.ms);
  const sectors = value.sectorsMs.map(positiveMs);
  if (ms === null || sectors.some((s) => s === null) || typeof value.ghost !== 'string' || value.ghost.length > MAX_CHARS) return null;
  return { ms, assist: oneOf(value.assist, ASSISTS, 'cruise'), sectorsMs: [sectors[0] ?? 0, sectors[1] ?? 0, sectors[2] ?? 0], ghost: value.ghost };
};

const read = (): string | null => {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
};

/** The stored save, checked against the chip and trail ids this build knows. */
export const loadSave = (chips: ReadonlySet<string>, trails: ReadonlySet<string>): ISaveV1 => {
  const text = read();
  if (!text || text.length > MAX_CHARS) return EMPTY_SAVE;
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return EMPTY_SAVE;
  }
  if (!isRecord(value) || value.v !== 1) return EMPTY_SAVE;
  const sectors = Array.isArray(value.bestSectorsMs) ? value.bestSectorsMs : [];
  return {
    v: 1,
    set: ids(value.set, chips),
    trails: ids(value.trails, trails),
    laps: typeof value.laps === 'number' && Number.isInteger(value.laps) && value.laps >= 0 ? value.laps : 0,
    best: savedLap(value.best),
    bestSectorsMs: [positiveMs(sectors[0]), positiveMs(sectors[1]), positiveMs(sectors[2])],
    bestReactionMs: positiveMs(value.bestReactionMs),
    medal: oneOf(value.medal, MEDALS, 'none'),
    finaleSeen: value.finaleSeen === true,
    assist: oneOf(value.assist, ASSISTS, 'cruise'),
    camera: oneOf(value.camera, CAMERAS, 'chase'),
    ghost: oneOf(value.ghost, GHOSTS, 'off'),
    calm: typeof value.calm === 'boolean' ? value.calm : null,
  };
};

export const writeSave = (save: ISaveV1) => {
  try {
    localStorage.setItem(KEY, JSON.stringify(save));
  } catch {
    // private mode or a full quota: the lap keeps its progress in memory
  }
};

export const clearSave = () => {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // nothing stored, nothing to clear
  }
};
