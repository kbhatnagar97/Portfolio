// Development only: the snapshots the overlay lab shows, one patch per ?state= over the store defaults. Every string
// comes from the content the way the game builds it, so the lab shows what a visitor reads.
import { CAREER, COPY, fill, RIVALS } from '../../content';
import { raceClock } from './format';
import type {
  IBoardRow,
  IBoardView,
  IChapterCard,
  IDebriefView,
  IHudSnapshot,
  IMinimapData,
  IRivalInfo,
  ITowerRow,
  IUiSnapshot,
} from '../../contracts';

export const LAB_STATES = [
  'running',
  'hero',
  'start',
  'lights',
  'hint',
  'message',
  'chapter',
  'boosting',
  'overtake',
  'towing',
  'autodrive',
  'leading',
  'paused',
  'ready',
  'lost',
  'slow',
  'finish',
  'debrief',
  'board',
  'signin',
] as const;

export interface ILabPatch {
  readonly ui?: Partial<IUiSnapshot>;
  readonly hud?: Partial<IHudSnapshot>;
}

const G = COPY.game;
const MINUS = '−';
// the player sits P7, between rival 5 ahead and rival 6, just passed
const AHEAD = RIVALS[5];
const BEHIND = RIVALS[6];

const row = (rival: IRivalInfo, gap: string): ITowerRow => ({
  car: rival.index + 1,
  number: rival.number,
  code: rival.code,
  short: rival.chapter.short,
  colour: rival.livery.base,
  gap,
});

const RACING: Partial<IHudSnapshot> = {
  speedKmh: 287,
  gear: 7,
  raceMs: 62_400,
  position: 7,
  ahead: row(AHEAD, '+0.8'),
  behind: row(BEHIND, `${MINUS}1.2`),
  energy01: 0.62,
  progress: 0.46,
  points: 1_250,
};

const card = (rival: IRivalInfo, position: number, fresh: boolean): IChapterCard => ({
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
  fresh,
  ms: 5_000,
});

/** A loop shaped like the circuit: the pit straight, the hairpin, the long north run, the orb, then the boulevard. */
const CORNERS: readonly (readonly [number, number])[] = [
  [0.6, 0.8], [0.8, 0.81], [0.88, 0.88], [0.8, 0.95], [0.7, 0.9], [0.68, 0.72], [0.72, 0.32], [0.76, 0.2], [0.68, 0.13],
  [0.4, 0.11], [0.18, 0.08], [0.1, 0.14], [0.13, 0.62], [0.18, 0.8], [0.25, 0.86], [0.32, 0.8], [0.4, 0.85], [0.5, 0.8],
];

/** Chaikin smoothing of the closed corner list, then one point per entry: enough for a lab map. */
const loop = (): Float32Array => {
  let points = CORNERS.map(([x, y]) => [x, y]);
  for (let pass = 0; pass < 4; pass++) {
    points = points.flatMap(([x0, y0], i) => {
      const [x1, y1] = points[(i + 1) % points.length];
      return [
        [0.75 * x0 + 0.25 * x1, 0.75 * y0 + 0.25 * y1],
        [0.25 * x0 + 0.75 * x1, 0.25 * y0 + 0.75 * y1],
      ];
    });
  }
  return new Float32Array(points.flat());
};

const labMap = (): IMinimapData => {
  const points = loop();
  const count = points.length / 2;
  const at = (share: number) => {
    const i = Math.floor(share * count) * 2;
    return { x: points[i], y: points[i + 1] };
  };
  const overtakes = [0.05, 0.12, 0.2, 0.33, 0.48, 0.55, 0.71, 0.86].map((share) => ({ ...at(share), kind: 'overtake' as const }));
  return {
    points,
    sectorStarts: [0, Math.round(count * 0.31), Math.round(count * 0.66)],
    marks: [...overtakes, { ...at(0.4), kind: 'lost' }, { ...at(0.62), kind: 'bump' }],
  };
};

