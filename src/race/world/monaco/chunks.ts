// Instances stored by 150 m chunk of track, drawn through one InstancedMesh per archetype. When the set of chunks in
// reach changes, each mesh copies the kept share of every visible chunk into its attributes: one draw call per
// archetype however many chunks are in view, and the tier's density is just a count.
import {
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  Vector3,
  type BufferGeometry,
  type Color,
  type Material,
} from 'three';
import type { IBuildJob } from '../../contracts';
import { slicedJobs } from '../jobs';

export const CHUNK = 150;

export interface IChunkSet {
  readonly count: number;
  readonly visible: Uint8Array;
  chunkOf(s: number): number;
  include(chunk: number, x: number, y: number, z: number, radius: number): void; // grows the chunk's bounds
  /** Marks chunks whose bounds come within reach of the eye; true when the set changed. */
  update(eye: Vector3, reach: number): boolean;
}

export const createChunkSet = (length: number): IChunkSet => {
  const count = Math.ceil(length / CHUNK);
  const bounds = new Float32Array(count * 6).fill(0);
  for (let c = 0; c < count; c++) bounds.set([Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity], c * 6);
  const visible = new Uint8Array(count);
  return {
    count,
    visible,
    chunkOf: (s) => Math.min(count - 1, Math.max(0, Math.floor(s / CHUNK))),
    include(chunk, x, y, z, radius) {
      const o = chunk * 6;
      bounds[o] = Math.min(bounds[o], x - radius);
      bounds[o + 1] = Math.min(bounds[o + 1], y - radius);
      bounds[o + 2] = Math.min(bounds[o + 2], z - radius);
      bounds[o + 3] = Math.max(bounds[o + 3], x + radius);
      bounds[o + 4] = Math.max(bounds[o + 4], y + radius);
      bounds[o + 5] = Math.max(bounds[o + 5], z + radius);
    },
    update(eye, reach) {
      let changed = false;
      for (let c = 0; c < count; c++) {
        const o = c * 6;
        // distance from the eye to the chunk's box
        const dx = Math.max(bounds[o] - eye.x, 0, eye.x - bounds[o + 3]);
        const dy = Math.max(bounds[o + 1] - eye.y, 0, eye.y - bounds[o + 4]);
        const dz = Math.max(bounds[o + 2] - eye.z, 0, eye.z - bounds[o + 5]);
        const inReach = bounds[o] <= bounds[o + 3] && dx * dx + dy * dy + dz * dz < reach * reach ? 1 : 0;
        if (inReach !== visible[c]) {
          visible[c] = inReach;
          changed = true;
        }
      }
      return changed;
    },
  };
};

export interface IExtra {
  readonly name: string;
  readonly size: number;
}

export interface IPacked {
  readonly count: number;
  readonly matrices: Float32Array;
  readonly colours: Float32Array;
  readonly extras: readonly Float32Array[];
  readonly ranks: Float32Array; // order within the chunk over its size: kept while rank < density
}

export interface IChunkedMesh {
  readonly mesh: InstancedMesh;
  add(chunk: number, priority: number, matrix: Matrix4, colour: Color, extras?: readonly number[]): void;
  /** Sorts by chunk, then by priority, nearest the kerb first, over load jobs of a share of the chunks each. */
  sealJobs(label: string, slices: number): IBuildJob[];
  seal(): IPacked; // the same at once, for small meshes
  readonly packed: IPacked | null; // once sealed
  show(visible: Uint8Array, density: number): void;
  dispose(): void;
}

interface IPending {
  readonly priority: number;
  readonly at: number; // where its matrix, colour and extras start in the flat store
}

const byPriority = (a: IPending, b: IPending) => a.priority - b.priority;

/** Where each extra attribute's values start in an instance's concatenated extras. */
const extraStarts = (extras: readonly IExtra[]) => extras.map((_, e) => extras.slice(0, e).reduce((sum, extra) => sum + extra.size, 0));

