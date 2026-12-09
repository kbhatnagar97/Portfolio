import type { IHudSnapshot, IStore, IUiSnapshot } from './contracts';
import { prefs } from './prefs';

// useSyncExternalStore needs the same snapshot object until something changes, so a patch that changes nothing keeps it.
export const createStore = <T extends object>(initial: T): IStore<T> => {
  let snapshot = initial;
  const listeners = new Set<() => void>();
  return {
    get: () => snapshot,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    set: (patch) => {
      for (const key in patch) {
        if (Object.is(patch[key], snapshot[key])) continue;
        snapshot = { ...snapshot, ...patch };
        listeners.forEach((listener) => listener());
        return;
      }
    },
  };
};

// Published by the game at 10 Hz; these are the values before the first publish.
export const hud = createStore<IHudSnapshot>({
  speedKmh: 0,
  gear: 0,
  lapMs: 0,
  bestMs: null,
  deltaMs: null,
  deltaState: 'none',
  sector: 0,
  sectorStates: ['none', 'none', 'none'],
  sectorMs: [null, null, null],
  chips: 0,
  chipsTotal: 50,
  set: 0,
  newThisLap: 0,
  setFull: false,
  pips: 'o'.repeat(50),
  lapBySector: [0, 0, 0],
  setBySector: [0, 0, 0],
  sectorTotals: [18, 22, 10],
  trail: null,
  trailGot: 0,
  score: 0,
  multiplier: 1,
  chain01: 0,
  pending: 0,
  progress: 0,
  ghostProgress: null,
  next: '',
  pushing: false,
  medalTarget: null,
});

const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

export const ui = createStore<IUiSnapshot>({
  mode: 'loading',
  notice: null,
  loading01: 0,
  phase: 'intro',
  pauseReason: null,
  device: matchMedia('(pointer: coarse)').matches ? 'touch' : 'desktop',
  lastSource: 'pointer',
  lap: 0,
  lights: -1,
  assist: 'cruise',
  autodrive: false,
  camera: prefs.camera(),
  ghost: 'off',
  ghostOwnerReady: false,
  sound: prefs.sound(),
  reducedMotion,
  calm: prefs.calm() ?? reducedMotion,
  quality: 'auto',
  tier: 'medium',
  celebration: 'none',
  hint: null,
  launch: null,
  toasts: [],
  radio: null,
  sectorCard: null,
  summary: null,
  finale: null,
  map: null,
  announce: '',
});
