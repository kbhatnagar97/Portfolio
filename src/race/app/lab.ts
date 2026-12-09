// Development only (?lab=app): the overlay alone over a painted still frame, with mock stores and actions that move the
// phases as app/mount.tsx and the game do. ?state= picks one of LAB_STATES; play drives a stretch of lap 1 at 10 Hz.
import { createElement } from 'react';
import { createRoot } from 'react-dom/client';
import '../race.scss';
import { CHIPS } from '../content';
import type { IHudSnapshot, IRaceActions, IStore, IToast, ITrack, IUiSnapshot, TCameraMode, TGhostChoice, TPauseReason, TPhase, TSectorState } from '../contracts';
import { createStore } from '../store';
import { restStats } from '../testing';
import { createTrack } from '../track';
import { mountStill } from './hud/labStill';
import {
  ALL_CHIPS,
  BASE_HUD,
  baseUi,
  chipToast,
  FORK_SECOND,
  LAB_FINALE,
  LAB_STATES,
  labState,
  lapAt,
  LAUNCH,
  radioFor,
  sectorCardFor,
  type TLabState,
} from './hud/labStates';
import Overlay from './Overlay';

const CAMERAS: readonly TCameraMode[] = ['chase', 'tcam', 'cockpit'];
const GHOSTS: readonly TGhostChoice[] = ['off', 'best', 'owner'];
const ON_TRACK: readonly TPhase[] = ['grid', 'lights', 'running', 'paused'];
// the timings of mount.tsx and the game: a full celebration, the finale, the Ready beat, the skip guard
const CELEBRATION_MS = 3000;
const FINALE_END_MS = 3500;
const READY_MS = 800;
const SKIP_AFTER_MS = 400;
const TOAST_IDLE_MS = 2600;

const next = <T>(list: readonly T[], value: T) => list[(list.indexOf(value) + 1) % list.length];

