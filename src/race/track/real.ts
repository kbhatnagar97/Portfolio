// The real Las Vegas lap's design data in real s. Node runs this file directly (scripts/race/centreline.mjs), so it holds
// data and pure functions only; the game's short lap is cut from it in data.ts.
import type { TSide } from '../contracts';
import type { ICornerRow, IRunOff, ISideZone } from './design';

// the 2026 pole lap with speeds to 5 km/h and apexes and braking points to 10 m: the rounding the timing data's licence asks for
export const CORNERS: readonly ICornerRow[] = [
  { id: 't1', label: 'T1', name: 'Plaza hairpin', turns: [1], markerS: 276, apexS: 310, apexKmh: 110, brakeS: 160, phase: 'brake' },
  { id: 't2', label: 'T2', name: 'Plaza kink', turns: [2], markerS: 372, apexS: 380, apexKmh: 160, brakeS: null, phase: 'lift' },
  { id: 't3', label: 'T3', name: 'Plaza exit', turns: [3], markerS: 563, apexS: 500, apexKmh: 215, brakeS: null, phase: 'lift' },
  { id: 't4', label: 'T4', name: 'East avenue entry', turns: [4], markerS: 691, apexS: 680, apexKmh: 255, brakeS: null, phase: 'flat' },
  { id: 't5', label: 'T5', name: 'Sphere approach', turns: [5], markerS: 1548, apexS: 1590, apexKmh: 105, brakeS: 1390, phase: 'brake' },
  { id: 't6', label: 'T6', name: 'Sphere sweep', turns: [6], markerS: 1831, apexS: 1840, apexKmh: 255, brakeS: null, phase: 'flat' },
  { id: 't7', label: 'T7', name: 'Sphere hairpin', turns: [7], markerS: 2052, apexS: 2060, apexKmh: 105, brakeS: 1940, phase: 'brake' },
  { id: 't8', label: 'T8', name: 'Sphere flick', turns: [8], markerS: 2116, apexS: 2110, apexKmh: 90, brakeS: 2090, phase: 'brake' },
  { id: 't9', label: 'T9', name: 'North avenue entry', turns: [9], markerS: 2250, apexS: 2250, apexKmh: 90, brakeS: 2190, phase: 'brake' },
  { id: 't10', label: 'T10', name: 'North avenue bend', turns: [10], markerS: 2741, apexS: 2710, apexKmh: 290, brakeS: null, phase: 'flat' },
  { id: 't11', label: 'T11', name: 'North avenue kink', turns: [11], markerS: 3008, apexS: 2980, apexKmh: 285, brakeS: null, phase: 'flat' },
  { id: 't12', label: 'T12', name: 'Strip turn', turns: [12], markerS: 3237, apexS: 3240, apexKmh: 95, brakeS: 3140, phase: 'brake' },
  { id: 't13', label: 'T13', name: 'Strip sweep', turns: [13], markerS: 3997, apexS: 3930, apexKmh: 345, brakeS: null, phase: 'flat' },
  { id: 't14', label: 'T14', name: 'Strip end', turns: [14], markerS: 5174, apexS: 5210, apexKmh: 95, brakeS: 5000, phase: 'brake' },
  { id: 't15', label: 'T15', name: 'South avenue flick', turns: [15], markerS: 5243, apexS: 5220, apexKmh: 100, brakeS: null, phase: 'lift' },
  { id: 't16', label: 'T16', name: 'South avenue entry', turns: [16], markerS: 5303, apexS: 5300, apexKmh: 175, brakeS: null, phase: 'flat' },
  { id: 't17', label: 'T17', name: 'Plaza return', turns: [17], markerS: 6058, apexS: 6130, apexKmh: 310, brakeS: null, phase: 'flat' },
];

// the official timing lines
export const SECTORS = [
  { from: 0, name: 'Sector 1' },
  { from: 1703, name: 'Sector 2' },
  { from: 3443, name: 'Sector 3' },
] as const;

export const SECTIONS: readonly { readonly id: string; readonly from: number; readonly to: number }[] = [
  { id: 'pit-straight', from: 6110, to: 170 },
  { id: 'turns-1-to-4', from: 170, to: 740 },
  { id: 'back-straight', from: 740, to: 1450 },
  { id: 'long-left', from: 1450, to: 1980 },
  { id: 'orb-section', from: 1980, to: 2330 },
  { id: 'north-avenue', from: 2330, to: 3150 },
  { id: 'boulevard', from: 3150, to: 5050 },
  { id: 'turns-14-to-16', from: 5050, to: 5360 },
  { id: 'final-straight', from: 5360, to: 6110 },
];

export interface IWidthZone {
  readonly from: number;
  readonly to: number;
  readonly width: number;
}

