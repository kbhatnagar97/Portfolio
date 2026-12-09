import type { IBoardView, IHudSnapshot, IStore, IUiSnapshot } from './contracts';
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

/** The values before the game's first publish: the player on grid slot 12 with the battery at its start charge. */
export const HUD_START: IHudSnapshot = {
  speedKmh: 0,
  gear: 0,
  raceMs: 0,
  bestMs: null,
  position: 12,
  fieldSize: 12,
  ahead: null,
  behind: null,
  energy01: 0.8,
  boosting: false,
  overtakeReady: false,
  towing: false,
  aeroOpen: false,
  sector: 0,
  sectorStates: ['none', 'none', 'none'],
  progress: 0,
  points: 0,
};

export const BOARD_START: IBoardView = { status: 'off', scope: 'week', rows: [], me: null, account: null, local: [], note: null };

/** The first ui snapshot: the saved choices, the device and the reduced motion setting. */
export const uiStart = (): IUiSnapshot => {
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  return {
    mode: 'loading',
    notice: null,
    loading01: 0,
    intro01: 0,
    phase: 'intro',
    pauseReason: null,
    device: matchMedia('(pointer: coarse)').matches ? 'touch' : 'desktop',
    lastSource: 'pointer',
    races: 0,
    lights: -1,
    assist: 'assisted',
    autodrive: false,
    camera: prefs.camera(),
    sound: prefs.sound(),
    reducedMotion,
    calm: prefs.calm() ?? reducedMotion,
    quality: 'auto',
    tier: 'medium',
    celebration: 'none',
    hint: null,
    launch: null,
    message: null,
    chapter: null,
    debrief: null,
    board: BOARD_START,
    announce: '',
  };
};

export const hud = createStore<IHudSnapshot>(HUD_START);
export const ui = createStore<IUiSnapshot>(uiStart());
