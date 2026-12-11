// The land and sea of Monaco around the circuit: where the water is, how far any point lies from the track's
// barriers, and how high the ground is. Built once in load jobs; queries afterwards read precomputed grids.
import type { IBuildJob, ITrack } from '../../contracts';
import { SHORE, WATER_Y, withTunnel } from '../../track/monaco/data';
import { slicedJobs } from '../jobs';
import { fbm2 } from './noise';

export { WATER_Y };
export const QUAY_Y = -0.3; // harbour quays sit a little under the road, about 1.7 m above the water
const QUAY_OFFSET = 4.5; // quay edge beyond the water side barrier face
const SEAFRONT_OFFSET = 22; // the shore runs this far seaward of the tunnel's barrier face
const CELL = 5;
const REGION_CELL = 25;
const MIN_X = -560;
const MAX_X = 1040;
const MIN_Z = -1040;
const MAX_Z = 760;
/** The detailed grid: the city, its ground and its streets; beyond it only the far landscape. */
export const CITY_BOUNDS = { minX: MIN_X, maxX: MAX_X, minZ: MIN_Z, maxZ: MAX_Z } as const;
const SLOPE = 0.16; // how fast the hillside climbs away from the water, beyond what the track's heights say
// The road's pavements run 3 m behind every barrier face with outer faces 0.3 m below the road (notes/track.md). The
// ground stays under them out to a terrain cell beyond, so no interpolated hillside rises through a pavement.
const UNDER_PAVEMENT = 0.35;
const LEVEL_TO = 12; // clearance beyond the barrier face where the hillside starts to rise
const RISE_TO = 34;
const REGION_SPREAD = 140; // gaussian radius of a track sample's say over the ground around it
// Where another part of the lap passes close by and lower (the hairpin's legs, the pool), the ground stays under it
// this far out: its road and pavements plus one backdrop terrain cell, so no 10 m terrain triangle rises through it.
const UNDER_OTHER_LEG = 26;
const OTHER_LEG = 60; // metres of lap apart for two samples to count as different passes
const DECK_DROP = 1; // a road this far above its own ground stands on a deck over a lower pass
const NONE = -1;

type TPoint = readonly [number, number];

// The coast north east of Portier toward Larvotto and Cap Martin, as real; it moves with the tunnel piece.
const NORTH_EAST_COAST: readonly TPoint[] = [[9000, -3900], [4000, -2050], [2200, -1520], [1300, -1160], [950, -870], [800, -728], [776, -676]];
// The south quay under the Rock, the Rock, Fontvieille and the coast west past Cap d'Ail, closed far out at sea.
const SOUTH_COAST: readonly TPoint[] = [
  [205, 292], [300, 297], [420, 300], [478, 318], [482, 380], [452, 455], [400, 522], [300, 580], [150, 624], [0, 642],
  [-150, 626], [-280, 582], [-335, 642], [-450, 722], [-560, 800], [-760, 900], [-1000, 1100], [-1400, 1450],
  [-2000, 1700], [-3000, 2000], [-5000, 2700], [-9000, 4000], [-9000, 9000], [9000, 9000],
];
const OPEN_SEA_EDGES = 3; // the closing edges of the polygon lie far out at sea, not on any shore

/** The Rock's summit plateau, about 60 m up (monaco.md 6.4). */
export const ROCK: readonly TPoint[] = [
  [-250, 405], [-100, 384], [100, 392], [300, 384], [418, 404], [438, 470], [380, 540], [250, 574], [100, 598], [-50, 608],
  [-200, 578], [-282, 522],
];
export const ROCK_TOP = 60;

/** Ridges behind the city as polylines of [x, z, peak height] with a spread (monaco.md 5 and 6.4). */
const RIDGES: readonly { readonly points: readonly (readonly [number, number, number])[]; readonly spread: number }[] = [
  // La Turbie ridge from the Tete de Chien headland north to Mont Agel
  { points: [[-1532, 490, 550], [-1450, -250, 520], [-1000, -1250, 620], [-350, -2400, 760], [415, -4448, 1148]], spread: 520 },
  { points: [[415, -4448, 1148], [1600, -4200, 900], [2800, -3300, 760], [3900, -2600, 520]], spread: 900 },
  { points: [[1200, -1900, 420], [2300, -1700, 600], [3200, -1300, 380]], spread: 520 },
  { points: [[-1532, 490, 550], [-2600, 300, 640], [-3800, -400, 720], [-6000, -900, 900]], spread: 700 },
  { points: [[-2200, -2600, 900], [-1000, -4200, 1100], [800, -6500, 1300], [3500, -5200, 1100]], spread: 1300 },
];

