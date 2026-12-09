// Development only (?lab=app): the real page with the overlay over a painted still, and mock actions that move the
// phases the way app/mount.tsx and the game do. ?state= picks one of LAB_STATES (&touch for the touch layout); play
// races a scripted lap from the grid through the finish to the debrief.
import { createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { COPY, DEBRIEF_ID, fill, RIVALS } from '../content';
import type {
  IBoardView,
  IChapterCard,
  IHudSnapshot,
  IRaceActions,
  IRivalInfo,
  ITowerRow,
  IUiSnapshot,
  TCameraMode,
  TPauseReason,
  TPhase,
  TSectorIndex,
  TSectorState,
} from '../contracts';
import { createStore, HUD_START, uiStart } from '../store';
import { installTestHooks, restStats } from '../testing';
import { raceClock } from './hud/format';
import { mountStill } from './hud/labStill';
import { LAB_STATES, labState } from './hud/labStates';
import Overlay from './Overlay';

// mount's timings (the dive, the celebration and its skip guard), then the game's (the Ready beat, the lamps)
const DIVE_MS = 1200;
const CELEBRATION_MS = 2500;
const SKIP_AFTER_MS = 400;
const READY_MS = 800;
const LAMP_MS = 300;
const QUICK_LAMP_MS = 40;
const LAUNCH_MS = 2000;
const HINT_MS = 4000;
const MESSAGE_MS = 1500;
const CARD_MS = 5000;
// the scripted lap is shorter than a real one: a pass every few seconds takes P12 up to P4
const LAP_S = 40;
const PASS_AT_S = [3, 7, 11, 15, 19, 24, 29, 34];
const PASS_POINTS = 150;
const CAMERAS: readonly TCameraMode[] = ['chase', 'tcam', 'cockpit'];
const DRIVING: readonly TPhase[] = ['grid', 'lights', 'running'];
const MINUS = '−';

const clamp01 = (value: number) => Math.min(1, Math.max(0, value));
const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const pageY = (element: Element) => element.getBoundingClientRect().top + scrollY;

const towerRow = (rival: IRivalInfo | undefined, gap: string): ITowerRow | null =>
  rival ? { car: rival.index + 1, number: rival.number, code: rival.code, short: rival.chapter.short, colour: rival.livery.base, gap } : null;

const chapterCard = (rival: IRivalInfo, position: number): IChapterCard => ({
  id: rival.index,
  position: `P${position}`,
  number: rival.number,
  code: rival.code,
  colour: rival.livery.base,
  title: rival.chapter.title,
  years: rival.chapter.years,
  line: rival.chapter.line,
  items: rival.chapter.items.slice(0, 3).map((item) => item.title),
  anchor: rival.chapter.anchor,
  fresh: true,
  ms: CARD_MS,
});

const SECTOR_STATES: Readonly<Record<TSectorIndex, readonly [TSectorState, TSectorState, TSectorState]>> = {
  0: ['live', 'none', 'none'],
  1: ['green', 'live', 'none'],
  2: ['green', 'purple', 'live'],
};

export default (stage: HTMLElement) => {
  const params = new URLSearchParams(location.search);
  const asked = params.get('state') ?? LAB_STATES[0];
  const play = asked === 'play';
  const touch = params.has('touch') || matchMedia('(pointer: coarse)').matches;
  const patch = labState(play ? 'start' : asked, touch);
  const html = document.documentElement;
  const root = document.getElementById('race');
  const app = document.getElementById('race-app');
  const lap = root?.querySelector('.race-lap');
  const slot = document.querySelector<HTMLElement>('[data-start-slot]');
  const section = document.getElementById(DEBRIEF_ID);
  if (!root || !app || !lap || !slot || !section) throw new Error('the app lab needs the race page');

  const ui = createStore<IUiSnapshot>({ ...uiStart(), mode: '3d', ...patch.ui });
  const hud = createStore<IHudSnapshot>({ ...HUD_START, ...patch.hud });
  const log = (what: string) => console.info(`[app lab] ${what}`);
  const timers = new Set<number>();
  let glideFrame = 0;
  let lapTimer = 0;
  let celebratedAt: number | null = null;
  let resumeTo: TPhase = 'running';

  // #region Page and timers: the same moves as mount, without the engine

  /** A timeout that restart and the finish can cancel with the rest. */
  const later = (run: () => void, ms: number) => {
    const id = window.setTimeout(() => {
      timers.delete(id);
      run();
    }, ms);
    timers.add(id);
  };
  const cancelAll = () => {
    timers.forEach(clearTimeout);
    timers.clear();
    clearInterval(lapTimer);
  };

  const setPhase = (phase: TPhase, pauseReason: TPauseReason | null = null) => {
    ui.set({ phase, pauseReason });
    root.dataset.phase = phase;
  };

  const glideTo = (y: number, done?: () => void) => {
    cancelAnimationFrame(glideFrame);
    const from = scrollY;
    const to = Math.max(0, Math.min(y, html.scrollHeight - innerHeight));
    if (ui.get().calm || ui.get().reducedMotion || Math.abs(to - from) < 1) {
      scrollTo({ top: to, behavior: 'instant' });
      done?.();
      return;
    }
    const startedAt = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, (now - startedAt) / DIVE_MS);
      scrollTo({ top: from + (to - from) * easeInOut(t), behavior: 'instant' });
      if (t < 1) glideFrame = requestAnimationFrame(step);
      else done?.();
    };
    glideFrame = requestAnimationFrame(step);
  };

  const setDebrief = (on: boolean) => {
    section.hidden = !on;
    for (const link of document.querySelectorAll('a[data-skip]')) link.setAttribute('href', on ? `#${DEBRIEF_ID}` : '#dossier');
  };

  const setBoard = (change: Partial<IBoardView>) => ui.set({ board: { ...ui.get().board, ...change } });
  // #endregion

  // #region The race: grid, lights, the scripted lap, the finish and its celebration

  const enterGrid = () => {
    cancelAll();
    html.classList.add('is-racing');
    setDebrief(false);
    hud.set(HUD_START);
    ui.set({ intro01: 1, lights: 0, launch: null, hint: null, message: null, chapter: null, debrief: null, celebration: 'none' });
    setPhase('grid');
    root.focus({ preventScroll: true });
  };

  /** Back onto the lap screen with the race holding the page, then run. */
  const toLap = (then: () => void) => {
    if (html.classList.contains('is-racing')) return then();
    glideTo(pageY(lap), () => {
      html.classList.add('is-racing');
      then();
    });
  };

  const endCelebration = () => {
    if (celebratedAt === null) return;
    celebratedAt = null;
    cancelAll();
    // signed out, so the mock sign in below can be tried
    const summary = labState('signin', touch).ui;
    ui.set({ celebration: 'done', debrief: summary?.debrief ?? null, board: summary?.board ?? ui.get().board });
    setPhase('summary');
    setDebrief(true);
    html.classList.remove('is-racing');
    glideTo(pageY(section), () => section.focus({ preventScroll: true }));
  };

  /** Any press jumps to the end state, but only one that began 400 ms or more after the finish. */
  const skip = (pressedAt: number) => {
    if (celebratedAt !== null && pressedAt - celebratedAt >= SKIP_AFTER_MS) endCelebration();
  };

  const finish = () => {
    const raceMs = LAP_S * 1000 + 318;
    clearInterval(lapTimer);
    hud.set({ raceMs, progress: 1 });
    ui.set({
      celebration: 'full',
      message: null,
      announce: fill(COPY.game.announceFinish, { position: hud.get().position, field: 12, time: raceClock(raceMs, true) }),
    });
    setPhase('finish');
    celebratedAt = performance.now();
    later(endCelebration, CELEBRATION_MS);
  };

  /** The lap at 10 Hz, as the game publishes it; game time stands still while paused. */
  const runLap = () => {
    let t = 0;
    let passes = 0;
    let messageUntil = 0;
    let cardUntil = 0;
    lapTimer = window.setInterval(() => {
      if (ui.get().phase !== 'running') return;
      t += 0.1;
      if (passes < PASS_AT_S.length && t >= PASS_AT_S[passes]) {
        passes++;
        const position = 12 - passes;
        const passed = RIVALS[11 - passes];
        ui.set({
          message: { id: passes, text: fill(COPY.game.overtake, { code: passed.code, points: PASS_POINTS }), kind: 'overtake', ms: MESSAGE_MS },
          chapter: chapterCard(passed, position),
          announce: fill(COPY.game.announcePass, { code: passed.code, short: passed.chapter.short, position }),
        });
        messageUntil = t + MESSAGE_MS / 1000;
        cardUntil = t + CARD_MS / 1000;
      }
      if (messageUntil && t >= messageUntil) ui.set({ message: null });
      if (cardUntil && t >= cardUntil) ui.set({ chapter: null });
      if (t >= LAUNCH_MS / 1000) ui.set({ launch: null });
      const position = 12 - passes;
      const kmh = Math.round(190 + 140 * Math.sin(t * 0.6) ** 2);
      const sector: TSectorIndex = t < LAP_S / 3 ? 0 : t < (LAP_S * 2) / 3 ? 1 : 2;
      hud.set({
        speedKmh: kmh,
        gear: Math.min(8, Math.max(1, Math.round(kmh / 42))),
        raceMs: Math.floor(t * 10) * 100,
        position,
        ahead: towerRow(RIVALS[position - 2], '+0.8'),
        behind: towerRow(RIVALS[position - 1], `${MINUS}1.2`),
        energy01: Math.round((0.5 + 0.3 * Math.sin(t * 0.4)) * 50) / 50,
        aeroOpen: kmh > 300,
        towing: passes < PASS_AT_S.length && PASS_AT_S[passes] - t < 1.5,
        sector,
        sectorStates: SECTOR_STATES[sector],
        progress: Math.round(clamp01(t / LAP_S) * 1000) / 1000,
        points: passes * PASS_POINTS,
      });
      if (t >= LAP_S) finish();
    }, 100);
  };

  const lights = (gapMs: number) => {
    setPhase('lights');
    for (let lit = 1; lit <= 5; lit++) later(() => ui.set({ lights: lit, announce: fill(COPY.game.announceLights, { n: lit }) }), lit * gapMs);
    later(
      () => {
        ui.set({ lights: -1, launch: COPY.game.perfectLaunch, hint: touch ? COPY.game.hintTouch : COPY.game.hintDesktop, announce: COPY.game.announceGo });
        setPhase('running');
        later(() => ui.set({ hint: null }), HINT_MS);
        runLap();
      },
      6 * gapMs,
    );
  };

  const pauseFor = (reason: TPauseReason) => {
    const { phase } = ui.get();
    if (phase === 'paused') return ui.set({ pauseReason: reason });
    if (!DRIVING.includes(phase)) return;
    resumeTo = phase;
    setPhase('paused', reason);
  };

  /** Read the chapters or one chapter: the race pauses, the page lets go and glides to the section. */
  const leaveFor = (target: HTMLElement | null) => {
    if (!target) return;
    endCelebration();
    pauseFor('dossier');
    html.classList.remove('is-racing');
    if (ui.get().notice === 'slow') ui.set({ notice: null });
    if (!target.hasAttribute('tabindex')) target.tabIndex = -1;
    target.focus({ preventScroll: true });
    glideTo(pageY(target));
  };
  // #endregion

  const actions: IRaceActions = {
    start() {
      const { phase } = ui.get();
      if (phase === 'summary') return actions.restart();
      if (phase !== 'intro') return actions.backToLap();
      glideTo(pageY(lap), enterGrid);
    },
    go() {
      if (ui.get().phase === 'grid') lights(LAMP_MS);
    },
    pause: () => pauseFor('menu'),
    resume() {
      if (ui.get().phase !== 'paused' || ui.get().pauseReason === null) return;
      ui.set({ notice: null });
      // the Ready beat: paused without a reason, then the race again
      setPhase('paused');
      later(() => setPhase(resumeTo), READY_MS);
    },
    togglePause: () => (ui.get().phase === 'paused' ? actions.resume() : actions.pause()),
    restart() {
      if (ui.get().phase === 'intro') return;
      celebratedAt = null;
      toLap(() => {
        enterGrid();
        lights(QUICK_LAMP_MS);
      });
    },
    openDossier: () => leaveFor(document.getElementById('dossier')),
    openChapter: (anchor) => leaveFor(document.getElementById(anchor)),
    backToLap() {
      const { phase } = ui.get();
      if (phase === 'intro') return;
      if (phase === 'summary') return glideTo(pageY(section), () => section.focus({ preventScroll: true }));
      toLap(() => {
        if (phase === 'paused') setPhase('paused', 'menu');
        root.focus({ preventScroll: true });
      });
    },
    setAssist: (assist) => ui.set({ assist }),
    setAutodrive: (autodrive) => ui.set({ autodrive }),
    setCamera: (camera) => ui.set({ camera }),
    cycleCamera: () => ui.set({ camera: CAMERAS[(CAMERAS.indexOf(ui.get().camera) + 1) % CAMERAS.length] }),
    setSound: (sound) => ui.set({ sound }),
    toggleSound: () => ui.set({ sound: !ui.get().sound }),
    setCalm: (calm) => ui.set({ calm }),
    setQuality: (quality) => ui.set({ quality }),
    clearProgress: () => setBoard({ local: [] }),
    boost: (down) => hud.set({ boosting: down }),
    skipCelebration: () => skip(performance.now()),
    setBoardScope: (scope) => setBoard({ scope }),
    mountSignIn(container) {
      const button = Object.assign(document.createElement('button'), { type: 'button', textContent: 'Sign in (lab)' });
      button.addEventListener('click', () => setBoard({ status: 'ready', account: 'Driver 4821' }));
      container?.replaceChildren(button);
    },
    signOut: () => setBoard({ status: 'signed-out', account: null }),
    rename: (name) => setBoard({ account: name }),
    copyEmail: () => log('copyEmail'),
    copyResult: () => log(`copyResult: ${ui.get().debrief?.share ?? ''}`),
    loadAnyway: () => log('loadAnyway'),
    reload: () => location.reload(),
    keepDriving() {
      ui.set({ notice: null });
      if (ui.get().phase === 'paused') actions.resume();
    },
  };

  // the still sits where the canvas would: in the pin, under the overlay
  Object.assign(stage.style, { position: '', inset: '', zIndex: '', background: '' });
  mountStill(stage);
  root.dataset.mode = '3d';
  root.dataset.live = '';
  root.dataset.phase = ui.get().phase;
  const start = document.querySelector<HTMLTemplateElement>('template#race-tpl-start')?.content.firstElementChild?.cloneNode(true);
  if (start instanceof HTMLButtonElement) {
    start.disabled = false;
    start.addEventListener('click', () => actions.start());
    slot.replaceChildren(start);
  }
  addEventListener(
    'scroll',
    () => {
      if (ui.get().phase !== 'intro') return;
      const top = pageY(root);
      ui.set({ intro01: Math.round(clamp01((scrollY - top) / Math.max(1, pageY(lap) - top)) * 100) / 100 });
    },
    { passive: true },
  );
  root.addEventListener('pointerdown', (event) => skip(event.timeStamp), { capture: true });
  root.addEventListener('keydown', (event) => skip(event.timeStamp));
  createRoot(app).render(createElement(Overlay, { hud, ui, actions }));

  const { phase } = ui.get();
  if (phase === 'summary') {
    setDebrief(true);
    requestAnimationFrame(() => requestAnimationFrame(() => scrollTo({ top: pageY(section), behavior: 'instant' })));
  } else if (phase !== 'intro') {
    scrollTo({ top: pageY(lap), behavior: 'instant' });
    html.classList.add('is-racing');
  }
  if (phase === 'finish') {
    celebratedAt = performance.now();
    later(endCelebration, CELEBRATION_MS);
  }
  if (play) later(actions.go, 600);

  const hooks = installTestHooks('3d');
  Object.assign(hooks, {
    ready: true,
    start() {
      if (ui.get().phase !== 'intro') return actions.restart();
      scrollTo({ top: pageY(lap), behavior: 'instant' });
      enterGrid();
      lights(QUICK_LAMP_MS);
    },
    setIntro(t01: number) {
      const top = pageY(root);
      scrollTo({ top: top + clamp01(t01) * (pageY(lap) - top), behavior: 'instant' });
    },
    setCamera: actions.setCamera,
    setAssist: actions.setAssist,
    autopilot: actions.setAutodrive,
    stats: () => ({ ...restStats('3d', ui.get().reducedMotion), phase: ui.get().phase, speedKmh: hud.get().speedKmh, raceMs: hud.get().raceMs, position: hud.get().position }),
  });
};
