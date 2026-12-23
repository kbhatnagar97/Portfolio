import type { ISavedRace, ISaveV3, TCameraMode, TTierName } from './contracts';
import { pageVenue } from './venues';

// The page's own saved choices. Storage throws in private mode or when full, so every key falls back to memory.
const memory = new Map<string, string | null>();

const read = (key: string): string | null => {
  if (memory.has(key)) return memory.get(key) ?? null;
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};

const write = (key: string, value: string | null) => {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
    memory.delete(key);
  } catch {
    memory.set(key, value);
  }
};

const readJson = <T>(key: string): Partial<T> | null => {
  try {
    const value: unknown = JSON.parse(read(key) ?? 'null');
    return value && typeof value === 'object' ? (value as Partial<T>) : null;
  } catch {
    return null;
  }
};

const TIER_NAMES: readonly string[] = ['high', 'medium', 'low'];
const CAMERAS: readonly string[] = ['chase', 'tcam', 'cockpit'];
const crashes = () => Number(read('race-booting')) || 0;
// the game owns race:v3:<venue> and writes it at the finish and on pagehide; the page only reads it
const saved = () => readJson<ISaveV3>(`race:v3:${pageVenue()}`);

const isSavedRace = (race: unknown): race is ISavedRace => {
  const { ms, position, points, day } = (race ?? {}) as Partial<ISavedRace>;
  return Number.isFinite(ms) && Number.isFinite(position) && Number.isFinite(points) && typeof day === 'string';
};

export const prefs = {
  // on unless turned off: it starts with the press on Start, beside a toggle that stays on screen
  sound: () => read('race-sound') !== 'off',
  setSound: (on: boolean) => write('race-sound', on ? 'on' : 'off'),

  // the tier the governor settled on last visit: the next visit starts there and skips calibration
  tier: (): TTierName | null => {
    const value = readJson<{ tier: TTierName; v: number }>('race-tier');
    return value?.v === 1 && TIER_NAMES.includes(value.tier ?? '') ? (value.tier ?? null) : null;
  },
  saveTier: (tier: TTierName) => write('race-tier', JSON.stringify({ tier, v: 1 })),

  // boots that never reached 10 s of frames or a pagehide: iOS kills a tab over its memory limit without any event
  crashes,
  markBooting: () => write('race-booting', String(crashes() + 1)),
  clearBooting: () => write('race-booting', null),

  // false after Load 3D anyway, so the software notice stays away; true only from an earlier build's still page choice
  poster: (): boolean | null => {
    const value = read('race-poster');
    return value === null ? null : value === '1';
  },
  setPoster: (on: boolean) => write('race-poster', on ? '1' : '0'),

  // the saved calm override decides whether reduced motion still asks before driving
  calm: (): boolean | null => {
    const calm = saved()?.calm;
    return typeof calm === 'boolean' ? calm : null;
  },
  camera: (): TCameraMode => {
    const camera = saved()?.camera;
    return camera && CAMERAS.includes(camera) ? camera : 'chase';
  },
  // this device's finished races, newest first
  races: (): readonly ISavedRace[] => {
    const history: unknown = saved()?.history;
    return Array.isArray(history) ? history.filter(isSavedRace) : [];
  },
};
