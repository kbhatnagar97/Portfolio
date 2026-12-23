// race:v3:<venue> (contracts ISaveV3), the visitor's races in one game. Storage may hold an older build's data, another
// tab's or a hand edit, so every field is checked on the way in and anything odd falls back to the empty save. The
// earlier games' saves (race:v2, race:v1) are never read; they go only when the visitor clears their progress, as the
// privacy page says. Storage that throws (private mode, a full quota) keeps the race playable for this visit only.
import type { ISavedRace, ISaveV3, TAssistMode, TCameraMode, TLaps, TVenueId, TWeather } from '../contracts';

const LEGACY_KEYS = ['race:v2', 'race:v1'] as const;
const ASSISTS: readonly TAssistMode[] = ['assisted', 'pro', 'real'];
const LAPS: readonly TLaps[] = [1, 3, 5];
const WEATHERS: readonly TWeather[] = ['dry', 'wet'];
const CAMERAS: readonly TCameraMode[] = ['chase', 'tcam', 'cockpit'];
const MAX_CHARS = 50_000;
export const HISTORY = 10;

const key = (venue: TVenueId) => `race:v3:${venue}`;

export const emptySave = (venue: TVenueId): ISaveV3 => ({
  v: 3,
  venue,
  races: 0,
  best: null,
  history: [],
  assist: 'assisted',
  camera: 'chase',
  calm: null,
  laps: 1,
  weather: 'dry',
});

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
  const points = count(value.points, 1_000_000);
  const overtakes = count(value.overtakes, 99);
  const collected = count(value.collected, 999);
  const bestCombo = count(value.bestCombo, 5);
  const topKmh = count(value.topKmh, 500);
  const day = typeof value.day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value.day) ? value.day : null;
  if (ms === null || !position || points === null || overtakes === null || collected === null || !bestCombo || topKmh === null || !day) return null;
  return { ms, position, points, overtakes, collected, bestCombo, topKmh, day };
};

const read = (venue: TVenueId): string | null => {
  try {
    return localStorage.getItem(key(venue));
  } catch {
    return null;
  }
};

export const loadSave = (venue: TVenueId): ISaveV3 => {
  const text = read(venue);
  if (!text || text.length > MAX_CHARS) return emptySave(venue);
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return emptySave(venue);
  }
  if (!isRecord(value) || value.v !== 3) return emptySave(venue);
  const history = Array.isArray(value.history) ? value.history.map(savedRace).filter((race): race is ISavedRace => race !== null) : [];
  return {
    v: 3,
    venue,
    races: count(value.races, 1_000_000) ?? 0,
    best: savedRace(value.best),
    history: history.slice(0, HISTORY),
    assist: oneOf(value.assist, ASSISTS, 'assisted'),
    camera: oneOf(value.camera, CAMERAS, 'chase'),
    calm: typeof value.calm === 'boolean' ? value.calm : null,
    laps: LAPS.find((laps) => laps === value.laps) ?? 1,
    weather: oneOf(value.weather, WEATHERS, 'dry'),
    long: Object.fromEntries(([3, 5] as const).map((laps) => [laps, isRecord(value.long) ? savedRace(value.long[laps]) : null])),
  };
};

export const writeSave = (save: ISaveV3) => {
  try {
    localStorage.setItem(key(save.venue), JSON.stringify(save));
  } catch {
    // private mode or a full quota: the race keeps its progress in memory
  }
};

export const clearSave = (venue: TVenueId) => {
  try {
    localStorage.removeItem(key(venue));
    for (const legacy of LEGACY_KEYS) localStorage.removeItem(legacy);
  } catch {
    // nothing stored, nothing to clear
  }
};

/** Most points, then the faster time. */
export const betterRace = (race: ISavedRace, than: ISavedRace | null) => than === null || race.points > than.points || (race.points === than.points && race.ms < than.ms);
