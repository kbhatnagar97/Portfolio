// Everything the world places is anchored to the track at run time: sections by id, corners by label, the grid and
// the straights, never fixed s values. Load jobs build a nearest point field over the city (each cell keeps the
// closest centreline point) and an occupancy raster, so layout can ask how far a spot is from the barriers and
// whether something already stands there.
import { Vector3 } from 'three';
import type { IBuildJob, ICorner, ITrack, ITrackLandmark } from '../contracts';
import { trackData } from '../track';
import { slicedJobs } from './jobs';

export type TSide = 1 | -1; // 1 the driver's left, -1 the right

/** A stretch of the lap; to is below from when it wraps past s 0. */
export interface ISpan {
  readonly from: number;
  readonly to: number;
}

/** Where a point lies against the track: the nearest centreline s, the lateral d (positive left) and the distance. */
export interface INear {
  s: number;
  d: number;
  distance: number;
  clearance: number; // metres beyond the barrier face on its side, negative on the track
}

/** The garages along the pit lane: their span of s, the side, and their front and back as metres from the centreline. */
export interface IPit {
  readonly span: ISpan;
  readonly side: TSide;
  readonly near: number;
  readonly far: number;
}

/** A grandstand zone of the venue's map. */
export interface IStand {
  readonly span: ISpan;
  readonly side: TSide;
}

const MARGIN = 1400; // metres of city beyond the circuit's extent
const FIELD_CELL = 6;
const OCCUPANCY_CELL = 4;
const SEED_STEP = 2;
const FIELD_SLICES = 16;

export interface IPlace {
  readonly track: ITrack;
  readonly bounds: { readonly minX: number; readonly minZ: number; readonly maxX: number; readonly maxZ: number };
  readonly pit: IPit | null;
  readonly gantryS: number | null; // where the start gantry spans the road
  readonly stands: readonly IStand[]; // the venue's grandstands
  /** The nearest point field, in jobs; every query below except the span helpers waits for them. */
  jobs(): IBuildJob[];
  section(id: string): ISpan | null;
  corner(label: string): ICorner | null;
  /** A real landmark the venue's track projects onto its lap, 'sphere' or 'bellagio-fountains'; null when it has none. */
  landmark(id: string): ITrackLandmark | null;
  /** The span between two corners' markers, from the first's marker less lead to the second's apex plus tail. */
  between(first: string, second: string, lead?: number, tail?: number): ISpan | null;
  length(span: ISpan): number;
  at(span: ISpan, share: number): number; // s at a share of the span
  inside(s: number, span: ISpan): boolean;
  point(s: number, d: number, out: Vector3): Vector3;
  heading(s: number): number;
  wall(s: number, side: TSide): number; // barrier face, metres from the centreline
  faceTrack(s: number, side: TSide): number; // yaw that turns local +Z toward the track from that side
  near(x: number, z: number, out: INear): INear;
  reserve(x: number, z: number, yaw: number, width: number, depth: number): void;
  free(x: number, z: number, yaw: number, width: number, depth: number): boolean;
}

// The track builder's design data is being rewritten alongside: read what it carries, and fall back when it moves.
const member = (value: unknown, key: string): unknown => (typeof value === 'object' && value !== null ? (value as Record<string, unknown>)[key] : undefined);
const finite = (value: unknown): number | null => (typeof value === 'number' && Number.isFinite(value) ? value : null);

const readPit = (track: ITrack): IPit | null => {
  const lane = member(trackData, 'PIT_LANE');
  const garages = member(lane, 'garages');
  const [from, to, near, far] = ['from', 'to', 'near', 'far'].map((key) => finite(member(garages, key)));
  const firstD = finite(member(member(member(lane, 'path'), '1'), '1'));
  const side: TSide = firstD !== null && firstD < 0 ? -1 : 1;
  if (from !== null && to !== null && near !== null && far !== null) return { span: { from, to }, side, near: Math.abs(near), far: Math.abs(far) };
  const straight = track.sections.find((one) => one.id === 'pit-straight');
  return straight ? { span: { from: track.wrap(straight.from + 40), to: track.wrap(straight.to - 40) }, side: 1, near: 21, far: 27 } : null;
};

const readStands = (): IStand[] => {
  const zones = member(trackData, 'GRANDSTANDS');
  if (!Array.isArray(zones)) return [];
  return zones.flatMap((zone: unknown) => {
    const [from, to] = [finite(member(zone, 'from')), finite(member(zone, 'to'))];
    return from === null || to === null ? [] : [{ span: { from, to }, side: member(zone, 'side') === 'right' ? -1 : 1 } as const];
  });
};

