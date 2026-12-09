import { createRoot, type Root } from 'react-dom/client';
import { createAudio } from '../audio';
import { createCameraRig, createCar, createGhostCar } from '../car';
import type {
  IKeyRoutes,
  IRaceActions,
  TCameraMode,
  TCameraShot,
  TDriveKey,
  TGameEventOf,
  TGhostChoice,
  TKeyAction,
  TKeyCode,
  TMedal,
  TPhase,
  TRaceTestHooks,
  TSectorState,
  TTierName,
} from '../contracts';
import { createEngine } from '../engine';
import { fontsReady } from '../engine/fonts';
import { createGame } from '../game';
import { prefs } from '../prefs';
import { hud, ui } from '../store';
import { installTestHooks } from '../testing';
import { createTrack } from '../track';
import { createWorld } from '../world';
// static: the overlay and hud.scss ride in the mount chunk, which main.ts already loads lazily
import Overlay from './Overlay';

/** What main.ts hands the lap: the page's elements, the first tier and the Start slot's callbacks. */
export interface IBoot {
  readonly root: HTMLElement; // #race: keyboard focus, the key router and the wheel
  readonly stage: HTMLElement; // #race-stage: the canvas, and the pointer, press and touch target
  readonly app: HTMLElement; // #race-app: the overlay
  readonly tier: TTierName;
  readonly floatBuffers: boolean; // EXT_color_buffer_float: without it the lap draws straight to an antialiased canvas
  readonly calibrate: boolean; // no saved tier: the governor calibrates on the grid
  progress(share: number): void;
  ready(): void;
  failed(): void; // the 3D view is gone for good: the poster returns with Try 3D again
}

/** The one key map (contracts IKeyRoutes): drive keys go to the game's input, the rest to the actions. */
const KEYS: IKeyRoutes = {
  ArrowUp: 'throttle',
  KeyW: 'throttle',
  Space: 'throttle',
  ArrowDown: 'brake',
  KeyS: 'brake',
  ArrowLeft: 'left',
  KeyA: 'left',
  ArrowRight: 'right',
  KeyD: 'right',
  Enter: 'go',
  Escape: 'pause',
  KeyP: 'pause',
  KeyR: 'restart',
  KeyC: 'camera',
  KeyG: 'ghost',
  KeyM: 'sound',
};
const DRIVE_KEYS: readonly string[] = ['throttle', 'brake', 'left', 'right'] satisfies TDriveKey[];
const isDriveKey = (route: TDriveKey | TKeyAction): route is TDriveKey => DRIVE_KEYS.includes(route);
const DRIVING: readonly TPhase[] = ['grid', 'lights', 'running'];

// the finish shot belongs to the celebration timeline, which alone knows whether the celebration is full
const SHOTS: Readonly<Partial<Record<TPhase, TCameraShot>>> = {
  intro: 'intro',
  grid: 'race',
  lights: 'race',
  running: 'race',
  paused: 'race',
  summary: 'race',
  finale: 'finale',
};
const CAMERAS: readonly TCameraMode[] = ['chase', 'tcam', 'cockpit'];
const GHOSTS: readonly TGhostChoice[] = ['off', 'best', 'owner'];
const SECTOR_TONE: Partial<Record<TSectorState, number>> = { purple: 1, green: 0.5, yellow: 0 };
const MEDAL_RANK: Readonly<Record<TMedal, number>> = { none: 0, bronze: 1, silver: 2, gold: 3, author: 4 };
// gdd 8.4: interactive at 3 s after a full celebration, 1.2 s after a short one; slow motion fills the first second
const CELEBRATION_MS = { full: 3000, short: 1200 };
const SLOW_MOTION = { scale: 0.35, ms: 1000 };
const MEDAL_STAMP_MS = 300;
const SKIP_AFTER_MS = 400;
// gdd 7.3: the finale starts 4 s into an idle summary that offers it, plays its stinger at 300 ms and ends at 3.5 s
const FINALE_IDLE_MS = 4000;
const FINALE_STINGER_MS = 300;
const FINALE_END_MS = 3500;
const INTRO_STILL_MS = 5000; // WCAG 2.2.2: nothing on the first screen moves for longer
const SUMMARY_IDLE_MS = 20000;
const WAKE_EVENTS = ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart'] as const;

/**
 * The composition root (gdd 20.2 and 22.5): builds the lap behind the poster, routes the game's events to sound,
 * world and governor, runs the finish timeline and the key router, owns the page level holds and returns what the
 * overlay and the Start slot call.
 */