export const createChunkedMesh = (geometry: BufferGeometry, material: Material, extras: readonly IExtra[] = []): IChunkedMesh => {
  const starts = extraStarts(extras);
  const stride = 19 + extras.reduce((sum, { size }) => sum + size, 0);
  const buckets: IPending[][] = []; // by chunk
  let store: number[] = []; // one flat array rather than small typed arrays per instance, which the collector pays for
  let packed: IPacked | null = null;
  let offsets = new Int32Array(1);
  const mesh = new InstancedMesh(geometry, material, 0);
  mesh.frustumCulled = false; // spread over the city; the chunk set does the culling
  const live: InstancedBufferAttribute[] = [];
  const sealJobs = (label: string, slices: number): IBuildJob[] => {
    // shown only once the last job is done, so a frame in between never reads a half built mesh
    let sealing: IPacked | null = null;
    const begin = () => {
      const chunks = buckets.length;
      offsets = new Int32Array(chunks + 1);
      for (let c = 0; c < chunks; c++) offsets[c + 1] = offsets[c] + buckets[c].length;
      const count = offsets[chunks];
      const ranks = new Float32Array(count);
      sealing = { count, matrices: new Float32Array(count * 16), colours: new Float32Array(count * 3), extras: extras.map(({ size }) => new Float32Array(count * size)), ranks };
    };
    const sort = (from: number, to: number) => {
      const { matrices, colours, extras: extraArrays, ranks } = sealing!;
      for (let c = from; c < to; c++) {
        const bucket = buckets[c].sort(byPriority);
        for (let n = 0; n < bucket.length; n++) {
          const at = bucket[n].at;
          const i = offsets[c] + n;
          for (let k = 0; k < 16; k++) matrices[i * 16 + k] = store[at + k];
          for (let k = 0; k < 3; k++) colours[i * 3 + k] = store[at + 16 + k];
          for (let e = 0; e < extras.length; e++) {
            const size = extras[e].size;
            for (let k = 0; k < size; k++) extraArrays[e][i * size + k] = store[at + 19 + starts[e] + k];
          }
          ranks[i] = n / bucket.length;
        }
      }
    };
    const finish = () => {
      const count = sealing!.count;
      buckets.length = 0;
      store = [];
      // the mesh's own buffers hold the visible share; capacity for everything so a change never reallocates
      mesh.instanceMatrix = new InstancedBufferAttribute(new Float32Array(count * 16), 16);
      mesh.instanceColor = new InstancedBufferAttribute(new Float32Array(count * 3), 3);
      live.length = 0;
      extras.forEach(({ name, size }) => {
        const attribute = new InstancedBufferAttribute(new Float32Array(count * size), size);
        geometry.setAttribute(name, attribute);
        live.push(attribute);
      });
      mesh.count = 0;
      packed = sealing;
    };
    return [{ label, weight: 1, run: begin }, ...slicedJobs(label, slices, () => buckets.length, sort), { label, weight: 1, run: finish }];
  };
  return {
    mesh,
    add(chunk, priority, matrix, colour, values = []) {
      while (buckets.length <= chunk) buckets.push([]);
      buckets[chunk].push({ priority, at: store.length });
      for (let k = 0; k < 16; k++) store.push(matrix.elements[k]);
      store.push(colour.r, colour.g, colour.b);
      for (let k = 19; k < stride; k++) store.push(values[k - 19] ?? 0);
    },
    sealJobs,
    seal() {
      for (const job of sealJobs('', 1)) void job.run();
      return packed!;
    },
    get packed() {
      return packed;
    },
    show(visible, density) {
      if (!packed) return;
      let n = 0;
      const chunks = offsets.length - 1;
      for (let c = 0; c < Math.min(chunks, visible.length); c++) {
        if (!visible[c]) continue;
        const from = offsets[c];
        const keep = Math.ceil((offsets[c + 1] - from) * density);
        if (keep === 0) continue;
        mesh.instanceMatrix.array.set(packed.matrices.subarray(from * 16, (from + keep) * 16), n * 16);
        mesh.instanceColor?.array.set(packed.colours.subarray(from * 3, (from + keep) * 3), n * 3);
        extras.forEach(({ size }, e) => live[e].array.set(packed!.extras[e].subarray(from * size, (from + keep) * size), n * size));
        n += keep;
      }
      mesh.count = n;
      const mark = (attribute: InstancedBufferAttribute) => {
        attribute.clearUpdateRanges();
        attribute.addUpdateRange(0, n * attribute.itemSize);
        attribute.needsUpdate = true;
      };
      mark(mesh.instanceMatrix);
      if (mesh.instanceColor) mark(mesh.instanceColor);
      live.forEach(mark);
    },
    dispose() {
      mesh.dispose();
    },
  };
};

/** Static mesh over packed instances plus any extra instances, for copies that are never compacted. */
export const createPackedMesh = (geometry: BufferGeometry, material: Material, parts: readonly IPacked[], extras: readonly IExtra[]) => {
  const count = parts.reduce((sum, part) => sum + part.count, 0);
  const mesh = new InstancedMesh(geometry, material, count);
  mesh.frustumCulled = false;
  mesh.instanceColor = new InstancedBufferAttribute(new Float32Array(count * 3), 3);
  const extraArrays = extras.map(({ size }) => new Float32Array(count * size));
  const ranks = new Float32Array(count);
  let n = 0;
  for (const part of parts) {
    mesh.instanceMatrix.array.set(part.matrices, n * 16);
    mesh.instanceColor.array.set(part.colours, n * 3);
    extras.forEach(({ size }, e) => extraArrays[e].set(part.extras[e], n * size));
    ranks.set(part.ranks, n);
    n += part.count;
  }
  extras.forEach(({ name, size }, e) => geometry.setAttribute(name, new InstancedBufferAttribute(extraArrays[e], size)));
  geometry.setAttribute('aRank', new InstancedBufferAttribute(ranks, 1));
  return mesh;
};

/** Packs loose instances that belong to no chunk, such as the hillside blanket, in the same layout. */
export const packLoose = (items: readonly { matrix: Matrix4; colour: Color; extras: readonly number[] }[], extras: readonly IExtra[], rank: number): IPacked => {
  const starts = extraStarts(extras);
  const count = items.length;
  const matrices = new Float32Array(count * 16);
  const colours = new Float32Array(count * 3);
  const extraArrays = extras.map(({ size }) => new Float32Array(count * size));
  items.forEach((item, i) => {
    matrices.set(item.matrix.elements, i * 16);
    colours.set([item.colour.r, item.colour.g, item.colour.b], i * 3);
    extras.forEach(({ size }, e) => extraArrays[e].set(item.extras.slice(starts[e], starts[e] + size), i * size));
  });
  return { count, matrices, colours, extras: extraArrays, ranks: new Float32Array(count).fill(rank) };
};