export const createPlace = (track: ITrack): IPlace => {
  const { tables } = track;
  let minX = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxZ = -Infinity;
  for (let i = 0; i < tables.count; i++) {
    minX = Math.min(minX, tables.x[i]);
    maxX = Math.max(maxX, tables.x[i]);
    minZ = Math.min(minZ, tables.z[i]);
    maxZ = Math.max(maxZ, tables.z[i]);
  }
  const bounds = { minX: minX - MARGIN, minZ: minZ - MARGIN, maxX: maxX + MARGIN, maxZ: maxZ + MARGIN };

  const row = (s: number) => Math.min(tables.count - 1, Math.floor(track.wrap(s)));
  const heading = (s: number) => tables.heading[row(s)];
  const wall = (s: number, side: TSide) => (side === 1 ? tables.wallLeft[row(s)] : tables.wallRight[row(s)]);

  // seed points along the centreline
  const seeds = Math.ceil(track.length / SEED_STEP);
  const seedX = new Float32Array(seeds);
  const seedZ = new Float32Array(seeds);
  const probe = new Vector3();
  for (let k = 0; k < seeds; k++) {
    track.toWorld(k * SEED_STEP, 0, probe);
    seedX[k] = probe.x;
    seedZ[k] = probe.z;
  }

  const cols = Math.ceil((bounds.maxX - bounds.minX) / FIELD_CELL);
  const rows = Math.ceil((bounds.maxZ - bounds.minZ) / FIELD_CELL);
  const field = new Int32Array(cols * rows).fill(-1);
  const fieldD2 = new Float32Array(cols * rows).fill(Infinity);
  const cellX = (i: number) => bounds.minX + (i + 0.5) * FIELD_CELL;
  const cellZ = (j: number) => bounds.minZ + (j + 0.5) * FIELD_CELL;

  const offer = (cell: number, seed: number, x: number, z: number) => {
    if (seed < 0) return;
    const dx = seedX[seed] - x;
    const dz = seedZ[seed] - z;
    const d2 = dx * dx + dz * dz;
    if (d2 < fieldD2[cell]) {
      fieldD2[cell] = d2;
      field[cell] = seed;
    }
  };
  const plant = () => {
    for (let k = 0; k < seeds; k++) {
      const i = Math.floor((seedX[k] - bounds.minX) / FIELD_CELL);
      const j = Math.floor((seedZ[k] - bounds.minZ) / FIELD_CELL);
      if (i >= 0 && j >= 0 && i < cols && j < rows) offer(j * cols + i, k, cellX(i), cellZ(j));
    }
  };
  // two sweeps carry each cell's nearest seed on (near exact distances); one loop for both, so the JIT warms it once
  const sweep = (from: number, to: number, step: 1 | -1) => {
    for (let row = 0; row < to - from; row++) {
      const j = step > 0 ? from + row : to - 1 - row;
      const z = cellZ(j);
      const behind = step > 0 ? j > 0 : j < rows - 1;
      for (let along = 0; along < cols; along++) {
        const i = step > 0 ? along : cols - 1 - along;
        const cell = j * cols + i;
        const x = cellX(i);
        if (along > 0) offer(cell, field[cell - step], x, z);
        if (behind) {
          const above = cell - step * cols;
          offer(cell, field[above], x, z);
          if (along > 0) offer(cell, field[above - step], x, z);
          if (along < cols - 1) offer(cell, field[above + step], x, z);
        }
      }
      for (let along = cols - 2; along >= 0; along--) {
        const i = step > 0 ? along : cols - 1 - along;
        offer(j * cols + i, field[j * cols + i + step], cellX(i), z);
      }
    }
  };

  const occupancyCols = Math.ceil((bounds.maxX - bounds.minX) / OCCUPANCY_CELL);
  const occupancyRows = Math.ceil((bounds.maxZ - bounds.minZ) / OCCUPANCY_CELL);
  const taken = new Uint8Array(occupancyCols * occupancyRows);

  /** Visits the occupancy cells under an oriented rectangle; stops when visit returns false. */
  const cover = (x: number, z: number, yaw: number, width: number, depth: number, visit: (cell: number) => boolean) => {
    const c = Math.cos(yaw);
    const s = Math.sin(yaw);
    const hw = width / 2;
    const hd = depth / 2;
    const extent = Math.hypot(hw, hd);
    const i0 = Math.max(0, Math.floor((x - extent - bounds.minX) / OCCUPANCY_CELL));
    const i1 = Math.min(occupancyCols - 1, Math.floor((x + extent - bounds.minX) / OCCUPANCY_CELL));
    const j0 = Math.max(0, Math.floor((z - extent - bounds.minZ) / OCCUPANCY_CELL));
    const j1 = Math.min(occupancyRows - 1, Math.floor((z + extent - bounds.minZ) / OCCUPANCY_CELL));
    for (let j = j0; j <= j1; j++) {
      const pz = bounds.minZ + (j + 0.5) * OCCUPANCY_CELL - z;
      for (let i = i0; i <= i1; i++) {
        const px = bounds.minX + (i + 0.5) * OCCUPANCY_CELL - x;
        // local axes of the rectangle: +X across, +Z the front, as Matrix4 rotation about y builds them
        if (Math.abs(px * c - pz * s) > hw || Math.abs(px * s + pz * c) > hd) continue;
        if (!visit(j * occupancyCols + i)) return false;
      }
    }
    return true;
  };

  const section = (id: string): ISpan | null => track.sections.find((one) => one.id === id) ?? null;
  const corner = (label: string): ICorner | null => track.corners.find((one) => one.label === label) ?? null;
  const length = (span: ISpan) => track.wrap(span.to - span.from) || track.length;

  return {
    track,
    bounds,
    pit: readPit(track),
    gantryS: finite(member(trackData, 'START_GANTRY_S')),
    stands: readStands(),
    jobs: () => [
      { label: 'place', weight: 1, run: plant },
      ...slicedJobs('place', FIELD_SLICES, rows, (from, to) => sweep(from, to, 1)),
      ...slicedJobs('place', FIELD_SLICES, rows, (from, to) => sweep(from, to, -1), true),
    ],
    section,
    corner,
    // a venue still on an older track carries no landmarks: every caller has a fallback
    landmark: (id) => (track.landmarks ?? []).find((one) => one.id === id) ?? null,
    between(first, second, lead = 0, tail = 0) {
      const a = corner(first);
      const b = corner(second);
      if (!a || !b) return null;
      return { from: track.wrap(a.markerS - lead), to: track.wrap((b.apexS ?? b.markerS) + tail) };
    },
    length,
    at: (span, share) => track.wrap(span.from + length(span) * share),
    inside: (s, span) => track.wrap(s - span.from) <= length(span),
    point: (s, d, out) => track.toWorld(track.wrap(s), d, out),
    heading,
    wall,
    faceTrack(s, side) {
      const h = heading(s);
      // the left vector is (-cos h, 0, sin h): local +Z turned toward the track from the left is minus that
      return side === 1 ? Math.atan2(Math.cos(h), -Math.sin(h)) : Math.atan2(-Math.cos(h), Math.sin(h));
    },
    near(x, z, out) {
      const i = Math.min(cols - 1, Math.max(0, Math.floor((x - bounds.minX) / FIELD_CELL)));
      const j = Math.min(rows - 1, Math.max(0, Math.floor((z - bounds.minZ) / FIELD_CELL)));
      let best = field[j * cols + i];
      if (best < 0) best = 0;
      // the field holds one seed per cell; a step either way along the lap finds the true foot point
      let bestD2 = Infinity;
      for (let k = -3; k <= 3; k++) {
        const seed = (best + k + seeds) % seeds;
        const dx = seedX[seed] - x;
        const dz = seedZ[seed] - z;
        const d2 = dx * dx + dz * dz;
        if (d2 < bestD2) {
          bestD2 = d2;
          out.s = seed * SEED_STEP;
        }
      }
      const h = heading(out.s);
      track.toWorld(out.s, 0, probe);
      out.d = -(x - probe.x) * Math.cos(h) + (z - probe.z) * Math.sin(h);
      out.distance = Math.sqrt(bestD2);
      out.clearance = Math.abs(out.d) - wall(out.s, out.d >= 0 ? 1 : -1);
      return out;
    },
    reserve(x, z, yaw, width, depth) {
      cover(x, z, yaw, width, depth, (cell) => {
        taken[cell] = 1;
        return true;
      });
    },
    free: (x, z, yaw, width, depth) => cover(x, z, yaw, width, depth, (cell) => taken[cell] === 0),
  };
};
