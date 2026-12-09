import type { IRaceStats, TRaceTestHooks, TRenderMode } from './contracts';

/** What stats() reports before a live view exists, on the poster path and while the lap loads. */
export const restStats = (mode: TRenderMode, reducedMotion: boolean): IRaceStats => ({
  phase: 'intro',
  assist: 'cruise',
  s: 0,
  d: 0,
  speedKmh: 0,
  charge: 0,
  brake: 0,
  slip: 0,
  gear: 0,
  rpm: 0,
  trauma: 0,
  lapMs: 0,
  chips: 0,
  sparks: 0,
  score: 0,
  chain: 0,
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

/** setSet: the game owns race:v1 and offers no setter, so the saved set is replaced on disk; a game reads it when it is created. */
const replaceSavedSet = (ids: readonly string[]) => {
  try {
    const save: unknown = JSON.parse(localStorage.getItem('race:v1') ?? '{}');
    localStorage.setItem('race:v1', JSON.stringify({ ...(save as object), set: [...ids] }));
  } catch (error) {
    console.error('[race test] the saved set was not replaced', error);
  }
};

/** window.__race with ?test: main.ts installs it at boot, app/mount.tsx fills it in once the lap is ready. */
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
    setSet: replaceSavedSet,
    autopilot: idle,
    loseContext: idle,
    restoreContext: idle,
    stats: () => restStats(hooks.mode, reducedMotion),
  };
  window.__race = hooks;
  return hooks;
};
