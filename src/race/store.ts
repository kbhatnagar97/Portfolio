import type { IHudSnapshot, IStore, IUiSnapshot, TVenueId } from './contracts';
import { prefs } from './prefs';
import { pageVenue, VENUES } from './venues';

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

/** The values before the game's first publish: the player on the grid with the boost at its start charge. */
export const hudStart = (venue: TVenueId): IHudSnapshot => {
  const { mode } = VENUES[venue];
  const fieldSize = mode === 'compete' ? 12 : 1;
  return {
    venue,
    mode,
    speedKmh: 0,
    gear: 0,
    raceMs: 0,
    position: fieldSize,
    fieldSize,
    ahead: null,
    behind: null,
    points: 0,
    combo: 1,
    comboLeft01: 0,
    boost01: 0.8,
    boosting: false,
    boostReady: false,
    towing: false,
    rewinds: 3,
    collected: 0,
    tokens: 0,
    progress: 0,
    lap: 1,
    laps: 1,
    lapMs: 0,
    delta: null,
    corner: null,
  };
};

/** The first ui snapshot: the page's venue, the saved choices, the device and the reduced motion setting. */
export const uiStart = (venue: TVenueId): IUiSnapshot => {
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  return {
    venue,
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
    laps: 1,
    weather: 'dry',
    replay: false,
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
    shot: null,
    result: null,
    announce: '',
  };
};

export const hud = createStore<IHudSnapshot>(hudStart(pageVenue()));
export const ui = createStore<IUiSnapshot>(uiStart(pageVenue()));
