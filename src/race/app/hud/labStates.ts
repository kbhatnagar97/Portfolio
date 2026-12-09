// Development only: the snapshots the overlay lab shows, one patch per ?state. Every string is built from the content
// the way the game builds it, so the lab shows what a visitor reads.
import { Vector3 } from 'three';
import { BOARDS, CHIPS, COPY, fill, TRAILS } from '../../content';
import type {
  IFinaleView,
  IHudSnapshot,
  IMinimapData,
  IRadioCard,
  ISectorCard,
  ISummaryView,
  IToast,
  ITrack,
  IUiSnapshot,
  TAssistMode,
  TSectorState,
} from '../../contracts';
import { seconds3, splitTime, wholeTime } from '../../game/format';
import { medalFor, medalThresholds } from '../../game/medals';
import { buildSummary } from '../../game/summary';

export const LAB_STATES = [
  'intro',
  'grid',
  'lights',
  'running',
  'radio',
  'lap2',
  'sector',
  'paused',
  'notice',
  'lost',
  'finish',
  'summary',
  'fullset',
  'finale',
  'dossier',
  'reduced',
  'play',
] as const;
export type TLabState = (typeof LAB_STATES)[number];

export interface ILabPatch {
  readonly ui: Partial<IUiSnapshot>;
  readonly hud: Partial<IHudSnapshot>;
}

const TARGET = 'the reference lap';
const TOAST_MS = 1500;
const SECTOR_CARD_MS = 2500;
const REFERENCE_MS = 79_000;
const REFERENCE_SECTORS_MS = [23_100, 35_600, 20_300] as const;
export const LAUNCH = fill(COPY.start.reaction, { time: seconds3(214) });

const words = (text: string) => text.split(/\s+/).filter(Boolean).length;

/** Sums f over the chips of each sector. */
const perSector = (f: (i: number) => number): [number, number, number] => {
  const sums: [number, number, number] = [0, 0, 0];
  CHIPS.forEach((chip, i) => (sums[chip.sector] += f(i)));
  return sums;
};

const byId = (...ids: string[]) => ids.map((id) => CHIPS.findIndex((chip) => chip.id === id));
const forkSide = (second: boolean) =>
  CHIPS.flatMap((chip, i) => (chip.fork !== null && (CHIPS.findIndex((other) => other.fork === chip.fork) !== i) === second ? [i] : []));
export const ALL_CHIPS = CHIPS.map((_, i) => i);
const FORK_FIRST = forkSide(false);
export const FORK_SECOND = forkSide(true);
const SLALOM = CHIPS.flatMap((chip, i) => (chip.placement === 'slalom' ? [i] : []));
const SECTOR_TOTALS = perSector(() => 1);
const LAP_MAXIMA = perSector((i) => (FORK_SECOND.includes(i) ? 0 : 1));

// the session the states tell: lap 1 leaves eight chips and the fork partners; lap 2 misses the fork partners and two
// automations; lap 3 takes the other side of each fork and completes the set
const LAP1_LEFT = [
  ...FORK_SECOND,
  ...byId('early-gov-india', 'cert-six-sigma', 'build-jetstream', 'build-jarvis', 'build-farsight', 'build-hackerman', 'auto-linkedin-newsroom', 'auto-first-to-apply'),
];
const LAP2_MISSED = [...FORK_SECOND, ...byId('auto-linkedin-newsroom', 'auto-first-to-apply')];

const BOARD_ORDER = [...BOARDS].sort((a, b) => a.s - b.s);

/** The Next caption at distance s, as the presenter writes it: the board ahead, both of its lines. */
const nextBoard = (s: number) => {
  const board = BOARD_ORDER.find((candidate) => candidate.s > s) ?? BOARD_ORDER[0];
  return `${board.lines[0]} · ${board.lines[1]}`;
};

/** The index of the first chip ahead of distance s. */
const chipAhead = (s: number) => CHIPS.findIndex((chip) => chip.s > s);

/**
 * The hud's chip, trail and position fields at distance s: every chip behind the car is caught except `skipped`;
 * `before` were missing from the set when the lap began.
 */
