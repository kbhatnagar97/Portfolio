// A small mesh builder for the city and the structures: walls along outlines with uv in metres for the facade shader,
// flat caps, quads and footprints, with per vertex colour and any extra attributes.
import { Box3, BufferAttribute, BufferGeometry, Float32BufferAttribute, ShapeUtils, Sphere, Vector2, Vector3, type Color } from 'three';
import type { IBuildJob } from '../contracts';
import { slicedJobs } from './jobs';

export type TPoint = readonly [number, number];
export type TVec3 = readonly [number, number, number];

/** What every vertex of a part carries besides its place: colour and the builder's extra attributes, in order. */
export interface IPaint {
  readonly colour: Color;
  readonly extras: readonly number[];
}

export interface IBuilder {
  readonly vertexCount: number;
  readonly indexCount: number; // so far: a draw range that ends after the parts pushed until now
  /** One vertex; returns its index. */
  vertex(x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, v: number, paint: IPaint): number;
  triangle(a: number, b: number, c: number): void;
  build(): BufferGeometry;
  /** The same over load jobs that each copy a share of the vertices, for a builder of many thousands. */
  buildJobs(label: string, slices: number, done: (geometry: BufferGeometry) => void): IBuildJob[];
}

export const createBuilder = (extras: readonly { readonly name: string; readonly size: number }[] = []): IBuilder => {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const colours: number[] = [];
  const extraValues = extras.map(() => [] as number[]);
  const index: number[] = [];
  let count = 0;
  const attributes = [
    { name: 'position', size: 3, values: positions },
    { name: 'normal', size: 3, values: normals },
    { name: 'uv', size: 2, values: uvs },
    { name: 'color', size: 3, values: colours },
    ...extras.map(({ name, size }, e) => ({ name, size, values: extraValues[e] })),
  ];
  return {
    get vertexCount() {
      return count;
    },
    get indexCount() {
      return index.length;
    },
    vertex(x, y, z, nx, ny, nz, u, v, paint) {
      positions.push(x, y, z);
      normals.push(nx, ny, nz);
      uvs.push(u, v);
      colours.push(paint.colour.r, paint.colour.g, paint.colour.b);
      // plain loops: this runs for every vertex of every landmark
      for (let e = 0, at = 0; e < extras.length; at += extras[e].size, e++) {
        for (let k = 0; k < extras[e].size; k++) extraValues[e].push(paint.extras[at + k] ?? 0);
      }
      return count++;
    },
    triangle(a, b, c) {
      index.push(a, b, c);
    },
    build() {
      const geometry = new BufferGeometry();
      for (const { name, size, values } of attributes) geometry.setAttribute(name, new Float32BufferAttribute(values, size));
      geometry.setIndex(index);
      geometry.computeBoundingSphere();
      return geometry;
    },
    buildJobs(label, slices, done) {
      let arrays: Float32Array[] = [];
      let triangles = new Uint32Array(0);
      const box = new Box3();
      const corner = new Vector3();
      return [
        {
          label,
          weight: 1,
          run: () => {
            arrays = attributes.map(({ size }) => new Float32Array(count * size));
            triangles = new Uint32Array(index.length);
          },
        },
        ...slicedJobs(label, slices, () => count, (from, to) => {
          attributes.forEach(({ size, values }, a) => {
            const array = arrays[a];
            for (let i = from * size; i < to * size; i++) array[i] = values[i];
          });
          for (let i = from * 3; i < to * 3; i += 3) box.expandByPoint(corner.fromArray(positions, i));
          // the index in step, a share of the triangles for each share of the vertices
          for (let i = Math.floor((index.length * from) / count); i < Math.floor((index.length * to) / count); i++) triangles[i] = index[i];
        }),
        {
          label,
          weight: 1,
          run: () => {
            const geometry = new BufferGeometry();
            attributes.forEach(({ name, size }, a) => geometry.setAttribute(name, new BufferAttribute(arrays[a], size)));
            geometry.setIndex(new BufferAttribute(triangles, 1));
            geometry.boundingSphere = box.getBoundingSphere(new Sphere()); // the box's sphere: a pass less than the tightest
            done(geometry);
          },
        },
      ];
    },
  };
};