export interface ITrackNear {
  s: number;
  d: number; // signed lateral offset from the centreline, positive to the driver's left
  clearance: number; // metres beyond the nearer barrier face, negative on the road
}

export interface ISite {
  jobs(): IBuildJob[];
  isWater(x: number, z: number): boolean;
  ground(x: number, z: number): number;
  coast(x: number, z: number): number; // metres from the shore, negative in the water
  near(x: number, z: number, out: ITrackNear): ITrackNear; // nearest centreline point; clearance 1e4 off the city grid
  inCity(x: number, z: number): boolean; // inside the detailed grid
  underDeck(x: number, z: number): boolean; // under a road whose ground is held down to a lower pass beside it
}

const clamp01 = (t: number) => (t < 0 ? 0 : t > 1 ? 1 : t);
export const smoothstep = (a: number, b: number, t: number) => {
  const u = clamp01((t - a) / (b - a));
  return u * u * (3 - 2 * u);
};

// squared, so a nearest segment search takes one square root at the end
const segmentDistance2 = (px: number, pz: number, ax: number, az: number, bx: number, bz: number) => {
  const dx = bx - ax;
  const dz = bz - az;
  const t = clamp01(((px - ax) * dx + (pz - az) * dz) / (dx * dx + dz * dz || 1));
  const ex = px - ax - dx * t;
  const ez = pz - az - dz * t;
  return ex * ex + ez * ez;
};

export const pointInPolygon = (x: number, z: number, polygon: readonly TPoint[]) => {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [xi, zi] = polygon[i];
    const [xj, zj] = polygon[j];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
};

export interface IGrid {
  readonly minX: number;
  readonly minZ: number;
  readonly cell: number;
  readonly cols: number;
  readonly rows: number;
}

/** Calls mark(k) for every cell from row fromRow to toRow whose centre lies inside the polygon, by scanline. */
export const rasterize = (polygon: readonly TPoint[], grid: IGrid, fromRow: number, toRow: number, mark: (k: number) => void) => {
  const { minX, minZ, cell, cols } = grid;
  const crossings: number[] = [];
  for (let j = Math.max(0, fromRow); j < Math.min(grid.rows, toRow); j++) {
    const z = minZ + (j + 0.5) * cell;
    crossings.length = 0;
    for (let a = 0, b = polygon.length - 1; a < polygon.length; b = a++) {
      const [xa, za] = polygon[a];
      const [xb, zb] = polygon[b];
      if (za > z !== zb > z) crossings.push(((xb - xa) * (z - za)) / (zb - za) + xa);
    }
    crossings.sort((m, n) => m - n);
    for (let k = 0; k + 1 < crossings.length; k += 2) {
      const from = Math.max(0, Math.ceil((crossings[k] - minX) / cell - 0.5));
      const to = Math.min(cols - 1, Math.floor((crossings[k + 1] - minX) / cell - 0.5));
      for (let i = from; i <= to; i++) mark(j * cols + i);
    }
  }
};

/** Signed distance to a closed polygon, positive inside. */
export const polygonDistance = (x: number, z: number, polygon: readonly TPoint[]) => {
  let best2 = Infinity;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    best2 = Math.min(best2, segmentDistance2(x, z, polygon[j][0], polygon[j][1], polygon[i][0], polygon[i][1]));
  }
  const best = Math.sqrt(best2);
  return pointInPolygon(x, z, polygon) ? best : -best;
};

/** The landscape away from the track: a coastal rise plus the mountain ridges, which fade out toward the shore. */
const farHeight = (x: number, z: number, coast: number) => {
  const inland = Math.max(0, coast);
  let ridge = 0;
  for (const { points, spread } of RIDGES) {
    for (let i = 1; i < points.length; i++) {
      const [ax, az, ah] = points[i - 1];
      const [bx, bz, bh] = points[i];
      const dx = bx - ax;
      const dz = bz - az;
      const t = clamp01(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz));
      const ex = x - ax - dx * t;
      const ez = z - az - dz * t;
      ridge = Math.max(ridge, (ah + (bh - ah) * t) * Math.exp(-(ex * ex + ez * ez) / (2 * spread * spread)));
    }
  }
  const h = Math.max(1.5 + 290 * (1 - Math.exp(-inland / 950)), ridge * smoothstep(150, 900, inland));
  return h * (1 + 0.28 * (fbm2(x / 420, z / 420, 4) - 0.5) * smoothstep(40, 400, inland));
};