// edge line to edge line: the research's picks inside the official 12 to 15 m, which no timing data can measure
export const WIDTHS: readonly IWidthZone[] = [
  { from: 6150, to: 150, width: 15 }, { from: 150, to: 420, width: 14 }, { from: 420, to: 720, width: 13 },
  { from: 720, to: 1450, width: 14 }, { from: 1450, to: 1950, width: 13 }, { from: 1950, to: 2330, width: 12 },
  { from: 2330, to: 3150, width: 15 }, { from: 3150, to: 3330, width: 13 }, { from: 3330, to: 5000, width: 15 },
  { from: 5000, to: 5340, width: 12 }, { from: 5340, to: 6150, width: 14 },
];

const WIDTH_BLEND_M = 40;
export const KERB_WIDTH = 0.9;

const smoothstep = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

/** Road width edge to edge at s from zones that tile the lap in order, blended over 40 m centred on each change. */
export const makeRoadWidth = (widths: readonly IWidthZone[]) => (s: number, length: number): number => {
  const n = widths.length;
  for (let i = 0; i < n; i++) {
    const cur = widths[i];
    const span = (((cur.to - cur.from) % length) + length) % length;
    const into = (((s - cur.from) % length) + length) % length;
    if (into >= span) continue;
    const half = WIDTH_BLEND_M / 2;
    if (into < half) {
      const prev = widths[(i + n - 1) % n];
      return prev.width + (cur.width - prev.width) * smoothstep((into + half) / WIDTH_BLEND_M);
    }
    if (span - into < half) {
      const next = widths[(i + 1) % n];
      return cur.width + (next.width - cur.width) * smoothstep((into - (span - half)) / WIDTH_BLEND_M);
    }
    return cur.width;
  }
  return widths[0].width;
};

export const roadWidth = makeRoadWidth(WIDTHS);

// the concrete wall face stands this far outside the edge line, except in the run offs
export const WALL_GAP = 1.5;

// the drive in refuges of the 2026 emergency exit map, all straight on from a braking zone, and the T8 run off
export const RUN_OFFS: readonly IRunOff[] = [
  { from: 230, to: 330, side: 'right', depth: 9 },
  { from: 1500, to: 1600, side: 'left', depth: 9 },
  { from: 2095, to: 2140, side: 'left', depth: 4 },
  { from: 3190, to: 3265, side: 'right', depth: 9 },
  { from: 5110, to: 5200, side: 'right', depth: 9 },
];

// where the racing line runs onto the edge at an apex or out to it on exit, from scripts in the track builder's notes
export const KERBS: readonly ISideZone[] = [
  { from: 270, to: 303, side: 'left' }, { from: 413, to: 451, side: 'left' }, { from: 494, to: 567, side: 'right' },
  { from: 595, to: 686, side: 'right' }, { from: 1559, to: 1586, side: 'right' }, { from: 1617, to: 1662, side: 'left' },
  { from: 1822, to: 1853, side: 'left' }, { from: 2031, to: 2056, side: 'left' }, { from: 2072, to: 2144, side: 'right' },
  { from: 2217, to: 2249, side: 'left' }, { from: 2286, to: 2331, side: 'right' }, { from: 2710, to: 2786, side: 'right' },
  { from: 2971, to: 3012, side: 'left' }, { from: 3217, to: 3243, side: 'left' }, { from: 3262, to: 3324, side: 'right' },
  { from: 5174, to: 5199, side: 'left' }, { from: 5211, to: 5239, side: 'right' }, { from: 5270, to: 5311, side: 'left' },
  { from: 6094, to: 6135, side: 'left' },
];

// [s, metres]: whole metre heights of the real lap every 250 m, scaled by 0.1 so the lap stays nearly flat
export const ELEVATION: readonly (readonly [number, number])[] = [
  [0, 0.6], [250, 0.6], [500, 0.6], [750, 0.4], [1000, 0.4], [1250, 0.4], [1500, 0.4], [1750, 0.2], [2000, 0.1],
  [2250, 0], [2500, 0.2], [2750, 0.4], [3000, 0.4], [3250, 0.5], [3500, 0.8], [3750, 1.1], [4000, 1.3], [4250, 1.4],
  [4500, 1.4], [4750, 1.4], [5000, 1.5], [5250, 1.6], [5500, 1.5], [5750, 1.2], [6000, 0.9],
];

// visual only, on the driver's left: lane centre [s, d] from the entry after the safety car 1 line to the exit inside T1
export const PIT_LANE = {
  width: 7,
  path: [[5985, 8], [6060, 15], [6130, 17], [140, 17], [250, 15], [340, 9]],
  wall: { from: 6080, to: 200 },
  garages: { from: 0, to: 225, near: 21, far: 27 },
} as const;

