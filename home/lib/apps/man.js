// The 3D man from Habit Tracker's exercise guide, doing a barbell squat. A muscle turns red as it works.
// tools/bake-man.mjs packs him from the app: his skin, how every bone turns, where he holds the bar, how hard each muscle works.
import * as THREE from 'three';
import { std, clamp, lerp } from '../kit.js';
import { metal, mesh } from '../bits.js';
import { shapes } from '../packed.js';
import { breath } from '../breath.js';

const X = new THREE.Vector3(1, 0, 0);
const CLAY = [0.27, 0.272, 0.285], WORKING = [0.62, 0.045, 0.035]; // his calm grey, and a muscle at its limit
export const TALL = 1.78;

const wide = (v) => (v < 0 ? -1 : 1);
const SLICE = 6000; // corners worked out between two pictures
// The file holds his left half. The right one is its mirror, held by the bones of the other side
async function wholeBody(file) {
  const n = file.corners, position = new Float32Array(n * 6), normal = new Float32Array(n * 6), bones = new Uint8Array(n * 8), shares = new Uint8Array(n * 8), index = new Uint32Array(file.index.length * 2);
  const other = file.bones.map((name, i) => { const twin = file.bones.indexOf(`${name.slice(0, -1)}1`); return name.endsWith('0') && twin >= 0 ? twin : i; });
  for (let i = 0; i < n; i++) {
    if (i % SLICE === 0) await breath();
    let x = file.turn[i * 2] / 32767, y = file.turn[i * 2 + 1] / 32767;
    const z = 1 - Math.abs(x) - Math.abs(y), fold = Math.max(-z, 0);
    x -= wide(x) * fold;
    y -= wide(y) * fold;
    const long = Math.hypot(x, y, z), twin = i + n;
    for (let k = 0; k < 3; k++) position[i * 3 + k] = position[twin * 3 + k] = (file.position[i * 3 + k] / 65535) * file.size + file.lo[k];
    position[twin * 3] = -position[i * 3];
    normal[i * 3] = x / long; normal[twin * 3] = -normal[i * 3];
    normal[i * 3 + 1] = normal[twin * 3 + 1] = y / long;
    normal[i * 3 + 2] = normal[twin * 3 + 2] = z / long;
    for (let k = 0; k < 4; k++) { const b = file.held[i * 4 + k]; bones[i * 4 + k] = b; bones[twin * 4 + k] = other[b]; shares[i * 4 + k] = shares[twin * 4 + k] = file.shares[i * 4 + k]; }
  }
  await breath();
  index.set(file.index);
  for (let f = 0, half = file.index.length; f < half; f += 3) { index[half + f] = file.index[f] + n; index[half + f + 1] = file.index[f + 2] + n; index[half + f + 2] = file.index[f + 1] + n; }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(position, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 4), 2));
  g.setAttribute('skinIndex', new THREE.BufferAttribute(bones, 4));
  g.setAttribute('skinWeight', new THREE.BufferAttribute(shares, 4, true));
  g.setIndex(new THREE.BufferAttribute(index, 1));
  return g;
}

// his Olympic bar: 2.2 metres, one plate a side
function barbell() {
  const g = new THREE.Group(), steel = metal('#b4b7bb', 0.3), rubber = std('#2a2b2e', { roughness: 0.7 }), rod = (r, long, x) => { const m = mesh(new THREE.CylinderGeometry(r, r, long, 28), steel, x, 0, 0); m.rotation.z = Math.PI / 2; g.add(m); };
  rod(0.014, 1.31, 0);
  for (const side of [1, -1]) {
    rod(0.025, 0.415, side * 0.8925);
    rod(0.038, 0.03, side * 0.67);
    rod(0.036, 0.032, side * 0.77);
    const w = 0.06, r = 0.225, half = [[0.0255, w / 2], [r * 0.3, w / 2], [r * 0.34, w * 0.34], [r * 0.76, w * 0.34], [r * 0.8, w / 2], [r * 0.965, w / 2], [r, w * 0.36]];
    const plate = new THREE.Mesh(new THREE.LatheGeometry([...half.map(([a, b]) => new THREE.Vector2(a, -b)), ...[...half].reverse().map(([a, b]) => new THREE.Vector2(a, b))], 72), rubber);
    plate.rotation.z = Math.PI / 2;
    plate.position.x = side * 0.72;
    g.add(plate);
  }
  return g;
}

