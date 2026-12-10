// Build time geometry tools for the car: one parametric surface for every curved panel (car-realism 5.1),
// a lathe for wheels, bevelled plates and round edged slabs for flat parts, airfoil sections, monotone station tables
// and merging.
import { BufferAttribute, BufferGeometry, ExtrudeGeometry, Shape, ShapeUtils, Vector2, Vector3 } from 'three';

export type TRingPoint = (v: number, out: Vector3) => void;
/** A surface as a family of rings: ring(u) returns the point on that ring at v in [0, 1). */
export type TRing = (u: number) => TRingPoint;

export interface ISurfaceOptions {
  readonly closedU?: boolean; // the spine loops back on itself
  readonly closedV?: boolean; // each ring loops; true by default
  readonly flip?: boolean; // normals face the other side
  readonly uRange?: readonly [number, number]; // where the spine exists, when these rows are one slice of it
}

const pA = new Vector3();
const pB = new Vector3();
const du = new Vector3();
const dv = new Vector3();
const nScratch = new Vector3();

export const clamp = (x: number, lo: number, hi: number) => (x < lo ? lo : x > hi ? hi : x);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const smoothstep = (e0: number, e1: number, x: number) => {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
};
/** Superellipse coordinate: sign(c) |c|^(2/n). */
export const se = (c: number, n: number) => Math.sign(c) * Math.abs(c) ** (2 / n);

export const steps = (count: number, from = 0, to = 1): number[] => {
  const out: number[] = [];
  for (let i = 0; i <= count; i++) out.push(from + ((to - from) * i) / count);
  return out;
};

/** Segment count scaled by the load detail; triangles then scale linearly with carDetail. */
export const detailed = (count: number, detail: number, minimum = 3) =>
  Math.max(minimum, Math.round(count * Math.sqrt(detail)));

/** Segments around a lathe: its profile keeps every point, so the turns alone carry the linear scaling. */
export const around = (count: number, detail: number, minimum: number) => Math.max(minimum, Math.round(count * detail));

