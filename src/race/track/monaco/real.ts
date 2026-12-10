// The real Circuit de Monaco as traced in centreline.ts (3327 m, clockwise). Every s is real metres from the control
// line in the race direction and every side is the driver's; data.ts cuts the short lap the game drives from it.
import type { TSide } from '../../contracts';
import type { ICornerRow, ISideZone } from '../design';
import type { IWidthZone } from '../real';

export const CORNERS: readonly ICornerRow[] = [
  { id: 'sainte-devote', label: 'T1', name: 'Sainte Dévote', turns: [1], markerS: 194, apexS: 207, apexKmh: 112, brakeS: 98, phase: 'brake' },
  { id: 'beau-rivage', label: 'T2', name: 'Beau Rivage', turns: [2], markerS: 585, apexS: 564, apexKmh: 268, brakeS: null, phase: 'flat' },
  { id: 'massenet', label: 'T3', name: 'Massenet', turns: [3], markerS: 753, apexS: 810, apexKmh: 157, brakeS: 652, phase: 'brake' },
  { id: 'casino', label: 'T4', name: 'Casino Square', turns: [4], markerS: 883, apexS: 910, apexKmh: 139, brakeS: 851, phase: 'brake' },
  { id: 'mirabeau', label: 'T5', name: 'Mirabeau', turns: [5], markerS: 1111, apexS: 1133, apexKmh: 75, brakeS: 1021, phase: 'brake' },
  { id: 'hairpin', label: 'T6', name: 'Grand Hotel Hairpin', turns: [6], markerS: 1242, apexS: 1266, apexKmh: 44, brakeS: 1189, phase: 'brake' },
  { id: 'lower-mirabeau', label: 'T7', name: 'Lower Mirabeau', turns: [7], markerS: 1331, apexS: 1343, apexKmh: 81, brakeS: 1319, phase: 'brake' },
  { id: 'portier', label: 'T8', name: 'Portier', turns: [8], markerS: 1412, apexS: 1422, apexKmh: 82, brakeS: 1383, phase: 'brake' },
  { id: 'tunnel', label: 'T9', name: 'The tunnel', turns: [9], markerS: 1744, apexS: 1744, apexKmh: 270, brakeS: null, phase: 'flat' },
  { id: 'chicane', label: 'T10', name: 'Nouvelle Chicane', turns: [10, 11], markerS: 2070, apexS: 2113, apexKmh: 69, brakeS: 1977, phase: 'brake' },
  { id: 'tabac', label: 'T12', name: 'Tabac', turns: [12], markerS: 2358, apexS: 2362, apexKmh: 169, brakeS: 2293, phase: 'brake' },
  { id: 'pool-entry', label: 'T13', name: 'Swimming Pool', turns: [13, 14], markerS: 2511, apexS: 2514, apexKmh: 233, brakeS: null, phase: 'lift' },
  { id: 'pool-exit', label: 'T15', name: 'Swimming Pool exit', turns: [15, 16], markerS: 2682, apexS: 2718, apexKmh: 122, brakeS: 2607, phase: 'brake' },
  { id: 't17', label: 'T17', name: 'La Rascasse approach', turns: [17], markerS: 2780, apexS: 2773, apexKmh: 174, brakeS: null, phase: 'lift' },
  { id: 'rascasse', label: 'T18', name: 'La Rascasse', turns: [18], markerS: 2899, apexS: 2910, apexKmh: 60, brakeS: 2822, phase: 'brake' },
  { id: 'antony-noghes', label: 'T19', name: 'Antony Noghès', turns: [19], markerS: 2990, apexS: 2990, apexKmh: 83, brakeS: 2951, phase: 'brake' },
];

