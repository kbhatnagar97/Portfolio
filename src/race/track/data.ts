// The circuit as designed in gdd 14.1 to 14.4 (sources in research/monaco.md). Every s is metres from the control line
// in the race direction; every side is relative to the driver. Pure data plus the width rule, so the centreline script
// (scripts/race/centreline.mjs) and the runtime share one definition. No runtime imports: Node runs this file directly.
import type { TSectionId, TSectorIndex, TSide } from '../contracts';

export interface ICornerRow {
  readonly id: string;
  readonly label: string;
  readonly name: string;
  readonly turns: readonly number[];
  readonly markerS: number;
  readonly apexS: number | null;
  readonly apexKmh: number | null;
  readonly gear: string;
  readonly brakeS: number | null; // null when flat or lift only
  readonly graded: boolean;
  readonly sector: TSectorIndex;
}

// gdd 14.2, row for row
export const CORNERS: readonly ICornerRow[] = [
  { id: 'sainte-devote', label: 'T1 Sainte Dévote', name: 'Sainte Dévote', turns: [1], markerS: 194, apexS: 207, apexKmh: 112, gear: '2', brakeS: 98, graded: true, sector: 0 },
  { id: 'beau-rivage', label: 'T2 Beau Rivage', name: 'Beau Rivage', turns: [2], markerS: 585, apexS: 564, apexKmh: 268, gear: '6', brakeS: null, graded: false, sector: 0 },
  { id: 'massenet', label: 'T3 Massenet', name: 'Massenet', turns: [3], markerS: 753, apexS: 810, apexKmh: 157, gear: '3', brakeS: 652, graded: true, sector: 0 },
  { id: 'casino', label: 'T4 Casino Square', name: 'Casino Square', turns: [4], markerS: 883, apexS: 910, apexKmh: 139, gear: '3', brakeS: 851, graded: true, sector: 0 },
  { id: 'mirabeau', label: 'T5 Mirabeau', name: 'Mirabeau', turns: [5], markerS: 1111, apexS: 1133, apexKmh: 75, gear: '1', brakeS: 1021, graded: true, sector: 1 },
  { id: 'hairpin', label: 'T6 Hairpin', name: 'Hairpin', turns: [6], markerS: 1242, apexS: 1266, apexKmh: 44, gear: '1', brakeS: 1189, graded: true, sector: 1 },
  { id: 'lower-mirabeau', label: 'T7 Lower Mirabeau', name: 'Lower Mirabeau', turns: [7], markerS: 1331, apexS: 1343, apexKmh: 81, gear: '1', brakeS: 1319, graded: true, sector: 1 },
  { id: 'portier', label: 'T8 Portier', name: 'Portier', turns: [8], markerS: 1412, apexS: 1422, apexKmh: 82, gear: '1', brakeS: 1383, graded: true, sector: 1 },
  { id: 'tunnel', label: 'T9 Tunnel', name: 'Tunnel', turns: [9], markerS: 1744, apexS: null, apexKmh: null, gear: '4 to 7', brakeS: null, graded: false, sector: 1 },
  { id: 'chicane', label: 'T10 Nouvelle Chicane', name: 'Nouvelle Chicane', turns: [10, 11], markerS: 2070, apexS: 2113, apexKmh: 69, gear: '1', brakeS: 1977, graded: true, sector: 1 },
  { id: 'tabac', label: 'T12 Tabac', name: 'Tabac', turns: [12], markerS: 2358, apexS: 2362, apexKmh: 169, gear: '4', brakeS: 2293, graded: true, sector: 1 },
  { id: 'pool-entry', label: 'T13 Swimming Pool', name: 'Swimming Pool', turns: [13, 14], markerS: 2511, apexS: 2514, apexKmh: 233, gear: '6', brakeS: null, graded: true, sector: 2 },
  { id: 'pool-exit', label: 'T15 Swimming Pool', name: 'Swimming Pool', turns: [15, 16], markerS: 2682, apexS: 2718, apexKmh: 122, gear: '2', brakeS: 2607, graded: true, sector: 2 },
  { id: 't17', label: 'T17', name: 'T17', turns: [17], markerS: 2780, apexS: 2773, apexKmh: 174, gear: '3', brakeS: null, graded: false, sector: 2 },
  { id: 'rascasse', label: 'T18 Rascasse', name: 'Rascasse', turns: [18], markerS: 2899, apexS: 2910, apexKmh: 60, gear: '1', brakeS: 2822, graded: true, sector: 2 },
  { id: 'antony-noghes', label: 'T19 Antony Noghès', name: 'Antony Noghès', turns: [19], markerS: 2990, apexS: 2990, apexKmh: 83, gear: '1', brakeS: 2951, graded: true, sector: 2 },
];

// gdd 5.5 and 6.3: the tunnel has no apex, so it gets a grip target speed and its own kiss window
export const TUNNEL_GRIP_KMH = 270;
export const TUNNEL_KISS = { from: 1600, to: 1950 } as const;

