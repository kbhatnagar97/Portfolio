// Many small parts that never move apart from each other become one shape per material, so detail stays cheap to draw.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { rng } from './kit.js';

const KEEP = ['position', 'normal', 'uv'];

const plain = (geometry) => {
  const g = geometry.index ? geometry.toNonIndexed() : geometry.clone();
  for (const name of Object.keys(g.attributes)) if (!KEEP.includes(name)) g.deleteAttribute(name);
  if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
  return g;
};

// a shape with several materials, cut into one shape for each
export const byMaterial = (mesh) => {
  if (!Array.isArray(mesh.material)) return [[mesh.material, plain(mesh.geometry)]];
  const whole = plain(mesh.geometry);
  return mesh.geometry.groups.map(({ start, count, materialIndex }) => {
    const part = new THREE.BufferGeometry();
    for (const name of KEEP) { const a = whole.attributes[name]; part.setAttribute(name, new THREE.BufferAttribute(a.array.slice(start * a.itemSize, (start + count) * a.itemSize), a.itemSize)); }
    return [mesh.material[materialIndex], part];
  });
};

export function fuse(...parts) {
  const root = new THREE.Group(), found = new Map(), place = new THREE.Matrix4(), out = new THREE.Group();
  parts.flat(3).forEach((part) => part && root.add(part));
  root.updateMatrixWorld(true);
  root.traverse((o) => {
    if (!o.isMesh) return;
    const copies = o.isInstancedMesh ? o.count : 1;
    for (const [material, shape] of byMaterial(o)) for (let i = 0; i < copies; i++) {
      if (o.isInstancedMesh) { o.getMatrixAt(i, place); place.premultiply(o.matrixWorld); } else place.copy(o.matrixWorld);
      if (!found.has(material)) found.set(material, []);
      found.get(material).push(shape.clone().applyMatrix4(place));
    }
  });
  for (const [material, shapes] of found) out.add(new THREE.Mesh(mergeGeometries(shapes), material));
  return out;
}

// n spots spread over everything in a group: where each is, and the color it has there
export function scatter(group, n, seed = 1) {
  const random = rng(seed), meshes = [], point = new THREE.Vector3(), corner = new THREE.Vector3(), inverse = new THREE.Matrix4(), copy = new THREE.Matrix4();
  group.updateMatrixWorld(true);
  inverse.copy(group.matrixWorld).invert();
  group.traverse((o) => o.isMesh && meshes.push(o));
  const total = meshes.reduce((sum, m) => sum + Math.sqrt(m.geometry.attributes.position.count), 0);
  return Array.from({ length: n }, () => {
    let pick = random() * total, mesh = meshes[0];
    for (const m of meshes) { mesh = m; if ((pick -= Math.sqrt(m.geometry.attributes.position.count)) <= 0) break; }
    const at = mesh.geometry.attributes.position, face = Math.floor(random() * (at.count / 3)) * 3;
    point.set(0, 0, 0);
    for (let k = 0; k < 3; k++) point.add(corner.fromBufferAttribute(at, face + k));
    point.divideScalar(3);
    if (mesh.isInstancedMesh) { mesh.getMatrixAt(Math.floor(random() * mesh.count), copy); point.applyMatrix4(copy); }
    return { at: point.applyMatrix4(mesh.matrixWorld).applyMatrix4(inverse).clone(), color: mesh.material.userData.shard || mesh.material.color };
  });
}
