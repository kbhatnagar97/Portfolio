import type { IFieldStat, IGame, IInput, IRaceStats, IScriptedKeys, TDriveKey, TRaceTestHooks, TRenderMode } from './contracts';

const DRIVE_KEYS: readonly TDriveKey[] = ['throttle', 'brake', 'steady', 'left', 'right', 'boost'];

/** What stats() reports before a live view exists, on the poster path and while the race loads. */
export const restStats = (mode: TRenderMode, reducedMotion: boolean): IRaceStats => ({
  phase: 'intro',
  assist: 'assisted',
  s: 0,
  d: 0,
  speedKmh: 0,
  charge: 0,
  brake: 0,
  slip: 0,
  gear: 0,
  rpm: 0,
  trauma: 0,
  raceMs: 0,
  position: 12,
  points: 0,
  overtakes: 0,
  collected: 0,
  combo: 1,
  rewinds: 3,
  contacts: 0,
  energy01: 0,
  tow01: 0,
  aero01: 0,
  mode,
  tier: 'low',
  camera: 'chase',
  fovDeg: 0,
  dpr: 0,
  renderPixels: 0,
  fps: 0,
  frameMsP50: 0,
  frameMsP95: 0,
  frameMsP99: 0,
  cpuMsP50: 0,
  calls: 0,
  triangles: 0,
  geometries: 0,
  textures: 0,
  programs: 0,
  renderer: '',
  capped30: false,
  contextLost: false,
  reducedMotion,
  calm: false,
});

/** All 12 cars for the field() hook, the player first. */
export const fieldStats = ({ state, car, field }: Pick<IGame, 'state' | 'car' | 'field'>): IFieldStat[] => [
  { car: 0, position: state.position, s: car.s, d: car.d, speedKmh: car.speed * 3.6, progress: field.playerProgress },
  ...field.rivals.map((rival) => ({ car: rival.index + 1, position: rival.place, s: rival.s, d: rival.d, speedKmh: rival.speed * 3.6, progress: rival.progress })),
];

/** The keys() hook: every drive key held or released as a visitor would press it, until the next call. */
export const holdKeys = (input: IInput, held: Readonly<IScriptedKeys>) => {
  for (const key of DRIVE_KEYS) input.key(key, held[key] === true);
};

/** window.__race with ?test: main.ts installs it at boot, app/mount.tsx fills it in once the race is ready. */
export const installTestHooks = (mode: TRenderMode): TRaceTestHooks => {
  const idle = () => {};
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const hooks: TRaceTestHooks = {
    ready: false,
    mode,
    start: idle,
    seek: idle,
    setCamera: idle,
    setTier: idle,
    setAssist: idle,
    setRace: idle,
    setReplay: idle,
    setField: idle,
    setIntro: idle,
    autopilot: idle,
    keys: idle,
    rewind: () => false,
    field: () => [],
    loseContext: idle,
    restoreContext: idle,
    stats: () => restStats(hooks.mode, reducedMotion),
  };
  window.__race = hooks;
  return hooks;
};
