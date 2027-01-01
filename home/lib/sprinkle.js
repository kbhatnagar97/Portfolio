// Spots spread evenly over the skin of a model, each with the color the model has there. Big faces get more of them
import * as THREE from 'three';
import { rng } from './kit.js';
import { byMaterial } from './fuse.js';

const SHEET = 256;

// the colors of a painted material, readable from here
const readable = (material) => {
  const image = material.map?.image;
  if (!image) return null;
  const canvas = Object.assign(document.createElement('canvas'), { width: SHEET, height: SHEET }), x = canvas.getContext('2d', { willReadFrequently: true });
  x.drawImage(image, 0, 0, SHEET, SHEET);
  return x.getImageData(0, 0, SHEET, SHEET).data;
};

const triangles = (group) => {
  const inverse = new THREE.Matrix4(), place = new THREE.Matrix4(), found = [];
  group.updateMatrixWorld(true);
  inverse.copy(group.matrixWorld).invert();
  // traverseVisible also leaves out what stands inside a hidden group
  group.traverseVisible((o) => {
    if (!o.isMesh) return;
    const painted = o.geometry.index ? null : o.geometry.attributes.color; // a shape may carry its colors itself
    for (const [material, shape] of byMaterial(o)) {
      if (material.alphaMap || material.isShaderMaterial) continue; // clouds and feathers have no skin of their own
      for (let i = 0; i < (o.isInstancedMesh ? o.count : 1); i++) {
        if (o.isInstancedMesh) { o.getMatrixAt(i, place); place.premultiply(o.matrixWorld); } else place.copy(o.matrixWorld);
        found.push({ material, painted, at: shape.attributes.position, uv: shape.attributes.uv, place: place.clone().premultiply(inverse), tint: o.instanceColor ? new THREE.Color().fromBufferAttribute(o.instanceColor, i) : null });
      }
    }
  });
  return found;
};

export function sprinkle(group, n, seed = 1) {
  const random = rng(seed), parts = triangles(group), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), pictures = new Map(), color = new THREE.Color(), own = new THREE.Color();
  let total = 0;
  for (const part of parts) {
    part.sums = new Float32Array(part.at.count / 3);
    part.from = total;
    for (let f = 0; f < part.sums.length; f++) {
      [a, b, c].forEach((p, k) => p.fromBufferAttribute(part.at, f * 3 + k).applyMatrix4(part.place));
      total += b.sub(a).cross(c.sub(a)).length() * (part.material.transparent ? 0.3 : 1) * (part.material.userData.grains || 1);
      part.sums[f] = total;
    }
    if (!pictures.has(part.material)) pictures.set(part.material, readable(part.material));
  }
  return Array.from({ length: n }, () => {
    const pick = random() * total, part = parts.findLast((p) => p.from <= pick) || parts[0], { sums, at, uv, material, painted, tint } = part;
    let low = 0, high = sums.length - 1;
    while (low < high) { const mid = (low + high) >> 1; if (sums[mid] < pick) low = mid + 1; else high = mid; }
    let u = random(), v = random();
    if (u + v > 1) { u = 1 - u; v = 1 - v; }
    const w = 1 - u - v, i = low * 3, spot = a.fromBufferAttribute(at, i).multiplyScalar(w).add(b.fromBufferAttribute(at, i + 1).multiplyScalar(u)).add(c.fromBufferAttribute(at, i + 2).multiplyScalar(v)).applyMatrix4(part.place).clone();
    const picture = pictures.get(material);
    color.copy(material.color || color.set('#ffffff'));
    if (picture) {
      const wrapped = (t) => t - Math.floor(t), X = wrapped(uv.getX(i) * w + uv.getX(i + 1) * u + uv.getX(i + 2) * v), Y = wrapped(uv.getY(i) * w + uv.getY(i + 1) * u + uv.getY(i + 2) * v), k = (Math.floor((1 - Y) * (SHEET - 1)) * SHEET + Math.floor(X * (SHEET - 1))) * 4;
      color.setRGB(picture[k] / 255, picture[k + 1] / 255, picture[k + 2] / 255, THREE.SRGBColorSpace);
    }
    material.userData.asLight?.(color); // some colors are too dark to be read as light
    if (tint) color.multiply(tint);
    if (painted) color.multiply(own.fromBufferAttribute(painted, i));
    return { at: spot, color: color.clone() };
  });
}