// gdd 8.3
export const SECTORS = [
  { from: 0, name: 'Career' },
  { from: 1048, name: 'Projects' },
  { from: 2463, name: 'Proof' },
] as const;

// gdd 14.3; width is edge line to edge line, picked inside the research ranges (monaco.md 4.1)
export const SECTIONS: readonly { readonly id: TSectionId; readonly from: number; readonly to: number; readonly width: number }[] = [
  { id: 'start-straight', from: 3020, to: 95, width: 14 },
  { id: 'sainte-devote', from: 95, to: 260, width: 13 },
  { id: 'beau-rivage-climb', from: 260, to: 650, width: 11.5 },
  { id: 'massenet-casino', from: 650, to: 960, width: 10.5 },
  { id: 'descent-to-mirabeau', from: 960, to: 1160, width: 10 },
  { id: 'hairpin-lower-mirabeau', from: 1160, to: 1370, width: 9 },
  { id: 'portier', from: 1370, to: 1500, width: 10 },
  { id: 'tunnel', from: 1500, to: 1960, width: 9.5 },
  { id: 'tunnel-exit-chicane', from: 1960, to: 2160, width: 11 },
  { id: 'harbour-tabac', from: 2160, to: 2420, width: 11.5 },
  { id: 'swimming-pool', from: 2420, to: 2760, width: 10.5 },
  { id: 'rascasse-noghes', from: 2760, to: 3020, width: 10 },
];

const WIDTH_BLEND_M = 40;
export const BARRIER_GAP = 0.6; // barrier face outside the edge line (gdd 14.1)
export const KERB_WIDTH = 0.9;

const smoothstep = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

/** Road width edge to edge at s, blended over 40 m centred on each section boundary. */
export const roadWidth = (s: number, length: number): number => {
  const n = SECTIONS.length;
  for (let i = 0; i < n; i++) {
    const cur = SECTIONS[i];
    const span = (((cur.to - cur.from) % length) + length) % length;
    const into = (((s - cur.from) % length) + length) % length;
    if (into >= span) continue;
    const half = WIDTH_BLEND_M / 2;
    if (into < half) {
      const prev = SECTIONS[(i + n - 1) % n];
      return prev.width + (cur.width - prev.width) * smoothstep((into + half) / WIDTH_BLEND_M);
    }
    if (span - into < half) {
      const next = SECTIONS[(i + 1) % n];
      return cur.width + (next.width - cur.width) * smoothstep((into - (span - half)) / WIDTH_BLEND_M);
    }
    return cur.width;
  }
  return SECTIONS[0].width;
};

// gdd 14.1: [s, metres above the lowest point]; the water plane sits at y -2
export const ELEVATION: readonly (readonly [number, number])[] = [
  [0, 3], [100, 3], [150, 5], [200, 6], [250, 9], [300, 13], [350, 17], [400, 22], [450, 26], [500, 31], [550, 34],
  [600, 38], [650, 38], [700, 39], [800, 41], [900, 42], [950, 39], [1000, 35], [1050, 31], [1100, 28], [1150, 24],
  [1200, 20], [1250, 18], [1300, 14], [1350, 11], [1400, 8], [1450, 7], [1950, 6], [2000, 5], [2050, 2], [2100, 1],
  [2350, 1], [2400, 1], [2500, 0], [2600, 0], [2750, 0], [2850, 0], [2900, 1], [2950, 3], [3000, 4], [3050, 3], [3300, 3],
];
export const WATER_Y = -2;

// gdd 14.1: the hairpin keeps its radius, so curvature smoothing skips it
export const UNSMOOTHED = { from: 1225, to: 1290 } as const;

export type TKerbKind = 'flat' | 'blocks' | 'sausage';

/** Kerbs lie inside the edge line, 0.9 m wide: inside at apexes, outside on exits (gdd 14.2, monaco.md 4.2). */
export interface IKerbZone {
  readonly from: number;
  readonly to: number;
  readonly side: TSide;
  readonly kind: TKerbKind; // blocks: the hairpin's bevelled blocks with apron; sausage: the raised yellow kerb at the pool exit
}