/** Grid surface with analytic (finite difference) normals and no seam artefacts; uv holds (v, u). */
export const surface = (ring: TRing, us: readonly number[], vSegments: number, options: ISurfaceOptions = {}) => {
  const closedV = options.closedV ?? true;
  const closedU = options.closedU ?? false;
  const flip = options.flip ?? false;
  const rows = us.length;
  const cols = vSegments + 1;
  const position = new Float32Array(rows * cols * 3);
  const normal = new Float32Array(rows * cols * 3);
  const uv = new Float32Array(rows * cols * 2);
  const u0 = us[0];
  const u1 = us[rows - 1];
  const span = u1 - u0;
  const eu = span * 1e-4;
  const lo = options.uRange?.[0] ?? u0;
  const hi = options.uRange?.[1] ?? u1;
  const atU = (u: number) => (closedU ? u0 + (((u - u0) % span) + span) % span : clamp(u, lo, hi));
  const atV = (v: number) => (closedV ? v - Math.floor(v) : clamp(v, 0, 1));

  const normalAt = (here: TRingPoint, ahead: TRingPoint, behind: TRingPoint, v: number, out: Vector3) => {
    ahead(atV(v), pA);
    behind(atV(v), pB);
    du.subVectors(pA, pB);
    here(atV(v + 1e-4), pA);
    here(atV(v - 1e-4), pB);
    dv.subVectors(pA, pB);
    out.crossVectors(du, dv);
    if (flip) out.negate();
    return out.lengthSq();
  };

  for (let i = 0; i < rows; i++) {
    const u = us[i];
    const here = ring(u);
    const ahead = ring(atU(u + eu));
    const behind = ring(atU(u - eu));
    for (let j = 0; j < cols; j++) {
      const v = j / vSegments;
      const k = i * cols + j;
      here(atV(v), nScratch);
      position[k * 3] = nScratch.x;
      position[k * 3 + 1] = nScratch.y;
      position[k * 3 + 2] = nScratch.z;
      uv[k * 2] = v;
      uv[k * 2 + 1] = span === 0 ? 0 : (u - u0) / span;
      if (normalAt(here, ahead, behind, v, nScratch) < 1e-24) {
        // the surface pinches to a point here, a ring shrunk to a cap or every ring meeting at one pole: a zero normal
        // turns into NaN in the shader, so take the normal from just inside the surface instead
        const inward = atU(u + (i < rows / 2 ? 1 : -1) * span * 2e-3);
        if (normalAt(ring(inward), ring(atU(inward + eu)), ring(atU(inward - eu)), v, nScratch) < 1e-24) {
          normalAt(here, ahead, behind, v + (j < cols / 2 ? 2e-3 : -2e-3), nScratch);
        }
      }
      nScratch.normalize();
      normal[k * 3] = nScratch.x;
      normal[k * 3 + 1] = nScratch.y;
      normal[k * 3 + 2] = nScratch.z;
    }
  }

  const indexCount = (rows - 1) * (cols - 1) * 6;
  const index = rows * cols > 65535 ? new Uint32Array(indexCount) : new Uint16Array(indexCount);
  let w = 0;
  for (let i = 0; i < rows - 1; i++) {
    for (let j = 0; j < cols - 1; j++) {
      const a = i * cols + j;
      const b = a + cols;
      index[w++] = a;
      index[w++] = flip ? a + 1 : b;
      index[w++] = flip ? b : a + 1;
      index[w++] = b;
      index[w++] = flip ? a + 1 : b + 1;
      index[w++] = flip ? b + 1 : a + 1;
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(position, 3));
  geometry.setAttribute('normal', new BufferAttribute(normal, 3));
  geometry.setAttribute('uv', new BufferAttribute(uv, 2));
  geometry.setIndex(new BufferAttribute(index, 1));
  return geometry;
};

/** Superellipsoid along X with half extents (ax, ay, az): n1 squares off the ends, n2 the cross section. */
export const blob = (ax: number, ay: number, az: number, n1: number, n2: number, rows: number, segments: number) =>
  surface(
    (lat) => {
      const x = ax * se(Math.sin(lat), n1);
      const c = se(Math.cos(lat), n1);
      return (v, out) => {
        const lon = Math.PI / 2 + 2 * Math.PI * v;
        out.set(x, ay * c * se(Math.sin(lon), n2), az * c * se(Math.cos(lon), n2));
      };
    },
    steps(rows, -Math.PI / 2, Math.PI / 2),
    segments,
  );

/** Moves every vertex inward along its normal: shadow casters sit just inside the surfaces that receive. */
export const shrink = (geometry: BufferGeometry, distance: number) => {
  const p = geometry.getAttribute('position');
  const n = geometry.getAttribute('normal');
  for (let i = 0; i < p.count; i++) {
    p.setXYZ(i, p.getX(i) - n.getX(i) * distance, p.getY(i) - n.getY(i) * distance, p.getZ(i) - n.getZ(i) * distance);
  }
  return geometry;
};

export interface IProfilePoint {
  readonly r: number; // radius from the axle
  readonly a: number; // axial, positive toward the outer face of the wheel
  readonly v: number; // texture v
  readonly sharp?: boolean; // crease: the vertex is split with one normal per side
  readonly tag?: number; // copied into the aTag attribute
}

/** Revolves a profile about the X axis; side -1 builds the mirror image for the left of the car. */
export const lathe = (profile: readonly IProfilePoint[], segments: number, side: 1 | -1) => {
  type TRow = { r: number; a: number; nr: number; na: number; v: number; tag: number; joinNext: boolean };
  const rows: TRow[] = [];
  const last = profile.length - 1;
  const normal2 = (ta: number, tr: number) => {
    const l = Math.hypot(ta, tr) || 1;
    return { na: tr / l, nr: -ta / l };
  };
  profile.forEach((p, i) => {
    const prev = profile[Math.max(0, i - 1)];
    const next = profile[Math.min(last, i + 1)];
    const tag = p.tag ?? 0;
    if (p.sharp && i > 0 && i < last) {
      const inN = normal2(p.a - prev.a, p.r - prev.r);
      const outN = normal2(next.a - p.a, next.r - p.r);
      rows.push({ r: p.r, a: p.a, ...inN, v: p.v, tag, joinNext: false });
      rows.push({ r: p.r, a: p.a, ...outN, v: p.v, tag: next.tag ?? tag, joinNext: true });
    } else {
      rows.push({ r: p.r, a: p.a, ...normal2(next.a - prev.a, next.r - prev.r), v: p.v, tag, joinNext: true });
    }
  });
  const cols = segments + 1;
  const count = rows.length * cols;
  const position = new Float32Array(count * 3);
  const normal = new Float32Array(count * 3);
  const uv = new Float32Array(count * 2);
  const tags = new Float32Array(count);
  rows.forEach((row, i) => {
    for (let k = 0; k < cols; k++) {
      const phi = (2 * Math.PI * k) / segments;
      const c = Math.cos(phi);
      const s = Math.sin(phi);
      const n = i * cols + k;
      position.set([side * row.a, row.r * c, row.r * s], n * 3);
      normal.set([side * row.na, row.nr * c, row.nr * s], n * 3);
      uv.set([k / segments, row.v], n * 2);
      tags[n] = row.tag;
    }
  });
  const index: number[] = [];
  for (let i = 0; i < rows.length - 1; i++) {
    if (!rows[i].joinNext) continue;
    for (let k = 0; k < segments; k++) {
      const a = i * cols + k;
      const b = a + cols;
      index.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(position, 3));
  geometry.setAttribute('normal', new BufferAttribute(normal, 3));
  geometry.setAttribute('uv', new BufferAttribute(uv, 2));
  geometry.setAttribute('aTag', new BufferAttribute(tags, 1));
  geometry.setIndex(index);
  return orient(geometry);
};

export type TPlane = 'zy' | 'xz' | 'xy';

/** Rectangle outline for plate. */
export const rect = (p0: number, q0: number, p1: number, q1: number): [number, number][] => [
  [p0, q0],
  [p1, q0],
  [p1, q1],
  [p0, q1],
];

/** The outline in the shape's own (x, y): the turn that lays a shape onto 'zy' or 'xz' flips one axis, so undo it. */
const shapeOutline = (outline: readonly (readonly [number, number])[], plane: TPlane) =>
  outline.map(([p, q]) => (plane === 'zy' ? ([-p, q] as const) : plane === 'xz' ? ([p, -q] as const) : ([p, q] as const)));

/** Rounded outline as a Shape: each corner is cut back by radius and rounded with a quadratic curve. */
const roundedShape = (outline: readonly (readonly [number, number])[], radius: number) => {
  const shape = new Shape();
  const n = outline.length;
  const towards = (from: readonly [number, number], to: readonly [number, number], d: number) => {
    const l = Math.hypot(to[0] - from[0], to[1] - from[1]) || 1;
    const t = Math.min(d / l, 0.5);
    return [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t] as const;
  };
  for (let i = 0; i < n; i++) {
    const p = outline[i];
    const a = towards(p, outline[(i - 1 + n) % n], radius);
    const b = towards(p, outline[(i + 1) % n], radius);
    if (i === 0) shape.moveTo(a[0], a[1]);
    else shape.lineTo(a[0], a[1]);
    shape.quadraticCurveTo(p[0], p[1], b[0], b[1]);
  }
  shape.closePath();
  return shape;
};

/**
 * Flat part with rounded corners and bevelled edges (car-realism 5.3). Outline points are in the named plane:
 * 'zy' gives (z, y) at x = offset, 'xz' gives (x, z) at y = offset, 'xy' gives (x, y) at z = offset.
 */
export const plate = (
  outline: readonly (readonly [number, number])[],
  thickness: number,
  plane: TPlane,
  offset: number,
  corner = 0.01,
  curveSegments = 3,
) => {
  const bevel = Math.min(thickness * 0.25, 0.002);
  const depth = Math.max(thickness - 2 * bevel, 1e-4);
  // a 2 mm bevel reads the same as one chamfer or a rounded pair, at a third of the edge triangles
  const geometry = new ExtrudeGeometry(roundedShape(shapeOutline(outline, plane), corner), {
    depth,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelOffset: -bevel,
    bevelSegments: 1,
    curveSegments,
  });
  // centre the slab on z = offset, then turn its extrusion axis onto the plane's own axis
  geometry.translate(0, 0, offset - depth / 2);
  if (plane === 'zy') geometry.rotateY(Math.PI / 2);
  if (plane === 'xz') geometry.rotateX(-Math.PI / 2);
  geometry.deleteAttribute('uv');
  return toIndexed(geometry);
};

/** Points round a rounded outline with their unit tangents: each corner curve divided, each straight edge one span. */
const outlineStations = (shape: Shape, cornerSegments: number) => {
  const at: Vector2[] = [];
  const along: Vector2[] = [];
  for (const curve of shape.curves) {
    if (curve.getLength() < 1e-6) continue;
    const divisions = 'isLineCurve' in curve ? 1 : cornerSegments;
    for (let j = 0; j < divisions; j++) {
      at.push(curve.getPoint(j / divisions, new Vector2()));
      along.push(curve.getTangent(j / divisions, new Vector2()));
    }
  }
  return { at, along };
};

/**
 * Flat part whose whole edge is a half round: two flat faces joined by a rim whose normals turn smoothly from one face
 * to the other, so the coat's highlight runs round the edge instead of catching on a chamfer. Same outline, plane and
 * offset as plate; corner is the outline's corner radius and detail the load's car detail.
 */
export const slab = (
  outline: readonly (readonly [number, number])[],
  thickness: number,
  plane: TPlane,
  offset: number,
  corner: number,
  detail: number,
) => {
  const cornerSegments = detailed(5, detail, 2);
  // a rim is a few millimetres across: its smooth normals carry the roundness, so a few segments are enough
  const rimSegments = detailed(4, detail, 2);
  const r = thickness / 2;
  // a rim centred deeper inside than a corner's own radius would fold over itself there
  const { at, along } = outlineStations(roundedShape(shapeOutline(outline, plane), Math.max(corner, 2 * r)), cornerSegments);
  const turn = ShapeUtils.isClockWise(at) ? -1 : 1;
  const count = at.length;
  const cols = rimSegments + 1;
  const position: number[] = [];
  const normal: number[] = [];
  const inner: Vector2[] = [];
  at.forEach((p, i) => {
    // outward in the plane, then half a circle from the back face to the front face round a centre r inside the edge
    const mx = along[i].y * turn;
    const my = -along[i].x * turn;
    const centre = new Vector2(p.x - mx * r, p.y - my * r);
    inner.push(centre);
    for (let j = 0; j < cols; j++) {
      const th = Math.PI * (j / rimSegments - 0.5);
      position.push(centre.x + mx * r * Math.cos(th), centre.y + my * r * Math.cos(th), r * Math.sin(th));
      normal.push(mx * Math.cos(th), my * Math.cos(th), Math.sin(th));
    }
  });
  const index: number[] = [];
  for (let i = 0; i < count; i++) {
    const a = i * cols;
    const b = ((i + 1) % count) * cols;
    for (let j = 0; j < rimSegments; j++) index.push(a + j, b + j, a + j + 1, b + j, b + j + 1, a + j + 1);
  }
  const faces = count * cols;
  for (const side of [1, -1]) {
    for (const c of inner) {
      position.push(c.x, c.y, side * r);
      normal.push(0, 0, side);
    }
  }
  for (const [a, b, c] of ShapeUtils.triangulateShape(inner, [])) {
    index.push(faces + a, faces + b, faces + c, faces + count + a, faces + count + c, faces + count + b);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(position), 3));
  geometry.setAttribute('normal', new BufferAttribute(new Float32Array(normal), 3));
  geometry.setIndex(index);
  orient(geometry);
  geometry.translate(0, 0, offset);
  if (plane === 'zy') geometry.rotateY(Math.PI / 2);
  if (plane === 'xz') geometry.rotateX(-Math.PI / 2);
  return geometry;
};

/** ExtrudeGeometry and friends come without an index; give them a trivial one so every part merges alike. */
export const toIndexed = (geometry: BufferGeometry) => {
  if (!geometry.index) {
    const count = geometry.getAttribute('position').count;
    const index = count > 65535 ? new Uint32Array(count) : new Uint16Array(count);
    for (let i = 0; i < count; i++) index[i] = i;
    geometry.setIndex(new BufferAttribute(index, 1));
  }
  return geometry;
};

/** Makes every triangle wind so its face normal agrees with its vertex normals. */
export const orient = (geometry: BufferGeometry) => {
  toIndexed(geometry);
  const index = geometry.index!;
  const p = geometry.getAttribute('position');
  const n = geometry.getAttribute('normal');
  const e1 = new Vector3();
  const e2 = new Vector3();
  const face = new Vector3();
  const sum = new Vector3();
  const v0 = new Vector3();
  for (let t = 0; t < index.count; t += 3) {
    const a = index.getX(t);
    const b = index.getX(t + 1);
    const c = index.getX(t + 2);
    v0.fromBufferAttribute(p, a);
    e1.fromBufferAttribute(p, b).sub(v0);
    e2.fromBufferAttribute(p, c).sub(v0);
    face.crossVectors(e1, e2);
    sum.set(n.getX(a) + n.getX(b) + n.getX(c), n.getY(a) + n.getY(b) + n.getY(c), n.getZ(a) + n.getZ(b) + n.getZ(c));
    if (face.dot(sum) < 0) {
      index.setX(t + 1, c);
      index.setX(t + 2, b);
    }
  }
  index.needsUpdate = true;
  return geometry;
};

/** Mirror image across x = 0 with the winding repaired. */
export const mirrorX = (geometry: BufferGeometry) => {
  const out = geometry.clone();
  const p = out.getAttribute('position');
  const n = out.getAttribute('normal');
  for (let i = 0; i < p.count; i++) {
    p.setX(i, -p.getX(i));
    if (n) n.setX(i, -n.getX(i));
  }
  const index = toIndexed(out).index!;
  for (let t = 0; t < index.count; t += 3) {
    const b = index.getX(t + 1);
    index.setX(t + 1, index.getX(t + 2));
    index.setX(t + 2, b);
  }
  return out;
};

/** Adds or replaces an attribute holding the same value on every vertex. */
export const setConst = (geometry: BufferGeometry, name: string, values: readonly number[]) => {
  const count = geometry.getAttribute('position').count;
  const array = new Float32Array(count * values.length);
  for (let i = 0; i < count; i++) array.set(values, i * values.length);
  geometry.setAttribute(name, new BufferAttribute(array, values.length));
  return geometry;
};

/** Writes a per vertex attribute from a function of position and normal. */
export const setBy = (
  geometry: BufferGeometry,
  name: string,
  size: number,
  fn: (p: Vector3, n: Vector3, i: number, out: number[]) => void,
) => {
  const p = geometry.getAttribute('position');
  const n = geometry.getAttribute('normal');
  const array = new Float32Array(p.count * size);
  const pv = new Vector3();
  const nv = new Vector3();
  const out: number[] = new Array(size).fill(0);
  for (let i = 0; i < p.count; i++) {
    pv.fromBufferAttribute(p, i);
    if (n) nv.fromBufferAttribute(n, i);
    fn(pv, nv, i, out);
    array.set(out, i * size);
  }
  geometry.setAttribute(name, new BufferAttribute(array, size));
  return geometry;
};

/**
 * Per vertex ambient occlusion of car-realism 5.10: darker near the ground and on downward faces, scaled by a zone
 * factor (0.25 in ducts, 0.5 in the cockpit, 1 elsewhere).
 */
export const bakeAO = (geometry: BufferGeometry, zone = 1) =>
  setBy(geometry, 'aAO', 1, (p, n, _i, out) => {
    out[0] = (0.35 + 0.65 * smoothstep(0.02, 0.35, p.y)) * (0.75 + 0.25 * (0.5 * n.y + 0.5)) * zone;
  });

/** Concatenates parts that carry the named attributes; parts are disposed. */
export const mergeParts = (parts: readonly BufferGeometry[], names: readonly string[]) => {
  let vertices = 0;
  let indices = 0;
  for (const part of parts) {
    toIndexed(part);
    vertices += part.getAttribute('position').count;
    indices += part.index!.count;
  }
  const merged = new BufferGeometry();
  for (const name of names) {
    const first = parts[0]?.getAttribute(name);
    const size = first ? first.itemSize : 1;
    const array = new Float32Array(vertices * size);
    let offset = 0;
    for (const part of parts) {
      const attribute = part.getAttribute(name);
      if (!attribute || attribute.itemSize !== size) throw new Error(`car part without ${name}`);
      array.set(attribute.array as Float32Array, offset);
      offset += attribute.count * size;
    }
    merged.setAttribute(name, new BufferAttribute(array, size));
  }
  const index = vertices > 65535 ? new Uint32Array(indices) : new Uint16Array(indices);
  let base = 0;
  let w = 0;
  for (const part of parts) {
    const source = part.index!;
    for (let i = 0; i < source.count; i++) index[w++] = source.getX(i) + base;
    base += part.getAttribute('position').count;
    part.dispose();
  }
  merged.setIndex(new BufferAttribute(index, 1));
  merged.computeBoundingSphere();
  merged.computeBoundingBox();
  return merged;
};

/** Monotone cubic through (xs, ys) (Fritsch and Carlson), flat outside the table. */
export const monotone = (xs: readonly number[], ys: readonly number[]) => {
  const n = xs.length;
  const d = new Float64Array(n - 1);
  const m = new Float64Array(n);
  for (let i = 0; i < n - 1; i++) d[i] = (ys[i + 1] - ys[i]) / (xs[i + 1] - xs[i]);
  m[0] = d[0];
  m[n - 1] = d[n - 2];
  for (let i = 1; i < n - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2;
  for (let i = 0; i < n - 1; i++) {
    if (d[i] === 0) {
      m[i] = 0;
      m[i + 1] = 0;
      continue;
    }
    const a = m[i] / d[i];
    const b = m[i + 1] / d[i];
    const s = a * a + b * b;
    if (s > 9) {
      const t = 3 / Math.sqrt(s);
      m[i] = t * a * d[i];
      m[i + 1] = t * b * d[i];
    }
  }
  return (x: number) => {
    if (x <= xs[0]) return ys[0];
    if (x >= xs[n - 1]) return ys[n - 1];
    let i = 0;
    while (x > xs[i + 1]) i++;
    const h = xs[i + 1] - xs[i];
    const t = (x - xs[i]) / h;
    const t2 = t * t;
    const t3 = t2 * t;
    return (
      (2 * t3 - 3 * t2 + 1) * ys[i] + (t3 - 2 * t2 + t) * h * m[i] + (-2 * t3 + 3 * t2) * ys[i + 1] + (t3 - t2) * h * m[i + 1]
    );
  };
};

/** Station table: one monotone curve per named column over a shared key column. */
export const stations = <K extends string>(keys: readonly number[], columns: Record<K, readonly number[]>) => {
  const curves = {} as Record<K, (x: number) => number>;
  for (const name of Object.keys(columns) as K[]) curves[name] = monotone(keys, columns[name]);
  return curves;
};

export interface IAirfoil {
  readonly thickness: number; // share of chord
  readonly camber: number; // share of chord
  readonly camberAt: number; // share of chord
  readonly trailing: number; // half thickness added at the trailing edge, share of chord
}

/**
 * NACA four digit section turned upside down as on a race wing (car-realism 5.2).
 * v in [0, 1): 0 trailing edge on the upper (pressure) side, 0.5 leading edge, 1 trailing edge on the underside.
 * Returns chord units: x from 0 at the leading edge to 1 at the trailing edge.
 */
export const airfoil = (v: number, f: IAirfoil, out: Vector2) => {
  const s = Math.abs(2 * v - 1);
  const x = (1 - Math.cos(Math.PI * s)) / 2;
  const t = f.thickness;
  const yt = 5 * t * (0.2969 * Math.sqrt(x) - 0.126 * x - 0.3516 * x * x + 0.2843 * x ** 3 - 0.1015 * x ** 4) + f.trailing * x;
  const m = f.camber;
  const p = f.camberAt;
  const yc = x < p ? (m / (p * p)) * (2 * p * x - x * x) : (m / ((1 - p) * (1 - p))) * (1 - 2 * p + 2 * p * x - x * x);
  const slope = x < p ? ((2 * m) / (p * p)) * (p - x) : ((2 * m) / ((1 - p) * (1 - p))) * (p - x);
  const th = Math.atan(slope);
  const suction = v >= 0.5;
  const X = suction ? x - yt * Math.sin(th) : x + yt * Math.sin(th);
  const Y = suction ? yc + yt * Math.cos(th) : yc - yt * Math.cos(th);
  return out.set(X, -Y);
};

/** Centripetal Catmull Rom through a closed loop of 2D points; t in [0, 1) runs once around, uniform per segment. */
export const loop2 = (points: readonly (readonly [number, number])[], t: number, out: Vector2) => {
  const n = points.length;
  const f = (((t % 1) + 1) % 1) * n;
  const i = Math.floor(f);
  const u = f - i;
  const p0 = points[(i - 1 + n) % n];
  const p1 = points[i % n];
  const p2 = points[(i + 1) % n];
  const p3 = points[(i + 2) % n];
  const dt = (a: readonly [number, number], b: readonly [number, number]) =>
    Math.max(((a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2) ** 0.25, 1e-4);
  const d1 = dt(p1, p2);
  const d0 = dt(p0, p1);
  const d2 = dt(p2, p3);
  const axis = (k: 0 | 1) => {
    const x0 = p0[k];
    const x1 = p1[k];
    const x2 = p2[k];
    const x3 = p3[k];
    const t1 = ((x1 - x0) / d0 - (x2 - x0) / (d0 + d1) + (x2 - x1) / d1) * d1;
    const t2 = ((x2 - x1) / d1 - (x3 - x1) / (d1 + d2) + (x3 - x2) / d2) * d1;
    const c2 = -3 * x1 + 3 * x2 - 2 * t1 - t2;
    const c3 = 2 * x1 - 2 * x2 + t1 + t2;
    return x1 + t1 * u + c2 * u * u + c3 * u * u * u;
  };
  return out.set(axis(0), axis(1));
};

/** Same spline as loop2 but open: t in [0, 1] runs from the first to the last point. */
export const path3 = (points: readonly (readonly [number, number, number])[], t: number, out: Vector3) => {
  const n = points.length - 1;
  const f = clamp(t, 0, 1) * n;
  const i = Math.min(Math.floor(f), n - 1);
  const u = f - i;
  const p1 = points[i];
  const p2 = points[i + 1];
  const p0 = i > 0 ? points[i - 1] : ([2 * p1[0] - p2[0], 2 * p1[1] - p2[1], 2 * p1[2] - p2[2]] as const);
  const p3 = i + 2 <= n ? points[i + 2] : ([2 * p2[0] - p1[0], 2 * p2[1] - p1[1], 2 * p2[2] - p1[2]] as const);
  const dt = (a: readonly number[], b: readonly number[]) =>
    Math.max(((a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2) ** 0.25, 1e-4);
  const d0 = dt(p0, p1);
  const d1 = dt(p1, p2);
  const d2 = dt(p2, p3);
  const axis = (k: 0 | 1 | 2) => {
    const x0 = p0[k];
    const x1 = p1[k];
    const x2 = p2[k];
    const x3 = p3[k];
    const t1 = ((x1 - x0) / d0 - (x2 - x0) / (d0 + d1) + (x2 - x1) / d1) * d1;
    const t2 = ((x2 - x1) / d1 - (x3 - x1) / (d1 + d2) + (x3 - x2) / d2) * d1;
    const c2 = -3 * x1 + 3 * x2 - 2 * t1 - t2;
    const c3 = 2 * x1 - 2 * x2 + t1 + t2;
    return x1 + t1 * u + c2 * u * u + c3 * u * u * u;
  };
  return out.set(axis(0), axis(1), axis(2));
};

/**
 * Tube with an arbitrary section swept along a 3D path. Each ring's frame: T along the path, side = up x T, and
 * lift = T x side (the section's local up). The section maps v to (side, lift) offsets.
 */
export const sweep = (
  path: (t: number, out: Vector3) => Vector3,
  section: (t: number, v: number, out: Vector2) => Vector2,
  us: readonly number[],
  vSegments: number,
  up = new Vector3(0, 1, 0),
  options: ISurfaceOptions = {},
) => {
  const centre = new Vector3();
  const ahead = new Vector3();
  const behind = new Vector3();
  const tangent = new Vector3();
  const side = new Vector3();
  const lift = new Vector3();
  const s2 = new Vector2();
  const ring: TRing = (t) => {
    path(t, centre);
    path(clamp(t + 1e-3, 0, 1), ahead);
    path(clamp(t - 1e-3, 0, 1), behind);
    tangent.subVectors(ahead, behind).normalize();
    side.crossVectors(up, tangent);
    if (side.lengthSq() < 1e-10) side.set(1, 0, 0);
    side.normalize();
    lift.crossVectors(tangent, side).normalize();
    const c = centre.clone();
    const sd = side.clone();
    const lf = lift.clone();
    return (v, out) => {
      section(t, v, s2);
      out.copy(c).addScaledVector(sd, s2.x).addScaledVector(lf, s2.y);
    };
  };
  return surface(ring, us, vSegments, options);
};
