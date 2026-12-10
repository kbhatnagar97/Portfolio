// The road corridor as a lookup: how far a ground point stands behind the barrier face of a pass of the lap, exact to
// the lap's one metre table. No DOM, so the worlds' placement code and the build's clearance audit share it.
import type { ITrack } from '../contracts';

const SAME_PASS = 60; // metres of lap apart for two road points to count as different passes
const BEYOND = 8; // metres behind the widest barrier face that a lookup still reaches
const KEY_SPAN = 1 << 16; // grid columns per key row: far more cells than any venue spans

/** The road beside a point: the nearest metre of one pass of the lap. */
export interface IPass {
  s: number;
  d: number; // signed lateral offset from the centreline, positive to the driver's left
  clearance: number; // metres behind the barrier face, negative inside it
  y: number; // road height there
}

export interface ICorridor {
  /** The nearest pass of the lap, or with awayFrom the nearest one that is not the pass around that s. False, leaving
   * out untouched, when none lies within reach (the widest barrier plus 8 m). */
  near(x: number, z: number, awayFrom: number | null, out: IPass): boolean;
  /** Metres from the barrier face of any pass other than the one around ownS; Infinity when none is near. */
  otherPass(x: number, z: number, ownS: number): number;
}

export const newPass = (): IPass => ({ s: 0, d: 0, clearance: 0, y: 0 });

export const createCorridor = (track: ITrack): ICorridor => {
  const { tables } = track;
  let widest = 0;
  for (let i = 0; i < tables.count; i++) widest = Math.max(widest, tables.wallLeft[i], tables.wallRight[i]);
  const reach = widest + BEYOND;
  // every metre of centreline by grid cell, a cell as wide as the reach: a lookup reads its cell and the eight around
  const cells = new Map<number, number[]>();
  const keyOf = (column: number, row: number) => column * KEY_SPAN + row;
  for (let i = 0; i < tables.count; i++) {
    const key = keyOf(Math.floor(tables.x[i] / reach), Math.floor(tables.z[i] / reach));
    const cell = cells.get(key);
    if (cell) cell.push(i);
    else cells.set(key, [i]);
  }

  const near = (x: number, z: number, awayFrom: number | null, out: IPass) => {
    const column = Math.floor(x / reach);
    const row = Math.floor(z / reach);
    let best = -1;
    let best2 = reach * reach;
    for (let c = column - 1; c <= column + 1; c++) {
      for (let r = row - 1; r <= row + 1; r++) {
        const cell = cells.get(keyOf(c, r));
        if (!cell) continue;
        for (const i of cell) {
          const dx = x - tables.x[i];
          const dz = z - tables.z[i];
          const d2 = dx * dx + dz * dz;
          if (d2 >= best2 || (awayFrom !== null && Math.abs(track.delta(i, awayFrom)) <= SAME_PASS)) continue;
          best = i;
          best2 = d2;
        }
      }
    }
    if (best < 0) return false;
    const h = tables.heading[best];
    out.s = best;
    out.d = -(x - tables.x[best]) * Math.cos(h) + (z - tables.z[best]) * Math.sin(h);
    out.clearance = Math.sqrt(best2) - (out.d > 0 ? tables.wallLeft[best] : tables.wallRight[best]);
    out.y = tables.y[best];
    return true;
  };

  const scratch = newPass();
  return {
    near,
    otherPass: (x, z, ownS) => (near(x, z, ownS, scratch) ? scratch.clearance : Infinity),
  };
};
