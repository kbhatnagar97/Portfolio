// The Monaco lap the game drives, about 3.1 km: the harbour (the Swimming Pool, La Rascasse, the start and Sainte Dévote),
// Casino Square, the hairpin, Portier, the tunnel and the Nouvelle Chicane of the real lap, joined by short links. Every export is in this lap's s;
// real.ts keeps the real lap.
import type { ITrackLandmark, ITrackSection } from '../../contracts';
import type { ICornerRow, ILapDesign, ISideZone } from '../design';
import type { ILapPlan, TXZ } from '../layout';
import type { IWidthZone } from '../real';
import { REAL_LAP } from './centreline';
import { buildClockwiseShortLap } from './clockwise';
import * as real from './real';
import { makeRoadWidth } from './width';

export { GRID, KERB_WIDTH, PALACE, WALL_GAP, WATER_Y } from './real';
export type { IBarrierZone, IKerbZone, IStandZone, TBarrierKind, TKerbKind } from './real';

export const PLAN: ILapPlan = {
  pieces: [
    { id: 'harbour', from: 2480, to: 420 }, // the Swimming Pool, La Rascasse, the start, Sainte Dévote, the foot of Beau Rivage
    { id: 'casino', from: 700, to: 990 }, // Massenet and Casino Square
    { id: 'hairpin', from: 1180, to: 1300 },
    { id: 'tunnel', from: 1380, to: 2260 }, // Portier, the tunnel, the Nouvelle Chicane and the harbour straight to Tabac
  ],
  links: [
    // gentle enough to count as a straight; its solved run closes the lap, near the real climb's 280 m, and its bend keeps
    // the climb clear of the harbour straight below it
    { id: 'beau-rivage', before: null, turn: 35, radius: 260, after: 10, width: 11.5 },
    { id: 'mirabeau', before: 20, turn: -120, radius: 40, after: 10, width: 10 },
    // after 30: the tunnel stays the real 50 m from the hairpin apex, so the hotel's 34 m deep wing clears the hairpin
    { id: 'lower-mirabeau', before: 10, turn: -106, radius: 35, after: 30, width: 9 },
    { id: 'harbour-front', before: 10, turn: null, radius: 60, after: null, width: 11.5 }, // stands for Tabac, then the pool quay
  ],
};

export const LAP = buildClockwiseShortLap(REAL_LAP, PLAN);

/** Lap s of a real s the plan keeps; a plan that drops it fails at load, not on track. */
export const at = (realS: number) => {
  const s = LAP.toLap(realS);
  if (Number.isNaN(s)) throw new Error(`real s ${realS} is not on the Monaco short lap`);
  return s;
};
const wrap = (s: number) => ((s % LAP.length) + LAP.length) % LAP.length;
const segment = (id: string) => {
  const found = LAP.segments.find((seg) => seg.id === id);
  if (!found) throw new Error(`no segment ${id} on the Monaco short lap`);
  return found;
};
const byFrom = (a: { readonly from: number }, b: { readonly from: number }) => a.from - b.from;
/** The parts of real zones the lap keeps, in lap s and lap order. */
const kept = <T extends { readonly from: number; readonly to: number }>(zones: readonly T[]): T[] =>
  zones.flatMap((zone) => LAP.keep(zone.from, zone.to).map(([from, to]) => ({ ...zone, from, to }))).sort(byFrom);

const harbour = segment('harbour');
const casino = segment('casino');
const hairpin = segment('hairpin');
const tunnel = segment('tunnel');
const harbourFront = segment('harbour-front');

const PACE = 1.5; // every corner this much faster than the real reference: a short, joyful lap, not a lap record

// the tunnel is the lap's long boost straight, and a corner row there would end the straight at its zone
const KEPT_CORNERS: ICornerRow[] = real.CORNERS.filter((row) => row.id !== 'tunnel').flatMap((row) => {
  const [markerS, apexS] = [LAP.toLap(row.markerS), LAP.toLap(row.apexS)];
  if (Number.isNaN(markerS) || Number.isNaN(apexS)) return [];
  // a braking point on a cut stretch keeps its distance to the marker, so the boards still count down to it
  const brakeS = row.brakeS === null ? null : wrap(markerS - (row.markerS - row.brakeS));
  return [{ ...row, markerS, apexS, brakeS, apexKmh: row.apexKmh === null ? null : row.apexKmh * PACE }];
});
const LINK_BRAKE_M = 40; // before a link's arc

