// What both bakes share: loading NASA's files, finding separate pieces, thinning them, and working out how much sky each corner sees.
// Run from the bench: tools/bake/run.mjs opens this folder in the bench tab and writes the packed model.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { MeshoptSimplifier } from 'https://cdn.jsdelivr.net/npm/meshoptimizer@0.25.0/meshopt_simplifier.module.js';

await MeshoptSimplifier.ready;
const draco = new DRACOLoader().setDecoderPath('https://cdn.jsdelivr.net/npm/three@0.179.1/examples/jsm/libs/draco/gltf/');
draco.setDecoderConfig({ type: 'js' });
const loader = new GLTFLoader().setDRACOLoader(draco);

export async function meshesOf(file) {
  const { scene } = await loader.loadAsync(file), list = [];
  scene.updateMatrixWorld(true);
  scene.traverse((o) => o.isMesh && list.push(o));
  return list;
}

// the faces of every piece that touches no other, biggest first
export function piecesOf(geometry) {
  const plain = new THREE.BufferGeometry().setAttribute('position', geometry.attributes.position.clone()).setIndex(geometry.index);
  const { index: { array: index }, attributes: { position } } = mergeVertices(plain, 1e-5), up = Int32Array.from({ length: position.count }, (_, i) => i);
  const top = (i) => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; };
  for (let f = 0; f < index.length; f += 3) { up[top(index[f + 1])] = top(index[f]); up[top(index[f + 2])] = top(index[f]); }
  const groups = new Map();
  for (let f = 0; f < index.length; f += 3) { const id = top(index[f]); if (!groups.has(id)) groups.set(id, []); groups.get(id).push(f / 3); }
  return [...groups.values()].sort((a, b) => b.length - a.length);
}

// some faces of a mesh as plain lists, moved by a matrix
export function cut(mesh, faces, matrix) {
  const { index, attributes: { position, normal } } = mesh.geometry, home = new Map(), points = [], turns = [], corners = [], v = new THREE.Vector3(), turn = new THREE.Matrix3().getNormalMatrix(matrix);
  for (const f of faces) for (let c = 0; c < 3; c++) {
    const at = index.array[f * 3 + c], place = v.fromBufferAttribute(position, at).applyMatrix4(matrix).toArray(), facing = v.fromBufferAttribute(normal, at).applyMatrix3(turn).normalize().toArray();
    // the files repeat a corner for every triangle around it. Those that face nearly the same way become one again
    const key = place.map((x) => Math.round(x * 2e4)).join() + '|' + facing.map((x) => Math.round(x * 3)).join();
    if (!home.has(key)) { home.set(key, points.length / 3); points.push(...place); turns.push(...facing); }
    corners.push(home.get(key));
  }
  return { points: new Float32Array(points), turns: new Float32Array(turns), corners: new Uint32Array(corners) };
}

// the same shape with about this many triangles
export function thin(part, triangles) {
  if (part.corners.length / 3 <= triangles) return part;
  const [corners] = MeshoptSimplifier.simplifyWithAttributes(part.corners, part.points, 3, part.turns, 3, [0.35, 0.35, 0.35], null, triangles * 3, 0.25, []);
  const home = new Map(), points = [], turns = [];
  const small = corners.map((at) => { if (!home.has(at)) { home.set(at, points.length / 3); points.push(...part.points.subarray(at * 3, at * 3 + 3)); turns.push(...part.turns.subarray(at * 3, at * 3 + 3)); } return home.get(at); });
  return { ...part, points: new Float32Array(points), turns: new Float32Array(turns), corners: new Uint32Array(small) };
}

// Soft shadow in folds and under arms: the shape is looked at from many sides, and each corner remembers how often it was seen.
export function openness(renderer, parts, { views = 90, size = 512, bias = 0.012 } = {}) {
  const scene = new THREE.Scene(), box = new THREE.Box3(), depth = new THREE.ShaderMaterial({ side: 2, vertexShader: 'varying float d; void main() { vec4 p = modelViewMatrix * vec4(position, 1.0); d = -p.z; gl_Position = projectionMatrix * p; }', fragmentShader: 'varying float d; void main() { gl_FragColor = vec4(d, 0.0, 0.0, 1.0); }' });
  for (const p of parts) { const g = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(p.points, 3)).setIndex(new THREE.BufferAttribute(p.corners, 1)); scene.add(new THREE.Mesh(g, depth)); box.expandByObject(scene.children.at(-1)); }
  const middle = box.getCenter(new THREE.Vector3()), r = box.getSize(new THREE.Vector3()).length() / 2, cam = new THREE.OrthographicCamera(-r, r, r, -r, 0.01, r * 4), target = new THREE.WebGLRenderTarget(size, size, { type: THREE.FloatType, format: THREE.RGBAFormat }), pixels = new Float32Array(size * size * 4);
  const seen = parts.map((p) => new Float32Array(p.points.length / 3)), could = parts.map((p) => new Float32Array(p.points.length / 3)), v = new THREE.Vector3(), n = new THREE.Vector3(), from = new THREE.Vector3();
  renderer.setClearColor(0, 0);
  for (let i = 0; i < views; i++) {
    const y = 1 - (2 * (i + 0.5)) / views, a = i * 2.39996;
    from.set(Math.cos(a) * Math.sqrt(1 - y * y), y, Math.sin(a) * Math.sqrt(1 - y * y));
    cam.position.copy(middle).addScaledVector(from, r * 2);
    cam.up.set(0, Math.abs(y) > 0.95 ? 0 : 1, Math.abs(y) > 0.95 ? 1 : 0);
    cam.lookAt(middle);
    cam.updateMatrixWorld(true);
    renderer.setRenderTarget(target); renderer.clear(); renderer.render(scene, cam);
    renderer.readRenderTargetPixels(target, 0, 0, size, size, pixels);
    parts.forEach((p, k) => { for (let j = 0; j < seen[k].length; j++) {
      const facing = n.fromArray(p.turns, j * 3).dot(from);
      if (facing <= 0.02) continue;
      v.fromArray(p.points, j * 3).applyMatrix4(cam.matrixWorldInverse);
      const px = Math.min(size - 1, Math.max(0, Math.round(((v.x / r) * 0.5 + 0.5) * size))), py = Math.min(size - 1, Math.max(0, Math.round(((v.y / r) * 0.5 + 0.5) * size))), nearest = pixels[(py * size + px) * 4];
      could[k][j] += facing;
      if (nearest === 0 || -v.z <= nearest + bias) seen[k][j] += facing;
    } });
  }
  renderer.setRenderTarget(null);
  return seen.map((s, k) => s.map((value, j) => value / Math.max(0.001, could[k][j])));
}

// two numbers instead of three for the way a corner faces
export function folded([x, y, z]) {
  const sum = Math.abs(x) + Math.abs(y) + Math.abs(z), flip = (a, b) => (1 - Math.abs(b)) * (a >= 0 ? 1 : -1);
  let a = x / sum, b = y / sum;
  if (z < 0) [a, b] = [flip(a, b), flip(b, a)];
  return [Math.round(a * 32767), Math.round(b * 32767)];
}

// one file: a list of what is inside, then the numbers. run.mjs turns it into a module
export function wrap(head, parts) {
  const list = Object.entries(parts).map(([name, a]) => ({ name, kind: a.constructor.name, count: a.length })), words = new TextEncoder().encode(JSON.stringify({ head, list }));
  return new Blob([new Uint32Array([words.length]), words, ...Object.values(parts).map((a) => new Uint8Array(a.buffer, a.byteOffset, a.byteLength))]);
}
export { THREE };
