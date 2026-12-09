import { createRoot, type Root } from 'react-dom/client';
import { createAudio } from '../audio';
import { DEBRIEF_ID, RIVALS } from '../content';
import type {
  IBoardClient,
  IBoardRow,
  IBoardView,
  IKeyRoutes,
  IRaceActions,
  ISavedRace,
  TCameraMode,
  TCameraShot,
  TDriveKey,
  TKeyAction,
  TKeyCode,
  TPhase,
  TRaceTestHooks,
  TSectorState,
  TTierName,
} from '../contracts';
import { createEngine } from '../engine';
import { fontsReady } from '../engine/fonts';
import { createCameraRig, createCar, createRivals } from '../car';
import { createGame } from '../game';
import { createTrack } from '../track';
import { createWorld } from '../world';
import { createBoardClient } from '../net';
import { prefs } from '../prefs';
import { hud, ui } from '../store';
import { fieldStats, installTestHooks } from '../testing';
import { raceClock } from './hud/format';
// static: the overlay and hud.scss ride in the mount chunk, which main.ts already loads lazily
import Overlay from './Overlay';

/** What main.ts hands the race: the page's elements, the first tier and the Start slot's callbacks. */
export interface IBoot {
  readonly root: HTMLElement; // #race: keyboard focus, the key router and the wheel
  readonly stage: HTMLElement; // #race-stage: the canvas, and the pointer, press and touch target
  readonly app: HTMLElement; // #race-app: the overlay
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
  Space: 'throttle',
  ArrowDown: 'brake',
  KeyS: 'brake',
  ArrowLeft: 'left',
  KeyA: 'left',
  ArrowRight: 'right',
  KeyD: 'right',
  ShiftLeft: 'boost',
  ShiftRight: 'boost',
  KeyE: 'boost',
  Enter: 'go',
  Escape: 'pause',
  KeyP: 'pause',
  KeyR: 'restart',
  KeyC: 'camera',
  KeyM: 'sound',
};
const DRIVE_KEYS: readonly string[] = ['throttle', 'brake', 'left', 'right', 'boost'] satisfies TDriveKey[];
const isDriveKey = (route: TDriveKey | TKeyAction): route is TDriveKey => DRIVE_KEYS.includes(route);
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
const SECTOR_TONE: Partial<Record<TSectorState, number>> = { purple: 1, green: 0.5, yellow: 0 };
const CELEBRATION_MS = 2500;
const SKIP_AFTER_MS = 400;
const DIVE_MS = 1200;
const GLIDE = { minMs: 500, maxMs: 1200, pxPerMs: 3 };
const INTRO_STILL_MS = 5000; // WCAG 2.2.2: nothing on the first screen moves for longer
const SUMMARY_IDLE_MS = 20000;
const SETTLE_MS = 160;
// a scroll that comes to rest this close to the lap screen, in screens, takes the race
const LAP_SNAP = 0.2;
const WAKE_EVENTS = ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart'] as const;
const DAY = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });

const clamp01 = (value: number) => Math.min(1, Math.max(0, value));
const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

/** Page y of an element's top, less its scroll-margin-top. */
const pageY = (element: Element) => element.getBoundingClientRect().top + scrollY - (parseFloat(getComputedStyle(element).scrollMarginTop) || 0);

const dayLabel = (day: string) => {
  const date = new Date(`${day}T00:00:00Z`);
  return Number.isNaN(date.getTime()) ? day : DAY.format(date);
};

/** This device's races for the board, best first: most points, then the faster time; you marks the newest. */
const localRows = (races: readonly ISavedRace[]): IBoardRow[] =>
  races
    .map((race, i) => ({ race, newest: i === 0 }))
    .sort((a, b) => b.race.points - a.race.points || a.race.ms - b.race.ms)
    .map(({ race, newest }, i) => ({ rank: i + 1, name: dayLabel(race.day), points: race.points, time: raceClock(race.ms, true), position: race.position, you: newest }));

