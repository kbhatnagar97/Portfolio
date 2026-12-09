import type { ISaveV1, TCameraMode, TTierName } from './contracts';

// The page's own saved choices (gdd 8.7). Storage throws in private mode or when full, so every key falls back to memory.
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

export const prefs = {
  sound: () => read('race-sound') === 'on',
  setSound: (on: boolean) => write('race-sound', on ? 'on' : 'off'),

  // the tier the governor settled on last visit: the next visit starts there and skips calibration
  tier: (): TTierName | null => {
    const saved = readJson<{ tier: TTierName; v: number }>('race-tier');
    return saved?.v === 1 && TIER_NAMES.includes(saved.tier ?? '') ? (saved.tier ?? null) : null;
  },
  saveTier: (tier: TTierName) => write('race-tier', JSON.stringify({ tier, v: 1 })),

  // boots that never reached 10 s of frames or a pagehide: iOS kills a tab over its memory limit without any event
  crashes,
  markBooting: () => write('race-booting', String(crashes() + 1)),
  clearBooting: () => write('race-booting', null),

  // true after the visitor left a slow lap for the dossier, false after Load 3D anyway
  poster: (): boolean | null => {
    const value = read('race-poster');
    return value === null ? null : value === '1';
  },
  setPoster: (on: boolean) => write('race-poster', on ? '1' : '0'),

  // the game owns race:v1; its calm override decides whether reduced motion still asks before driving
  calm: (): boolean | null => {
    const calm = readJson<ISaveV1>('race:v1')?.calm;
    return typeof calm === 'boolean' ? calm : null;
  },
  // the game saves ui.camera, which the integration writes, into race:v1; the next visit starts on it
  camera: (): TCameraMode => {
    const camera = readJson<ISaveV1>('race:v1')?.camera;
    return camera && CAMERAS.includes(camera) ? camera : 'chase';
  },
};