export interface IWallOptions {
  readonly open?: boolean; // the outline is a polyline, not a loop
  readonly rows?: number; // splits the wall into bands, so baked sunlight has vertices to land on
  readonly step?: number; // splits long walls into pieces at most this long, for the same reason
  readonly v0?: number; // v at the base, so storeys line up when a wall is built in parts
  readonly bay?: number; // stretches u so each run of wall between corners holds whole window bays
}

const CREASE = Math.cos(Math.PI / 6); // corners sharper than 30 degrees end a run of wall

/** Vertical walls along an outline (counter clockwise seen from above, so normals face out); u runs along the
 * outline in metres, v up from the base. Gentle corners (curved strips, round towers) share normals and carry u on,
 * so windows run round them; sharp corners start a new run. */
export const walls = (builder: IBuilder, outline: readonly TPoint[], base: number, top: number, paint: IPaint, options: IWallOptions = {}) => {
  const { open = false, rows = 1, step = 0, v0 = 0, bay = 0 } = options;
  const n = outline.length;
  const segments = open ? n - 1 : n;
  const at = (i: number) => outline[((i % n) + n) % n];
  const sides = Array.from({ length: segments }, (_, i) => {
    const [ax, az] = at(i);
    const [bx, bz] = at(i + 1);
    const length = Math.hypot(bx - ax, bz - az) || 1;
    return { nx: -(bz - az) / length, nz: (bx - ax) / length, length };
  });
  // soft[i]: the corner where segment i starts is gentle, so the wall runs on through it
  const soft = sides.map((side, i) => {
    if (open && i === 0) return false;
    const before = sides[(i - 1 + segments) % segments];
    return before.nx * side.nx + before.nz * side.nz > CREASE;
  });
  const softAt = (i: number) => !(open && i >= segments) && soft[i % segments];
  const normalAt = (i: number, own: number) => {
    const side = sides[own];
    if (!softAt(i)) return [side.nx, side.nz] as const;
    const before = sides[(i - 1 + segments) % segments];
    const after = sides[i % segments];
    const length = Math.hypot(before.nx + after.nx, before.nz + after.nz) || 1;
    return [(before.nx + after.nx) / length, (before.nz + after.nz) / length] as const;
  };
  const first = Math.max(0, soft.indexOf(false)); // a loop that is soft all round is one run from anywhere
  const runs: number[][] = [];
  for (let k = 0; k < segments; k++) {
    const i = (first + k) % segments;
    if (k === 0 || !soft[i]) runs.push([]);
    runs[runs.length - 1].push(i);
  }
  for (const run of runs) {
    const total = run.reduce((sum, i) => sum + sides[i].length, 0);
    const scale = bay > 0 ? (Math.max(1, Math.round(total / bay)) * bay) / total : 1;
    let u = 0;
    for (const i of run) {
      const [ax, az] = at(i);
      const [bx, bz] = at(i + 1);
      const [nax, naz] = normalAt(i, i);
      const [nbx, nbz] = normalAt(i + 1, i);
      const length = sides[i].length * scale;
      const pieces = step > 0 ? Math.max(1, Math.ceil(sides[i].length / step)) : 1;
      let below: number[] | null = null;
      for (let r = 0; r <= rows; r++) {
        const y = base + ((top - base) * r) / rows;
        const line: number[] = [];
        for (let p = 0; p <= pieces; p++) {
          const t = p / pieces;
          const nx = nax + (nbx - nax) * t;
          const nz = naz + (nbz - naz) * t;
          const nl = Math.hypot(nx, nz) || 1;
          line.push(builder.vertex(ax + (bx - ax) * t, y, az + (bz - az) * t, nx / nl, 0, nz / nl, u + length * t, v0 + y - base, paint));
        }
        if (below) {
          for (let p = 0; p < pieces; p++) {
            builder.triangle(below[p], below[p + 1], line[p + 1]);
            builder.triangle(below[p], line[p + 1], line[p]);
          }
        }
        below = line;
      }
      u += length;
    }
  }
};

const QUAD_FACES = [
  [0, 1, 2],
  [0, 2, 3],
];
const convexQuad = (outline: readonly TPoint[]) => {
  let sign = 0;
  for (let i = 0; i < 4; i++) {
    const [ax, az] = outline[i];
    const [bx, bz] = outline[(i + 1) % 4];
    const [cx, cz] = outline[(i + 2) % 4];
    const turn = (bx - ax) * (cz - bz) - (bz - az) * (cx - bx);
    if (turn * sign < 0) return false;
    if (turn !== 0) sign = turn;
  }
  return true;
};

