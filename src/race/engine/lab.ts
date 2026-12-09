import { createAudio } from '../audio';
import { createCameraRig, createCar, createRivals } from '../car';
import { RIVALS } from '../content';
import type { TRaceTestHooks } from '../contracts';
import { createGame } from '../game';
import { probeWebgl2 } from '../probe';
import { hud, ui } from '../store';
import { fieldStats } from '../testing';
import { createTrack } from '../track';
import { createWorld } from '../world';
import { createEngine } from '.';
import { fontsReady } from './fonts';

/**
 * The engine on the stage without the page: the world and the field through the loop, post pipeline, tiers and context
 * handling, Autodrive at the wheel. ?direct draws the way a device without float colour buffers does; ?intro=0.5 holds
 * the dive there.
 */
export default async (stage: HTMLElement) => {
  const root = document.getElementById('race') ?? stage;
  // the racing lock lifts the pin over the hero, as mount does on the grid
  document.documentElement.classList.add('is-racing');
  const search = new URLSearchParams(location.search);
  const floatBuffers = probeWebgl2().floatBuffers && !search.has('direct');
  const engine = createEngine({ stage, tier: 'high', floatBuffers, onSteady: () => {} });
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
    rivals: engine.own(createRivals(carDeps, RIVALS)),
    rig,
    game,
    audio: engine.own(createAudio()),
  };
  engine.watch({ lost: () => {}, restored: () => {}, failed: () => console.error('[race lab] the WebGL context did not come back') });
  await engine.prepare(parts, () => {});
  game.on('light', ({ lit }) => parts.world.setStartLights(lit));
  game.on('go', () => parts.world.setStartLights(-1));
  engine.hold('loading', false);

  const start = () => {
    rig.shot = 'race';
    game.setAutodrive(true);
    game.enter();
    game.go();
  };
  const setIntro = (t01: number) => {
    rig.shot = 'intro';
    engine.setIntro(t01, true);
    engine.renderOnce();
  };
  const intro = search.get('intro');
  if (intro === null) start();
  else setIntro(Number(intro));

  const hooks: TRaceTestHooks = {
    ready: true,
    mode: '3d',
    start,
    seek(metres, speedKmh = 0) {
      game.seek(metres, speedKmh);
      rig.snap();
      engine.renderOnce();
    },
    setCamera(mode) {
      rig.mode = mode;
    },
    setTier: (name) => engine.governor.lock(name),
    setAssist: (mode) => game.setAssist(mode),
    setField: (on) => game.setField(on),
    setIntro,
    autopilot: (on) => game.setAutodrive(on),
    field: () => fieldStats(game),
    loseContext: () => renderer.forceContextLoss(),
    restoreContext: () => renderer.forceContextRestore(),
    stats: () => engine.stats('3d', reducedMotion),
  };
  window.__race = hooks;
};