export const mount = (boot: IBoot): IRaceActions => {
  const { root, stage, app } = boot;
  const html = document.documentElement;
  const reducedMotion = ui.get().reducedMotion;
  prefs.markBooting();
  const engine = createEngine({ stage, root, tier: boot.tier, floatBuffers: boot.floatBuffers, onSteady: prefs.clearBooting });
  const { renderer, load, governor } = engine;
  const fonts = fontsReady();
  const track = createTrack();
  const world = engine.own(createWorld({ track, renderer, load, tier: governor.tier }));
  const carDeps = { track, renderer, load, reducedMotion, fontsReady: fonts };
  const car = engine.own(createCar(carDeps));
  const ghost = engine.own(createGhostCar(carDeps));
  const rig = createCameraRig({ track, reducedMotion });
  const game = engine.own(createGame({ track, root, stage, hud, ui, reducedMotion, fontsReady: fonts }));
  const audio = engine.own(createAudio());
  const events = new AbortController();
  const { signal } = events;
  const backToLap = document.querySelector<HTMLButtonElement>('button[data-back-to-lap]');
  let phase = ui.get().phase;
  let calm = ui.get().calm;
  let live = false;
  let gone = false;
  let idleTimer = 0;
  let celebration: { readonly startedAt: number; readonly timers: number[] } | null = null;
  let finale: { readonly startedAt: number; readonly timers: number[]; ended: boolean } | null = null;
  let finaleIdle = 0;
  let finalePlayed = false;
  let overlay: Root | null = null;
  rig.mode = ui.get().camera;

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

  const endCelebration = () => {
    if (!celebration) return;
    celebration.timers.forEach(clearTimeout);
    celebration = null;
    engine.setTimeScale(1);
    rig.shot = 'race';
    ui.set({ celebration: 'done' });
    game.endCelebration();
    armFinale();
  };

  /** gdd 8.4: a full celebration on a personal best or a medal upgrade, a short one otherwise; calm keeps the camera and the clock steady. */
  const celebrate = ({ full, medal }: Readonly<TGameEventOf<'finish'>>) => {
    const timers: number[] = [];
    const at = (ms: number, run: () => void) => timers.push(window.setTimeout(run, ms));
    celebration = { startedAt: performance.now(), timers };
    ui.set({ celebration: full ? 'full' : 'short' });
    at(full ? CELEBRATION_MS.full : CELEBRATION_MS.short, endCelebration);
    if (!full) return;
    if (medal !== 'none') at(MEDAL_STAMP_MS, () => audio.cue('medal', MEDAL_RANK[medal] / 4));
    if (calm) return;
    engine.setTimeScale(SLOW_MOTION.scale);
    rig.shot = 'finish';
    at(SLOW_MOTION.ms, () => {
      engine.setTimeScale(1);
      rig.shot = 'race';
    });
  };

  /** Any key or click jumps to the end state, but only a press that began 400 ms or more after the finish. */
  const skipCelebration = (pressedAt: number) => {
    if (celebration && pressedAt - celebration.startedAt >= SKIP_AFTER_MS) endCelebration();
  };

  /** The finale's end state: tiles, title and both buttons shown at once. */
  const endFinale = () => {
    if (!finale || finale.ended) return;
    finale.ended = true;
    ui.set({ celebration: 'done' });
  };

  /** gdd 7.3: the game sets the phase, fills ui.finale and fires the bursts; mount owns the shot, the stinger and the reveal clock. */
  const startFinale = () => {
    if (finale || !ui.get().summary?.fullSet) return;
    clearTimeout(finaleIdle);
    finalePlayed = true;
    finale = { startedAt: performance.now(), timers: [], ended: false };
    finale.timers.push(window.setTimeout(() => audio.cue('set', 1), FINALE_STINGER_MS), window.setTimeout(endFinale, FINALE_END_MS));
    game.finale(true);
    rig.shot = 'finale';
    ui.set({ celebration: 'full' });
  };

  /** A press that begins 400 ms or more into the finale jumps to its end state; true while the finale takes presses. */
  const skipFinale = (pressedAt: number) => {
    if (!finale || finale.ended) return false;
    if (pressedAt - finale.startedAt >= SKIP_AFTER_MS) {
      endFinale();
      rig.snap();
    }
    return true;
  };

  /** Stay on the track, a restart or a teardown: the game returns to its summary. */
  const stopFinale = () => {
    clearTimeout(finaleIdle);
    if (!finale) return;
    endFinale();
    finale.timers.forEach(clearTimeout);
    finale = null;
    game.finale(false);
  };

  /** 4 s without input on a summary end state that offers the full set starts the finale, once a page, never under the dossier. */
  const armFinale = () => {
    clearTimeout(finaleIdle);
    const view = ui.get();
    const racing = html.classList.contains('is-racing');
    if (!finalePlayed && racing && view.phase === 'summary' && view.celebration === 'done' && view.summary?.fullSet) finaleIdle = window.setTimeout(startFinale, FINALE_IDLE_MS);
  };

  const unsubscribe = ui.subscribe(() => {
    const view = ui.get();
    if (backToLap) backToLap.hidden = view.lap === 0;
    if (view.calm !== calm) applyCalm(view.calm);
    if (view.phase === phase) return;
    phase = view.phase;
    root.dataset.phase = phase;
    const shot = SHOTS[phase];
    if (shot) rig.shot = shot;
    engine.hold('paused', phase === 'paused');
    if (phase === 'paused') audio.suspend();
    else audio.resume();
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
  game.on('spark', ({ rung }) => audio.cue('spark', rung));
  game.on('tool', () => audio.cue('tool'));
  game.on('trail', () => audio.cue('trail'));
  game.on('chip', ({ gold }) => audio.cue(gold ? 'gold' : 'chip'));
  game.on('kiss', ({ side }) => audio.cue('kiss', side > 0 ? 1 : 0));
  game.on('corner', ({ grade }) => {
    if (grade === 'perfect' || grade === 'good') audio.cue(grade);
  });
  game.on('contact', ({ impact }) => audio.cue('contact', Math.min(1, impact / 12)));
  game.on('scrape', () => audio.cue('scrape'));
  game.on('chain', ({ multiplier }) => audio.cue('chain', multiplier - 2));
  game.on('sector', ({ state }) => {
    audio.cue('sector', SECTOR_TONE[state] ?? 0);
    if (state === 'purple') world.signal('purple');
  });
  game.on('finish', (event) => {
    audio.cue(event.best ? 'best' : 'lap');
    governor.lapEnded();
    celebrate(event);
  });
  game.on('set', ({ scope }) => audio.cue('set', scope === 3 ? 1 : 0.5));
  game.on('shift', () => audio.cue('shift'));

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
      if (phase !== 'intro') return actions.backToLap();
      html.classList.add('is-racing');
      scrollTo(0, 0);
      idleAfter(null);
      game.enter();
      root.focus({ preventScroll: true });
      if (!boot.calibrate) return;
      // gdd 8.2: lights out waits for the measurement, by at most 1 s
      game.setCalibrating(true);
      void governor.calibrate().then(() => game.setCalibrating(false));
    },
    go: () => game.go(),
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
      endCelebration();
      stopFinale();
      ui.set({ celebration: 'none' });
      game.restart();
    },
    openDossier() {
      endCelebration();
      endFinale();
      clearTimeout(finaleIdle);
      // a lap on the move pauses under the dossier; the summary and the finale stay as they are
      if (DRIVING.includes(phase) || phase === 'paused') game.pause('dossier');
      html.classList.remove('is-racing');
      // a lap that ran too slowly here opens on the poster next time
      if (ui.get().notice === 'slow') {
        prefs.setPoster(true);
        ui.set({ notice: null });
      }
      document.getElementById('dossier')?.focus();
    },
    backToLap() {
      html.classList.add('is-racing');
      scrollTo(0, 0);
      if (phase === 'paused') game.pause('menu');
      root.focus({ preventScroll: true });
      armFinale();
    },
    setAssist: (mode) => game.setAssist(mode),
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
    setGhost: (choice) => game.setGhost(choice),
    cycleGhost() {
      const { ghost: current, ghostOwnerReady } = ui.get();
      const offered = ghostOwnerReady ? GHOSTS : GHOSTS.filter((choice) => choice !== 'owner');
      game.setGhost(offered[(offered.indexOf(current) + 1) % offered.length]);
    },
    setCalm: (on) => game.setCalm(on),
    setQuality(choice) {
      governor.lock(choice === 'auto' ? null : choice);
      ui.set({ quality: choice });
    },
    clearProgress: () => game.clearProgress(),
    skipCelebration: () => skipCelebration(performance.now()),
    showFinale: startFinale,
    closeFinale: stopFinale,
    copyEmail() {
      // the dossier carries the address, so the lap bundle holds no content
      const email = document.querySelector<HTMLElement>('[data-copy-email]')?.dataset.copyEmail;
      if (email) navigator.clipboard.writeText(email).catch(() => (location.href = `mailto:${email}`));
    },
    copyResult() {
      const share = ui.get().summary?.share;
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
    ghost: actions.cycleGhost,
    sound: actions.toggleSound,
  };

  /** The one key router (contracts IKeyRoutes): releases always pass; presses follow the router rules. */
  const routeKey = (event: KeyboardEvent, down: boolean) => {
    const route = Object.hasOwn(KEYS, event.code) ? KEYS[event.code as TKeyCode] : undefined;
    if (!down) {
      if (route && isDriveKey(route)) game.input.key(route, false);
      return;
    }
    // before Start the page is a document: no key is taken (gdd 21.1)
    if (phase === 'intro' || event.repeat || event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;
    const target = event.target instanceof Element ? event.target : null;
    if (target?.closest('input, select, textarea')) return;
    if ((event.code === 'Enter' || event.code === 'Space') && target?.closest('button, a[href]')) return;
    if (celebration) return skipCelebration(event.timeStamp);
    if (skipFinale(event.timeStamp) || !route) return;
    if (!isDriveKey(route)) return keyActions[route]();
    // the page under the lap must not scroll while the keys drive
    if (DRIVING.includes(phase)) event.preventDefault();
    game.input.key(route, true);
  };

  root.addEventListener('keydown', (event) => routeKey(event, true), { signal });
  root.addEventListener('keyup', (event) => routeKey(event, false), { signal });
  root.addEventListener(
    'pointerdown',
    (event) => {
      skipCelebration(event.timeStamp);
      skipFinale(event.timeStamp);
    },
    { capture: true, signal },
  );

  const observer = new IntersectionObserver(([entry]) => engine.hold('offscreen', !entry.isIntersecting));
  observer.observe(root);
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
      // gdd 15.3: the next visit starts on the tier this one ended on and skips calibration
      prefs.saveTier(governor.tier.name);
      audio.suspend();
    },
    { signal },
  );
  for (const type of WAKE_EVENTS)
    addEventListener(
      type,
      () => {
        if (phase !== 'summary') return;
        idleAfter(SUMMARY_IDLE_MS);
        armFinale();
      },
      { passive: true, signal },
    );
  // ui.reducedMotion is the integration's; the game decides calm from it when no choice is saved
  matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', (event) => ui.set({ reducedMotion: event.matches }), { signal });
  backToLap?.addEventListener('click', () => actions.backToLap(), { signal });

  const fail = () => {
    if (gone) return;
    gone = true;
    live = false;
    events.abort();
    observer.disconnect();
    clearTimeout(idleTimer);
    celebration?.timers.forEach(clearTimeout);
    celebration = null;
    stopFinale();
    unsubscribe();
    overlay?.unmount();
    html.classList.remove('is-racing');
    delete root.dataset.live;
    delete root.dataset.phase;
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

  const build = async () => {
    await engine.prepare({ world, car, ghost, rig, game, audio }, (share) => {
      ui.set({ loading01: share });
      boot.progress(share);
    });
    if (gone) return;
    overlay = createRoot(app);
    overlay.render(<Overlay hud={hud} ui={ui} actions={actions} />);
    root.dataset.live = '';
    root.dataset.phase = phase;
    ui.set({ mode: '3d', tier: governor.tier.name });
    engine.hold('loading', false);
    live = true;
    // the intro orbit never moves under reduced motion
    idleAfter(ui.get().reducedMotion || calm ? 0 : INTRO_STILL_MS);
    if (window.__race) {
      // setSet stays as testing.ts installed it: it writes the saved set
      Object.assign(window.__race, {
        ready: true,
        mode: '3d',
        start() {
          actions.start();
          actions.go();
        },
        seek(metres: number, speedKmh = 0) {
          game.seek(metres, speedKmh);
          rig.snap();
          engine.renderOnce();
        },
        setCamera: actions.setCamera,
        setTier: actions.setQuality,
        setAssist: actions.setAssist,
        autopilot: actions.setAutodrive,
        loseContext: () => renderer.forceContextLoss(),
        restoreContext: () => renderer.forceContextRestore(),
        stats: () => engine.stats(ui.get().mode, reducedMotion),
      } satisfies Omit<TRaceTestHooks, 'setSet'>);
    }
    boot.ready();
  };
  build().catch((error: unknown) => {
    console.error(error);
    fail();
  });

  return actions;
};
