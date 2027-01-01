// Spots spread evenly over the skin of a model. Big faces get more of them
import * as THREE from 'three';
import { rng } from './kit.js';
import { byMaterial } from './fuse.js';

const triangles = (group) => {
  const inverse = new THREE.Matrix4(), place = new THREE.Matrix4(), found = [];
  group.updateMatrixWorld(true);
  inverse.copy(group.matrixWorld).invert();
  // traverseVisible also leaves out what stands inside a hidden group
  group.traverseVisible((o) => {
    if (!o.isMesh) return;
    for (const [material, shape] of byMaterial(o)) {
      if (material.alphaMap || material.isShaderMaterial) continue; // clouds and feathers have no skin of their own
      for (let i = 0; i < (o.isInstancedMesh ? o.count : 1); i++) {
        if (o.isInstancedMesh) { o.getMatrixAt(i, place); place.premultiply(o.matrixWorld); } else place.copy(o.matrixWorld);
        found.push({ material, at: shape.attributes.position, place: place.clone().premultiply(inverse) });
      }
    }
  });
  return found;
};

export function sprinkle(group, n, seed = 1) {
  const random = rng(seed), parts = triangles(group), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  let total = 0;
  for (const part of parts) {
    part.sums = new Float32Array(part.at.count / 3);
    part.from = total;
    for (let f = 0; f < part.sums.length; f++) {
      [a, b, c].forEach((p, k) => p.fromBufferAttribute(part.at, f * 3 + k).applyMatrix4(part.place));
      total += b.sub(a).cross(c.sub(a)).length() * (part.material.transparent ? 0.3 : 1) * (part.material.userData.grains || 1);
      part.sums[f] = total;
    }
  }
  return Array.from({ length: n }, () => {
    const pick = random() * total, part = parts.findLast((p) => p.from <= pick) || parts[0], { sums, at } = part;
    let low = 0, high = sums.length - 1;
    while (low < high) { const mid = (low + high) >> 1; if (sums[mid] < pick) low = mid + 1; else high = mid; }
    let u = random(), v = random();
    if (u + v > 1) { u = 1 - u; v = 1 - v; }
    const w = 1 - u - v, i = low * 3;
    return a.fromBufferAttribute(at, i).multiplyScalar(w).add(b.fromBufferAttribute(at, i + 1).multiplyScalar(u)).add(c.fromBufferAttribute(at, i + 2).multiplyScalar(v)).applyMatrix4(part.place).clone();
  });
}
