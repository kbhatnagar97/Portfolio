// Geometry builders for the wheel. Every size goes in as millimetres and comes out in scene units (MM each).
import { BufferGeometry, CatmullRomCurve3, ExtrudeGeometry, Float32BufferAttribute, LatheGeometry, MathUtils, Shape, Vector2, Vector3 } from 'three';
import { toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/** One millimetre in scene units: the scene unit is 100 mm. */
export const MM = 0.01;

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

/** The faceplate outline; inset shrinks it for the back shell. */
export const faceplateShape = (inset = 0) => {
  const kx = 1 - inset / 100;
  const ky = 1 - inset / 140;
  const m = (x: number, y: number): [number, number] => [x * kx, y * ky];
  const p = new Shape();
  p.moveTo(...m(-70, 63));
  p.quadraticCurveTo(...m(0, 70), ...m(70, 63));
  p.bezierCurveTo(...m(88, 61), ...m(98, 51), ...m(99, 33));
  p.bezierCurveTo(...m(100, 2), ...m(102, -30), ...m(97, -51));
  p.bezierCurveTo(...m(92, -70), ...m(78, -78), ...m(56, -80));
  p.quadraticCurveTo(...m(0, -88), ...m(-56, -80));
  p.bezierCurveTo(...m(-78, -78), ...m(-92, -70), ...m(-97, -51));
  p.bezierCurveTo(...m(-102, -30), ...m(-100, 2), ...m(-99, 33));
  p.bezierCurveTo(...m(-98, 51), ...m(-88, 61), ...m(-70, 63));
  return p;
};

/** A bevelled slab whose front cap ends at z = 0. Group 0 is the caps, group 1 the sides and bevels. */
export const slab = (shape: Shape, depth: number, bevel: number, segments = 6) => {
  const g = new ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: segments, curveSegments: 64 });
  g.translate(0, 0, -(depth + bevel));
  const out = creased(g);
  out.scale(MM, MM, MM);
  return out;
};

/** A swept tube with a swelling radius and an elliptical section; analytic normals, so its seam never shows. */
export const grip = (points: readonly TPointMm[], rMin: number, rMax: number, depthScale: number) => {
  const curve = new CatmullRomCurve3(
    points.map(([x, y, z]) => new Vector3(x, y, z)),
    false,
    'centripetal',
  );
  const SEG = 180;
  const RAD = 48;
  const TILE = 24; // one dimple tile per 24 mm of rubber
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
  for (let i = 0; i <= SEG; i++) {
    const t = i / SEG;
    curve.getPointAt(t, P);
    curve.getTangentAt(t, T);
    B.crossVectors(T, Z).normalize();
    N.crossVectors(B, T).normalize();
    const rb = rMin + (rMax - rMin) * Math.pow(Math.sin(Math.PI * t), 0.7);
    const rn = rb * depthScale;
    for (let j = 0; j <= RAD; j++) {
      const a = (j / RAD) * Math.PI * 2;
      const c = Math.cos(a);
      const s = Math.sin(a);
      pos.push((P.x + B.x * rb * c + N.x * rn * s) * MM, (P.y + B.y * rb * c + N.y * rn * s) * MM, (P.z + B.z * rb * c + N.z * rn * s) * MM);
      const nx = (B.x * c) / rb + (N.x * s) / rn;
      const ny = (B.y * c) / rb + (N.y * s) / rn;
      const nz = (B.z * c) / rb + (N.z * s) / rn;
      const l = Math.hypot(nx, ny, nz);
      nor.push(nx / l, ny / l, nz / l);
      uv.push((t * length) / TILE, (j / RAD) * ((2 * Math.PI * rb) / TILE));
    }
  }
  for (let i = 0; i < SEG; i++) {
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
