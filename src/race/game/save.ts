// race:v2 (v3 section 6), the visitor's races. Storage may hold an older build's data, another tab's or a hand edit, so
// every field is checked on the way in and anything odd falls back to the empty save. race:v1, the earlier lap game's
// save, is never read; it goes only when the visitor clears their progress, as the privacy page says.
// Storage that throws (private mode, a full quota) keeps the race playable: the progress then lives for this visit only.
import type { ISavedRace, ISaveV2, TAssistMode, TCameraMode } from '../contracts';

const KEY = 'race:v2';
const LEGACY_KEY = 'race:v1';
const ASSISTS: readonly TAssistMode[] = ['assisted', 'pro'];
const CAMERAS: readonly TCameraMode[] = ['chase', 'tcam', 'cockpit'];
const MAX_CHARS = 50_000;
export const HISTORY = 10;

export const EMPTY_SAVE: ISaveV2 = {
  v: 2,
  races: 0,
  best: null,
  fastest: null,
  history: [],
  chapters: [],
  bestReactionMs: null,
  assist: 'assisted',
  camera: 'chase',
  calm: null,
};

type TRecord = Record<string, unknown>;

const isRecord = (value: unknown): value is TRecord => typeof value === 'object' && value !== null && !Array.isArray(value);
const oneOf = <T extends string>(value: unknown, options: readonly T[], fallback: T): T =>
  options.includes(value as T) ? (value as T) : fallback;
const count = (value: unknown, most: number): number | null =>
  typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= most ? value : null;
const positiveMs = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) && value > 0 && value < 3_600_000 ? value : null;

const savedRace = (value: unknown): ISavedRace | null => {
  if (!isRecord(value)) return null;
  const ms = positiveMs(value.ms);
  const position = count(value.position, 12);
  const points = count(value.points, 100_000);
  const overtakes = count(value.overtakes, 99);
  const clean = count(value.clean, 99);
  const contacts = count(value.contacts, 999);
  const topKmh = count(value.topKmh, 500);
  const day = typeof value.day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value.day) ? value.day : null;
  if (ms === null || !position || points === null || overtakes === null || clean === null || contacts === null || topKmh === null || !day) return null;
  return { ms, position, points, overtakes, clean, contacts, topKmh, assist: oneOf(value.assist, ASSISTS, 'assisted'), day };
};

const read = (): string | null => {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
};

/** The stored save, its chapter ids checked against the chapters this build knows. */
export const loadSave = (chapters: ReadonlySet<string>): ISaveV2 => {
  const text = read();
  if (!text || text.length > MAX_CHARS) return EMPTY_SAVE;
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return EMPTY_SAVE;
  }
  if (!isRecord(value) || value.v !== 2) return EMPTY_SAVE;
  const history = Array.isArray(value.history) ? value.history.map(savedRace).filter((race): race is ISavedRace => race !== null) : [];
  const reached = Array.isArray(value.chapters) ? value.chapters.filter((id): id is string => typeof id === 'string' && chapters.has(id)) : [];
  return {
    v: 2,
    races: count(value.races, 1_000_000) ?? 0,
    best: savedRace(value.best),
    fastest: savedRace(value.fastest),
    history: history.slice(0, HISTORY),
    chapters: [...new Set(reached)],
    bestReactionMs: positiveMs(value.bestReactionMs),
    assist: oneOf(value.assist, ASSISTS, 'assisted'),
    camera: oneOf(value.camera, CAMERAS, 'chase'),
    calm: typeof value.calm === 'boolean' ? value.calm : null,
  };
};

export const writeSave = (save: ISaveV2) => {
  try {
    localStorage.setItem(KEY, JSON.stringify(save));
  } catch {
    // private mode or a full quota: the race keeps its progress in memory
  }
};

export const clearSave = () => {
  try {
    localStorage.removeItem(KEY);
    localStorage.removeItem(LEGACY_KEY);
  } catch {
    // nothing stored, nothing to clear
  }
};

/** Most points, then the faster time. */
export const betterRace = (race: ISavedRace, than: ISavedRace | null) => than === null || race.points > than.points || (race.points === than.points && race.ms < than.ms);
