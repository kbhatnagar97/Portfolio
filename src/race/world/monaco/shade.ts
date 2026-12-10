// Baked sunlight of the low evening sun (sun.ts). Buildings register as boxes and tree crowns as spheres; a ray
// toward the sun, walked through a 2D grid of them, says whether a point sees the sun. Load jobs bake the facade shade
// lines, the track's sunAt queries and a smoothed probe table, so nothing here runs per frame except table reads.
import { Vector3 } from 'three';
import type { IBuildJob, ILightProbe, ITrack } from '../../contracts';
import { slicedJobs } from '../jobs';
import { SUN_DIRECTION } from './sun';

const CELL = 16;
const PROBE_SIDE = 8; // the probe table spans d from -8 to 8 m
const PROBE_STEP = 2;
const PROBE_HEIGHT = 0.6; // a car's body
const SMOOTH = 12; // metres either side, two passes: no hard sun and shade swaps at speed (WCAG 2.3.1)
const PORTAL = 10; // the tunnel probe eases over 20 m centred on each portal
const SKY_PORTAL = 12.5; // sky visibility eases over 25 m
const SKY_DEEP = 0.12; // sky visibility deep in the tunnel
const TUNNEL_HALF_WIDTH = 12; // sunAt reads 0 at any height across the covered road
const BOX = 10; // numbers per box

export interface IShade {
  addBox(x: number, z: number, yaw: number, width: number, depth: number, base: number, top: number): void;
  addCrown(x: number, y: number, z: number, radius: number, transmit: number): void;
  jobs(): IBuildJob[]; // the occluder grid, then the probe table; run after every occluder is added
  visibility(x: number, y: number, z: number): number; // 0..1 sun at a world point
  sunAt(s: number, d: number, height: number): number;
  /** Height above base, on a wall with outward normal (nx, nz) through (x, z), below which the wall is in shade. */
  shadeLine(x: number, z: number, nx: number, nz: number, base: number, top: number): number;
  lightAt(s: number, d: number, out: ILightProbe): ILightProbe;
}

const smoothstep = (a: number, b: number, t: number) => {
  const u = Math.min(1, Math.max(0, (t - a) / (b - a)));
  return u * u * (3 - 2 * u);
};