/** P4 of 12 after passing rivals 10 down to 3, losing a place once on the way. */
const labDebrief = (): IDebriefView => {
  const finishOrder = [RIVALS[0], RIVALS[1], RIVALS[2], null, ...RIVALS.slice(3)];
  const gaps = ['', '+1.204', '+2.871', '+3.412', '+4.950', '+6.118', '+7.402', '+9.077', '+10.513', '+12.840', '+14.226', '+17.905'];
  const passed = RIVALS.slice(3).reverse();
  const where = ['T1', 'T4', 'T5', 'the orb', 'T12', 'the boulevard', 'T14', 'T17'];
  const positions = Array.from({ length: 63 }, (_, i) => Math.max(4, 12 - Math.floor((i + 2) / 7.5) + (i >= 26 && i < 30 ? 1 : 0)));
  return {
    id: 1,
    title: 'P4 of 12',
    position: 4,
    fieldSize: 12,
    gained: 8,
    raceTime: '1:47.318',
    gap: '+3.412',
    isBest: true,
    bestTime: null,
    points: 1_515,
    pointsLines: [
      { label: fill(G.lines.finish, { position: 4 }), points: 240 },
      { label: fill(G.lines.overtakes, { n: 8 }), points: 800 },
      { label: fill(G.lines.clean, { n: 6 }), points: 300 },
      { label: fill(G.lines.late, { n: 2 }), points: 100 },
      { label: fill(G.lines.tow, { n: 3 }), points: 75 },
      { label: G.lines.purpleOne, points: 50 },
      { label: G.lines.contactsOne, points: -50 },
    ],
    overtakes: passed.map((rival, i) => ({
      rival: rival.chapter.short,
      number: rival.number,
      code: rival.code,
      colour: rival.livery.base,
      where: where[i],
      at: raceClock(8_000 + i * 11_300),
      clean: i !== 3 && i !== 6,
      late: i === 1 || i === 6,
      tow: i % 3 === 2,
      points: 100 + (i !== 3 && i !== 6 ? 50 : 0) + (i === 1 || i === 6 ? 50 : 0) + (i % 3 === 2 ? 25 : 0),
    })),
    positions,
    sectors: [
      { name: 'Sector 1', split: '33.105', state: 'purple', letter: 'P' },
      { name: 'Sector 2', split: '38.977', state: 'green', letter: 'G' },
      { name: 'Sector 3', split: '35.236', state: 'yellow', letter: 'Y' },
    ],
    topKmh: 343,
    avgKmh: 208,
    reaction: '0.214 s',
    contacts: 1,
    towS: 9.4,
    boostS: 6.2,
    chapters: CAREER.map((chapter) => ({
      title: chapter.title,
      years: chapter.years,
      reached: passed.some((rival) => rival.chapter === chapter),
      anchor: chapter.anchor,
    })),
    classification: finishOrder.map((rival, i) => ({
      position: i + 1,
      car: rival ? rival.index + 1 : 0,
      number: rival ? rival.number : 3,
      code: rival ? rival.code : '',
      short: rival ? rival.chapter.short : COPY.debrief.you,
      colour: rival ? rival.livery.base : 0x0d1a3f,
      gap: gaps[i],
      passed: rival !== null && passed.includes(rival),
      anchor: rival ? rival.chapter.anchor : null,
      you: rival === null,
    })),
    map: labMap(),
    nextGoal: fill(G.goals.pass, { code: RIVALS[2].code, where: 'the boulevard' }),
    realRace: [COPY.debrief.realRaceNote],
    share: fill(G.share, { position: 4, field: 12, time: '1:47.318', points: '1,515' }),
    autodrive: false,
    devOwnerRace: null,
  };
};

const boardRow = (rank: number, name: string, points: number, time: string, position: number, you = false): IBoardRow => ({
  rank,
  name,
  points,
  time,
  position,
  you,
});

const LOCAL: readonly IBoardRow[] = [
  boardRow(1, '9 Dec', 1_515, '1:47.318', 4, true),
  boardRow(2, '8 Dec', 1_120, '1:49.802', 6),
  boardRow(3, '8 Dec', 640, '1:53.410', 9),
];

