import { createAudio } from '../audio';
import { probeWebgl2 } from '../probe';
import { hud, ui } from '../store';
import { createEngine } from '.';
import { fontsReady } from './fonts';
import { createCameraRig, createCar, createGame, createGhostCar, createTrack, createWorld } from './stand-ins';

/**
 * The engine alone on the stage: the stand-in world through the real loop, post pipeline, tiers and context handling.
 * ?direct draws the way a device without float colour buffers does.
 */
export default async (stage: HTMLElement) => {
  const root = document.getElementById('race') ?? stage;
  const floatBuffers = probeWebgl2().floatBuffers && !new URLSearchParams(location.search).has('direct');
  const engine = createEngine({ stage, root, tier: 'high', floatBuffers, onSteady: () => {} });
  // a fixed tier: the governor would otherwise move it under the measurements
  engine.governor.lock('high');
  const { renderer, load } = engine;
  const track = createTrack();
  const reducedMotion = false;
  const carDeps = { track, renderer, load, reducedMotion, fontsReady: fontsReady() };
  const rig = createCameraRig({ track, reducedMotion });
  const game = engine.own(createGame({ track, root, stage, hud, ui, reducedMotion, fontsReady: carDeps.fontsReady }));
  const parts = {
    world: engine.own(createWorld({ track, renderer, load, tier: engine.governor.tier })),
    car: engine.own(createCar(carDeps)),
    ghost: engine.own(createGhostCar(carDeps)),
    rig,
    game,
    audio: engine.own(createAudio()),
  };
  engine.watch({ lost: () => {}, restored: () => {}, failed: () => console.error('[race lab] the WebGL context did not come back') });
  await engine.prepare(parts, () => {});
  game.on('light', ({ lit }) => parts.world.setStartLights(lit));
  game.on('go', () => parts.world.setStartLights(-1));
  engine.hold('loading', false);
  rig.shot = 'race';
  game.enter();
  game.go();

  window.__race = {
    ready: true,
    mode: '3d',
    start: () => {
      game.enter();
      game.go();
    },
    seek: (metres, speedKmh = 0) => {
      game.seek(metres, speedKmh);
      rig.snap();
      engine.renderOnce();
    },
    setCamera: (mode) => {
      rig.mode = mode;
    },
    setTier: (name) => engine.governor.lock(name),
    setAssist: (mode) => game.setAssist(mode),
    setSet: () => {},
    autopilot: (on) => game.setAutodrive(on),
    loseContext: () => renderer.forceContextLoss(),
    restoreContext: () => renderer.forceContextRestore(),
    stats: () => engine.stats('3d', reducedMotion),
  };
};