/** Nearest seed point carried to every cell of a grid by two raster sweeps: close to exact distances in linear time. */
const createPropagation = (grid: IGrid) => {
  const { minX, minZ, cell, cols, rows } = grid;
  const cells = cols * rows;
  const seedX = new Float32Array(cells);
  const seedZ = new Float32Array(cells);
  const distance2 = new Float32Array(cells).fill(Infinity); // squared, which orders the same and needs no root
  const label = new Float32Array(cells).fill(NONE);
  const centreX = (i: number) => minX + (i + 0.5) * cell;
  const centreZ = (j: number) => minZ + (j + 0.5) * cell;
  const relax = (k: number, n: number, cx: number, cz: number) => {
    if (distance2[n] === Infinity) return;
    const dx = seedX[n] - cx;
    const dz = seedZ[n] - cz;
    const d2 = dx * dx + dz * dz;
    if (d2 >= distance2[k]) return;
    distance2[k] = d2;
    seedX[k] = seedX[n];
    seedZ[k] = seedZ[n];
    label[k] = label[n];
  };
  return {
    seedX,
    seedZ,
    label,
    seed(k: number, x: number, z: number, value: number) {
      const dx = x - centreX(k % cols);
      const dz = z - centreZ(Math.floor(k / cols));
      const d2 = dx * dx + dz * dz;
      if (d2 >= distance2[k]) return;
      distance2[k] = d2;
      seedX[k] = x;
      seedZ[k] = z;
      label[k] = value;
    },
    forward(fromRow: number, toRow: number) {
      for (let j = fromRow; j < toRow; j++) {
        const cz = centreZ(j);
        for (let i = 0; i < cols; i++) {
          const k = j * cols + i;
          const cx = centreX(i);
          if (i > 0) relax(k, k - 1, cx, cz);
          if (j > 0) {
            relax(k, k - cols, cx, cz);
            if (i > 0) relax(k, k - cols - 1, cx, cz);
            if (i < cols - 1) relax(k, k - cols + 1, cx, cz);
          }
        }
        for (let i = cols - 2; i >= 0; i--) relax(j * cols + i, j * cols + i + 1, centreX(i), cz);
      }
    },
    backward(fromRow: number, toRow: number) {
      for (let j = toRow - 1; j >= fromRow; j--) {
        const cz = centreZ(j);
        for (let i = cols - 1; i >= 0; i--) {
          const k = j * cols + i;
          const cx = centreX(i);
          if (i < cols - 1) relax(k, k + 1, cx, cz);
          if (j < rows - 1) {
            relax(k, k + cols, cx, cz);
            if (i < cols - 1) relax(k, k + cols + 1, cx, cz);
            if (i > 0) relax(k, k + cols - 1, cx, cz);
          }
        }
        for (let i = 1; i < cols; i++) relax(j * cols + i, j * cols + i - 1, centreX(i), cz);
      }
    },
  };
};

// Coarse water and shore over the whole backdrop, so far ground and sea queries skip the exact coastline test.
const FAR_GRID: IGrid = { minX: -9100, minZ: -9300, cell: 100, cols: 186, rows: 186 };