// placed on the centreline's turns (sides and peaks measured on the committed spline), 20 to 60 m inside, 30 m on exits
export const KERBS: readonly IKerbZone[] = [
  { from: 175, to: 215, side: 'right', kind: 'flat' }, // Sainte Dévote
  { from: 228, to: 258, side: 'left', kind: 'flat' },
  { from: 790, to: 835, side: 'left', kind: 'flat' }, // Massenet
  { from: 866, to: 906, side: 'right', kind: 'flat' }, // Casino Square
  { from: 912, to: 942, side: 'left', kind: 'flat' },
  { from: 1098, to: 1136, side: 'right', kind: 'flat' }, // Mirabeau
  { from: 1140, to: 1170, side: 'left', kind: 'flat' },
  { from: 1226, to: 1270, side: 'left', kind: 'blocks' }, // Hairpin: the whole turn, past its apex at 1266
  { from: 1314, to: 1348, side: 'right', kind: 'flat' }, // Lower Mirabeau
  { from: 1352, to: 1382, side: 'left', kind: 'flat' },
  { from: 1400, to: 1436, side: 'right', kind: 'flat' }, // Portier
  { from: 1442, to: 1472, side: 'left', kind: 'flat' },
  { from: 2066, to: 2090, side: 'left', kind: 'flat' }, // Nouvelle Chicane, left then right
  { from: 2092, to: 2116, side: 'right', kind: 'flat' },
  { from: 2120, to: 2150, side: 'left', kind: 'flat' },
  { from: 2346, to: 2376, side: 'left', kind: 'flat' }, // Tabac
  { from: 2382, to: 2412, side: 'right', kind: 'flat' },
  { from: 2505, to: 2530, side: 'left', kind: 'flat' }, // Swimming Pool, fast left then right
  { from: 2545, to: 2570, side: 'right', kind: 'flat' },
  { from: 2572, to: 2602, side: 'left', kind: 'flat' },
  { from: 2672, to: 2694, side: 'right', kind: 'flat' }, // Swimming Pool, slow right then left
  { from: 2698, to: 2722, side: 'left', kind: 'sausage' },
  { from: 2724, to: 2754, side: 'right', kind: 'flat' },
  { from: 2828, to: 2852, side: 'left', kind: 'flat' }, // T17
  { from: 2888, to: 2925, side: 'right', kind: 'flat' }, // Rascasse
  { from: 2975, to: 3005, side: 'right', kind: 'flat' }, // Antony Noghès
  { from: 3008, to: 3038, side: 'left', kind: 'flat' },
];

export type TBarrierKind = 'tecpro' | 'tyres' | 'escape';

/**
 * Where the barrier line is not plain Armco under a debris fence (monaco.md 4.3). escape: the run off road is drawn
 * open beyond the wall line but closed at it by red and white water filled barriers, so there is no invisible wall.
 */
export const BARRIER_ZONES: readonly { readonly from: number; readonly to: number; readonly side: TSide; readonly kind: TBarrierKind }[] = [
  { from: 168, to: 206, side: 'left', kind: 'escape' }, // straight on at Sainte Dévote
  { from: 206, to: 262, side: 'left', kind: 'tecpro' },
  { from: 1108, to: 1140, side: 'left', kind: 'tyres' }, // Mirabeau
  { from: 1232, to: 1266, side: 'right', kind: 'tyres' }, // Hairpin
  { from: 2064, to: 2098, side: 'right', kind: 'escape' }, // straight on at the chicane
  { from: 2098, to: 2122, side: 'right', kind: 'tyres' },
  { from: 2545, to: 2600, side: 'left', kind: 'tecpro' }, // Swimming Pool
  { from: 2712, to: 2750, side: 'right', kind: 'tecpro' },
];

// gdd 14.2 and monaco.md 4.6, visual only, on the driver's right. The lane centre as [s, d] points from entry to
// rejoin, d negative to the right; past the garages it runs on their far side, since their doors face away from the track.
export const PIT_LANE = {
  width: 6,
  path: [[2953, -5], [2985, -14], [3040, -36], [3300, -36], [3322, -12], [140, -12], [175, -16], [210, -17], [245, -6]],
  wall: { from: 3322, to: 140 }, // 1.2 m concrete plus fence in place of the Armco
  garages: { from: 3050, to: 3300, near: 28, far: 32 },
} as const;

// monaco.md 4.5: one chequered line at s 0; slots staggered 8 m apart with pole on the left, where the car starts
export const GRID = { slots: 20, spacing: 8, columnD: 3 } as const;
export const START_GANTRY_S = 16; // far enough ahead of the grid to sit in the chase camera's view
export const FOOTBRIDGE_S = 2935; // between Rascasse and the rise to Antony Noghès

/** World positions in three.js metres (x east, z south, y up) of the far landmarks (gdd 14.3, 14.4). */
export const LANDMARKS = {
  palace: { x: -77.6, z: 425.3, height: 62 },
  monteAgel: { x: 415.0, z: -4448.2, height: 1148 },
  teteDeChien: { x: -1532.0, z: 490.2, height: 550 },
} as const;

// gdd 14.2, panels 1 to 19 in number order
export const LIGHT_PANELS: readonly { readonly s: number; readonly side: TSide }[] = [
  { s: 3295, side: 'left' }, { s: 120, side: 'left' }, { s: 407, side: 'left' }, { s: 566, side: 'left' },
  { s: 746, side: 'left' }, { s: 895, side: 'right' }, { s: 1077, side: 'left' }, { s: 1220, side: 'left' },
  { s: 1331, side: 'right' }, { s: 1383, side: 'left' }, { s: 1490, side: 'right' }, { s: 1720, side: 'left' },
  { s: 1978, side: 'right' }, { s: 2201, side: 'right' }, { s: 2476, side: 'right' }, { s: 2666, side: 'right' },
  { s: 2837, side: 'left' }, { s: 2969, side: 'right' }, { s: 3154, side: 'right' },
];

// the covered section; light probes ease over 20 m at each portal (gdd 14.4)
export const TUNNEL = { from: 1500, to: 1960 } as const;