export const lapAt = (track: ITrack, s: number, before: readonly number[], skipped: readonly number[] = FORK_SECOND) => {
  const caught = (i: number) => CHIPS[i].s <= s && !skipped.includes(i);
  const pips = CHIPS.map((_, i) => (caught(i) ? (before.includes(i) ? 'n' : 'c') : before.includes(i) ? 'o' : 's')).join('');
  const lapBySector = perSector((i) => (caught(i) ? 1 : 0));
  const setBySector = perSector((i) => (pips[i] === 'o' ? 0 : 1));
  const set = setBySector[0] + setBySector[1] + setBySector[2];
  const trail = TRAILS.find((candidate) => s >= candidate.from && s <= candidate.to);
  return {
    sector: s >= track.sectors[2].from ? 2 : s >= track.sectors[1].from ? 1 : 0,
    chips: lapBySector[0] + lapBySector[1] + lapBySector[2],
    set,
    newThisLap: pips.split('n').length - 1,
    setFull: set === CHIPS.length,
    pips,
    lapBySector,
    setBySector,
    trail: trail ? trail.short : null,
    trailGot: trail ? Math.floor(((s - trail.from) / (trail.to - trail.from)) * trail.tools.length) : 0,
    progress: Math.round((s / track.length) * 1000) / 1000,
    next: nextBoard(s),
  } satisfies Partial<IHudSnapshot>;
};

/** The toast of a caught chip that brings no radio card, as game/presenter.ts writes it. */
export const chipToast = (index: number, id: number, fresh: boolean): IToast => {
  const chip = CHIPS[index];
  const toast = (text: string, kind: IToast['kind']): IToast => ({ id, text, kind, fresh, ms: TOAST_MS });
  if (chip.gold) return { ...toast(fill(COPY.toast.chipShort, { title: chip.title }), 'gold'), fresh: false };
  if (chip.placement === 'slalom') return toast(fill(COPY.toast.slalom, { got: SLALOM.indexOf(index) + 1, total: SLALOM.length }), 'chip');
  const pair = fill(COPY.toast.chip, { title: chip.title, tag: chip.tag });
  return toast(words(pair) > 6 ? fill(COPY.toast.chipShort, { title: chip.title }) : pair, 'chip');
};

/** The radio card of a gold chip new to the set, as game/presenter.ts writes it. */
export const radioFor = (index: number, id: number): IRadioCard => {
  const chip = CHIPS[index];
  const ms = Math.min(5, Math.max(3, words(chip.radio) / 3 + 1)) * 1000;
  return { id, header: COPY.radio.header, title: chip.title, line: chip.radio, label: chip.label, footer: COPY.radio.logged, ms };
};

/** The card at the end of sector 1 or 2, as game/presenter.ts writes it. */
export const sectorCardFor = (track: ITrack, index: 0 | 1, got: number, splitMs: number, state: TSectorState, id: number): ISectorCard => {
  const badges: string[] = [];
  if (state === 'purple') badges.push(fill(COPY.sectorCard.purple, { owner: TARGET }));
  if (state === 'green') badges.push(COPY.sectorCard.personalBest);
  if (got === LAP_MAXIMA[index]) badges.push(COPY.sectorCard.clean);
  return {
    id,
    title: fill(COPY.sectorCard.title, { n: index + 1, name: track.sectors[index].name }),
    count: fill(COPY.sectorCard.count, { got, total: SECTOR_TOTALS[index] }),
    split: fill(COPY.sectorCard.split, { time: splitTime(splitMs) }),
    state,
    badges,
    ms: SECTOR_CARD_MS,
  };
};

