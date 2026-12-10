// The Las Vegas lap the game drives, about 2.6 km: the start and Turns 1 to 4, the Sphere section, the Strip and Turns 14
// to 16 of the real lap, joined by short links. Every export is in this lap's s; real.ts keeps the real lap.
import type { ITrackLandmark, ITrackSection } from '../contracts';
import centreline from './centreline.json';
import type { ICornerRow, ILapDesign, ISideZone } from './design';
import { buildShortLap, type ILapPlan } from './layout';
import * as real from './real';

export { GRID, KERB_WIDTH, START_GANTRY_S, WALL_GAP } from './real';

export const PLAN: ILapPlan = {
  pieces: [
    { id: 'start', from: 6100, to: 700 }, // the grid and the pit building, Turns 1 to 4
    { id: 'sphere', from: 1930, to: 2330 }, // Turns 7 to 9 round the Sphere
    { id: 'strip', from: 4550, to: 5360 }, // the Strip past Bellagio and the Eiffel Tower, Turns 14 to 16
  ],
  links: [
    { id: 'koval', before: 60, turn: -42, radius: 80, after: 0, width: 14 }, // a short run down Koval Lane, then one right for Turns 5 and 6
    { id: 'harmon', before: null, turn: null, radius: 45, after: null, width: 15 }, // ends in the turn onto the Strip
    { id: 'final', before: 0, turn: 25, radius: 300, after: 0, width: 14 },
  ],
};

export const LAP = buildShortLap(centreline, PLAN);

/** Lap s of a real s the plan keeps; a plan that drops it fails at load, not on track. */
const at = (realS: number) => {
  const s = LAP.toLap(realS);
  if (Number.isNaN(s)) throw new Error(`real s ${realS} is not on the Las Vegas short lap`);
  return s;
};
const segment = (id: string) => {
  const found = LAP.segments.find((seg) => seg.id === id);
  if (!found) throw new Error(`no segment ${id} on the Las Vegas short lap`);
  return found;
};
const byFrom = (a: { readonly from: number }, b: { readonly from: number }) => a.from - b.from;
/** The parts of real zones the lap keeps, in lap s and lap order. */
const kept = <T extends { readonly from: number; readonly to: number }>(zones: readonly T[]): T[] =>
  zones.flatMap((zone) => LAP.keep(zone.from, zone.to).map(([from, to]) => ({ ...zone, from, to }))).sort(byFrom);

const strip = segment('strip');
const harmon = segment('harmon');
const koval = segment('koval');

const KEPT_CORNERS: ICornerRow[] = real.CORNERS.flatMap((row) => {
  const [markerS, apexS] = [LAP.toLap(row.markerS), LAP.toLap(row.apexS)];
  if (Number.isNaN(markerS) || Number.isNaN(apexS)) return [];
  const brakeS = row.brakeS === null ? Number.NaN : LAP.toLap(row.brakeS);
  return [{ ...row, markerS, apexS, brakeS: Number.isNaN(brakeS) ? null : brakeS }];
});
const LINK_BRAKE_M = 40; // before a link's arc: about 75 m before its apex, from about 290 km/h

/** A link's arc as a corner, as fast as its own line allows: it stands for real turns the lap cuts. */
const linkTurn = (link: ReturnType<typeof segment>, row: Pick<ICornerRow, 'id' | 'label' | 'name' | 'turns'>): ICornerRow => ({
  ...row, markerS: link.arcFrom, apexS: (link.arcFrom + link.arcTo) / 2, apexKmh: null, brakeS: link.arcFrom - LINK_BRAKE_M, phase: 'brake',
});
const LINK_TURNS = [
  linkTurn(koval, { id: 't5', label: 'T5', name: 'Sphere approach', turns: [5, 6] }),
  linkTurn(harmon, { id: 't12', label: 'T12', name: 'Strip turn', turns: [12] }),
];

export const CORNERS: readonly ICornerRow[] = [...KEPT_CORNERS, ...LINK_TURNS].sort((a, b) => a.markerS - b.markerS);

export const SECTORS: readonly [number, number, number] = [0, koval.arcFrom, strip.from];

export const SECTIONS: readonly ITrackSection[] = [
  { id: 'pit-straight', from: segment('start').from, to: at(170) },
  { id: 'turns-1-to-4', from: at(170), to: segment('koval').from },
  { id: 'back-straight', from: koval.from, to: koval.arcFrom - LINK_BRAKE_M },
  { id: 'long-left', from: koval.arcFrom - LINK_BRAKE_M, to: at(1980) },
  { id: 'orb-section', from: at(1980), to: harmon.from },
  { id: 'north-avenue', from: harmon.from, to: strip.from },
  { id: 'boulevard', from: strip.from, to: at(5050) },
  { id: 'turns-14-to-16', from: at(5050), to: segment('final').from },
  { id: 'final-straight', from: segment('final').from, to: segment('start').from },
];