/** Water flags over a grid from the coastline polygon, and each cell's nearest point on the shore. */
const createWaterMap = (grid: IGrid, coastline: readonly TPoint[]) => {
  const { minX, minZ, cell, cols, rows } = grid;
  const water = new Uint8Array(cols * rows);
  const shore = createPropagation(grid);
  const fill = (fromRow: number, toRow: number) =>
    rasterize(coastline, grid, fromRow, toRow, (k) => {
      water[k] = 1;
    });
  // seeds on every boundary between a water cell and a land cell
  const seed = (fromRow: number, toRow: number) => {
    for (let j = fromRow; j < toRow; j++) {
      for (let i = 0; i < cols; i++) {
        const k = j * cols + i;
        if (i > 0 && water[k - 1] !== water[k]) shore.seed(k, minX + i * cell, minZ + (j + 0.5) * cell, 0);
        if (j > 0 && water[k - cols] !== water[k]) shore.seed(k, minX + (i + 0.5) * cell, minZ + j * cell, 0);
      }
    }
  };
  return {
    cellOf(x: number, z: number) {
      const i = Math.floor((x - minX) / cell);
      const j = Math.floor((z - minZ) / cell);
      return i < 0 || j < 0 || i >= cols || j >= rows ? -1 : j * cols + i;
    },
    /** The cell under (x, z), or the nearest edge cell beyond the grid. */
    nearestCell(x: number, z: number) {
      const i = Math.min(cols - 1, Math.max(0, Math.floor((x - minX) / cell)));
      const j = Math.min(rows - 1, Math.max(0, Math.floor((z - minZ) / cell)));
      return j * cols + i;
    },
    isWater: (k: number) => water[k] === 1,
    /** Signed metres from (x, z), inside cell k, to the cell's nearest shore point; negative over water. */
    coast(k: number, x: number, z: number) {
      const dx = x - shore.seedX[k];
      const dz = z - shore.seedZ[k];
      const d = Math.sqrt(dx * dx + dz * dz);
      return water[k] ? -d : d;
    },
    jobs: (fillSlices: number, sweepSlices: number) => [
      ...slicedJobs('shoreline', fillSlices, rows, fill),
      ...slicedJobs('shoreline', fillSlices, rows, seed),
      ...slicedJobs('shoreline', sweepSlices, rows, shore.forward),
      ...slicedJobs('shoreline', sweepSlices, rows, shore.backward, true),
    ],
  };
};

