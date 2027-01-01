// A box with round corners and edges: the same points and the same picture on its faces as RoundedBoxGeometry from three, about ten times sooner.
// Which way every point looks depends only on how finely the corners are cut, so that is worked out once and kept.
import * as THREE from 'three';

const ARC = Math.PI / 4;
// for each of the six sides, which way it faces, and for the picture's two directions: the axis it runs along, the axis it leaves out, and whether it runs backwards
const SIDES = [
  [[1, 0, 0], [2, 1, false], [1, 2, true]], [[-1, 0, 0], [2, 1, true], [1, 2, true]],
  [[0, 1, 0], [0, 2, true], [2, 0, false]], [[0, -1, 0], [0, 2, true], [2, 0, true]],
  [[0, 0, 1], [0, 1, true], [1, 0, true]], [[0, 0, -1], [0, 1, false], [1, 0, true]],
];
const kept = new Map();

function corners(steps) {
  if (kept.has(steps)) return kept.get(steps);
  const cut = steps * 2 + 1, box = new THREE.BoxGeometry(1, 1, 1, cut, cut, cut).toNonIndexed(), at = box.attributes.position.array, points = at.length / 3, half = 0.5 / cut;
  const side = new Float32Array(points * 3), normal = new Float32Array(points * 3), turned = new Float32Array(points * 2), ahead = new Uint8Array(points * 2), v = new THREE.Vector3(), flat = new THREE.Vector3(), face = new THREE.Vector3();
  for (let i = 0; i < points; i++) {
    const [way, ...runs] = SIDES[Math.floor(i / (points / 6))];
    face.fromArray(way);
    v.fromArray(at, i * 3);
    for (let k = 0; k < 3; k++) side[i * 3 + k] = Math.sign(v.getComponent(k));
    v.set(v.x - side[i * 3] * half, v.y - side[i * 3 + 1] * half, v.z - side[i * 3 + 2] * half).normalize().toArray(normal, i * 3);
    runs.forEach(([along, out], k) => {
      flat.copy(v).setComponent(out, 0).normalize();
      turned[i * 2 + k] = 1 - flat.angleTo(face) / ARC;
      ahead[i * 2 + k] = Math.sign(flat.getComponent(along)) === 1 ? 1 : 0;
    });
  }
  const found = { points, side, normal, turned, ahead };
  kept.set(steps, found);
  return found;
}

export function roundedBox(wide = 1, high = 1, deep = 1, steps = 2, round = 0.1) {
  const r = Math.min(wide / 2, high / 2, deep / 2, round), { points, side, normal, turned, ahead } = corners(steps), size = [wide, high, deep], inner = size.map((s) => s / 2 - r);
  const position = new Float32Array(points * 3), uv = new Float32Array(points * 2), arc = (Math.PI * r) / 2, straight = size.map((s) => Math.max(s - 2 * r, 0)), each = points / 6;
  for (let i = 0; i < position.length; i++) position[i] = inner[i % 3] * side[i] + normal[i] * r;
  for (let s = 0; s < 6; s++) for (let k = 0; k < 2; k++) {
    const [along, , backwards] = SIDES[s][k + 1], long = straight[along], share = (0.5 * arc) / (arc + long), rest = long / (arc + long) + share;
    for (let i = s * each; i < (s + 1) * each; i++) {
      const j = i * 2 + k, u = ahead[j] ? turned[j] * share : rest + share * (1 - turned[j]);
      uv[j] = backwards ? 1 - u : u;
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(position, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(normal.slice(), 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  for (let s = 0; s < 6; s++) g.addGroup(s * each, each, s); // every side can wear a material of its own
  g.userData.box = size; // for whoever wants the plain box instead, seen from far away
  return g;
}
