// Vertex data for the lap wide ribbons. Each chunk job fills its own part; the parts then join in s order, so a
// chunk is one contiguous index range and IRoad.update can draw a run of chunks as one geometry group.
import { BufferAttribute, BufferGeometry } from 'three';

/** Attribute names and item sizes, in vertex order; position and normal always come first. */
export type TLayout = readonly (readonly [string, number])[];

export interface IPart {
  readonly layout: TLayout;
  readonly data: number[][]; // one array per layout entry
  readonly index: number[];
  count: number;
}

export interface ISealedPart {
  readonly arrays: readonly Float32Array[];
  readonly index: Uint32Array;
  readonly count: number;
}

export interface IJoined {
  readonly geometry: BufferGeometry;
  readonly starts: Int32Array; // first index of each part
  readonly counts: Int32Array; // index count of each part
}

export const createPart = (layout: TLayout): IPart => ({ layout, data: layout.map(() => []), index: [], count: 0 });

/** Appends one vertex; values follow the layout, entry by entry. Returns its index. */
export const vertex = (part: IPart, values: readonly number[]) => {
  let o = 0;
  for (let a = 0; a < part.layout.length; a++) {
    const target = part.data[a];
    for (let c = 0; c < part.layout[a][1]; c++) target.push(values[o++]);
  }
  return part.count++;
};

/** The quad a b c d as two triangles, wound so the face agrees with vertex a's normal (lighting stays right on DoubleSide). */
export const quad = (part: IPart, a: number, b: number, c: number, d: number) => {
  const p = part.data[0];
  const n = part.data[1];
  // the diagonals' cross product survives a collapsed edge, where one triangle's own normal would not
  const [ux, uy, uz] = [p[c * 3] - p[a * 3], p[c * 3 + 1] - p[a * 3 + 1], p[c * 3 + 2] - p[a * 3 + 2]];
  const [vx, vy, vz] = [p[d * 3] - p[b * 3], p[d * 3 + 1] - p[b * 3 + 1], p[d * 3 + 2] - p[b * 3 + 2]];
  const facing = (uy * vz - uz * vy) * n[a * 3] + (uz * vx - ux * vz) * n[a * 3 + 1] + (ux * vy - uy * vx) * n[a * 3 + 2];
  if (facing >= 0) part.index.push(a, b, c, a, c, d);
  else part.index.push(a, c, b, a, d, c);
};

export const seal = (part: IPart): ISealedPart => ({
  arrays: part.data.map((values) => Float32Array.from(values)),
  index: Uint32Array.from(part.index),
  count: part.count,
});

export interface IJoin {
  readonly joined: IJoined;
  /** Copies parts from up to (not including) to into place; every part must be copied before the geometry is drawn. */
  copy(from: number, to: number): void;
}

/** One geometry from the parts in order, filled a few parts per call so no load job runs long. */
export const startJoin = (parts: readonly ISealedPart[], layout: TLayout): IJoin => {
  const starts = new Int32Array(parts.length);
  const counts = new Int32Array(parts.length);
  const bases = new Int32Array(parts.length + 1); // first vertex of each part
  let indices = 0;
  parts.forEach((part, k) => {
    starts[k] = indices;
    counts[k] = part.index.length;
    indices += part.index.length;
    bases[k + 1] = bases[k] + part.count;
  });
  const index = new Uint32Array(indices);
  const arrays = layout.map(([, size]) => new Float32Array(bases[parts.length] * size));
  const geometry = new BufferGeometry();
  layout.forEach(([name, size], a) => geometry.setAttribute(name, new BufferAttribute(arrays[a], size)));
  geometry.setIndex(new BufferAttribute(index, 1));
  return {
    joined: { geometry, starts, counts },
    copy(from, to) {
      for (let k = from; k < to; k++) {
        const part = parts[k];
        for (let i = 0; i < part.index.length; i++) index[starts[k] + i] = part.index[i] + bases[k];
        for (let a = 0; a < layout.length; a++) arrays[a].set(part.arrays[a], bases[k] * layout[a][1]);
      }
    },
  };
};