export const createSite = (track: ITrack): ISite => {
  const { tables, length } = track;
  const cols = Math.round((MAX_X - MIN_X) / CELL);
  const rows = Math.round((MAX_Z - MIN_Z) / CELL);
  const grid: IGrid = { minX: MIN_X, minZ: MIN_Z, cell: CELL, cols, rows };
  const heights = new Float32Array(cols * rows);
  const trackField = createPropagation(grid);
  const otherLeg = new Float32Array(cols * rows).fill(Infinity); // lowest road of another pass nearby, less the margin
  const regionCols = Math.round((MAX_X - MIN_X) / REGION_CELL) + 1;
  const regionRows = Math.round((MAX_Z - MIN_Z) / REGION_CELL) + 1;
  const region = new Float32Array(regionCols * regionRows);

  // One closed polygon around all the water; along the harbour and the seafront the shore follows the track.
  const onWaterSide = (s: number, offset: number): TPoint => {
    const i = Math.floor(track.wrap(s));
    const h = tables.heading[i];
    const d = tables.wallLeft[i] + offset;
    return [tables.x[i] - d * Math.cos(h), tables.z[i] + d * Math.sin(h)];
  };
  const { seafront, quay } = SHORE;
  const coastline: TPoint[] = NORTH_EAST_COAST.map(withTunnel);
  for (let s = seafront.from; s < seafront.to; s += 15) coastline.push(onWaterSide(s, SEAFRONT_OFFSET + Math.max(0, seafront.from + 45 - s) * 0.2));
  for (let s = quay.from; s <= quay.to; s += 6) coastline.push(onWaterSide(s, QUAY_OFFSET + Math.max(0, quay.from + 25 - s) * 0.7));
  coastline.push(...SOUTH_COAST);
  const cityWater = createWaterMap(grid, coastline);
  const farWater = createWaterMap(FAR_GRID, coastline);

  // flat, and inside test and distance in one pass: this runs for every far vertex near the shore
  const shore = Float64Array.from(coastline.flat());
  const coastExact = (x: number, z: number) => {
    let best2 = Infinity;
    let water = false;
    for (let e = 0; e < coastline.length; e++) {
      const a = 2 * e;
      const b = 2 * ((e + 1) % coastline.length);
      const ax = shore[a];
      const az = shore[a + 1];
      const bx = shore[b];
      const bz = shore[b + 1];
      if (az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax) water = !water;
      if (e < coastline.length - OPEN_SEA_EDGES) best2 = Math.min(best2, segmentDistance2(x, z, ax, az, bx, bz));
    }
    const best = Math.sqrt(best2);
    return water ? -best : best;
  };
  const cellOf = cityWater.cellOf;

  const seedTrack = () => {
    for (let s = 0; s < length; s += 0.5) {
      const i = Math.floor(s);
      const j = (i + 1) % tables.count;
      const f = s - i;
      const x = tables.x[i] + (tables.x[j] - tables.x[i]) * f;
      const z = tables.z[i] + (tables.z[j] - tables.z[i]) * f;
      const k = cellOf(x, z);
      if (k >= 0) trackField.seed(k, x, z, s);
    }
  };

  // stamps each metre of road onto the cells around it that belong to another pass of the lap
  const stampOtherLegs = (from: number, to: number) => {
    const reach = Math.ceil(UNDER_OTHER_LEG / CELL);
    for (let s = from; s < to; s++) {
      const ci = Math.floor((tables.x[s] - MIN_X) / CELL);
      const cj = Math.floor((tables.z[s] - MIN_Z) / CELL);
      const floor = tables.y[s] - UNDER_PAVEMENT - 0.15; // the road's crossfall drops it a little off the centreline
      for (let j = Math.max(0, cj - reach); j <= Math.min(rows - 1, cj + reach); j++) {
        for (let i = Math.max(0, ci - reach); i <= Math.min(cols - 1, ci + reach); i++) {
          const k = j * cols + i;
          const dx = MIN_X + (i + 0.5) * CELL - tables.x[s];
          const dz = MIN_Z + (j + 0.5) * CELL - tables.z[s];
          if (dx * dx + dz * dz > UNDER_OTHER_LEG * UNDER_OTHER_LEG || floor >= otherLeg[k]) continue;
          const apart = Math.abs(s - trackField.label[k]);
          if (trackField.label[k] !== NONE && Math.min(apart, length - apart) > OTHER_LEG) otherLeg[k] = floor;
        }
      }
    }
  };

  const coastAt = (x: number, z: number) => {
    const k = cellOf(x, z);
    if (k >= 0) return cityWater.coast(k, x, z);
    // past the far grid's edge the shore is kilometres away, so its edge cell answers well enough
    const far = farWater.coast(farWater.nearestCell(x, z), x, z);
    // the coarse raster knows the shore only to within a cell or two
    return Math.abs(far) > 2 * FAR_GRID.cell ? far : coastExact(x, z);
  };

  // Each track sample predicts the ground from its own height plus the hillside slope away from the water; samples
  // are blended with gaussian weights, and the far landscape takes over a few hundred metres from the track.
  const sampleStep = 12;
  const sampleCoast = new Float32Array(Math.ceil(tables.count / sampleStep));
  const sampleCoasts = () => {
    for (let n = 0; n < sampleCoast.length; n++) sampleCoast[n] = coastAt(tables.x[n * sampleStep], tables.z[n * sampleStep]);
  };
  const fillRegion = (fromRow: number, toRow: number) => {
    const reach2 = 9 * REGION_SPREAD * REGION_SPREAD;
    for (let rj = fromRow; rj < toRow; rj++) {
      const z = MIN_Z + rj * REGION_CELL;
      for (let ri = 0; ri < regionCols; ri++) {
        const x = MIN_X + ri * REGION_CELL;
        const coast = coastAt(x, z);
        let sum = 0;
        let weight = 0;
        for (let n = 0; n < sampleCoast.length; n++) {
          const s = n * sampleStep;
          const dx = tables.x[s] - x;
          const dz = tables.z[s] - z;
          const d2 = dx * dx + dz * dz;
          if (d2 > reach2) continue;
          const w = Math.exp(-d2 / (2 * REGION_SPREAD * REGION_SPREAD));
          sum += w * (tables.y[s] + SLOPE * (coast - sampleCoast[n]));
          weight += w;
        }
        const far = 0.03;
        region[rj * regionCols + ri] = (sum + far * farHeight(x, z, coast)) / (weight + far);
      }
    }
  };

  const regionAt = (x: number, z: number) => {
    const fx = Math.max(0, Math.min(regionCols - 1.001, (x - MIN_X) / REGION_CELL));
    const fz = Math.max(0, Math.min(regionRows - 1.001, (z - MIN_Z) / REGION_CELL));
    const i = Math.floor(fx);
    const j = Math.floor(fz);
    const u = fx - i;
    const v = fz - j;
    const k = j * regionCols + i;
    const a = region[k];
    const b = region[k + 1];
    const c = region[k + regionCols];
    const d = region[k + regionCols + 1];
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  };

  const near = (x: number, z: number, out: ITrackNear) => {
    const k = cellOf(x, z);
    if (k < 0 || trackField.label[k] === NONE) {
      out.s = 0;
      out.d = 0;
      out.clearance = 1e4;
      return out;
    }
    const s = trackField.label[k];
    const i = Math.floor(s);
    const h = tables.heading[i];
    const px = trackField.seedX[k];
    const pz = trackField.seedZ[k];
    out.s = s;
    out.d = -(x - px) * Math.cos(h) + (z - pz) * Math.sin(h);
    out.clearance = Math.sqrt((x - px) * (x - px) + (z - pz) * (z - pz)) - (out.d > 0 ? tables.wallLeft[i] : tables.wallRight[i]);
    return out;
  };

  /** How far the Rock has climbed at (x, z): 0 off its foot, 1 on its summit plateau. */
  const rockShare = (x: number, z: number) => {
    if (x < -400 || x > 560 || z < 250 || z > 760) return 0;
    const inside = polygonDistance(x, z, ROCK);
    if (inside < -70) return 0;
    return smoothstep(-55 + fbm2(x / 30, z / 30, 3) * 20, 4, inside);
  };

  const scratch: ITrackNear = { s: 0, d: 0, clearance: 0 };
  const groundAt = (x: number, z: number) => {
    const coast = coastAt(x, z);
    if (coast < 0) return Math.max(-30, WATER_Y - 4 + coast * 0.15);
    const city = x >= MIN_X && x < MAX_X && z >= MIN_Z && z < MAX_Z;
    let h = city ? regionAt(x, z) : farHeight(x, z, coast);
    if (city) {
      near(x, z, scratch);
      // the ground meets the road under its pavements, so they and the walls always cover the join
      if (scratch.clearance < 1e4) {
        const road = tables.y[Math.floor(scratch.s)] - UNDER_PAVEMENT;
        h = road + (h - road) * smoothstep(LEVEL_TO, RISE_TO, scratch.clearance);
      }
    }
    if (coast < 14) h = QUAY_Y + (Math.max(h, QUAY_Y) - QUAY_Y) * smoothstep(4, 14, coast);
    // the Rock rises from the ground at its foot: a floor of 0 lifted the land through the road by the pool, at y 0
    return h + Math.max(0, ROCK_TOP - h) * rockShare(x, z);
  };

  const fillHeights = (fromRow: number, toRow: number) => {
    for (let j = fromRow; j < toRow; j++) {
      for (let i = 0; i < cols; i++) heights[j * cols + i] = Math.min(groundAt(MIN_X + (i + 0.5) * CELL, MIN_Z + (j + 0.5) * CELL), otherLeg[j * cols + i]);
    }
  };

  const ground = (x: number, z: number) => {
    const fx = (x - MIN_X) / CELL - 0.5;
    const fz = (z - MIN_Z) / CELL - 0.5;
    if (fx < 0 || fz < 0 || fx >= cols - 1 || fz >= rows - 1) return groundAt(x, z);
    const i = Math.floor(fx);
    const j = Math.floor(fz);
    const u = fx - i;
    const v = fz - j;
    const k = j * cols + i;
    const a = heights[k];
    const b = heights[k + 1];
    const c = heights[k + cols];
    const d = heights[k + cols + 1];
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  };

  return {
    jobs: () => [
      ...farWater.jobs(8, 6),
      ...cityWater.jobs(8, 14),
      { label: 'streets', weight: 1, run: seedTrack },
      ...slicedJobs('streets', 14, rows, trackField.forward),
      ...slicedJobs('streets', 14, rows, trackField.backward, true),
      ...slicedJobs('streets', 8, tables.count, stampOtherLegs),
      { label: 'hillsides', weight: 1, run: sampleCoasts },
      ...slicedJobs('hillsides', 64, regionRows, fillRegion),
      ...slicedJobs('ground', 88, rows, fillHeights),
    ],
    isWater(x, z) {
      const k = cellOf(x, z);
      return k < 0 ? coastAt(x, z) < 0 : cityWater.isWater(k);
    },
    ground,
    coast: coastAt,
    near,
    inCity: (x, z) => x >= MIN_X && x < MAX_X && z >= MIN_Z && z < MAX_Z,
    underDeck(x, z) {
      const { s, clearance } = near(x, z, { s: 0, d: 0, clearance: 0 });
      return clearance < 0 && ground(x, z) < tables.y[Math.floor(s)] - DECK_DROP;
    },
  };
};
