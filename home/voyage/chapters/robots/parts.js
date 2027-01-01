// Small help for building machine parts in code: many shapes with their own colors become one mesh, so a whole assembly costs one draw.
import * as THREE from 'three';
import { roundedBox } from '../../../lib/rounded.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), one = new THREE.Vector3(1, 1, 1), tint = new THREE.Color();
const turned = new THREE.Matrix3(), corner = new THREE.Vector3(), place = new THREE.Vector3(), size = new THREE.Vector3();
const sizeOf = (scale) => (scale instanceof THREE.Vector3 ? scale : size.set(...scale));

// a shape, moved and colored. at: [x, y, z], turn: [x, y, z] in radians
export function piece(geometry, color, at = [0, 0, 0], turn = [0, 0, 0], scale = one) {
  const { index, attributes: { position, normal } } = geometry, n = index ? index.count : position.count, g = new THREE.BufferGeometry();
  const places = new Float32Array(n * 3), normals = new Float32Array(n * 3), colors = new Float32Array(n * 3);
  turned.getNormalMatrix(m.compose(place.set(...at), q.setFromEuler(e.set(...turn)), sizeOf(scale)));
  tint.set(color);
  // every corner is written once, already in its place: no copies of the shape on the way
  for (let i = 0; i < n; i++) {
    const k = index ? index.getX(i) : i;
    corner.fromBufferAttribute(position, k).applyMatrix4(m).toArray(places, i * 3);
    corner.fromBufferAttribute(normal, k).applyNormalMatrix(turned).toArray(normals, i * 3);
    tint.toArray(colors, i * 3);
  }
  g.setAttribute('position', new THREE.BufferAttribute(places, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return g;
}
export const fuse = (pieces) => mergeGeometries(pieces, false);

export const box = (w, h, d, r = Math.min(w, h, d) * 0.18) => roundedBox(w, h, d, 2, r);
export const rod = (r, long, sides = 20) => new THREE.CylinderGeometry(r, r, long, sides);
export const ring = (r, thick, sides = 28) => new THREE.TorusGeometry(r, thick, 10, sides);
// a cable through some points
export const cable = (points, r = 0.006) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)), false, 'catmullrom', 0.5), Math.max(12, points.length * 8), r, 7);
// a coil spring standing along y
export function spring(r, long, turns, wire = r * 0.16) {
  const coil = new THREE.Curve();
  coil.getPoint = (k, out = new THREE.Vector3()) => out.set(Math.cos(k * turns * Math.PI * 2) * r, (k - 0.5) * long, Math.sin(k * turns * Math.PI * 2) * r);
  return new THREE.TubeGeometry(coil, Math.round(turns * 14), wire, 5);
}
// a flat spiral lying in the xy plane, as the hairspring of a watch
export function spiral(from, to, turns, wire) {
  const coil = new THREE.Curve();
  coil.getPoint = (k, out = new THREE.Vector3()) => { const r = from + (to - from) * k, a = k * turns * Math.PI * 2; return out.set(Math.cos(a) * r, Math.sin(a) * r, 0); };
  return new THREE.TubeGeometry(coil, Math.round(turns * 20), wire, 4);
}
// a gear wheel lying in the xy plane
export function gear(teeth, r, thick) {
  const s = new THREE.Shape(), step = (Math.PI * 2) / teeth, tip = r * 1.16;
  for (let i = 0; i < teeth; i++) { const a = i * step; for (const [k, rad] of [[0, r], [0.2, tip], [0.5, tip], [0.7, r]]) { const x = Math.cos(a + step * k) * rad, y = Math.sin(a + step * k) * rad; if (!i && !k) s.moveTo(x, y); else s.lineTo(x, y); } }
  s.closePath();
  const hole = new THREE.Path(); hole.absarc(0, 0, r * 0.24, 0, Math.PI * 2, true); s.holes.push(hole);
  for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2, c = new THREE.Path(); c.absarc(Math.cos(a) * r * 0.62, Math.sin(a) * r * 0.62, r * 0.17, 0, Math.PI * 2, true); s.holes.push(c); }
  const g = new THREE.ExtrudeGeometry(s, { depth: thick, bevelEnabled: true, bevelSize: thick * 0.12, bevelThickness: thick * 0.12, bevelSegments: 2, curveSegments: 10 });
  g.translate(0, 0, -thick / 2);
  return g;
}
export const metal = () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.32, metalness: 0.92 });
export const paint = () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.05 });
