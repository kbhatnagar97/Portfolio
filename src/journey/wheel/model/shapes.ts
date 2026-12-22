// Geometry builders for the wheel. Every size goes in as millimetres and comes out in scene units (MM each).
import {
  BufferGeometry,
  CatmullRomCurve3,
  ExtrudeGeometry,
  Float32BufferAttribute,
  InstancedMesh,
  LatheGeometry,
  MathUtils,
  Matrix4,
  Mesh,
  Shape,
  TubeGeometry,
  Vector2,
  Vector3,
  type Group,
  type Material,
  type Object3D,
} from 'three';
import { mergeGeometries, toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

import { MM, type TSpot } from './layout';

export { MM };

export type TPointMm = readonly [x: number, y: number, z: number];

// smooth bevels, but flat caps keep their face normal: averaging across earcut's long cap triangles streaks the clear coat
const creased = (geo: BufferGeometry) => {
  const g = toCreasedNormals(geo, MathUtils.degToRad(32));
  const p = g.attributes.position;
  const n = g.attributes.normal;
  const a = new Vector3();
  const b = new Vector3();
  const c = new Vector3();
  for (let i = 0; i < p.count; i += 3) {
    a.fromBufferAttribute(p, i);
    b.fromBufferAttribute(p, i + 1);
    c.fromBufferAttribute(p, i + 2);
    const face = c.sub(b).cross(a.sub(b)).normalize();
    if (Math.abs(face.z) > 0.9999) for (let k = 0; k < 3; k++) n.setXYZ(i + k, 0, 0, Math.sign(face.z));
  }
  return g;
};

/** A closed polygon in millimetres with every corner rounded by up to r, or by the corner's own third number. */
export const rounded = (points: readonly (readonly [x: number, y: number, r?: number])[], r: number) => {
  const p = new Shape();
  const n = points.length;
  points.forEach(([x, y, own], i) => {
    const [px, py] = points[(i + n - 1) % n];
    const [nx, ny] = points[(i + 1) % n];
    const before = Math.hypot(px - x, py - y);
    const after = Math.hypot(nx - x, ny - y);
    const cut = Math.min(own ?? r, before / 2, after / 2);
    const ax = x + ((px - x) / before) * cut;
    const ay = y + ((py - y) / before) * cut;
    if (i === 0) p.moveTo(ax, ay);
    else p.lineTo(ax, ay);
    p.quadraticCurveTo(x, y, x + ((nx - x) / after) * cut, y + ((ny - y) / after) * cut);
  });
  p.closePath();
  return p;
};

/** The left half of an outline, top centre to bottom centre, closed with its mirror image. */
export const mirrored = (left: readonly TSpot[]): TSpot[] => [
  ...left,
  ...left
    .filter(([x]) => Math.abs(x) > 0.01)
    .reverse()
    .map(([x, y]): TSpot => [-x, y]),
];

/** A bevelled slab whose front cap ends at z = 0. Group 0 is the caps, group 1 the sides and bevels. */
export const slab = (shape: Shape, depth: number, bevel: number, segments = 6) => {
  const g = new ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: segments, curveSegments: 12 });
  g.translate(0, 0, -(depth + bevel));
  const out = creased(g);
  out.scale(MM, MM, MM);
  return out;
};

export interface ISleeve {
  readonly from?: number; // the share of the path the sleeve covers
  readonly to?: number;
  readonly rows?: number;
  readonly round?: number; // millimetres of path over which the far end closes to a dome
}

/** A tube swept along a path of millimetre points. radii gives its half width and half depth at a share of the path;
 * analytic normals across the section, so its seam never shows. */