/**
 * The composition root: builds the race behind the hero, maps the first screen of scroll onto the dive, routes the
 * game's events to sound, world and governor, runs the finish timeline and the key router, owns the page level holds
 * and the board view, and returns what the overlay and the Start slot call.
 */
export const mount = (boot: IBoot): IRaceActions => {
  const { root, stage, app } = boot;
  const html = document.documentElement;
  const reducedMotion = ui.get().reducedMotion;
  prefs.markBooting();
  const engine = createEngine({ stage, tier: boot.tier, floatBuffers: boot.floatBuffers, onSteady: prefs.clearBooting });
  const { renderer, load, governor } = engine;
  const fonts = fontsReady();
  const track = createTrack();
  const world = engine.own(createWorld({ track, renderer, load, tier: governor.tier }));
  const carDeps = { track, renderer, load, reducedMotion, fontsReady: fonts };
  const car = engine.own(createCar(carDeps));
  const rivals = engine.own(createRivals(carDeps, RIVALS));
  const rig = createCameraRig({ track, reducedMotion });
  const game = engine.own(createGame({ track, root, stage, hud, ui, reducedMotion, fontsReady: fonts }));
  const audio = engine.own(createAudio());
  const events = new AbortController();
  const { signal } = events;
  const pin = root.querySelector<HTMLElement>('.race-pin') ?? stage;
  const lap = root.querySelector<HTMLElement>('.race-lap');
  const debriefSection = document.getElementById(DEBRIEF_ID);
  const backButton = document.querySelector<HTMLButtonElement>('button[data-back-to-lap]');
  const skipLinks = document.querySelectorAll<HTMLAnchorElement>('a[data-skip]');
  let phase = ui.get().phase;
  let calm = ui.get().calm;
  let debriefShown = false;
  let live = false;
  let gone = false;
  let starting = false;
  let idleTimer = 0;
  let settleTimer = 0;
  let glideFrame = 0;
  let celebration: { readonly startedAt: number; readonly timer: number } | null = null;
  let board: IBoardClient | null = null;
  let signInSlot: HTMLElement | null = null;
  let unposted = false;
  let boardAsk = 0;
  let overlay: Root | null = null;
  rig.mode = ui.get().camera;

  // #region Holds, calm motion and scroll glides

  /** Stops drawing after ms on a still frame; null keeps drawing. The fixed steps keep running either way. */
  const idleAfter = (ms: number | null) => {
    clearTimeout(idleTimer);
    engine.hold('still', false);
    if (ms !== null) idleTimer = window.setTimeout(() => engine.hold('still', true), ms);
  };

  // the game writes ui.calm; the camera, the post pipeline and the glides follow it
  const applyCalm = (on: boolean) => {
    calm = on;
    rig.setCalm(on);
    engine.setCalm(on);
  };
  applyCalm(calm);

  /** Scrolls the page to y on an eased curve, at once under calm motion; a new glide, a wheel or a touch replaces it. */
  const glideTo = (y: number, ms: number | null, done?: () => void) => {
    cancelAnimationFrame(glideFrame);
    const from = scrollY;
    const to = Math.max(0, Math.min(y, html.scrollHeight - innerHeight));
    const distance = to - from;
    if (calm || Math.abs(distance) < 1) {
      scrollTo({ top: to, behavior: 'instant' });
      done?.();
      return;
    }
    const duration = ms ?? Math.min(GLIDE.maxMs, Math.max(GLIDE.minMs, Math.abs(distance) / GLIDE.pxPerMs));
    const start = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      scrollTo({ top: from + distance * easeInOut(t), behavior: 'instant' });
      if (t < 1) glideFrame = requestAnimationFrame(step);
      else done?.();
    };
    glideFrame = requestAnimationFrame(step);
  };
  // #endregion

  // #region The dive: the first screen of scroll moves the camera from the hero framing to the chase camera

  /** Page y where the lap screen fills the viewport: the end of the dive and where the page rests while racing. */
  const lapY = () => (lap ? pageY(lap) : innerHeight);
  const introNow = () => {
    const top = pageY(root);
    return clamp01((scrollY - top) / Math.max(1, lapY() - top));
  };

  /** Start or the end of the dive: the grid, with the race holding the page. */
  const enterRace = () => {
    starting = false;
    if (!live || phase !== 'intro') return;
    engine.setIntro(1, true);
    html.classList.add('is-racing');
    idleAfter(null);
    game.enter();
    root.focus({ preventScroll: true });
    if (!boot.calibrate) return;
    // lights out waits for the measurement, by at most 1 s
    game.setCalibrating(true);
    void governor.calibrate().then(() => game.setCalibrating(false));
  };

  /** A scroll at rest by the lap screen takes the race: the grid from the hero, the pause menu from the chapters. */
  const settle = () => {
    if (!live || starting || html.classList.contains('is-racing') || Math.abs(scrollY - lapY()) > innerHeight * LAP_SNAP) return;
    if (phase === 'intro') glideTo(lapY(), null, enterRace);
    else if (phase === 'paused' && ui.get().pauseReason === 'dossier') actions.backToLap();
  };

  const onScroll = () => {
    const t = introNow();
    ui.set({ intro01: Math.round(t * 100) / 100 });
    if (phase === 'intro' && live) {
      // calm motion cuts from the hero framing to the grid halfway down instead of flying
      engine.setIntro(calm ? Math.round(t) : t);
      if (calm) engine.renderOnce();
      else idleAfter(INTRO_STILL_MS);
    }
    clearTimeout(settleTimer);
    if (!html.classList.contains('is-racing')) settleTimer = window.setTimeout(settle, SETTLE_MS);
  };
  // #endregion

  // #region The board view: the board client once a race has finished, and this device's races from the save

  const setBoard = (patch: Partial<IBoardView>) => ui.set({ board: { ...ui.get().board, ...patch } });

  const refreshBoard = async () => {
    const ask = ++boardAsk;
    const local = localRows(prefs.races());
    if (!board?.enabled) return setBoard({ status: 'off', rows: [], me: null, account: null, local });
    const { rows, me } = await board.top(ui.get().board.scope);
    if (ask !== boardAsk || !board) return;
    const account = board.account();
    setBoard({ status: account ? 'ready' : 'signed-out', rows, me, account: account?.name ?? null, local });
  };

  /** The finished race goes to the board once someone is signed in; an Autodrive race never does. */
  const postResult = async () => {
    const result = game.result();
    if (!unposted || !result || result.autodrive || !board?.enabled || !board.account()) return;
    unposted = false;
    await board.submit(result);
  };

  /** At the first finish: the client asks whether the board is on, which costs a race that never finishes nothing. */
  const openBoard = () => {
    unposted = true;
    if (!board) {
      board = engine.own(createBoardClient());
      board.mountSignIn(signInSlot);
      board.onChange(() => void postResult().then(refreshBoard));
      setBoard({ status: 'loading' });
    }
    setBoard({ local: localRows(prefs.races()) });
    void board.ready().then(postResult).then(refreshBoard);
  };
  // #endregion

  // #region The finish: 2.5 s of celebration, then the scroll is released and the page glides to the debrief

  const setDebrief = (on: boolean) => {
    debriefShown = on;
    if (debriefSection) debriefSection.hidden = !on;
    for (const link of skipLinks) link.setAttribute('href', on ? `#${DEBRIEF_ID}` : '#dossier');
  };

  const stopCelebration = () => {
    if (!celebration) return false;
    clearTimeout(celebration.timer);
    celebration = null;
    return true;
  };

  const endCelebration = () => {
    if (!stopCelebration()) return;
    ui.set({ celebration: 'done' });
    openBoard();
    game.endCelebration();
    html.classList.remove('is-racing');
    if (debriefSection) glideTo(pageY(debriefSection), DIVE_MS, () => debriefSection.focus({ preventScroll: true }));
  };

  /** Any key or click jumps to the end state, but only a press that began 400 ms or more after the finish. */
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
    if ((view.debrief !== null) !== debriefShown) setDebrief(view.debrief !== null);
    if (view.phase === phase) return;
    phase = view.phase;
    root.dataset.phase = phase;
    rig.shot = SHOTS[phase];
    engine.hold('paused', phase === 'paused');
    if (phase === 'paused') audio.suspend();
    else audio.resume();
    idleAfter(phase === 'summary' ? SUMMARY_IDLE_MS : null);
    if (backButton) backButton.hidden = phase === 'intro';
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
  game.on('overtake', ({ clean }) => audio.cue('overtake', clean ? 1 : 0));
  game.on('lost', () => audio.cue('lost'));
  game.on('bump', ({ impact }) => audio.cue('bump', Math.min(1, impact / 12)));
  game.on('boost', ({ on }) => audio.cue('boost', on ? 1 : 0));
  game.on('tow', ({ on }) => audio.cue('tow', on ? 1 : 0));
  game.on('contact', ({ impact }) => audio.cue('contact', Math.min(1, impact / 12)));
  game.on('scrape', () => audio.cue('scrape'));
  game.on('sector', ({ state }) => {
    audio.cue('sector', SECTOR_TONE[state] ?? 0);
    if (state === 'purple') world.signal('purple');
  });
  game.on('shift', () => audio.cue('shift'));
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

  /** Read the chapters or one chapter: the race pauses, the page lets go and glides to the section. */
  const leaveFor = (target: HTMLElement | null) => {
    if (!target) return;
    endCelebration();
    if (DRIVING.includes(phase) || phase === 'paused') game.pause('dossier');
    html.classList.remove('is-racing');
    // a race that ran too slowly here opens on the poster next time
    if (ui.get().notice === 'slow') {
      prefs.setPoster(true);
      ui.set({ notice: null });
    }
    if (!target.hasAttribute('tabindex')) target.tabIndex = -1;
    target.focus({ preventScroll: true });
    glideTo(pageY(target), null);
  };

  /** Back onto the lap screen with the race holding the page, then run. */
  const toLap = (then: () => void) => {
    const lock = () => {
      html.classList.add('is-racing');
      idleAfter(null);
      then();
      root.focus({ preventScroll: true });
    };
    if (html.classList.contains('is-racing')) lock();
    else glideTo(lapY(), null, lock);
  };

  const actions: IRaceActions = {
    start() {
      if (!live) return;
      if (ui.get().sound) audio.enable();
      if (phase === 'summary') return actions.restart();
      if (phase !== 'intro') return actions.backToLap();
      if (starting) return;
      starting = true;
      glideTo(lapY(), DIVE_MS, enterRace);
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
      toLap(() => game.restart());
    },
    openDossier: () => leaveFor(document.getElementById('dossier')),
    openChapter: (anchor) => leaveFor(document.getElementById(anchor)),
    backToLap() {
      if (phase === 'intro') return;
      if (phase === 'summary') {
        if (debriefSection) glideTo(pageY(debriefSection), null, () => debriefSection.focus({ preventScroll: true }));
        return;
      }
      toLap(() => {
        if (phase === 'paused') game.pause('menu');
      });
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
    setCalm: (on) => game.setCalm(on),
    setQuality(choice) {
      governor.lock(choice === 'auto' ? null : choice);
      ui.set({ quality: choice });
    },
    clearProgress() {
      game.clearProgress();
      setBoard({ local: localRows(prefs.races()) });
    },
    boost: (down) => game.input.key('boost', down),
    skipCelebration: () => skipCelebration(performance.now()),
    setBoardScope(scope) {
      setBoard({ scope });
      void refreshBoard();
    },
    mountSignIn(container) {
      signInSlot = container;
      board?.mountSignIn(container);
    },
    signOut: () => board?.signOut(),
    rename(name) {
      void board?.rename(name);
    },
    copyEmail() {
      // the footer carries the address, so the race bundle holds no contact details
      const email = document.querySelector<HTMLElement>('[data-copy-email]')?.dataset.copyEmail;
      if (email) navigator.clipboard.writeText(email).catch(() => (location.href = `mailto:${email}`));
    },
    copyResult() {
      const share = ui.get().debrief?.share;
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
  };

  /** The one key router (contracts IKeyRoutes): releases always pass; presses follow the router rules. */
  const routeKey = (event: KeyboardEvent, down: boolean) => {
    const route = Object.hasOwn(KEYS, event.code) ? KEYS[event.code as TKeyCode] : undefined;
    if (!down) {
      if (route && isDriveKey(route)) game.input.key(route, false);
      return;
    }
    // before the grid the page is a document: no key is taken
    if (phase === 'intro' || event.repeat || event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;
    const target = event.target instanceof Element ? event.target : null;
    if (target?.closest('input, select, textarea')) return;
    if ((event.code === 'Enter' || event.code === 'Space') && target?.closest('button, a[href]')) return;
    if (celebration) return skipCelebration(event.timeStamp);
    if (!route) return;
    if (!isDriveKey(route)) return keyActions[route]();
    // the page under the race must not scroll while the keys drive
    if (DRIVING.includes(phase)) event.preventDefault();
    game.input.key(route, true);
  };

  root.addEventListener('keydown', (event) => routeKey(event, true), { signal });
  root.addEventListener('keyup', (event) => routeKey(event, false), { signal });
  root.addEventListener('pointerdown', (event) => skipCelebration(event.timeStamp), { capture: true, signal });
  addEventListener('scroll', onScroll, { passive: true, signal });
  addEventListener('resize', onScroll, { passive: true, signal });
  // the visitor's own scroll wins over a glide
  for (const type of ['wheel', 'touchstart'] as const)
    addEventListener(
      type,
      () => {
        if (!starting) cancelAnimationFrame(glideFrame);
      },
      { passive: true, signal },
    );
  for (const type of WAKE_EVENTS)
    addEventListener(
      type,
      () => {
        if (phase === 'summary') idleAfter(SUMMARY_IDLE_MS);
      },
      { passive: true, signal },
    );

  // the pin leaves with the end of #race: under the chapters and the footer nothing draws
  const observer = new IntersectionObserver(([entry]) => engine.hold('offscreen', !entry.isIntersecting));
  observer.observe(pin);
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
  backButton?.addEventListener('click', () => actions.backToLap(), { signal });

  const fail = () => {
    if (gone) return;
    gone = true;
    live = false;
    events.abort();
    observer.disconnect();
    clearTimeout(idleTimer);
    clearTimeout(settleTimer);
    cancelAnimationFrame(glideFrame);
    stopCelebration();
    unsubscribe();
    overlay?.unmount();
    html.classList.remove('is-racing');
    delete root.dataset.live;
    delete root.dataset.phase;
    setDebrief(false);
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
        scrollTo({ top: lapY(), behavior: 'instant' });
        enterRace();
        game.go();
      },
      seek(metres, speedKmh = 0) {
        game.seek(metres, speedKmh);
        rig.snap();
        engine.renderOnce();
      },
      setCamera: actions.setCamera,
      setTier: actions.setQuality,
      setAssist: actions.setAssist,
      setField: (on) => game.setField(on),
      setIntro(t01) {
        const top = pageY(root);
        scrollTo({ top: top + clamp01(t01) * (lapY() - top), behavior: 'instant' });
        engine.setIntro(t01, true);
        engine.renderOnce();
      },
      autopilot: actions.setAutodrive,
      field: () => fieldStats(game),
      loseContext: () => renderer.forceContextLoss(),
      restoreContext: () => renderer.forceContextRestore(),
      stats: () => engine.stats(ui.get().mode, reducedMotion),
    } satisfies TRaceTestHooks);

  const build = async () => {
    setBoard({ local: localRows(prefs.races()) });
    engine.setIntro(introNow(), true);
    await engine.prepare({ world, car, rivals, rig, game, audio }, (share) => {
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
    idleAfter(calm ? 0 : INTRO_STILL_MS);
    // the visitor may have scrolled while the race loaded, even to rest on the lap screen
    onScroll();
    if (window.__race) installHooks(window.__race);
    boot.ready();
  };
  build().catch((error: unknown) => {
    console.error(error);
    fail();
  });

  return actions;
};
