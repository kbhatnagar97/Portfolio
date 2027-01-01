// What the app machines share: one set of metals, a timeline, faces cut into metal, and pictures raised out of it.
import * as THREE from 'three';
import { finishes } from '../robot/finish.js';
import { canvas, tex, seg, smoother } from '../kit.js';
import { mesh, glow } from '../bits.js';

let set = null;
export const metals = () => (set ??= finishes());

// a lamp: brighter than white, so it glows into the air round it
export const bright = (color, power = 1.5) => { const m = glow(color); m.color.multiplyScalar(power); return m; };

// when: { name: [from, to] }. Gives how far each part is along, for an opening e from 0 to 1
export const timeline = (when) => (e) => Object.fromEntries(Object.entries(when).map(([name, [from, to]]) => [name, smoother(seg(e, from, to))]));

export const group = (...kids) => { const g = new THREE.Group(); g.add(...kids.flat(3)); return g; };

// The same built thing many times over, each copy free to move. put(i, matrix), then done() once all are placed
export function herd(built, n) {
  const g = new THREE.Group(), kinds = [];
  built.traverse((o) => { if (o.isMesh) kinds.push(new THREE.InstancedMesh(o.geometry, o.material, n)); });
  kinds.forEach((k) => { k.frustumCulled = false; g.add(k); });
  return { g, put(i, matrix) { for (const k of kinds) k.setMatrixAt(i, matrix); }, done() { for (const k of kinds) k.instanceMatrix.needsUpdate = true; } };
}

// a straight bar from one point to another
export const bar = (a, b, r, material, n = 10) => {
  const way = b.clone().sub(a), m = mesh(new THREE.CylinderGeometry(r, r, way.length(), n), material);
  m.position.copy(a).add(b).multiplyScalar(0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), way.normalize());
  return m;
};

// a picture painted on a canvas, as a map. draw(x, w, h)
export const picture = (w, h, draw, { srgb = true } = {}) => { const [c, x] = canvas(w, h); draw(x, w, h); return tex(c, srgb); };

// the flat face of a ring, with a drawing on it. The drawing's middle is the ring's middle, its edge the outer rim
export function face(R, r, material, y = 0, n = 160) {
  const g = new THREE.RingGeometry(r, R, n, 1), at = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < at.count; i++) uv.setXY(i, 0.5 + at.getX(i) / (2 * R), 0.5 + at.getY(i) / (2 * R));
  const m = mesh(g, material, 0, y, 0);
  m.rotation.x = -Math.PI / 2;
  return m;
}

// A drawing in black and white, raised out of a plate: white is high. Its edges are rounded by blurring
export function relief(w, h, high, draw, material, { px = 120, soften = 4, rounds = 3 } = {}) {
  const W = px, H = Math.round((px * h) / w), [, x] = canvas(W, H);
  x.fillStyle = '#000';
  x.fillRect(0, 0, W, H);
  draw(x, W, H);
  const pixels = x.getImageData(0, 0, W, H).data;
  let level = Float32Array.from({ length: W * H }, (_, i) => pixels[i * 4] / 255);
  for (let k = 0; k < rounds; k++) level = blurred(level, W, H, soften);
  const g = new THREE.PlaneGeometry(w, h, W - 1, H - 1), at = g.attributes.position;
  for (let i = 0; i < W * H; i++) at.setZ(i, high * Math.sin(Math.min(1, level[i] * 1.15) * (Math.PI / 2)));
  g.computeVertexNormals();
  return new THREE.Mesh(g, material);
}

function blurred(from, W, H, r) {
  const across = new Float32Array(W * H), out = new Float32Array(W * H), size = r * 2 + 1;
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { let sum = 0; for (let k = -r; k <= r; k++) sum += from[j * W + Math.min(W - 1, Math.max(0, i + k))]; across[j * W + i] = sum / size; }
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { let sum = 0; for (let k = -r; k <= r; k++) sum += across[Math.min(H - 1, Math.max(0, j + k)) * W + i]; out[j * W + i] = sum / size; }
  return out;
}
