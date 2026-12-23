import { createAudio } from '../audio';
import { createCameraRig, createCar, createGhost, createRivals } from '../car';
import type { TDriveKey, TRaceTestHooks } from '../contracts';
import { createFx } from '../fx';
import { createGame } from '../game';
import { probeWebgl2 } from '../probe';
import { hud, ui } from '../store';
import { fieldStats, holdKeys } from '../testing';
import { getVenue, pageVenue } from '../venues';
import { createEngine } from '.';
import { fontsReady } from './fonts';

const DRIVE_KEYS: Readonly<Record<string, TDriveKey>> = {
  ArrowUp: 'throttle',
  KeyW: 'throttle',
  Space: 'steady',
  ArrowDown: 'brake',
  KeyS: 'brake',
  ArrowLeft: 'left',
  KeyA: 'left',
  ArrowRight: 'right',
  KeyD: 'right',
  ShiftLeft: 'boost',
  ShiftRight: 'boost',
  KeyE: 'boost',
};

/**
 * The engine on the stage without the page: the page's venue, its world and field through the loop, post pipeline,
 * tiers and context handling, with the drive keys, Backspace to rewind and Autodrive. ?direct draws the way a device
 * without float colour buffers does; ?intro=0.5 holds the dive there; ?drive leaves the wheel to the keys or keys().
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
  const venue = await getVenue(pageVenue());
  const track = venue.track();
  const reducedMotion = false;
  const carDeps = { track, renderer, load, reducedMotion, fontsReady: fontsReady() };
  const rig = createCameraRig({ track, reducedMotion });
  const game = engine.own(
    createGame({ venue: venue.id, mode: venue.mode, rivals: venue.rivals, track, root, stage, hud, ui, reducedMotion, fontsReady: carDeps.fontsReady }),
  );
  const parts = {
    world: engine.own(venue.buildWorld({ track, renderer, load, tier: engine.governor.tier })),
    car: engine.own(createCar(carDeps)),
    rivals: engine.own(createRivals(carDeps, venue.mode === 'compete' ? venue.rivals : [])),
    rig,
    game,
    audio: engine.own(createAudio()),
    fx: engine.own(createFx(venue.id)),
    ghost: venue.mode === 'collect' ? engine.own(createGhost()) : null,
  };
  engine.watch({ lost: () => {}, restored: () => {}, failed: () => console.error('[race lab] the WebGL context did not come back') });
  await engine.prepare(parts, () => {});
  game.on('light', ({ lit }) => parts.world.setStartLights(lit));
  game.on('go', () => parts.world.setStartLights(-1));
  engine.hold('loading', false);

  const key = (event: KeyboardEvent, down: boolean) => {
    if (event.repeat) return;
    const drive = Object.hasOwn(DRIVE_KEYS, event.code) ? DRIVE_KEYS[event.code] : undefined;
    if (drive) {
      game.input.key(drive, down);
      event.preventDefault();
    }
    if (down && event.code === 'Backspace') {
      event.preventDefault();
      game.rewind();
    }
  };
  addEventListener('keydown', (event) => key(event, true));
  addEventListener('keyup', (event) => key(event, false));

  const start = () => {
    rig.shot = 'race';
    game.setAutodrive(!search.has('drive'));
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
    setRace: (laps, weather) => game.setRace(laps, weather),
    setReplay: (on) => void game.setReplay(on),
    setField: (on) => game.setField(on),
    setIntro,
    autopilot: (on) => game.setAutodrive(on),
    keys: (held) => holdKeys(game.input, held),
    rewind: () => game.rewind(),
    field: () => fieldStats(game),
    loseContext: () => renderer.forceContextLoss(),
    restoreContext: () => renderer.forceContextRestore(),
    stats: () => engine.stats('3d', reducedMotion),
  };
  window.__race = hooks;
};
