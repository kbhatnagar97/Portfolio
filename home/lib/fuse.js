// Many small parts that never move apart from each other become one shape per material, so detail stays cheap to draw.
import * as THREE from 'three';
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

// Every part is written straight into the finished lists, already moved to its place, so nothing is copied twice
export function fuse(...parts) {
  const root = new THREE.Group(), found = new Map(), copy = new THREE.Matrix4(), out = new THREE.Group();
  parts.flat(3).forEach((part) => part && root.add(part));
  root.updateMatrixWorld(true);
  root.traverse((o) => {
    if (!o.isMesh) return;
    const places = o.isInstancedMesh ? Array.from({ length: o.count }, (_, i) => { o.getMatrixAt(i, copy); return copy.clone().premultiply(o.matrixWorld); }) : [o.matrixWorld];
    for (const run of runsOf(o)) { if (!found.has(run.material)) found.set(run.material, []); found.get(run.material).push({ ...run, places }); }
  });
  for (const [material, runs] of found) out.add(new THREE.Mesh(written(runs), material));
  return out;
}

// which corners of a shape wear which material
function runsOf({ geometry, material }) {
  const all = geometry.index ? geometry.index.count : geometry.attributes.position.count;
  if (!Array.isArray(material)) return [{ material, geometry, start: 0, count: all }];
  return geometry.groups.map(({ start, count, materialIndex }) => ({ material: material[materialIndex], geometry, start, count: Math.min(count, all - start) }));
}

function written(runs) {
  const total = runs.reduce((sum, { count, places }) => sum + count * places.length, 0), position = new Float32Array(total * 3), normal = new Float32Array(total * 3), uv = new Float32Array(total * 2), turn = new THREE.Matrix3();
  let at = 0;
  for (const { geometry: { index, attributes: a }, start, count, places } of runs) for (const place of places) {
    const m = place.elements, n = turn.getNormalMatrix(place).elements;
    for (let i = start; i < start + count; i++, at++) {
      const k = index ? index.getX(i) : i, x = a.position.getX(k), y = a.position.getY(k), z = a.position.getZ(k), p = at * 3;
      position[p] = m[0] * x + m[4] * y + m[8] * z + m[12];
      position[p + 1] = m[1] * x + m[5] * y + m[9] * z + m[13];
      position[p + 2] = m[2] * x + m[6] * y + m[10] * z + m[14];
      const u = a.normal.getX(k), v = a.normal.getY(k), w = a.normal.getZ(k), nx = n[0] * u + n[3] * v + n[6] * w, ny = n[1] * u + n[4] * v + n[7] * w, nz = n[2] * u + n[5] * v + n[8] * w, long = Math.hypot(nx, ny, nz) || 1;
      normal[p] = nx / long;
      normal[p + 1] = ny / long;
      normal[p + 2] = nz / long;
      if (a.uv) { uv[at * 2] = a.uv.getX(k); uv[at * 2 + 1] = a.uv.getY(k); }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(position, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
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