const board = (status: IBoardView['status']): IBoardView => ({
  status,
  scope: 'week',
  rows:
    status === 'off'
      ? []
      : [
          boardRow(1, 'Driver 7731', 2_480, '1:43.905', 1),
          boardRow(2, 'Night Owl', 2_215, '1:44.312', 1),
          boardRow(3, 'Driver 0412', 1_990, '1:45.870', 2),
          boardRow(4, 'Driver 4821', 1_515, '1:47.318', 4, status === 'ready'),
          boardRow(5, 'Apex Hunter', 1_340, '1:48.054', 5),
        ],
  me: null,
  account: status === 'ready' ? 'Driver 4821' : null,
  local: LOCAL,
  note: status === 'ready' ? 'Saved to the board' : null,
});

/** The patch for one state, over store.ts's HUD_START and uiStart(). */
export const labState = (name: string, touch: boolean): ILabPatch => {
  const device = touch ? 'touch' : 'desktop';
  const racing = { phase: 'running', device, mode: '3d', intro01: 1 } as const;
  const grid: Partial<IHudSnapshot> = { ahead: row(RIVALS[10], '+0.3') };
  switch (name) {
    case 'hero':
      return { ui: { mode: '3d' } };
    case 'start':
      return { ui: { phase: 'grid', device, mode: '3d', intro01: 1 }, hud: grid };
    case 'lights':
      return { ui: { phase: 'lights', device, mode: '3d', intro01: 1, lights: 3 }, hud: { ...grid, gear: 1 } };
    case 'hint':
      return {
        ui: { ...racing, hint: touch ? G.hintTouch : G.hintDesktop },
        hud: { ...RACING, speedKmh: 142, gear: 4, raceMs: 3_400, position: 12, ahead: row(RIVALS[10], '+0.6'), behind: null, points: 0, progress: 0.02 },
      };
    case 'message':
      return { ui: { ...racing, message: { id: 1, text: fill(G.overtake, { points: 175 }), kind: 'overtake', ms: 1_500 } }, hud: RACING };
    case 'chapter':
      return {
        ui: { ...racing, message: { id: 2, text: fill(G.overtake, { points: 150 }), kind: 'overtake', ms: 1_500 }, chapter: card(BEHIND, 7, true) },
        hud: RACING,
      };
    case 'boosting':
      return { ui: racing, hud: { ...RACING, speedKmh: 336, gear: 8, boosting: true, aeroOpen: true, energy01: 0.44 } };
    case 'overtake':
      return { ui: racing, hud: { ...RACING, speedKmh: 318, gear: 8, overtakeReady: true, aeroOpen: true } };
    case 'towing':
      return { ui: racing, hud: { ...RACING, speedKmh: 305, gear: 8, towing: true, aeroOpen: true } };
    case 'autodrive':
      return { ui: { ...racing, autodrive: true }, hud: RACING };
    case 'leading':
      return {
        ui: { ...racing, message: { id: 3, text: fill(G.lead, { points: 100 }), kind: 'overtake', ms: 1_500 } },
        hud: { ...RACING, position: 1, ahead: null, behind: row(RIVALS[0], `${MINUS}0.4`), progress: 0.93, points: 2_310 },
      };
    case 'paused':
      return { ui: { ...racing, phase: 'paused', pauseReason: 'menu' }, hud: RACING };
    case 'ready':
      return { ui: { ...racing, phase: 'paused', pauseReason: null }, hud: RACING };
    case 'lost':
      return { ui: { ...racing, phase: 'paused', pauseReason: 'lost', notice: 'lost' }, hud: RACING };
    case 'slow':
      return { ui: { ...racing, notice: 'slow' }, hud: RACING };
    case 'finish':
      return {
        ui: { ...racing, phase: 'finish', celebration: 'full', chapter: card(RIVALS[3], 4, false) },
        hud: { ...RACING, speedKmh: 211, raceMs: 107_318, position: 4, ahead: row(RIVALS[2], '+0.5'), behind: row(RIVALS[3], `${MINUS}1.5`), progress: 1, points: 1_515 },
      };
    case 'debrief':
      return { ui: { ...racing, phase: 'summary', celebration: 'done', debrief: labDebrief(), board: board('off') } };
    case 'board':
      return { ui: { ...racing, phase: 'summary', celebration: 'done', debrief: labDebrief(), board: board('ready') } };
    case 'signin':
      return { ui: { ...racing, phase: 'summary', celebration: 'done', debrief: labDebrief(), board: board('signed-out') } };
    default:
      return { ui: racing, hud: RACING };
  }
};