// the start line is the control line, so the grid lies behind s 0; pole on the left, the inside of T1, as contract and research agree
export const GRID = { slots: 12, spacing: 8, columnD: 3.5, poleS: -6 } as const;
export const START_GANTRY_S = 10;

// marshal light panels 1 to 21; the timing data has no sides, so each takes the side the 2026 circuit map draws it on
export const LIGHT_PANELS: readonly { readonly s: number; readonly side: TSide }[] = [
  { s: 10, side: 'right' }, { s: 231, side: 'right' }, { s: 462, side: 'right' }, { s: 764, side: 'left' },
  { s: 1147, side: 'left' }, { s: 1389, side: 'left' }, { s: 1754, side: 'right' }, { s: 1901, side: 'right' },
  { s: 2007, side: 'right' }, { s: 2189, side: 'right' }, { s: 2512, side: 'left' }, { s: 2713, side: 'left' },
  { s: 2925, side: 'left' }, { s: 3163, side: 'right' }, { s: 3533, side: 'right' }, { s: 3923, side: 'right' },
  { s: 4404, side: 'right' }, { s: 5081, side: 'right' }, { s: 5371, side: 'right' }, { s: 5668, side: 'right' },
  { s: 5960, side: 'right' },
];

// the 2026 straight mode zones, normal grip activation to braking; all three arm overtake mode for play, the real lap only the last
export const STRAIGHTS: readonly { readonly id: string; readonly name: string; readonly from: number; readonly to: number; readonly overtake: boolean }[] = [
  { id: 'back-straight', name: 'the back straight', from: 731, to: 1390, overtake: true },
  { id: 'boulevard', name: 'the boulevard', from: 3347, to: 5000, overtake: true },
  { id: 'final-straight', name: 'the final straight', from: 5348, to: 5900, overtake: true },
];

/** A real landmark: real s of the lap point nearest to it, the driver's side, metres from the centreline. */
export interface IRealLandmark {
  readonly id: string;
  readonly name: string;
  readonly s: number;
  readonly side: TSide;
  readonly offset: number;
}

// replica spec e.4, trace metres
export const LANDMARKS: readonly IRealLandmark[] = [
  { id: 'pit-building', name: 'Grand Prix Plaza', s: 120, side: 'left', offset: 22 },
  { id: 'high-roller', name: 'High Roller', s: 1410, side: 'left', offset: 367 },
  { id: 'sphere', name: 'Sphere', s: 2121, side: 'left', offset: 110 },
  { id: 'fashion-show', name: 'Fashion Show', s: 3239, side: 'right', offset: 294 },
  { id: 'treasure-island', name: 'Treasure Island', s: 3417, side: 'right', offset: 163 },
  { id: 'venetian', name: 'The Venetian', s: 3604, side: 'left', offset: 258 },
  { id: 'caesars-palace', name: 'Caesars Palace', s: 4166, side: 'right', offset: 183 },
  { id: 'linq', name: 'The LINQ', s: 4188, side: 'left', offset: 18 },
  { id: 'flamingo', name: 'Flamingo', s: 4344, side: 'left', offset: 218 },
  { id: 'horseshoe', name: 'Horseshoe', s: 4578, side: 'left', offset: 321 },
  { id: 'bellagio', name: 'Bellagio', s: 4693, side: 'right', offset: 301 },
  { id: 'bellagio-fountains', name: 'Fountains of Bellagio', s: 4701, side: 'right', offset: 73 },
  { id: 'eiffel-tower', name: 'Eiffel Tower', s: 4741, side: 'left', offset: 78 },
  { id: 'planet-hollywood', name: 'Planet Hollywood', s: 5021, side: 'left', offset: 158 },
  { id: 'cosmopolitan', name: 'The Cosmopolitan', s: 5021, side: 'right', offset: 194 },
];

/** A grandstand zone beside the road, real s. */
export interface IStandZone extends ISideZone {
  readonly id: string;
  readonly name: string;
}

// replica spec e.5
export const GRANDSTANDS: readonly IStandZone[] = [
  { id: 'main', name: 'Main Grandstand', from: 6150, to: 230, side: 'right' },
  { id: 'koval', name: 'Koval Zone', from: 720, to: 1060, side: 'left' },
  { id: 'flamingo', name: 'Flamingo Zone', from: 1290, to: 1390, side: 'left' },
  { id: 'sphere', name: 'T-Mobile Zone at Sphere', from: 1700, to: 1850, side: 'right' },
  { id: 'performance', name: 'Performance Zone', from: 5920, to: 6000, side: 'left' },
];