/** A link's arc as a corner, as fast as its own line allows: it stands for the real turn the lap cuts. */
const linkTurn = (id: string, row: Pick<ICornerRow, 'id' | 'label' | 'name' | 'turns'>): ICornerRow => {
  const link = segment(id);
  return { ...row, markerS: link.arcFrom, apexS: (link.arcFrom + link.arcTo) / 2, apexKmh: null, brakeS: link.arcFrom - LINK_BRAKE_M, phase: 'brake' };
};
const LINK_TURNS = [
  linkTurn('mirabeau', { id: 'mirabeau', label: 'T5', name: 'Mirabeau', turns: [5] }),
  linkTurn('lower-mirabeau', { id: 'lower-mirabeau', label: 'T7', name: 'Lower Mirabeau', turns: [7] }),
  linkTurn('harbour-front', { id: 'tabac', label: 'T12', name: 'Tabac', turns: [12] }),
];

export const CORNERS: readonly ICornerRow[] = [...KEPT_CORNERS, ...LINK_TURNS].sort((a, b) => a.markerS - b.markerS);

export const SECTORS: readonly [number, number, number] = [0, segment('mirabeau').from, harbour.from];

export const SECTIONS: readonly ITrackSection[] = [
  { id: 'start-straight', from: at(3020), to: at(95) },
  { id: 'sainte-devote', from: at(95), to: at(260) },
  { id: 'beau-rivage-climb', from: at(260), to: casino.from },
  { id: 'massenet-casino', from: casino.from, to: at(960) },
  { id: 'descent-to-mirabeau', from: at(960), to: hairpin.from },
  { id: 'hairpin-lower-mirabeau', from: hairpin.from, to: tunnel.from },
  { id: 'portier', from: tunnel.from, to: at(1500) },
  { id: 'tunnel', from: at(1500), to: at(real.TUNNEL.to) },
  { id: 'tunnel-exit-chicane', from: at(real.TUNNEL.to), to: at(2160) },
  { id: 'harbour-tabac', from: at(2160), to: harbour.from },
  { id: 'swimming-pool', from: harbour.from, to: at(2760) },
  { id: 'rascasse-noghes', from: at(2760), to: at(3020) },
];

/** A section by id, in lap s. */
export const sectionById = (id: string): ITrackSection => {
  const found = SECTIONS.find((section) => section.id === id);
  if (!found) throw new Error(`no section ${id} on the Monaco short lap`);
  return found;
};

export const STRAIGHT_NAMES: Readonly<Record<string, string>> = {
  'start-straight': 'the start straight',
  'beau-rivage-climb': 'Beau Rivage',
  tunnel: 'the tunnel',
  'harbour-tabac': 'the harbour front',
};

const WIDTHS: IWidthZone[] = [
  ...kept(real.SECTIONS),
  ...LAP.segments.filter((seg) => seg.kind === 'link').map((seg) => ({ from: seg.from, to: seg.to, width: seg.width })),
].sort(byFrom);
const width = makeRoadWidth(WIDTHS);
export const roadWidth = (s: number): number => width(s, LAP.length);

export const KERBS: readonly real.IKerbZone[] = kept(real.KERBS);
export const BARRIER_ZONES: readonly real.IBarrierZone[] = kept(real.BARRIER_ZONES);
export const ELEVATION = real.ELEVATION.filter(([s]) => !Number.isNaN(LAP.toLap(s)))
  .map(([s, h]) => [LAP.toLap(s), h] as const)
  .sort((a, b) => a[0] - b[0]);
export const LIGHT_PANELS = real.LIGHT_PANELS.filter(({ s }) => !Number.isNaN(LAP.toLap(s))).map((panel) => ({ ...panel, s: LAP.toLap(panel.s) }));
export const TUNNEL = { from: at(real.TUNNEL.from), to: at(real.TUNNEL.to) } as const;
export const CASINO_S = at(real.CASINO_S);
export const START_GANTRY_S = at(real.START_GANTRY_S);
export const FOOTBRIDGE_S = at(real.FOOTBRIDGE_S);

// Tabac's stand, on piles over the harbour, follows the link that stands for its corner
const STAND_INS: Readonly<Record<string, ISideZone>> = {
  tabac: { from: at(2200), to: harbourFront.arcFrom - 5, side: 'left' },
};
export const GRANDSTANDS: readonly real.IStandZone[] = real.GRANDSTANDS.flatMap((zone) => {
  const standIn = STAND_INS[zone.id];
  return standIn ? [{ ...zone, ...standIn }] : kept([zone]);
}).sort(byFrom);