export default (stage: HTMLElement) => {
  const params = new URLSearchParams(location.search);
  const asked = params.get('state') ?? 'running';
  const state: TLabState = (LAB_STATES as readonly string[]).includes(asked) ? (asked as TLabState) : 'running';
  const html = document.documentElement;
  const root = document.getElementById('race');
  const app = document.getElementById('race-app');
  if (!root || !app) throw new Error('the lab needs #race and #race-app');

  // the still sits where the canvas would: under the shell and the overlay
  Object.assign(stage.style, { position: '', inset: '', zIndex: '', background: '' });
  mountStill(stage);

  const touch = matchMedia('(pointer: coarse)').matches;
  const reduced = state === 'reduced' || matchMedia('(prefers-reduced-motion: reduce)').matches;
  const track = createTrack();
  const start = baseUi(touch);
  const patch = labState(state, start, track);
  const ui = createStore<IUiSnapshot>({ ...start, reducedMotion: reduced, ...patch.ui });
  const hud = createStore<IHudSnapshot>({ ...BASE_HUD, ...patch.hud });
  const celebratedAt = state === 'finish' ? performance.now() : -Infinity;

  const log = (name: string) => console.info(`[app lab] ${name}`);
  const setPhase = (phase: TPhase, pauseReason: TPauseReason | null = null) => {
    ui.set({ phase, pauseReason });
    root.dataset.phase = phase;
  };
  const runLights = () => {
    setPhase('lights');
    [1, 2, 3, 4, 5].forEach((lit) => setTimeout(() => ui.set({ lights: lit }), lit * 300));
    setTimeout(() => {
      ui.set({ lights: -1, launch: LAUNCH, hint: null });
      setPhase('running');
    }, 2000);
    setTimeout(() => ui.set({ launch: null }), 4000);
  };
  const endCelebration = () => {
    if (ui.get().phase !== 'finish') return;
    ui.set({ celebration: 'done' });
    setPhase('summary');
  };
  const pause = () => {
    if (ON_TRACK.includes(ui.get().phase)) setPhase('paused', 'menu');
  };
  // the game clears pauseReason for the Ready beat, then runs the lap again
  const resume = () => {
    if (ui.get().phase !== 'paused') return;
    ui.set({ notice: null });
    setPhase('paused');
    setTimeout(() => {
      if (ui.get().phase === 'paused' && ui.get().pauseReason === null) setPhase('running');
    }, READY_MS);
  };
  const backToLap = () => {
    html.classList.add('is-racing');
    scrollTo(0, 0);
    if (ON_TRACK.includes(ui.get().phase)) setPhase('paused', 'menu');
    root.focus({ preventScroll: true });
  };

  const actions: IRaceActions = {
    start: () => {
      if (ui.get().phase !== 'intro') return backToLap();
      html.classList.add('is-racing');
      scrollTo(0, 0);
      setPhase('grid');
      ui.set({ lap: 1, lights: 0 });
      root.focus({ preventScroll: true });
    },
    go: () => {
      if (ui.get().phase === 'grid') runLights();
    },
    pause,
    resume,
    togglePause: () => (ui.get().phase === 'paused' ? resume() : pause()),
    restart: () => {
      if (ui.get().phase === 'intro') return;
      ui.set({ celebration: 'none', lights: 0, lap: ui.get().lap + 1, toasts: [], radio: null, sectorCard: null });
      hud.set({ speedKmh: 0, gear: 1, lapMs: 0 });
      runLights();
    },
    openDossier: () => {
      endCelebration();
      if (ON_TRACK.includes(ui.get().phase)) setPhase('paused', 'dossier');
      if (ui.get().notice === 'slow') ui.set({ notice: null });
      html.classList.remove('is-racing');
      document.getElementById('dossier')?.focus();
    },
    backToLap,
    setAssist: (assist) => ui.set({ assist }),
    setAutodrive: (autodrive) => ui.set({ autodrive }),
    setCamera: (camera) => ui.set({ camera }),
    cycleCamera: () => ui.set({ camera: next(CAMERAS, ui.get().camera) }),
    setSound: (sound) => ui.set({ sound }),
    toggleSound: () => ui.set({ sound: !ui.get().sound }),
    setGhost: (ghost) => ui.set({ ghost }),
    cycleGhost: () => ui.set({ ghost: next(GHOSTS, ui.get().ghost) }),
    setCalm: (calm) => ui.set({ calm }),
    setQuality: (quality) => ui.set({ quality }),
    clearProgress: () => log('clearProgress'),
    skipCelebration: endCelebration,
    showFinale: () => {
      if (ui.get().phase !== 'summary' || !ui.get().summary?.fullSet) return;
      ui.set({ finale: LAB_FINALE, celebration: 'full' });
      setPhase('finale');
      setTimeout(() => {
        if (ui.get().phase === 'finale') ui.set({ celebration: 'done' });
      }, FINALE_END_MS);
    },
    closeFinale: () => {
      ui.set({ celebration: 'done' });
      setPhase('summary');
    },
    copyEmail: () => log('copyEmail'),
    copyResult: () => log('copyResult'),
    loadAnyway: () => log('loadAnyway'),
    reload: () => log('reload'),
    keepDriving: resume,
  };

  setPhase(ui.get().phase, ui.get().pauseReason);
  html.classList.toggle('is-racing', state !== 'intro' && state !== 'dossier');
  root.dataset.live = '';
  if (state === 'intro') {
    const button = document.querySelector<HTMLTemplateElement>('template#race-tpl-start')?.content.firstElementChild?.cloneNode(true);
    const slot = document.querySelector('[data-start-slot]');
    if (button instanceof HTMLButtonElement && slot) {
      button.disabled = false;
      slot.replaceChildren(button);
      button.addEventListener('click', () => actions.start());
    }
  }
  if (state === 'finish') setTimeout(endCelebration, CELEBRATION_MS);
  // as in mount: a press that began 400 ms or more after the finish ends the celebration
  root.addEventListener(
    'pointerdown',
    (event) => {
      if (event.timeStamp - celebratedAt >= SKIP_AFTER_MS) endCelebration();
    },
    { capture: true },
  );
  createRoot(app).render(createElement(Overlay, { hud, ui, actions }));
  if (state === 'dossier') document.getElementById('dossier')?.focus();
  if (state === 'play') play(track, hud, ui, root);

  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      window.__race = {
        ready: true,
        mode: '3d',
        start: actions.start,
        seek: () => {},
        setCamera: actions.setCamera,
        setTier: () => {},
        setAssist: actions.setAssist,
        autopilot: actions.setAutodrive,
        loseContext: () => {},
        restoreContext: () => {},
        setSet: () => {},
        stats: () => ({ ...restStats('3d', reduced), phase: ui.get().phase, speedKmh: hud.get().speedKmh, lapMs: hud.get().lapMs }),
      };
    }),
  );
};

