// NASA's spacesuit (Extravehicular Mobility Unit, from github.com/nasa/NASA-3D-Resources) made ready for the page:
// the rocket frame, flags and patches come off, it stands straight, gets a skeleton, and keeps a third of its triangles.
import { THREE, meshesOf, piecesOf, cut, thin, openness, folded, wrap } from './kit.js';

export const BONES = ['hips', 'chest', 'head', 'armL', 'foreL', 'handL', 'armR', 'foreR', 'handR', 'legL', 'shinL', 'footL', 'legR', 'shinR', 'footR'];
// where each bone turns, for his left side. The right side is the mirror of it
const JOINT = { hips: [0, 0.98, 0], chest: [0, 1.16, -0.02], head: [0, 1.68, -0.05], arm: [0.225, 1.5, -0.04], fore: [0.455, 1.29, -0.02], hand: [0.425, 1.2, 0.2], leg: [0.135, 0.93, 0.02], shin: [0.137, 0.6, 0.15], foot: [0.137, 0.14, 0.11] };
const at = (name) => { const side = name.at(-1), base = JOINT[name] || JOINT[name.slice(0, -1)]; return new THREE.Vector3(base[0] * (side === 'R' ? -1 : 1), base[1], base[2]); };
const KIND = { cloth: 0, shell: 1, metal: 2, stripe: 3, visor: 4 };
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// pieces in the order biggest first, see the contact sheet the bench can make: what stays and how it is dressed
const LEFT_OUT = new Set([0, 1, 2, 3, 6, 7, 8, 9, 20, 21, 22, 23, 28, 35, 36, 37, 38, 44, 46, 47, 51, 52, 53, 65, 66, 68, 71, 72, 73, 75, 77, 78, 80, 81, 85, 97, 98]);
const SHELL = new Set([14, 15, 16, 17, 24, 26, 27, 29, 45, 48, 49, 59, 61, 69, 84, 86, 91, 102]), HEAD = new Set([14, 15, 16, 17, 25, 27, 48, 49, 62, 105]), CHEST = new Set([18, 24, 26, 29, 33, 34, 39, 40, 45, 54, 55, 56, 59, 61, 69, 70, 74, 82, 83, 84, 86, 87, 88, 89, 90, 91, 93, 99, 100, 101, 102, 103, 104, 107, 108, 109]);
const ARM = new Set([10, 11, 12, 13, 32, 41, 42, 43, 50, 57, 58, 60, 63, 64, 67, 76, 79, 92, 94, 106]), KEEP = { 4: 3400, 5: 3400, 10: 2600, 11: 2600, 12: 2700, 13: 2700, 14: 260, 15: 260, 16: 260, 17: 260, 18: 60, 24: 1500, 25: 1500, 26: 260, 29: 260, 30: 400, 31: 400, 33: 700, 34: 700, 39: 420, 40: 420 };

const kindOf = (i, mesh) => (i === 25 ? KIND.visor : SHELL.has(i) ? KIND.shell : mesh === 9 || mesh === 15 ? KIND.stripe : mesh === 1 || mesh === 7 || mesh === 16 ? KIND.metal : KIND.cloth);

// which two bones hold a corner, and how much the second one does
function held(i, p) {
  const side = p.x > 0 ? 'L' : 'R', bone = (name) => BONES.indexOf(name);
  if (HEAD.has(i)) return [bone('head'), bone('head'), 0];
  if (CHEST.has(i)) return [bone('chest'), bone('chest'), 0];
  if (ARM.has(i)) {
    const S = at('arm' + side), E = at('fore' + side), W = at('hand' + side), up = E.clone().sub(S).normalize(), fore = W.clone().sub(E).normalize(), bend = up.clone().add(fore).normalize();
    const past = (q, way) => p.clone().sub(q).dot(way), hand = smooth(-0.03, 0.035, past(W, fore)), elbow = smooth(-0.085, 0.085, past(E, bend)), shoulder = smooth(-0.07, 0.06, past(S, up));
    if (elbow > 0.98 && hand > 0) return [bone('fore' + side), bone('hand' + side), hand];
    if (elbow > 0) return [bone('arm' + side), bone('fore' + side), elbow];
    return [bone('chest'), bone('arm' + side), shoulder];
  }
  if (p.y > 1.0) return [bone('hips'), bone('chest'), smooth(1.0, 1.26, p.y)];
  if (p.y > 0.76) return [bone('hips'), bone('leg' + side), smooth(1.0, 0.8, p.y) * smooth(0, 0.05, Math.abs(p.x))];
  if (p.y > 0.24) return [bone('leg' + side), bone('shin' + side), smooth(0.72, 0.48, p.y)];
  return [bone('shin' + side), bone('foot' + side), smooth(0.2, 0.09, p.y)];
}

