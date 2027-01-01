// NASA's Robonaut 2 (github.com/nasa/NASA-3D-Resources) made ready for the page:
// it turns to face us, keeps the body from the waist up (on the page it stands docked on a post, as it first did on the station), keeps a quarter of its triangles,
// and every part that moves gets a name and a place to turn around.
import { THREE, meshesOf, cut, thin, openness, folded, wrap } from './kit.js';

export const KIND = { cloth: 0, shell: 1, gold: 2, chrome: 3, black: 4, grey: 5, light: 6, visor: 7, frame: 8, helmet: 9 };
const BY_MATERIAL = [['BlueLights', 'light'], ['Backpack', 'shell'], ['ChestCover', 'shell'], ['WhiteCloth', 'cloth'], ['Chrome', 'chrome'], ['BlackMetal', 'black'], ['GreyMetal', 'grey'], ['GoldMetal.Head', 'helmet'], ['GoldMetal', 'gold'], ['Visor', 'visor'], ['WhitePlastic', 'shell']];
const kindOf = (mesh) => KIND[(BY_MATERIAL.find(([word]) => mesh.material.name.includes(word)) || [0, 'frame'])[1]];

// which part a mesh belongs to, found by its name or the name of what holds it. keep: triangles left to it
const PARTS = [
  [/^R2Hips$|Knee|Foot|EndEffector/, null], // the stand and the climbing legs
  [/SideHandle/, 'pack', 400], [/R2Backpack|R2001_[12]/, 'pack', 5600],
  [/TorsoShoulderLight/, 'cover', 220], [/^R2ChestCover$/, 'cover', 1400],
  [/^R2Torso$/, 'torso', 6200], [/^R2_Hips$/, 'waist', 1360],
  [/NeckBase/, 'neckBase', 928], [/NeckPitch/, 'neckPitch', 1100], [/NeckYaw/, 'neckYaw', 1100],
  [/R2Head|Mesh024|EarScrew/, 'head', 3000],
  [/InnerShoulder(.)/, 'shoulderIn', 560], [/OuterShoulder(.)/, 'shoulder', 560], [/Bicep(.)/, 'bicep', 1210], [/Elbow(.)/, 'elbow', 710], [/Hand_Cover(.)/, 'hand', 7600],
];
export const BONES = ['root', 'waist', 'torso', 'cover', 'pack', 'neckBase', 'neckPitch', 'neckYaw', 'head', ...['L', 'R'].flatMap((s) => ['shoulderIn', 'shoulder', 'bicep', 'elbow', 'hand', 'fingers'].map((n) => n + s))];
const FINGERS = [1.035, 1.075]; // how far out along the arm the hand ends and the fingers begin