/** The minimap as game/index.ts builds it: a point every 10 m, north up, fitted into a unit box with 4 percent margins. */
export const labMap = (track: ITrack): IMinimapData => {
  const every = 10;
  const margin = 0.04;
  const p = new Vector3();
  const world = (s: number) => {
    track.toWorld(s, 0, p);
    return [p.x, p.z] as const;
  };
  const raw = Array.from({ length: Math.floor(track.length / every) + 1 }, (_, i) => world(Math.min(i * every, track.length - 0.01)));
  const xs = raw.map(([x]) => x);
  const ys = raw.map(([, y]) => y);
  const [minX, minY] = [Math.min(...xs), Math.min(...ys)];
  const [width, height] = [Math.max(...xs) - minX, Math.max(...ys) - minY];
  const box = 1 - 2 * margin;
  const scale = box / Math.max(width, height);
  const fit = ([x, y]: readonly [number, number]) =>
    [margin + (box - width * scale) / 2 + (x - minX) * scale, margin + (box - height * scale) / 2 + (y - minY) * scale] as const;
  const at = (s: number) => Math.round(s / every);
  return {
    points: Float32Array.from(raw.flatMap((point) => fit(point))),
    sectorStarts: [0, at(track.sectors[1].from), at(track.sectors[2].from)],
    chips: CHIPS.map((chip, index) => {
      const [x, y] = fit(world(chip.s));
      return { index, x, y, gold: chip.gold };
    }),
  };
};

export const BASE_HUD: IHudSnapshot = {
  speedKmh: 0,
  gear: 0,
  lapMs: 0,
  bestMs: null,
  deltaMs: null,
  deltaState: 'none',
  sector: 0,
  sectorStates: ['none', 'none', 'none'],
  sectorMs: [null, null, null],
  chips: 0,
  chipsTotal: CHIPS.length,
  set: 0,
  newThisLap: 0,
  setFull: false,
  pips: 'o'.repeat(CHIPS.length),
  lapBySector: [0, 0, 0],
  setBySector: [0, 0, 0],
  sectorTotals: SECTOR_TOTALS,
  trail: null,
  trailGot: 0,
  score: 0,
  multiplier: 1,
  chain01: 0,
  pending: 0,
  progress: 0,
  ghostProgress: null,
  next: nextBoard(0),
  pushing: false,
  medalTarget: null,
};

export const baseUi = (touch: boolean): IUiSnapshot => ({
  mode: '3d',
  notice: null,
  loading01: 1,
  phase: 'running',
  pauseReason: null,
  device: touch ? 'touch' : 'desktop',
  lastSource: touch ? 'touch' : 'wheel',
  lap: 1,
  lights: -1,
  assist: 'cruise',
  autodrive: false,
  camera: 'chase',
  ghost: 'off',
  ghostOwnerReady: false,
  sound: false,
  reducedMotion: false,
  calm: false,
  quality: 'auto',
  tier: 'high',
  celebration: 'none',
  hint: null,
  launch: null,
  toasts: [],
  radio: null,
  sectorCard: null,
  summary: null,
  finale: null,
  map: null,
  announce: '',
});

interface ILabLap {
  readonly id: number;
  readonly before: readonly number[];
  readonly skipped: readonly number[];
  readonly splitsMs: readonly [number, number, number];
  readonly splitStates: readonly [TSectorState, TSectorState, TSectorState];
  readonly bestSectorsMs: readonly [number, number, number];
  readonly assist: TAssistMode;
}

// lap 2 is a silver 1.4 s off gold that leaves the set at 45; lap 3 is a gold in Assisted at the maximum haul that
// completes the set
const LAP2: ILabLap = {
  id: 2,
  before: LAP1_LEFT,
  skipped: LAP2_MISSED,
  splitsMs: [24_512, 38_204, 21_696],
  splitStates: ['green', 'green', 'yellow'],
  bestSectorsMs: [24_512, 38_204, 21_600],
  assist: 'cruise',
};
const LAP3: ILabLap = {
  id: 3,
  before: LAP2_MISSED,
  skipped: FORK_FIRST,
  splitsMs: [23_046, 37_810, 21_548],
  splitStates: ['purple', 'green', 'green'],
  bestSectorsMs: [23_046, 37_810, 21_548],
  assist: 'assisted',
};

