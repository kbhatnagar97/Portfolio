// What the machines share: lamps, bars, herds of the same thing, and painted pictures.
import * as THREE from 'three';
import { painted } from '../painted.js';
import { mesh, glow } from '../bits.js';

// a lamp: brighter than white, so it glows into the air round it
export const bright = (color, power = 1.5) => { const m = glow(color); m.color.multiplyScalar(power); return m; };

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

// a picture painted by hand, as a map. draw(x, w, h) may be asked again (lib/painted.js). fine below 1 paints the same picture on fewer dots
export const picture = (w, h, draw, { srgb = true, fine = 1 } = {}) => painted(w * fine, h * fine, (x, across, down) => { x.scale(across / w, down / h); draw(x, w, h); }, { color: srgb });
