import { createRoot, type Root } from 'react-dom/client';
import { createAudio } from '../audio';
import { createCameraRig, createCar, createGhost, createRivals } from '../car';
import type { IKeyRoutes, IRaceActions, TCameraMode, TCameraShot, TDriveKey, TKeyAction, TKeyCode, TPhase, TRaceTestHooks, TTierName } from '../contracts';
import { createEngine } from '../engine';
import { fontsReady } from '../engine/fonts';
import { createFx } from '../fx';
import { createGame } from '../game';
import { prefs } from '../prefs';
import { hud, ui } from '../store';
import { fieldStats, holdKeys, installTestHooks } from '../testing';
import type { IVenue } from '../venues';
import { trackMap } from './hud/map';
// static: the overlay and hud.scss ride in the mount chunk, which main.ts already loads lazily
import Overlay from './Overlay';

/** What main.ts hands the race: the page's elements and game, the first tier and the Start slot's callbacks. */
export interface IBoot {
  readonly root: HTMLElement; // #race: keyboard focus and the wheel
  readonly stage: HTMLElement; // #race-stage: the canvas, and the pointer, press and touch target
  readonly app: HTMLElement; // #race-app: the overlay
  readonly venue: IVenue; // the page's game with its track, world and rivals
  readonly tier: TTierName;
  readonly floatBuffers: boolean; // EXT_color_buffer_float: without it the race draws straight to an antialiased canvas
  readonly calibrate: boolean; // no saved tier: the governor calibrates on the grid
  progress(share: number): void;
  ready(): void;
  failed(): void; // the 3D view is gone for good: the poster returns with Try 3D again
}

/** The one key map (contracts IKeyRoutes): drive keys go to the game's input, the rest to the actions. */
const KEYS: IKeyRoutes = {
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
  Backspace: 'rewind',
  Enter: 'go',
  Escape: 'pause',
  KeyP: 'pause',
  KeyR: 'restart',
  KeyC: 'camera',
  KeyM: 'sound',
};
const DRIVE_KEYS: readonly string[] = ['throttle', 'brake', 'steady', 'left', 'right', 'boost'] satisfies TDriveKey[];
const isDriveKey = (route: TDriveKey | TKeyAction): route is TDriveKey => DRIVE_KEYS.includes(route);
// on the start screen these start the page's game; every other key stays the page's
const START_KEYS: readonly string[] = ['Space', 'Enter', 'KeyW', 'ArrowUp'];
const DRIVING: readonly TPhase[] = ['grid', 'lights', 'running'];
const SHOTS: Readonly<Record<TPhase, TCameraShot>> = {
  intro: 'intro',
  grid: 'race',
  lights: 'race',
  running: 'race',
  paused: 'race',
  finish: 'finish',
  summary: 'finish',
};
const CAMERAS: readonly TCameraMode[] = ['chase', 'tcam', 'cockpit'];
const CELEBRATION_MS = 4500; // long enough to see the finish volleys burst before the result card covers them
const SKIP_AFTER_MS = 400;
const DIVE_MS = 1300;
const INTRO_STILL_MS = 5000; // WCAG 2.2.2: nothing on the first screen moves for longer
const SUMMARY_IDLE_MS = 20000;
const WAKE_EVENTS = ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart'] as const;

/** A short buzz on phones that have one; off under calm motion. Pads shake through the same call. */
const buzz = (ms: number, strength: number) => {
  navigator.vibrate?.(ms);
  for (const pad of navigator.getGamepads?.() ?? []) {
    pad?.vibrationActuator?.playEffect?.('dual-rumble', { duration: ms * 3, strongMagnitude: strength, weakMagnitude: strength }).catch(() => {});
  }
};

const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

/**
 * The composition root: builds the page's game behind the start screen, dives from the hero to the grid on Start,
 * routes the game's events to sound, world and governor, runs the finish timeline and the key router, owns the page
 * level holds, and returns what the overlay and the Start slot call.
 */