// true when most faces of a part look the other way than their corners say
function inside({ points, turns, corners }) {
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3();
  let against = 0;
  for (let f = 0; f < corners.length; f += 3) {
    a.fromArray(points, corners[f] * 3); b.fromArray(points, corners[f + 1] * 3).sub(a); c.fromArray(points, corners[f + 2] * 3).sub(a);
    against += Math.sign(b.cross(c).dot(n.fromArray(turns, corners[f] * 3)));
  }
  return against < 0;
}

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export async function bakeRobot(renderer) {
  const meshes = await meshesOf('robonaut.glb'), toFace = new THREE.Matrix4().makeRotationY(Math.PI), boxes = {}, v = new THREE.Vector3();
  let parts = [];
  for (const mesh of meshes) {
    const names = `${mesh.name} ${mesh.parent.name}`, found = PARTS.map(([test, part, keep]) => ({ hit: test.exec(mesh.name) || test.exec(mesh.parent.name), part, keep })).find((p) => p.hit);
    if (!found) throw new Error('no part for ' + names);
    if (!found.part) continue;
    // NASA's left is on our right once it faces us, and stays its left
    const side = found.hit[1] === 'L' || found.hit[1] === 'R' ? found.hit[1] : '', bone = found.part + side, faces = Array.from({ length: mesh.geometry.index.count / 3 }, (_, f) => f);
    const whole = cut(mesh, faces, toFace.clone().multiply(mesh.matrixWorld)), kind = kindOf(mesh), keep = kind === KIND.visor ? 600 : found.keep;
    // some parts are wound the wrong way round for the way their corners face
    if (inside(whole)) for (let f = 0; f < whole.corners.length; f += 3) [whole.corners[f + 1], whole.corners[f + 2]] = [whole.corners[f + 2], whole.corners[f + 1]];
    parts.push({ bone, kind, ...thin(whole, keep) });
    (boxes[bone] ||= new THREE.Box3()).union(new THREE.Box3().setFromArray(whole.points));
  }
  const open = openness(renderer, parts, { views: 120, size: 1024, bias: 0.006 });

  // where every part turns
  const middle = (name) => boxes[name].getCenter(new THREE.Vector3()), joints = { root: [0, 0, 0], waist: [0, boxes.waist.min.y, 0], torso: [0, boxes.waist.max.y, 0], cover: [boxes.cover.max.x, middle('cover').y, boxes.cover.max.z * 0.6], pack: middle('pack').toArray() };
  joints.neckBase = [0, boxes.neckBase.min.y, middle('neckBase').z]; joints.neckPitch = [0, middle('neckPitch').y, middle('neckPitch').z]; joints.neckYaw = [0, boxes.neckYaw.min.y, middle('neckYaw').z]; joints.head = [0, boxes.neckYaw.max.y - 0.03, middle('neckYaw').z];
  for (const s of ['L', 'R']) {
    const way = s === 'L' ? 1 : -1, hand = parts.find((p) => p.bone === 'hand' + s), knuckles = new THREE.Box3();
    for (let j = 0; j < hand.points.length; j += 3) if (Math.abs(hand.points[j]) > FINGERS[0] && Math.abs(hand.points[j]) < FINGERS[1]) knuckles.expandByPoint(v.fromArray(hand.points, j));
    for (const name of ['shoulderIn', 'shoulder', 'bicep', 'elbow']) joints[name + s] = middle(name + s).toArray();
    joints['shoulder' + s] = [middle('shoulder' + s).x - way * 0.02, middle('shoulder' + s).y + 0.02, middle('shoulder' + s).z];
    joints['hand' + s] = [boxes['hand' + s].min.x * (way > 0 ? 1 : 0) + boxes['hand' + s].max.x * (way > 0 ? 0 : 1), middle('elbow' + s).y, middle('elbow' + s).z];
    joints['fingers' + s] = knuckles.getCenter(new THREE.Vector3()).toArray();
  }

  const total = parts.reduce((n, p) => n + p.points.length / 3, 0), box = new THREE.Box3();
  for (const p of parts) box.union(new THREE.Box3().setFromArray(p.points));
  const low = box.min.toArray(), size = Math.max(...box.getSize(v)), position = new Uint16Array(total * 3), turn = new Int16Array(total * 2), light = new Uint8Array(total), kind = new Uint8Array(total), bones = new Uint8Array(total * 2), share = new Uint8Array(total), index = [];
  let from = 0;
  parts.forEach((p, k) => {
    const first = BONES.indexOf(p.bone), isHand = p.bone.startsWith('hand'), second = isHand ? BONES.indexOf('fingers' + p.bone.at(-1)) : first;
    if (first < 0) throw new Error('no bone ' + p.bone);
    for (let j = 0; j < p.points.length / 3; j++) {
      const c = from + j;
      v.fromArray(p.points, j * 3);
      position.set(v.toArray().map((value, q) => Math.round(((value - low[q]) / size) * 65535)), c * 3);
      turn.set(folded(p.turns.subarray(j * 3, j * 3 + 3)), c * 2);
      light[c] = Math.round(open[k][j] * 255);
      kind[c] = p.kind;
      bones.set([first, second], c * 2);
      share[c] = isHand ? Math.round(smooth(FINGERS[0], FINGERS[1], Math.abs(v.x)) * 255) : 0;
    }
    for (const c of p.corners) index.push(c + from);
    from += p.points.length / 3;
  });
  const round = (list) => list.map((x) => +x.toFixed(4));
  return { file: wrap({ corners: total, low, size, bones: BONES, joints: Object.fromEntries(BONES.map((name) => [name, round(joints[name])])), boxes: Object.fromEntries(Object.entries(boxes).map(([name, b]) => [name, [round(b.min.toArray()), round(b.max.toArray())]])) }, { position, turn, index: new Uint16Array(index), light, kind, bones2: bones, share }), corners: total, triangles: index.length / 3 };
}