/** The lap's sections with the road's width there, edge line to edge line. */
export const SECTIONS: readonly (IWidthZone & { readonly id: string })[] = [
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

export const WALL_GAP = 0.6; // the barrier face stands this far outside the edge line
export const KERB_WIDTH = 0.9;
export const WATER_Y = -2;

/** [s, metres above the lowest point of the lap]; the water plane is at WATER_Y. */
export const ELEVATION: readonly (readonly [number, number])[] = [
  [0, 3], [100, 3], [150, 5], [200, 6], [250, 9], [300, 13], [350, 17], [400, 22], [450, 26], [500, 31], [550, 34],
  [600, 38], [650, 38], [700, 39], [800, 41], [900, 42], [950, 39], [1000, 35], [1050, 31], [1100, 28], [1150, 24],
  [1200, 20], [1250, 18], [1300, 14], [1350, 11], [1400, 8], [1450, 7], [1950, 6], [2000, 5], [2050, 2], [2100, 1],
  [2350, 1], [2400, 1], [2500, 0], [2600, 0], [2750, 0], [2850, 0], [2900, 1], [2950, 3], [3000, 4], [3050, 3], [3300, 3],
];

export type TKerbKind = 'flat' | 'blocks' | 'sausage';

/** Kerbs inside the edge line: flat paint, the hairpin's bevelled blocks, or the raised yellow sausage at the pool exit. */
export interface IKerbZone extends ISideZone {
  readonly kind: TKerbKind;
}

export const KERBS: readonly IKerbZone[] = [
  { from: 175, to: 215, side: 'right', kind: 'flat' }, // Sainte Dévote
  { from: 228, to: 258, side: 'left', kind: 'flat' },
  { from: 790, to: 835, side: 'left', kind: 'flat' }, // Massenet
  { from: 866, to: 906, side: 'right', kind: 'flat' }, // Casino Square
  { from: 912, to: 942, side: 'left', kind: 'flat' },
  { from: 1098, to: 1136, side: 'right', kind: 'flat' }, // Mirabeau
  { from: 1140, to: 1170, side: 'left', kind: 'flat' },
  { from: 1226, to: 1270, side: 'left', kind: 'blocks' }, // the hairpin, the whole turn past its apex
  { from: 1314, to: 1348, side: 'right', kind: 'flat' }, // Lower Mirabeau
  { from: 1352, to: 1382, side: 'left', kind: 'flat' },
  { from: 1400, to: 1436, side: 'right', kind: 'flat' }, // Portier
  { from: 1442, to: 1472, side: 'left', kind: 'flat' },
  { from: 2066, to: 2090, side: 'left', kind: 'flat' }, // Nouvelle Chicane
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
  { from: 2888, to: 2925, side: 'right', kind: 'flat' }, // La Rascasse
  { from: 2975, to: 3005, side: 'right', kind: 'flat' }, // Antony Noghès
  { from: 3008, to: 3038, side: 'left', kind: 'flat' },
];

export type TBarrierKind = 'tecpro' | 'tyres' | 'escape';

/** Where the barrier is not plain Armco under a debris fence; escape roads are closed at the wall line by water barriers. */
export interface IBarrierZone extends ISideZone {
  readonly kind: TBarrierKind;
}

export const BARRIER_ZONES: readonly IBarrierZone[] = [
  { from: 168, to: 206, side: 'left', kind: 'escape' }, // straight on at Sainte Dévote
  { from: 206, to: 262, side: 'left', kind: 'tecpro' },
  { from: 1108, to: 1140, side: 'left', kind: 'tyres' }, // Mirabeau
  { from: 1232, to: 1266, side: 'right', kind: 'tyres' }, // the hairpin
  { from: 2064, to: 2098, side: 'right', kind: 'escape' }, // straight on at the chicane
  { from: 2098, to: 2122, side: 'right', kind: 'tyres' },
  { from: 2545, to: 2600, side: 'left', kind: 'tecpro' }, // Swimming Pool
  { from: 2712, to: 2750, side: 'right', kind: 'tecpro' },
];

// visual only, on the driver's right; past the garages the lane runs on their far side, since their doors face away
export const PIT_LANE = {
  width: 6,
  path: [[2953, -5], [2985, -14], [3040, -36], [3300, -36], [3322, -12], [140, -12], [175, -16], [210, -17], [245, -6]],
  wall: { from: 3322, to: 140 }, // concrete with a fence in place of the Armco
  garages: { from: 3050, to: 3300, near: 28, far: 32 },
} as const;

// one chequered line at s 0; the grid lies behind it, pole on the left
export const GRID = { slots: 20, spacing: 8, columnD: 3, poleS: -6 } as const;
export const START_GANTRY_S = 16; // far enough ahead of the grid to sit in the chase camera's view
export const FOOTBRIDGE_S = 2935; // between La Rascasse and the rise to Antony Noghès

/** The covered road under the Fairmont; light probes ease over 20 m at each portal. */
export const TUNNEL = { from: 1500, to: 1960 } as const;

// marshal light panels 1 to 19 in number order
export const LIGHT_PANELS: readonly { readonly s: number; readonly side: TSide }[] = [
  { s: 3295, side: 'left' }, { s: 120, side: 'left' }, { s: 407, side: 'left' }, { s: 566, side: 'left' },
  { s: 746, side: 'left' }, { s: 895, side: 'right' }, { s: 1077, side: 'left' }, { s: 1220, side: 'left' },
  { s: 1331, side: 'right' }, { s: 1383, side: 'left' }, { s: 1490, side: 'right' }, { s: 1720, side: 'left' },
  { s: 1978, side: 'right' }, { s: 2201, side: 'right' }, { s: 2476, side: 'right' }, { s: 2666, side: 'right' },
  { s: 2837, side: 'left' }, { s: 2969, side: 'right' }, { s: 3154, side: 'right' },
];

/** A grandstand beside the road, real s: red seats on the start straight, blue on the harbour. */
export interface IStandZone extends ISideZone {
  readonly id: string;
  readonly rows: number;
  readonly seats: 'red' | 'blue';
  readonly roofed: boolean;
  readonly water: boolean; // stands on piles over the harbour
}

export const GRANDSTANDS: readonly IStandZone[] = [
  { id: 'start', from: 3080, to: 3300, side: 'left', rows: 15, seats: 'red', roofed: true, water: false },
  { id: 'sainte-devote', from: 108, to: 160, side: 'left', rows: 12, seats: 'blue', roofed: false, water: false },
  { id: 'tabac', from: 2200, to: 2330, side: 'left', rows: 14, seats: 'red', roofed: false, water: true },
  { id: 'pool', from: 2560, to: 2680, side: 'left', rows: 14, seats: 'blue', roofed: false, water: true },
];

/** Ground positions in metres (x east, z south) of the landmarks beyond the road. */
export const PALACE = { x: -77.6, z: 425.3, height: 62 } as const;
export const CASINO_S = 905; // Casino Square, the casino on the right