const SHIFT_S = 1.25; // each gear of the scripted run lasts this long

/** The scripted throttle at t seconds: up through the gears, the revs climbing 60 to 100 percent in each. */
const drive = (t: number) => {
  const gear = Math.min(8, 1 + Math.floor(t / SHIFT_S));
  const rpm01 = gear === 8 ? 0.97 : Math.min(1, 0.6 + 0.45 * ((t % SHIFT_S) / SHIFT_S));
  return { gear, rpm01, kmh: Math.min(296, 60 + t * 28) };
};

/** A scripted stretch of lap 1: chips, radio cards and sector cards arrive where the content and the track put them. */
const play = (track: ITrack, hud: IStore<IHudSnapshot>, ui: IStore<IUiSnapshot>, root: HTMLElement) => {
  const startedAt = performance.now();
  const seconds = () => (performance.now() - startedAt) / 1000;
  // the loop's job on the real page: the rev strip's variables every frame in steps of 1/200, no React
  const frame = () => {
    const t = seconds();
    const { rpm01 } = drive(t);
    const gauges = root.querySelector<HTMLElement>('[data-gauges]');
    gauges?.style.setProperty('--rpm', String(Math.round(rpm01 * 200) / 200));
    gauges?.style.setProperty('--blink', rpm01 === 1 && Math.floor(t * 8) % 2 === 0 ? '1' : '0');
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);

  let s = 0;
  let passed = 0;
  let id = 10;
  let sector = 0;
  let splitFromMs = 0;
  let sectorStates: readonly [TSectorState, TSectorState, TSectorState] = ['live', 'none', 'none'];
  const toast = (item: IToast) => {
    ui.set({ toasts: [...ui.get().toasts, item].slice(-2) });
    setTimeout(() => ui.set({ toasts: ui.get().toasts.filter((shown) => shown.id !== item.id) }), TOAST_IDLE_MS);
  };
  const timer = setInterval(() => {
    const t = seconds();
    const { gear, kmh } = drive(t);
    const lapMs = Math.floor(t * 10) * 100;
    s = Math.min(track.length, s + kmh / 36);
    for (; passed < CHIPS.length && CHIPS[passed].s <= s; passed++) {
      if (FORK_SECOND.includes(passed)) continue;
      // lap 1: every chip is new to the set, so a gold one brings its radio card unless one is already showing
      if (!CHIPS[passed].gold) toast(chipToast(passed, id++, true));
      else if (!ui.get().radio) {
        const card = radioFor(passed, id++);
        ui.set({ radio: card });
        setTimeout(() => ui.set({ radio: null }), card.ms);
      }
    }
    const at = lapAt(track, s, ALL_CHIPS);
    // lap 1: every split is a personal best
    if (at.sector > sector && (sector === 0 || sector === 1)) {
      const card = sectorCardFor(track, sector, at.lapBySector[sector], lapMs - splitFromMs, 'green', id++);
      ui.set({ sectorCard: card });
      setTimeout(() => ui.set({ sectorCard: null }), card.ms);
      splitFromMs = lapMs;
      sector = at.sector;
      sectorStates = sector === 1 ? ['green', 'live', 'none'] : ['green', 'green', 'live'];
    }
    hud.set({ ...at, speedKmh: Math.round(kmh), gear, lapMs, sectorStates, score: at.chips * 100 + Math.round(s) });
    if (s >= track.length) clearInterval(timer);
  }, 100);
};