export const createShade = (track: ITrack): IShade => {
  const covered = track.sections.find((section) => section.id === 'tunnel');
  const tunnelFrom = covered ? covered.from : 0;
  const tunnelTo = covered ? covered.to : 0;
  const horizontal = Math.hypot(SUN_DIRECTION.x, SUN_DIRECTION.z);
  const dirX = SUN_DIRECTION.x / horizontal;
  const dirZ = SUN_DIRECTION.z / horizontal;
  const rise = SUN_DIRECTION.y / horizontal; // metres up per metre toward the sun

  const boxes: number[] = []; // x, z, cos, sin, half width, half depth, base, top, then the sun's heading in the box's frame
  const crowns: number[] = []; // x, y, z, radius, transmit
  let minX = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxZ = -Infinity;
  let maxTop = -Infinity;
  const grow = (x: number, z: number, r: number, top: number) => {
    minX = Math.min(minX, x - r);
    maxX = Math.max(maxX, x + r);
    minZ = Math.min(minZ, z - r);
    maxZ = Math.max(maxZ, z + r);
    maxTop = Math.max(maxTop, top);
  };

  let cols = 0;
  let rows = 0;
  let cellStart = new Int32Array(1);
  let cellItems = new Int32Array(0); // box index, or -1 - crown index
  let cellTop = new Float32Array(0); // highest occluder in the cell: a ray above it there passes every item
  let box = new Float64Array(0);
  let stamps = new Int32Array(0);
  let query = 0;

  const each = (visit: (cell: number, item: number) => void) => {
    const span = (item: number, x: number, z: number, r: number) => {
      const i0 = Math.max(0, Math.floor((x - r - minX) / CELL));
      const i1 = Math.min(cols - 1, Math.floor((x + r - minX) / CELL));
      const j0 = Math.max(0, Math.floor((z - r - minZ) / CELL));
      const j1 = Math.min(rows - 1, Math.floor((z + r - minZ) / CELL));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) visit(j * cols + i, item);
    };
    for (let b = 0; b < boxes.length / BOX; b++) span(b, boxes[b * BOX], boxes[b * BOX + 1], Math.hypot(boxes[b * BOX + 4], boxes[b * BOX + 5]));
    for (let c = 0; c < crowns.length / 5; c++) span(-1 - c, crowns[c * 5], crowns[c * 5 + 2], crowns[c * 5 + 3]);
  };
  // the grid in two jobs: how many items each cell holds, then the items
  const countCells = () => {
    cols = Math.max(1, Math.ceil((maxX - minX) / CELL));
    rows = Math.max(1, Math.ceil((maxZ - minZ) / CELL));
    cellStart = new Int32Array(cols * rows + 1);
    each((cell) => cellStart[cell + 1]++);
    for (let k = 1; k < cellStart.length; k++) cellStart[k] += cellStart[k - 1];
  };
  const fillCells = () => {
    cellItems = new Int32Array(cellStart[cellStart.length - 1]);
    cellTop = new Float32Array(cols * rows).fill(-Infinity);
    const fill = cellStart.slice(0, cols * rows);
    each((cell, item) => {
      cellItems[fill[cell]++] = item;
      cellTop[cell] = Math.max(cellTop[cell], item >= 0 ? boxes[item * BOX + 7] : crowns[(-1 - item) * 5 + 1] + crowns[(-1 - item) * 5 + 3]);
    });
    box = Float64Array.from(boxes);
    stamps = new Int32Array(boxes.length / BOX + crowns.length / 5);
  };

  // A box blocks the ray if the ray is still below its top where it enters the box's footprint. Millions of calls at
  // load, so the slabs are written out rather than through a helper.
  const blocksBox = (b: number, x: number, y: number, z: number) => {
    const o = b * BOX;
    const px = x - box[o];
    const pz = z - box[o + 1];
    const c = box[o + 2];
    const s = box[o + 3];
    const lx = px * c - pz * s;
    const lz = px * s + pz * c;
    const dx = box[o + 8];
    const dz = box[o + 9];
    const halfX = box[o + 4];
    const halfZ = box[o + 5];
    let t0 = 0;
    let t1 = Infinity;
    if (Math.abs(dx) < 1e-9) {
      if (Math.abs(lx) > halfX) return false;
    } else {
      const a = (-halfX - lx) / dx;
      const e = (halfX - lx) / dx;
      t0 = Math.max(t0, Math.min(a, e));
      t1 = Math.min(t1, Math.max(a, e));
    }
    if (Math.abs(dz) < 1e-9) {
      if (Math.abs(lz) > halfZ) return false;
    } else {
      const a = (-halfZ - lz) / dz;
      const e = (halfZ - lz) / dz;
      t0 = Math.max(t0, Math.min(a, e));
      t1 = Math.min(t1, Math.max(a, e));
    }
    return t0 <= t1 && y + rise * t0 < box[o + 7] && y + rise * t1 > box[o + 6];
  };

  const crownTransmit = (c: number, x: number, y: number, z: number) => {
    const o = c * 5;
    const ex = crowns[o] - x;
    const ey = crowns[o + 1] - y;
    const ez = crowns[o + 2] - z;
    const along = ex * SUN_DIRECTION.x + ey * SUN_DIRECTION.y + ez * SUN_DIRECTION.z;
    if (along <= 0) return 1;
    const miss2 = ex * ex + ey * ey + ez * ez - along * along;
    return miss2 < crowns[o + 3] * crowns[o + 3] ? crowns[o + 4] : 1;
  };

  const visibility = (x: number, y: number, z: number) => {
    if (maxTop <= y || stamps.length === 0) return 1;
    query++;
    let light = 1;
    const reach = (maxTop - y) / rise;
    // walk the grid cells the ray's footprint crosses, nearest first
    let i = Math.floor((x - minX) / CELL);
    let j = Math.floor((z - minZ) / CELL);
    const stepI = dirX > 0 ? 1 : -1;
    const stepJ = dirZ > 0 ? 1 : -1;
    const nextX = minX + (i + (stepI > 0 ? 1 : 0)) * CELL;
    const nextZ = minZ + (j + (stepJ > 0 ? 1 : 0)) * CELL;
    let tx = Math.abs(dirX) < 1e-9 ? Infinity : (nextX - x) / dirX;
    let tz = Math.abs(dirZ) < 1e-9 ? Infinity : (nextZ - z) / dirZ;
    const dtx = Math.abs(dirX) < 1e-9 ? Infinity : CELL / Math.abs(dirX);
    const dtz = Math.abs(dirZ) < 1e-9 ? Infinity : CELL / Math.abs(dirZ);
    let travelled = 0;
    const boxCount = box.length / BOX;
    while (travelled <= reach) {
      if (i >= 0 && j >= 0 && i < cols && j < rows) {
        const cell = j * cols + i;
        // the ray only rises, so above a cell's highest occluder it passes everything there
        const first = y + rise * travelled < cellTop[cell] ? cellStart[cell] : cellStart[cell + 1];
        for (let k = first; k < cellStart[cell + 1]; k++) {
          const item = cellItems[k];
          const slot = item >= 0 ? item : boxCount - 1 - item;
          if (stamps[slot] === query) continue;
          stamps[slot] = query;
          if (item >= 0) {
            if (blocksBox(item, x, y, z)) return 0;
          } else {
            light *= crownTransmit(-1 - item, x, y, z);
          }
        }
      } else if ((stepI > 0 ? i >= cols : i < 0) || (stepJ > 0 ? j >= rows : j < 0)) {
        break; // left the grid for good
      }
      if (tx < tz) {
        travelled = tx;
        tx += dtx;
        i += stepI;
      } else {
        travelled = tz;
        tz += dtz;
        j += stepJ;
      }
    }
    return light;
  };

  // 0 outside, 1 inside, eased over twice the given distance at each portal
  const covering = (w: number, ease: number) => smoothstep(tunnelFrom - ease, tunnelFrom + ease, w) * (1 - smoothstep(tunnelTo - ease, tunnelTo + ease, w));

  const point = new Vector3();
  const sunAt = (s: number, d: number, height: number) => {
    const w = track.wrap(s);
    if (w >= tunnelFrom && w <= tunnelTo && Math.abs(d) < TUNNEL_HALF_WIDTH) return 0;
    track.toWorld(w, d, point);
    return visibility(point.x, point.y + height, point.z);
  };

  // probe table: rows of s every metre, columns of d
  const columns = (2 * PROBE_SIDE) / PROBE_STEP + 1;
  const count = track.tables.count;
  const table = new Float32Array(count * columns);
  const fillTable = (from: number, to: number) => {
    for (let i = from; i < to; i++) {
      for (let c = 0; c < columns; c++) table[i * columns + c] = sunAt(i, -PROBE_SIDE + c * PROBE_STEP, PROBE_HEIGHT);
    }
  };
  // each column on its own: a moving average twice over, around the lap
  const smoothColumns = (from: number, to: number) => {
    const sums = new Float32Array(count + 1);
    // the prefix sum carried round the lap, for k from -SMOOTH to count + SMOOTH
    const ring = (k: number) => (k < 0 ? sums[k + count] - sums[count] : k >= count ? sums[count] + sums[k - count] : sums[k]);
    for (let c = from; c < to; c++) {
      for (let pass = 0; pass < 2; pass++) {
        for (let i = 0; i < count; i++) sums[i + 1] = sums[i] + table[i * columns + c];
        for (let i = 0; i < count; i++) table[i * columns + c] = (ring(i + SMOOTH + 1) - ring(i - SMOOTH)) / (2 * SMOOTH + 1);
      }
    }
  };

  return {
    addBox(x, z, yaw, width, depth, base, top) {
      const c = Math.cos(yaw);
      const s = Math.sin(yaw);
      boxes.push(x, z, c, s, width / 2, depth / 2, base, top, dirX * c - dirZ * s, dirX * s + dirZ * c);
      grow(x, z, Math.hypot(width, depth) / 2, top);
    },
    addCrown(x, y, z, radius, transmit) {
      crowns.push(x, y, z, radius, transmit);
      grow(x, z, radius, y + radius);
    },
    jobs: () => [
      { label: 'shade', weight: 1, run: countCells },
      { label: 'shade', weight: 1, run: fillCells },
      ...slicedJobs('shade', 64, count, fillTable),
      ...slicedJobs('shade', 3, columns, smoothColumns),
    ],
    visibility,
    sunAt,
    shadeLine(x, z, nx, nz, base, top) {
      if (nx * dirX + nz * dirZ <= 0.02) return 0; // faces away: unlit anyway
      const ox = x + nx * 0.3;
      const oz = z + nz * 0.3;
      if (visibility(ox, top, oz) < 0.5) return top - base;
      let low = base;
      let high = top;
      for (let step = 0; step < 6; step++) {
        const mid = (low + high) / 2;
        if (visibility(ox, mid, oz) < 0.5) low = mid;
        else high = mid;
      }
      return high - base;
    },
    lightAt(s, d, out) {
      const w = track.wrap(s);
      const i = Math.min(count - 2, Math.floor(w));
      const f = w - i;
      const u = (Math.min(PROBE_SIDE, Math.max(-PROBE_SIDE, d)) + PROBE_SIDE) / PROBE_STEP;
      const c = Math.min(columns - 2, Math.floor(u));
      const g = u - c;
      const at = (row: number, col: number) => table[row * columns + col];
      const near = at(i, c) + (at(i, c + 1) - at(i, c)) * g;
      const far = at(i + 1, c) + (at(i + 1, c + 1) - at(i + 1, c)) * g;
      out.tunnel = covering(w, PORTAL);
      out.sky = 1 - (1 - SKY_DEEP) * covering(w, SKY_PORTAL);
      out.sun = (near + (far - near) * f) * (1 - out.tunnel);
      return out;
    },
  };
};