// visual only: the pit lane, its wall and the garages all lie on the harbour piece
const [pitWall] = kept([real.PIT_LANE.wall]);
const [garages] = kept([real.PIT_LANE.garages]);
export const PIT_LANE = {
  width: real.PIT_LANE.width,
  path: real.PIT_LANE.path.map(([s, d]) => [at(s), d] as const),
  wall: { from: pitWall.from, to: pitWall.to },
  garages: { ...real.PIT_LANE.garages, from: garages.from, to: garages.to },
};

/** The link that stands for Tabac: the end of the harbour straight, then left onto the pool quay. */
export const HARBOUR_FRONT = { from: harbourFront.from, arcFrom: harbourFront.arcFrom, arcTo: harbourFront.arcTo, to: harbourFront.to } as const;

/** Where the shore runs along the lap: the seafront beside the tunnel, then the harbour quays to La Rascasse. */
export const SHORE = {
  seafront: { from: at(1405), to: TUNNEL.to },
  quay: { from: TUNNEL.to, to: at(2862) },
} as const;

/** The real trace's ground point at real s, between its 5 m points. */
const realPoint = (realS: number): TXZ => {
  const { points, length } = REAL_LAP;
  const k = (realS / length) * points.length;
  const i = Math.floor(k);
  const [p, q] = [points[i % points.length], points[(i + 1) % points.length]];
  return [p[0] + (q[0] - p[0]) * (k - i), p[1] + (q[1] - p[1]) * (k - i)];
};

/** A real ground point moved with the tunnel piece, which the lap shifts inland; the coast beyond it moves along. */
export const withTunnel = (() => {
  const [a, b] = [at(1450), at(1900)];
  const [ra, rb] = [realPoint(1450), realPoint(1900)];
  const [la, lb] = [LAP.place(a, 0), LAP.place(b, 0)];
  const turn = Math.atan2(lb[0] - la[0], lb[1] - la[1]) - Math.atan2(rb[0] - ra[0], rb[1] - ra[1]);
  const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
  return ([x, z]: readonly number[]): TXZ => {
    const [dx, dz] = [x - ra[0], z - ra[1]];
    return [la[0] + dx * cos + dz * sin, la[1] - dx * sin + dz * cos];
  };
})();

export const LANDMARKS: readonly ITrackLandmark[] = [
  { id: 'casino', name: 'Casino de Monte-Carlo', s: CASINO_S, side: 'right' as const, distance: 62 },
  { id: 'fairmont', name: 'Fairmont Monte Carlo', s: at(1574), side: 'left' as const, distance: 0 },
].map((mark) => {
  const [x, z] = LAP.place(mark.s, mark.side === 'left' ? mark.distance : -mark.distance);
  return { ...mark, x, z };
});

// the trace's digitising wobble reads as bends on the start straight and up Beau Rivage, and the tunnel's one tight
// stretch would split it, so none would count as a straight: a moving average, eased in and out, evens them out there
const SMOOTH_RUNS: readonly { readonly from: number; readonly to: number; readonly reach: number }[] = [
  { from: at(3030), to: at(90), reach: 6 }, // reach: points either side, about 5 m apart
  { from: at(270), to: at(410), reach: 6 },
  { from: at(1440), to: at(1940), reach: 20 },
];
const smoothStraights = (points: readonly TXZ[]): TXZ[] => {
  const n = points.length;
  const step = LAP.length / n;
  const runs = SMOOTH_RUNS.map(({ from, to, reach }) => ({ from, span: wrap(to - from), reach }));
  return points.map((p, i) => {
    const run = runs.find(({ from, span }) => wrap(i * step - from) < span);
    if (!run) return p;
    const into = wrap(i * step - run.from);
    const ease = run.reach * step * 2; // the window never reaches a bend outside the run at full weight
    const w = Math.min(1, into / ease, (run.span - into) / ease);
    let [x, z] = [0, 0];
    for (let k = -run.reach; k <= run.reach; k++) {
      const q = points[(i + k + n) % n];
      x += q[0];
      z += q[1];
    }
    const m = 2 * run.reach + 1;
    return [p[0] + (x / m - p[0]) * w, p[1] + (z / m - p[1]) * w];
  });
};

export const MONACO: ILapDesign = {
  length: LAP.length,
  points: smoothStraights(LAP.points),
  lineAt: LAP.lineAt,
  roadWidth,
  wallGap: real.WALL_GAP,
  corners: CORNERS,
  elevation: ELEVATION,
  kerbs: KERBS,
  runOffs: [],
  sectors: SECTORS,
  sections: SECTIONS,
  straightNames: STRAIGHT_NAMES,
  grid: real.GRID,
  landmarks: LANDMARKS,
};