/** The finish of a sample lap through the game's own summary builder. */
const labSummary = (track: ITrack, lap: ILabLap): ISummaryView => {
  const lapMs = lap.splitsMs[0] + lap.splitsMs[1] + lap.splitsMs[2];
  const collected = Uint8Array.from(CHIPS, (_, i) => (lap.skipped.includes(i) ? 0 : 1));
  const set = Uint8Array.from(CHIPS, (_, i) => (lap.before.includes(i) && lap.skipped.includes(i) ? 0 : 1));
  const order = Int16Array.from(ALL_CHIPS.filter((i) => collected[i] === 1));
  const medalsMs = medalThresholds(REFERENCE_MS);
  return buildSummary({
    id: lap.id,
    chips: CHIPS,
    sectorNames: track.sectors.map((sector) => sector.name),
    sectorTotals: SECTOR_TOTALS,
    lapMaxima: LAP_MAXIMA,
    lapMs,
    medal: medalFor(lapMs, medalsMs),
    medalsMs,
    reference: { lapMs: REFERENCE_MS, sectorsMs: REFERENCE_SECTORS_MS, medalsMs, ownerMs: null, ownerSectorsMs: null, targetLabel: TARGET },
    autodrive: false,
    assist: lap.assist,
    isBest: true,
    bestMs: lapMs,
    full: true,
    sectorMs: Float64Array.from(lap.splitsMs),
    splitStates: lap.splitStates,
    lapBySector: Int16Array.from(perSector((i) => collected[i])),
    collected,
    set,
    order,
    orderCount: order.length,
    tools: 27,
    toolsTotal: TRAILS.length * 8,
    sparks: 212,
    sparksTotal: 260,
    perfect: 9,
    good: 4,
    reactionMs: 214,
    bestSectorsMs: Float64Array.from(lap.bestSectorsMs),
    score: 48_210,
    fullSet: lap.before.length > 0 && set.every((inSet) => inSet === 1),
    devOwnerLap: null,
  });
};

/** A sample lap as it crosses the line: the hud then and the summary the game builds. */
const finished = (track: ITrack, lap: ILabLap) => {
  const summary = labSummary(track, lap);
  const hud: Partial<IHudSnapshot> = {
    ...lapAt(track, track.length, lap.before, lap.skipped),
    lapMs: lap.splitsMs[0] + lap.splitsMs[1] + lap.splitsMs[2],
    sectorStates: lap.splitStates,
    sectorMs: lap.splitsMs,
    speedKmh: 262,
    gear: 7,
  };
  return { summary, hud };
};

/** The finale view exactly as game/index.ts fills it. */
export const LAB_FINALE: IFinaleView = {
  title: fill(COPY.finale.title, { total: CHIPS.length }),
  body: COPY.finale.body,
  tiles: CHIPS.map((chip) => chip.title),
};