/** A flat horizontal polygon facing up (or down), uv in metres. */
export const cap = (builder: IBuilder, outline: readonly TPoint[], y: number, paint: IPaint, down = false) => {
  // boxes and rectangles skip the general triangulation, the bulk of the load time spent on small parts
  const faces = outline.length === 4 && convexQuad(outline) ? QUAD_FACES : ShapeUtils.triangulateShape(outline.map(([x, z]) => new Vector2(x, z)), []);
  const first = builder.vertexCount;
  for (const [x, z] of outline) builder.vertex(x, y, z, 0, down ? -1 : 1, 0, x, z, paint);
  // triangulateShape winds in the plane's own sense; pick the order that faces the wanted way
  for (const [a, b, c] of faces) {
    const [ax, az] = outline[a];
    const [bx, bz] = outline[b];
    const [cx, cz] = outline[c];
    const upward = (bx - ax) * (cz - az) - (bz - az) * (cx - ax) < 0;
    if (upward !== down) builder.triangle(first + a, first + b, first + c);
    else builder.triangle(first + a, first + c, first + b);
  }
};

const edgeA = new Vector3();
const edgeB = new Vector3();
const faceNormal = new Vector3();

type TQuadUvs = readonly [TPoint, TPoint, TPoint, TPoint];
const NO_UVS: TQuadUvs = [[0, 0], [0, 0], [0, 0], [0, 0]];

/** A flat four cornered face, wound to face along the given normal; uv 0 unless given, for vertex coloured parts. */
export const quad = (builder: IBuilder, corners: readonly [TVec3, TVec3, TVec3, TVec3], normal: TVec3, paint: IPaint, uvs: TQuadUvs = NO_UVS) => {
  const [a, b, c] = corners;
  edgeA.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  edgeB.set(c[0] - a[0], c[1] - a[1], c[2] - a[2]);
  const facing = faceNormal.crossVectors(edgeA, edgeB).dot(edgeA.set(normal[0], normal[1], normal[2])) > 0;
  const [i, j, k, l] = corners.map(([x, y, z], n) => builder.vertex(x, y, z, normal[0], normal[1], normal[2], uvs[n][0], uvs[n][1], paint));
  if (facing) {
    builder.triangle(i, j, k);
    builder.triangle(i, k, l);
  } else {
    builder.triangle(i, k, j);
    builder.triangle(i, l, k);
  }
};

const strutAlong = new Vector3();
const strutAcross = new Vector3();
const strutUp = new Vector3();
const UP = new Vector3(0, 1, 0);
const STRUT_SIDES = [[1, -1, 1, 1], [1, 1, -1, 1], [-1, 1, -1, -1], [-1, -1, 1, -1]] as const;

/** A square strut between two points, size0 across at the first and size1 at the second, its four long faces; uv in
 * metres across and along it, for pattern shaders. */
export const strut = (builder: IBuilder, from: TVec3, to: TVec3, size0: number, size1: number, paint: IPaint) => {
  strutAlong.set(to[0] - from[0], to[1] - from[1], to[2] - from[2]);
  const length = strutAlong.length();
  strutAlong.divideScalar(length || 1);
  strutAcross.crossVectors(UP, strutAlong);
  if (strutAcross.lengthSq() < 1e-6) strutAcross.set(1, 0, 0);
  strutAcross.normalize();
  strutUp.crossVectors(strutAlong, strutAcross);
  const corner = (end: TVec3, half: number, a: number, b: number): TVec3 => [
    end[0] + (strutAcross.x * a + strutUp.x * b) * half,
    end[1] + (strutAcross.y * a + strutUp.y * b) * half,
    end[2] + (strutAcross.z * a + strutUp.z * b) * half,
  ];
  const [h0, h1] = [size0 / 2, size1 / 2];
  for (const [a0, b0, a1, b1] of STRUT_SIDES) {
    const normal: TVec3 = [
      (strutAcross.x * (a0 + a1) + strutUp.x * (b0 + b1)) / 2,
      (strutAcross.y * (a0 + a1) + strutUp.y * (b0 + b1)) / 2,
      (strutAcross.z * (a0 + a1) + strutUp.z * (b0 + b1)) / 2,
    ];
    quad(builder, [corner(from, h0, a0, b0), corner(from, h0, a1, b1), corner(to, h1, a1, b1), corner(to, h1, a0, b0)], normal, paint, [[-h0, 0], [h0, 0], [h1, length], [-h1, length]]);
  }
};