export const mount = (boot: IBoot): IRaceActions => {
  const { root, stage, app, venue } = boot;
  const reducedMotion = ui.get().reducedMotion;
  prefs.markBooting();
  const engine = createEngine({ stage, tier: boot.tier, floatBuffers: boot.floatBuffers, onSteady: prefs.clearBooting });
  const { renderer, load, governor } = engine;
  const fonts = fontsReady();
  const track = venue.track();
  const world = engine.own(venue.buildWorld({ track, renderer, load, tier: governor.tier }));
  const carDeps = { track, renderer, load, reducedMotion, fontsReady: fonts };
  const car = engine.own(createCar(carDeps));
  const rivals = engine.own(createRivals(carDeps, venue.rivals));
  const rig = createCameraRig({ track, reducedMotion });
  const game = engine.own(
    createGame({ venue: venue.id, mode: venue.mode, rivals: venue.rivals, track, root, stage, hud, ui, reducedMotion, fontsReady: fonts }),
  );
  const audio = engine.own(createAudio());
  const fx = engine.own(createFx(venue.id));
  const ghost = venue.mode === 'collect' ? engine.own(createGhost()) : null;
  const map = trackMap(track);
  const events = new AbortController();
  const { signal } = events;
  let phase = ui.get().phase;
  let calm = ui.get().calm;
  let shot = ui.get().shot;
  let replay = false;
  let live = false;
  let gone = false;
  let starting = false;
  let idleTimer = 0;
  let diveFrame = 0;
  let celebration: { readonly startedAt: number; readonly timer: number } | null = null;
  let overlay: Root | null = null;
  rig.mode = ui.get().camera;
  world.showTokens(game.tokens);

  /** Stops drawing after ms on a still frame; null keeps drawing. The fixed steps keep running either way. */
  const idleAfter = (ms: number | null) => {
    clearTimeout(idleTimer);
    engine.hold('still', false);
    if (ms !== null) idleTimer = window.setTimeout(() => engine.hold('still', true), ms);
  };

  // the game writes ui.calm; the camera and the post pipeline follow it
  const applyCalm = (on: boolean) => {
    calm = on;
    rig.setCalm(on);
    engine.setCalm(on);
  };
  applyCalm(calm);

  // a phone driven by touch would dim and lock mid race; the browser drops the lock itself whenever the page is hidden
  let awake: WakeLockSentinel | null = null;
  const stayAwake = async (on: boolean) => {
    if (!on) {
      void awake?.release();
      awake = null;
    } else if (!awake || awake.released) awake = (await navigator.wakeLock?.request('screen').catch(() => null)) ?? null;
  };

  // #region Start: the camera dives from the hero framing to the chase camera, then the lights run at once

  const setIntro = (t01: number, snap = false) => {
    engine.setIntro(t01, snap);
    ui.set({ intro01: Math.round(t01 * 100) / 100 });
  };

  const enterRace = () => {
    starting = false;
    delete root.dataset.starting;
    if (!live || phase !== 'intro') return;
    setIntro(1, true);
    idleAfter(null);
    game.enter();
    root.focus({ preventScroll: true });
    if (boot.calibrate) {
      // lights out waits for the measurement, by at most 1 s
      game.setCalibrating(true);
      void governor.calibrate().then(() => game.setCalibrating(false));
    }
    game.go();
  };

  /** Eases the dive over DIVE_MS; calm motion cuts straight to the grid. */
  const dive = () => {
    if (calm) return enterRace();
    const started = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, (now - started) / DIVE_MS);
      setIntro(easeInOut(t));
      if (t < 1) diveFrame = requestAnimationFrame(step);
      else enterRace();
    };
    diveFrame = requestAnimationFrame(step);
  };
  // #endregion

  // #region The finish: the celebration plays over the fireworks, then the result

  const stopCelebration = () => {
    if (!celebration) return false;
    clearTimeout(celebration.timer);
    celebration = null;
    return true;
  };

  const endCelebration = () => {
    if (!stopCelebration()) return;
    ui.set({ celebration: 'done' });
    game.endCelebration();
  };

  /** Any key or click jumps to the result, but only a press that began 400 ms or more after the finish. */
  const skipCelebration = (pressedAt: number) => {
    if (celebration && pressedAt - celebration.startedAt >= SKIP_AFTER_MS) endCelebration();
  };

  const celebrate = () => {
    celebration = { startedAt: performance.now(), timer: window.setTimeout(endCelebration, CELEBRATION_MS) };
    ui.set({ celebration: 'full' });
  };
  // #endregion

  const unsubscribe = ui.subscribe(() => {
    const view = ui.get();
    if (view.calm !== calm) applyCalm(view.calm);
    if (view.shot !== shot) {
      shot = view.shot;
      rig.cue(shot, game.field);
    }
    if (view.replay !== replay) {
      replay = view.replay;
      rig.shot = replay ? 'replay' : SHOTS[phase];
      rig.snap();
      fx.clear();
      idleAfter(replay ? null : SUMMARY_IDLE_MS);
      audio.music(!replay && phase === 'summary');
    }
    if (view.phase === phase) return;
    phase = view.phase;
    root.dataset.phase = phase;
    void stayAwake(DRIVING.includes(phase));
    rig.shot = SHOTS[phase];
    engine.hold('paused', phase === 'paused');
    if (phase === 'paused') audio.suspend();
    else audio.resume();
    audio.music(phase === 'finish' || phase === 'summary');
    idleAfter(phase === 'summary' ? SUMMARY_IDLE_MS : null);
  });

  game.on('light', ({ lit }) => {
    world.setStartLights(lit);
    audio.cue('light');
  });
  game.on('go', () => {
    world.setStartLights(-1);
    world.signal('green');
    audio.cue('go');
  });
  game.on('launch', ({ perfect }) => {
    if (perfect) audio.cue('perfect');
  });
  game.on('overtake', () => audio.cue('overtake'));
  game.on('lost', () => audio.cue('lost'));
  game.on('bump', ({ impact }) => {
    audio.cue('bump', Math.min(1, impact / 12));
    if (!calm) buzz(35, 0.6);
  });
  game.on('boost', ({ on }) => audio.cue('boost', on ? 1 : 0));
  game.on('tow', ({ on }) => audio.cue('tow', on ? 1 : 0));
  game.on('contact', ({ impact }) => {
    audio.cue('contact', Math.min(1, impact / 12));
    if (!calm) buzz(Math.min(90, 25 + impact * 5), 1);
  });
  game.on('kerb', () => {
    if (!calm) buzz(12, 0.25);
  });
  game.on('scrape', () => audio.cue('scrape'));
  game.on('shift', () => audio.cue('shift'));
  game.on('lap', ({ best }) => audio.cue(best ? 'best' : 'perfect'));
  game.on('finish', ({ position, best }) => {
    audio.cue(position === 1 ? 'win' : best ? 'best' : 'finish');
    governor.lapEnded();
    celebrate();
  });

  governor.onChange((tier, reason) => {
    if (reason === 'slow') {
      game.pause('menu');
      ui.set({ notice: 'slow' });
      return;
    }
    ui.set({ tier: tier.name });
  });

  const actions: IRaceActions = {
    start() {
      if (!live) return;
      if (ui.get().sound) audio.enable();
      if (phase === 'summary') return actions.restart();
      if (phase !== 'intro' || starting) return;
      starting = true;
      root.dataset.starting = '';
      idleAfter(null);
      // a thumb, a click or a key held from here on, while the camera still flies in, is a foot on the throttle at the lights
      game.input.setEnabled(true);
      dive();
    },
    go() {
      if (ui.get().sound) audio.enable();
      game.go();
    },
    pause: () => game.pause('menu'),
    resume() {
      if (renderer.getContext().isContextLost()) return;
      if (ui.get().notice === 'lost') ui.set({ notice: null });
      audio.resume();
      game.resume();
    },
    togglePause() {
      if (phase === 'paused') actions.resume();
      else actions.pause();
    },
    restart() {
      if (!live || phase === 'intro') return;
      stopCelebration();
      ui.set({ celebration: 'none' });
      idleAfter(null);
      fx.clear();
      game.restart();
      root.focus({ preventScroll: true });
    },
    rewind: () => void game.rewind(),
    setAssist: (mode) => game.setAssist(mode),
    setRace: (laps, weather) => game.setRace(laps, weather),
    setReplay: (on) => void game.setReplay(on),
    setAutodrive: (on) => game.setAutodrive(on),
    setCamera(mode) {
      rig.mode = mode;
      ui.set({ camera: mode });
    },
    cycleCamera: () => actions.setCamera(CAMERAS[(CAMERAS.indexOf(ui.get().camera) + 1) % CAMERAS.length]),
    setSound(on) {
      if (on) audio.enable();
      else audio.disable();
      prefs.setSound(on);
      ui.set({ sound: on });
    },
    toggleSound: () => actions.setSound(!ui.get().sound),
    setCalm: (on) => game.setCalm(on),
    setQuality(choice) {
      governor.lock(choice === 'auto' ? null : choice);
      ui.set({ quality: choice });
    },
    clearProgress: () => game.clearProgress(),
    boost: (down) => game.input.key('boost', down),
    steady: (down) => game.input.key('steady', down),
    skipCelebration: () => skipCelebration(performance.now()),
    copyResult() {
      const share = ui.get().result?.share;
      if (share) navigator.clipboard.writeText(share).catch((error: unknown) => console.error('[race] the result was not copied', error));
    },
    loadAnyway() {
      prefs.setPoster(false);
      location.reload();
    },
    reload: () => location.reload(),
    keepDriving() {
      ui.set({ notice: null });
      game.resume();
    },
  };

  const keyActions: Readonly<Record<TKeyAction, () => void>> = {
    go: actions.go,
    pause: actions.togglePause,
    restart: actions.restart,
    camera: actions.cycleCamera,
    sound: actions.toggleSound,
    rewind: actions.rewind,
  };

  /** The one key router (contracts IKeyRoutes) on the document: releases always pass; presses follow the router rules. */
  const routeKey = (event: KeyboardEvent, down: boolean) => {
    const route = Object.hasOwn(KEYS, event.code) ? KEYS[event.code as TKeyCode] : undefined;
    if (!down) {
      if (route && isDriveKey(route)) game.input.key(route, false);
      return;
    }
    if (!live || event.repeat || event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;
    const target = event.target instanceof Element ? event.target : null;
    if (target?.closest('input, select, textarea')) return;
    if ((event.code === 'Enter' || event.code === 'Space') && target?.closest('button, a[href]')) return;
    if (celebration) return skipCelebration(event.timeStamp);
    if (phase === 'intro') {
      if (!starting) {
        if (!START_KEYS.includes(event.code)) return;
        event.preventDefault();
        actions.start();
        // held on, the key that started the race drives it too
        if (route !== 'throttle') return;
      }
      if (!route || !isDriveKey(route)) return;
      event.preventDefault();
      return game.input.key(route, true);
    }
    if (!route) return;
    // the arrows and Space would scroll a page, and Backspace still leaves one in some browsers
    if (DRIVING.includes(phase) || route === 'rewind') event.preventDefault();
    if (!isDriveKey(route)) return keyActions[route]();
    game.input.key(route, true);
  };

  document.addEventListener('keydown', (event) => routeKey(event, true), { signal });
  document.addEventListener('keyup', (event) => routeKey(event, false), { signal });
  root.addEventListener('pointerdown', (event) => skipCelebration(event.timeStamp), { capture: true, signal });
  for (const type of WAKE_EVENTS)
    addEventListener(
      type,
      () => {
        if (phase === 'summary' && !replay) idleAfter(SUMMARY_IDLE_MS);
        else if (phase === 'intro' && live && !starting) idleAfter(INTRO_STILL_MS);
      },
      { passive: true, signal },
    );
  document.addEventListener(
    'visibilitychange',
    () => {
      engine.hold('hidden', document.hidden);
      if (document.hidden) {
        game.input.releaseAll();
        game.pause('hidden');
        audio.suspend();
      } else if (phase !== 'paused') audio.resume();
    },
    { signal },
  );
  addEventListener(
    'pagehide',
    () => {
      prefs.clearBooting();
      // the next visit starts on the tier this one ended on and skips calibration
      prefs.saveTier(governor.tier.name);
      audio.suspend();
    },
    { signal },
  );
  // ui.reducedMotion is the integration's; the game decides calm from it when no choice is saved
  matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', (event) => ui.set({ reducedMotion: event.matches }), { signal });

  const fail = () => {
    if (gone) return;
    gone = true;
    live = false;
    events.abort();
    clearTimeout(idleTimer);
    cancelAnimationFrame(diveFrame);
    stopCelebration();
    unsubscribe();
    overlay?.unmount();
    delete root.dataset.live;
    delete root.dataset.phase;
    delete root.dataset.starting;
    ui.set({ mode: 'poster' });
    engine.dispose();
    if (window.__race) installTestHooks('poster');
    boot.failed();
  };

  engine.watch({
    lost() {
      game.pause('lost');
      ui.set({ notice: 'lost' });
      audio.suspend();
    },
    restored: () => {},
    failed: fail,
  });

  const installHooks = (hooks: TRaceTestHooks) =>
    Object.assign(hooks, {
      ready: true,
      mode: '3d',
      start() {
        if (phase !== 'intro') return actions.restart();
        enterRace();
      },
      seek(metres, speedKmh = 0) {
        game.seek(metres, speedKmh);
        rig.snap();
        engine.renderOnce();
      },
      setCamera: actions.setCamera,
      setTier: actions.setQuality,
      setAssist: actions.setAssist,
      setRace: actions.setRace,
      setReplay: actions.setReplay,
      setField: (on) => game.setField(on),
      setIntro(t01) {
        setIntro(Math.min(1, Math.max(0, t01)), true);
        engine.renderOnce();
      },
      autopilot: actions.setAutodrive,
      keys: (held) => holdKeys(game.input, held),
      rewind: () => game.rewind(),
      field: () => fieldStats(game),
      loseContext: () => renderer.forceContextLoss(),
      restoreContext: () => renderer.forceContextRestore(),
      stats: () => engine.stats(ui.get().mode, reducedMotion),
    } satisfies TRaceTestHooks);

  const build = async () => {
    setIntro(0, true);
    await engine.prepare({ world, car, rivals, rig, game, audio, fx, ghost }, (share) => {
      ui.set({ loading01: share });
      boot.progress(share);
    });
    if (gone) return;
    rig.cue(shot, game.field);
    overlay = createRoot(app);
    overlay.render(<Overlay hud={hud} ui={ui} actions={actions} map={map} setup={document.querySelector(`[data-venue-card="${venue.id}"] [data-race-setup]`)} />);
    root.dataset.live = '';
    root.dataset.phase = phase;
    ui.set({ mode: '3d', tier: governor.tier.name });
    engine.hold('loading', false);
    live = true;
    idleAfter(calm ? 0 : INTRO_STILL_MS);
    if (window.__race) installHooks(window.__race);
    boot.ready();
  };
  build().catch((error: unknown) => {
    console.error(error);
    fail();
  });

  return actions;
};