let opened = null;
const read = async () => { const file = await shapes('man'); return { file, body: await wholeBody(file) }; };
// a file that did not arrive is asked for again by whoever needs him next
const open = () => (opened ??= read().catch((e) => { opened = null; console.warn('The page goes on without the man.', e.message); return null; }));

// gives back nothing if his file did not arrive
export async function makeMan() {
  const found = await open();
  if (!found) return null;
  const { file, body } = found, { frames, corners } = file, count = file.bones.length;
  // nobody changes his shape, so every one of him reads the same lists. Only the colors are his own
  const geometry = new THREE.BufferGeometry().setIndex(body.index), colors = new Uint8Array(corners * 6);
  for (const [name, list] of Object.entries(body.attributes)) geometry.setAttribute(name, list);
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3, true));
  const skin = new THREE.SkinnedMesh(geometry, std('#ffffff', { vertexColors: true, roughness: 0.55, clearcoat: 0.25, clearcoatRoughness: 0.5 }));
  skin.material.userData.shard = new THREE.Color('#d8443a');
  const bones = Array.from({ length: count }, () => { const b = new THREE.Bone(); b.matrixAutoUpdate = b.matrixWorldAutoUpdate = false; return b; });
  skin.bindMode = THREE.DetachedBindMode;
  skin.bind(new THREE.Skeleton(bones, bones.map(() => new THREE.Matrix4())), new THREE.Matrix4());
  skin.frustumCulled = false;
  const bar = barbell(), g = new THREE.Group().add(skin, bar), q = new THREE.Quaternion(), next = new THREE.Quaternion(), at = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1), left = new THREE.Vector3(), right = new THREE.Vector3();
  let painted = -1;

  const paint = (f) => {
    const work = Array.from({ length: file.muscles + 1 }, (_, m) => { const e = m ? file.efforts[f * file.muscles + m - 1] / 255 : 0, h = clamp((e - 0.14) / 0.86); return h * (1.45 - 0.45 * h); });
    for (let i = 0; i < corners; i++) {
      const heat = Math.min(1, work[file.muscle[i]] * (file.red[i] / 255) * 1.4), shade = 0.3 + 0.7 * (file.light[i] / 255);
      for (let k = 0; k < 3; k++) colors[i * 3 + k] = colors[(i + corners) * 3 + k] = 255 * lerp(CLAY[k], WORKING[k], heat) * shade;
    }
    geometry.attributes.color.needsUpdate = true;
  };

  // share: how far along the move he is, 0 to 1, round and round
  const set = (share) => {
    const x = (share - Math.floor(share)) * frames, f = Math.floor(x) % frames, then = (f + 1) % frames, k = x - Math.floor(x), turns = file.turns;
    for (let b = 0; b < count; b++) {
      const i = (f * count + b) * 7, j = (then * count + b) * 7;
      q.fromArray(turns, i);
      next.fromArray(turns, j);
      if (q.dot(next) < 0) next.set(-next.x, -next.y, -next.z, -next.w);
      q.set(lerp(q.x, next.x, k), lerp(q.y, next.y, k), lerp(q.z, next.z, k), lerp(q.w, next.w, k)).normalize();
      at.set(lerp(turns[i + 4], turns[j + 4], k), lerp(turns[i + 5], turns[j + 5], k), lerp(turns[i + 6], turns[j + 6], k));
      bones[b].matrixWorld.compose(at, q, one);
    }
    left.fromArray(file.grips, f * 6).lerp(at.fromArray(file.grips, then * 6), k);
    right.fromArray(file.grips, f * 6 + 3).lerp(at.fromArray(file.grips, then * 6 + 3), k);
    bar.position.copy(left).add(right).multiplyScalar(0.5);
    bar.quaternion.setFromUnitVectors(X, left.sub(right).normalize());
    if (f !== painted) paint((painted = f));
  };

  // him standing still at one moment: one in so many of his triangles, for whoever needs to know where he is solid
  const statue = (share, oneIn = 24) => {
    set(share);
    skin.skeleton.update();
    const { index } = geometry, position = [];
    for (let i = 0; i + 2 < index.count; i += 3 * oneIn) for (let k = 0; k < 3; k++) { const v = index.getX(i + k); position.push(...skin.applyBoneTransform(v, at.fromBufferAttribute(geometry.attributes.position, v)).toArray()); }
    const still = new THREE.BufferGeometry();
    still.setAttribute('position', new THREE.BufferAttribute(new Float32Array(position), 3));
    return new THREE.Group().add(new THREE.Mesh(still, skin.material), bar.clone());
  };
  set(0);
  return { g, set, statue, seconds: file.seconds };
}