export const sleeve = (points: readonly TPointMm[], radii: (t: number) => readonly [across: number, deep: number], { from = 0, to = 1, rows = 90, round = 0 }: ISleeve = {}) => {
  const curve = new CatmullRomCurve3(
    points.map(([x, y, z]) => new Vector3(x, y, z)),
    false,
    'centripetal',
  );
  const RAD = 44;
  const TILE = 24; // one texture tile per 24 mm of rubber
  const pos: number[] = [];
  const nor: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  const Z = new Vector3(0, 0, 1);
  const T = new Vector3();
  const B = new Vector3();
  const N = new Vector3();
  const P = new Vector3();
  const length = curve.getLength();
  const dome = round / length;
  for (let i = 0; i <= rows; i++) {
    // rows crowd into the dome, where the section changes fastest
    const flat = to - dome;
    const k = i / rows;
    const t = dome > 0 ? (k < 0.75 ? from + ((flat - from) * k) / 0.75 : flat + dome * Math.sin(((k - 0.75) / 0.25) * (Math.PI / 2))) : from + (to - from) * k;
    const into = dome > 0 ? Math.max(0, (t - flat) / dome) : 0;
    const close = Math.sqrt(Math.max(0, 1 - into * into));
    curve.getPointAt(Math.min(1, t), P);
    curve.getTangentAt(Math.min(1, t), T);
    B.crossVectors(T, Z).normalize();
    N.crossVectors(B, T).normalize();
    const [across, deep] = radii(t);
    const rb = Math.max(0.01, across * close);
    const rn = Math.max(0.01, deep * close);
    for (let j = 0; j <= RAD; j++) {
      const a = (j / RAD) * Math.PI * 2;
      const c = Math.cos(a);
      const s = Math.sin(a);
      pos.push((P.x + B.x * rb * c + N.x * rn * s) * MM, (P.y + B.y * rb * c + N.y * rn * s) * MM, (P.z + B.z * rb * c + N.z * rn * s) * MM);
      // the section's own normal, tipped along the path where the dome closes
      const nx = ((B.x * c) / across + (N.x * s) / deep) * close + (T.x * into) / across;
      const ny = ((B.y * c) / across + (N.y * s) / deep) * close + (T.y * into) / across;
      const nz = ((B.z * c) / across + (N.z * s) / deep) * close + (T.z * into) / across;
      const l = Math.hypot(nx, ny, nz) || 1;
      nor.push(nx / l, ny / l, nz / l);
      uv.push((t * length) / TILE, (j / RAD) * ((2 * Math.PI * across) / TILE));
    }
  }
  for (let i = 0; i < rows; i++) {
    for (let j = 0; j < RAD; j++) {
      const a = i * (RAD + 1) + j;
      const b = a + RAD + 1;
      idx.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
};

/** A round bead along a closed outline at depth z, for the frame's rolled edge. */
export const bead = (outline: Shape, r: number, z: number) => {
  const points = outline.getSpacedPoints(260).slice(0, -1);
  const g = new TubeGeometry(
    new CatmullRomCurve3(
      points.map((p) => new Vector3(p.x * MM, p.y * MM, z * MM)),
      true,
      'centripetal',
    ),
    520,
    r * MM,
    10,
    true,
  );
  const uv = g.getAttribute('uv');
  const length = outline.getLength();
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * length, uv.getY(i) * 2 * Math.PI * r);
  return g;
};

/** Merges a group's still meshes that share a material into one mesh each, so a detailed layer stays a few draws.
 * Meshes marked userData.live keep moving on their own, and so do instanced ones. */
export const bake = (group: Group) => {
  group.updateMatrixWorld(true);
  const home = group.matrixWorld.clone().invert();
  const byMaterial = new Map<Material, BufferGeometry[]>();
  const spent: Mesh[] = [];
  const at = new Matrix4();
  const visit = (o: Object3D) => {
    if (o.userData.live === true) return;
    for (const child of o.children) visit(child);
    if (!(o instanceof Mesh) || o instanceof InstancedMesh || Array.isArray(o.material)) return;
    const mesh = o as Mesh<BufferGeometry, Material>;
    const g = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
    for (const name of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(name)) g.deleteAttribute(name);
    g.clearGroups();
    g.applyMatrix4(at.multiplyMatrices(home, mesh.matrixWorld));
    // a mirrored piece turns inside out: flip its winding back
    if (at.determinant() < 0) {
      for (const a of Object.values(g.attributes)) {
        for (let i = 0; i < a.count; i += 3) {
          for (let k = 0; k < a.itemSize; k++) {
            const keep = a.getComponent(i + 1, k);
            a.setComponent(i + 1, k, a.getComponent(i + 2, k));
            a.setComponent(i + 2, k, keep);
          }
        }
      }
    }
    byMaterial.set(mesh.material, [...(byMaterial.get(mesh.material) ?? []), g]);
    spent.push(mesh);
  };
  visit(group);
  for (const mesh of spent) {
    mesh.removeFromParent();
    mesh.geometry.dispose();
  }
  for (const [material, parts] of byMaterial) {
    const merged = mergeGeometries(parts);
    for (const part of parts) part.dispose();
    const mesh = new Mesh(merged, material);
    mesh.renderOrder = material.transparent ? 1 : 0;
    group.add(mesh);
  }
  return group;
};

/** Lathes a [radius, height] profile and stands it on the faceplate, its top facing the driver (+z). */
export const turned = (profile: readonly (readonly [r: number, h: number])[], segments = 48) => {
  const g = new LatheGeometry(
    profile.map(([r, h]) => new Vector2(r * MM, h * MM)),
    segments,
  );
  g.rotateX(Math.PI / 2);
  return g;
};

/** Base to top, so the lathe's normals face out: up the side, round over the edge, in to the axis. */
export const capProfile = (radius: number, height: number, edge: number, steps = 8): [number, number][] => {
  const pts: [number, number][] = [[radius, 0]];
  for (let i = 0; i <= steps; i++) {
    const a = (i / steps) * (Math.PI / 2);
    pts.push([radius - edge + Math.cos(a) * edge, height - edge + Math.sin(a) * edge]);
  }
  pts.push([0, height]);
  return pts;
};