/** The patch over the base snapshots for one state. */
export const labState = (state: TLabState, base: IUiSnapshot, track: ITrack): ILabPatch => {
  const map = labMap(track);
  const touch = base.device === 'touch';
  // lap 1 up the climb, the two latest chips still on screen
  const climb: Partial<IHudSnapshot> = {
    ...lapAt(track, 470, ALL_CHIPS),
    speedKmh: 221,
    gear: 6,
    lapMs: 14_200,
    sectorStates: ['live', 'none', 'none'],
    score: 3150,
    chain01: 0.6,
    pending: 120,
  };
  // lap 2 into the hairpin in Assisted: ahead of the best lap's ghost, three chips new to the set so far
  const hairpin: Partial<IHudSnapshot> = {
    ...lapAt(track, 1131, LAP2.before, LAP2.skipped),
    speedKmh: 112,
    gear: 3,
    lapMs: 26_900,
    bestMs: 86_904,
    deltaMs: -420,
    deltaState: 'green',
    sectorStates: ['green', 'live', 'none'],
    sectorMs: [LAP2.splitsMs[0], null, null],
    ghostProgress: 0.337,
    score: 21_950,
    multiplier: 3,
    chain01: 0.7,
  };
  const lap2Ui: Partial<IUiSnapshot> = { map, lap: 2, ghost: 'best', ghostOwnerReady: true, assist: 'assisted' };
  switch (state) {
    case 'intro':
      return { ui: { phase: 'intro', lap: 0, map }, hud: {} };
    case 'grid':
      return { ui: { phase: 'grid', lights: 0, map, hint: touch ? COPY.sound.hintTouch : COPY.sound.hintDesktop }, hud: {} };
    case 'lights':
      return { ui: { phase: 'lights', lights: 3, map, hint: COPY.start.revHint }, hud: { gear: 1 } };
    case 'running':
      return { ui: { map, toasts: [chipToast(chipAhead(470) - 2, 1, true), chipToast(chipAhead(470) - 1, 2, true)] }, hud: climb };
    case 'radio': {
      const gold = chipAhead(565) - 1;
      return {
        ui: { map, toasts: [chipToast(gold - 1, 3, true)], radio: radioFor(gold, 1) },
        hud: { ...climb, ...lapAt(track, 565, ALL_CHIPS), speedKmh: 236, gear: 7, lapMs: 16_000 },
      };
    }
    case 'lap2':
      return { ui: { ...lap2Ui, toasts: [chipToast(chipAhead(1131) - 2, 4, false), chipToast(chipAhead(1131) - 1, 5, true)] }, hud: hairpin };
    case 'sector': {
      // lap 4 with the set complete, just past the line of sector 2: the counter and every pip in gold
      const s = track.sectors[1].from + 5;
      return {
        ui: { map, lap: 4, ghost: 'best', ghostOwnerReady: true, sectorCard: sectorCardFor(track, 0, LAP_MAXIMA[0], 22_980, 'purple', 1) },
        hud: {
          ...lapAt(track, s, []),
          speedKmh: 189,
          gear: 5,
          lapMs: 23_100,
          bestMs: 82_404,
          deltaMs: -70,
          deltaState: 'green',
          sectorStates: ['purple', 'live', 'none'],
          sectorMs: [22_980, null, null],
          ghostProgress: Math.round((s / track.length) * 1000 - 1) / 1000,
          score: 9800,
        },
      };
    }
    case 'paused':
      return { ui: { ...lap2Ui, phase: 'paused', pauseReason: 'menu' }, hud: hairpin };
    case 'notice':
      return { ui: { map, phase: 'paused', pauseReason: 'menu', notice: 'slow' }, hud: climb };
    case 'lost':
      return { ui: { map, phase: 'paused', pauseReason: 'lost', notice: 'lost' }, hud: climb };
    case 'finish': {
      const { summary, hud } = finished(track, LAP2);
      return { ui: { map, lap: 2, phase: 'finish', celebration: 'full', summary }, hud };
    }
    case 'summary': {
      const { summary, hud } = finished(track, LAP2);
      return { ui: { map, lap: 2, phase: 'summary', celebration: 'done', summary, ghostOwnerReady: true }, hud };
    }
    case 'fullset': {
      const { summary, hud } = finished(track, LAP3);
      return { ui: { map, lap: 3, phase: 'summary', celebration: 'done', summary, ghostOwnerReady: true, assist: 'assisted' }, hud };
    }
    case 'finale': {
      const { summary, hud } = finished(track, LAP3);
      return { ui: { map, lap: 3, phase: 'finale', celebration: 'done', summary, finale: LAB_FINALE }, hud };
    }
    case 'dossier':
      return { ui: { map, phase: 'paused', pauseReason: 'dossier' }, hud: climb };
    case 'reduced': {
      // lap 2 in the last sector: gold in reach, the Pushing and Calm tags under the speed, a corner graded
      const corner = [...track.corners].reverse().find((candidate) => candidate.markerS <= 2900) ?? track.corners[0];
      const style: IToast = { id: 6, text: fill(COPY.toast.perfect, { corner: corner.name }), kind: 'style', fresh: false, ms: 1200 };
      return {
        ui: { ...lap2Ui, reducedMotion: true, calm: true, toasts: [style] },
        hud: {
          ...hairpin,
          ...lapAt(track, 2900, LAP2.before, LAP2.skipped),
          speedKmh: 128,
          gear: 4,
          lapMs: 74_800,
          sectorStates: ['green', 'green', 'live'],
          sectorMs: [LAP2.splitsMs[0], LAP2.splitsMs[1], null],
          ghostProgress: 0.868,
          pushing: true,
          medalTarget: fill(COPY.hud.medalTarget, { medal: COPY.summary.medals.gold, time: wholeTime(medalThresholds(REFERENCE_MS)[2]) }),
        },
      };
    }
    case 'play':
      return { ui: { map }, hud: lapAt(track, 0, ALL_CHIPS) };
  }
};