export async function bakeSuit(renderer) {
  const meshes = await meshesOf('emu.glb'), pieces = [], known = new Set();
  meshes.forEach((mesh, m) => {
    for (const faces of piecesOf(mesh.geometry)) {
      if (faces.length < 30) continue;
      const whole = cut(mesh, faces, mesh.matrixWorld), box = new THREE.Box3().setFromArray(whole.points), key = [faces.length, ...box.min, ...box.max].map((v) => v.toFixed(2)).join();
      if (known.has(key)) continue; // the file holds most of the suit twice
      known.add(key);
      pieces.push({ mesh, m, faces });
    }
  });
  pieces.sort((a, b) => b.faces.length - a.faces.length);
  // it stands a little turned, looks away from us, and floats 5 cm up
  const straight = new THREE.Matrix4().makeRotationY(Math.PI + (14 * Math.PI) / 180), middle = new THREE.Vector3();
  let parts = pieces.map(({ mesh, m, faces }, i) => LEFT_OUT.has(i) ? null : { i, kind: kindOf(i, m), ...cut(mesh, faces, straight.clone().multiply(mesh.matrixWorld)) }).filter(Boolean);
  new THREE.Box3().setFromArray(parts.find((p) => p.i === 19).points).getCenter(middle);
  for (const p of parts) for (let k = 0; k < p.points.length; k += 3) { p.points[k] -= middle.x; p.points[k + 1] -= 0.05; p.points[k + 2] -= middle.z; }
  parts = parts.map((p) => thin(p, KEEP[p.i] || Math.max(24, Math.round((p.corners.length / 3) * (p.corners.length > 1500 ? 0.55 : 1)))));
  const open = openness(renderer, parts);

  const total = parts.reduce((n, p) => n + p.points.length / 3, 0), box = new THREE.Box3(), v = new THREE.Vector3();
  for (const p of parts) box.union(new THREE.Box3().setFromArray(p.points));
  const low = box.min.toArray(), size = Math.max(...box.getSize(v)), position = new Uint16Array(total * 3), turn = new Int16Array(total * 2), light = new Uint8Array(total), kind = new Uint8Array(total), bones = new Uint8Array(total * 2), share = new Uint8Array(total), index = [];
  let from = 0;
  parts.forEach((p, k) => {
    for (let j = 0; j < p.points.length / 3; j++) {
      const c = from + j;
      v.fromArray(p.points, j * 3);
      const [a, b, w] = held(p.i, v);
      position.set(v.toArray().map((value, q) => Math.round(((value - low[q]) / size) * 65535)), c * 3);
      turn.set(folded(p.turns.subarray(j * 3, j * 3 + 3)), c * 2);
      light[c] = Math.round(open[k][j] * 255);
      kind[c] = p.kind;
      bones.set([a, b], c * 2);
      share[c] = Math.round(w * 255);
    }
    for (const c of p.corners) index.push(c + from);
    from += p.points.length / 3;
  });
  const joints = Object.fromEntries(BONES.map((name) => [name, at(name).toArray()]));
  return { file: wrap({ corners: total, low, size, bones: BONES, joints }, { position, turn, index: new Uint16Array(index), light, kind, bones2: bones, share }), corners: total, triangles: index.length / 3 };
}