/** A ball of rings and segments, uv running once round it and from its foot to its top. */
export const ball = (builder: IBuilder, centre: TVec3, radius: number, paint: IPaint, rings = 10, segments = 18) => {
  const first = builder.vertexCount;
  for (let r = 0; r <= rings; r++) {
    const lat = -Math.PI / 2 + (Math.PI * r) / rings;
    for (let k = 0; k <= segments; k++) {
      const lon = (Math.PI * 2 * k) / segments;
      const [nx, ny, nz] = [Math.cos(lat) * Math.cos(lon), Math.sin(lat), Math.cos(lat) * Math.sin(lon)];
      builder.vertex(centre[0] + radius * nx, centre[1] + radius * ny, centre[2] + radius * nz, nx, ny, nz, k / segments, r / rings, paint);
    }
  }
  for (let r = 0; r < rings; r++) {
    for (let k = 0; k < segments; k++) {
      const a = first + r * (segments + 1) + k;
      const b = a + segments + 1;
      builder.triangle(a, b, a + 1);
      builder.triangle(a + 1, b, b + 1);
    }
  }
};

/** A point given in a footprint's own frame (+Z its front), in world x and z, as rectangle() lays corners out. */
export const localPoint = (x: number, z: number, yaw: number, lx: number, lz: number): TPoint => {
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  return [x + lx * c + lz * s, z - lx * s + lz * c];
};

/** A circle's outline, counter clockwise from above. */
export const circle = (x: number, z: number, radius: number, steps = 24): TPoint[] =>
  counterClockwise(Array.from({ length: steps }, (_, k): TPoint => [x + radius * Math.cos((k / steps) * Math.PI * 2), z + radius * Math.sin((k / steps) * Math.PI * 2)]));

/** Corners of an oriented rectangle, counter clockwise from above; local +Z of the yaw is the front. */
export const rectangle = (x: number, z: number, yaw: number, width: number, depth: number): TPoint[] => {
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  const corner = (lx: number, lz: number): TPoint => [x + lx * c + lz * s, z - lx * s + lz * c];
  return [corner(-width / 2, depth / 2), corner(width / 2, depth / 2), corner(width / 2, -depth / 2), corner(-width / 2, -depth / 2)];
};

/** The outline moved outward by a margin (inward when negative), corners mitred; counter clockwise in and out. */
export const grow = (outline: readonly TPoint[], margin: number): TPoint[] =>
  outline.map(([x, z], i) => {
    const [px, pz] = outline[(i + outline.length - 1) % outline.length];
    const [nx, nz] = outline[(i + 1) % outline.length];
    const la = Math.hypot(x - px, z - pz) || 1;
    const lb = Math.hypot(nx - x, nz - z) || 1;
    // outward normals of the two edges meeting here
    const ax = -(z - pz) / la;
    const az = (x - px) / la;
    const bx = -(nz - z) / lb;
    const bz = (nx - x) / lb;
    const mx = ax + bx;
    const mz = az + bz;
    const scale = margin / Math.max(0.3, (mx * ax + mz * az) / (Math.hypot(mx, mz) || 1)) / (Math.hypot(mx, mz) || 1);
    return [x + mx * scale, z + mz * scale] as const;
  });

/** Makes an outline counter clockwise seen from above (x east, z south), the winding walls() expects. */
export const counterClockwise = (outline: readonly TPoint[]): TPoint[] => {
  let area = 0;
  for (let i = 0; i < outline.length; i++) {
    const [ax, az] = outline[i];
    const [bx, bz] = outline[(i + 1) % outline.length];
    area += ax * bz - bx * az;
  }
  // with z pointing south, a positive shoelace sum runs clockwise on the map
  return area > 0 ? [...outline].reverse() : [...outline];
};