export const STRAIGHT_NAMES: Readonly<Record<string, string>> = {
  'pit-straight': 'the start straight',
  'back-straight': 'Koval Lane',
  'north-avenue': 'Harmon Avenue',
  boulevard: 'the Strip',
  'final-straight': 'the final straight',
};

const WIDTHS: real.IWidthZone[] = [
  ...kept(real.WIDTHS),
  ...LAP.segments.filter((seg) => seg.kind === 'link').map((seg) => ({ from: seg.from, to: seg.to, width: seg.width })),
].sort(byFrom);
const width = real.makeRoadWidth(WIDTHS);
export const roadWidth = (s: number): number => width(s, LAP.length);

export const KERBS: readonly ISideZone[] = kept(real.KERBS);
export const RUN_OFFS = kept(real.RUN_OFFS);
export const ELEVATION = real.ELEVATION.filter(([s]) => !Number.isNaN(LAP.toLap(s)))
  .map(([s, h]) => [LAP.toLap(s), h] as const)
  .sort((a, b) => a[0] - b[0]);
export const LIGHT_PANELS = real.LIGHT_PANELS.filter(({ s }) => !Number.isNaN(LAP.toLap(s))).map((panel) => ({ ...panel, s: LAP.toLap(panel.s) }));
const STAND_MIN_M = 30;
/** Where a grandstand stands when the lap cuts its real stretch: by the link that replaces it. */
const ZONE_STAND_INS: Readonly<Record<string, ISideZone>> = {
  koval: { from: koval.from + 10, to: koval.arcFrom - LINK_BRAKE_M, side: 'left' },
  sphere: { from: koval.arcFrom - 30, to: koval.arcTo + 30, side: 'left' }, // outside Turn 5, facing the Sphere
};
export const GRANDSTANDS = real.GRANDSTANDS.flatMap((zone) => {
  const standIn = ZONE_STAND_INS[zone.id];
  return standIn ? [{ ...zone, ...standIn }] : kept([zone]);
})
  .filter((zone) => (zone.to - zone.from + LAP.length) % LAP.length > STAND_MIN_M)
  .sort(byFrom);

// visual only: the pit lane joins on the start piece, so its entry is shorter than the real one
const [pitWall] = kept([real.PIT_LANE.wall]);
const [garages] = kept([real.PIT_LANE.garages]);
export const PIT_LANE = {
  width: real.PIT_LANE.width,
  path: real.PIT_LANE.path.filter(([s]) => !Number.isNaN(LAP.toLap(s))).map(([s, d]) => [LAP.toLap(s), d] as const),
  wall: { from: pitWall.from, to: pitWall.to },
  garages: { ...real.PIT_LANE.garages, from: garages.from, to: garages.to },
};

/** Where a landmark stands when its real stretch is cut or its real offset lands by another part of the lap; real order kept. */
interface IStandIn {
  readonly s: number;
  readonly offset?: number; // metres from the centreline, when the real one would land on another part of the lap
}

const STAND_INS: Readonly<Record<string, IStandIn>> = {
  sphere: { s: at(2121), offset: 95 }, // midway between the hairpin and the Strip, clear of both
  'fashion-show': { s: strip.from - 110 },
  'treasure-island': { s: strip.from - 60 },
  venetian: { s: strip.from - 95, offset: 70 }, // inside the turn onto the Strip, west of the Sphere as real
  'caesars-palace': { s: strip.from + 20 },
  linq: { s: strip.from + 20 },
  'high-roller': { s: strip.from + 85, offset: 110 }, // between the Strip and Koval Lane
  flamingo: { s: strip.from + 140, offset: 60 },
  horseshoe: { s: at(4850), offset: 100 }, // its real 321 m would stand on Koval Lane
};

export const LANDMARKS: readonly ITrackLandmark[] = real.LANDMARKS.map((mark) => {
  const standIn = STAND_INS[mark.id];
  const s = standIn ? standIn.s : at(mark.s);
  const distance = standIn?.offset ?? mark.offset;
  const [x, z] = LAP.place(s, mark.side === 'left' ? distance : -distance);
  return { id: mark.id, name: mark.name, s, side: mark.side, x, z, distance };
}).sort((a, b) => a.s - b.s);

export const VEGAS: ILapDesign = {
  length: LAP.length,
  points: LAP.points,
  lineAt: LAP.lineAt,
  roadWidth,
  wallGap: real.WALL_GAP,
  corners: CORNERS,
  elevation: ELEVATION,
  kerbs: KERBS,
  runOffs: RUN_OFFS,
  sectors: SECTORS,
  sections: SECTIONS,
  straightNames: STRAIGHT_NAMES,
  grid: real.GRID,
  landmarks: LANDMARKS,
};
