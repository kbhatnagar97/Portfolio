// The people of the street: small figures with legs, arms, clothes and hair, in three cuts, so a close shot finds a person and not a peg.
// Each cut is one shape drawn many times. Which part of it is shirt, trousers, skin or hair is written into the shape, and every person brings four colors of their own.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const SHIRT = 0, LEGS = 1, SKIN = 2, HAIR = 3;
const TOPS = ['#b8402a', '#2f4a7a', '#e0a33e', '#3d6b58', '#f3ead9', '#8d5a8f', '#d97b5a', '#c9ced6', '#5c7fa8', '#e6c2b0'];
const BOTTOMS = ['#2a2c38', '#3b4a63', '#5a5048', '#1e1712', '#77705f', '#8c3b2e'];
const SKINS = ['#c68a5e', '#8d5a3c', '#e0b08a', '#6b4630', '#a8714a'];
const HAIRS = ['#16110e', '#2a1c14', '#3a2a20', '#0e0c0c', '#6a6460'];
export const TALL = 0.34; // how tall a grown figure stands

const UP = new THREE.Vector3(0, 1, 0), way = new THREE.Vector3(), q = new THREE.Quaternion();
const marked = (geometry, part) => { const g = geometry.index ? geometry.toNonIndexed() : geometry; g.deleteAttribute('uv'); g.setAttribute('part', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count).fill(part), 1)); return g; };
// a limb from one joint to the next, thicker where it starts
function limb(from, to, thick, thin, part) {
  const long = way.set(to[0] - from[0], to[1] - from[1], to[2] - from[2]).length();
  const g = new THREE.CylinderGeometry(thin, thick, long, 6, 1, true).applyQuaternion(q.setFromUnitVectors(UP, way.normalize()));
  return marked(g.translate((from[0] + to[0]) / 2, (from[1] + to[1]) / 2, (from[2] + to[2]) / 2), part);
}
const ball = (at, r, part, squash = [1, 1, 1], round = 6) => marked(new THREE.SphereGeometry(r, round, round - 2).scale(...squash).translate(...at), part);

// stride: how far the feet are apart, front to back. long: a kurta or dress that falls to the knee. lifted: one hand holds a phone up
function figure({ stride = 0, long = false, lifted = false }) {
  const parts = [], hip = 0.168, shoulder = 0.268;
  for (const s of [-1, 1]) {
    const step = s * stride, foot = [s * 0.02, 0.012, step], knee = [s * 0.02, 0.09, step * 0.45 + (stride ? 0.012 : 0)];
    parts.push(limb([s * 0.018, hip, 0], knee, 0.02, 0.016, LEGS), limb(knee, foot, 0.016, 0.012, LEGS));
    parts.push(marked(new THREE.BoxGeometry(0.026, 0.014, 0.05).translate(foot[0], 0.007, foot[2] + 0.01), HAIR));
    const raise = lifted && s > 0, swing = -step * 0.9;
    const elbow = raise ? [s * 0.056, 0.215, 0.03] : [s * 0.054, 0.205, swing * 0.5], hand = raise ? [s * 0.03, 0.262, 0.062] : [s * 0.052, 0.148, swing + 0.008];
    parts.push(ball([s * 0.046, shoulder - 0.004, 0], 0.016, SHIRT), limb([s * 0.048, shoulder - 0.006, 0], elbow, 0.014, 0.012, SHIRT), limb(elbow, hand, 0.0115, 0.0095, raise ? SHIRT : SKIN), ball(hand, 0.0115, SKIN));
    if (raise) parts.push(marked(new THREE.BoxGeometry(0.016, 0.028, 0.004).translate(hand[0], hand[1] + 0.012, hand[2] + 0.008), HAIR));
  }
  // the chest is wider than it is deep, the hips a little narrower
  parts.push(marked(new THREE.CylinderGeometry(0.047, 0.036, 0.108, 12).scale(1, 1, 0.6).translate(0, 0.222, 0), SHIRT));
  parts.push(marked(new THREE.CylinderGeometry(0.036, 0.039, 0.03, 12).scale(1, 1, 0.62).translate(0, 0.158, 0), long ? SHIRT : LEGS));
  if (long) parts.push(marked(new THREE.CylinderGeometry(0.037, 0.052, 0.085, 12).scale(1, 1, 0.66).translate(0, 0.118, 0), SHIRT));
  parts.push(limb([0, 0.272, 0], [0, 0.292, 0], 0.012, 0.011, SKIN), ball([0, 0.313, 0.002], 0.027, SKIN, [0.92, 1.12, 1], 10));
  // hair: a cap over the top and the back of the head, longer on the long cut
  parts.push(marked(new THREE.SphereGeometry(0.0295, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.56).scale(0.95, 1.1, 1.04).rotateX(-0.42).translate(0, 0.316, -0.002), HAIR));
  if (long) parts.push(marked(new THREE.CylinderGeometry(0.024, 0.02, 0.05, 8).scale(1, 1, 0.5).translate(0, 0.283, -0.018), HAIR));
  const g = mergeGeometries(parts);
  g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 3).fill(1), 3));
  return g;
}

const CUTS = [{}, { long: true }, { lifted: true }, { stride: 0.034 }, { stride: 0.034, long: true }];
const WALKING = [3, 4], STANDING = [0, 1, 2];

function cloth() {
  const material = new THREE.MeshStandardMaterial({ roughness: 0.82, vertexColors: true });
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = `attribute float part; attribute vec3 shirt, legs, skin, hair;\n${shader.vertexShader}`.replace('#include <color_vertex>', '#include <color_vertex>\nvColor.rgb = part < 0.5 ? shirt : part < 1.5 ? legs : part < 2.5 ? skin : hair;');
  };
  material.customProgramCacheKey = () => 'hapnin folk';
  return material;
}

// people: [{ x, z, s: size, speed: along the street, 0 for those who stand, face: which way a standing one looks, in radians }]
export function createFolk(people, ground, random) {
  const group = new THREE.Group(), material = cloth(), pick = (list) => list[Math.floor(random() * list.length)], tint = new THREE.Color();
  const crowds = CUTS.map(() => []);
  for (const person of people) crowds[pick(person.speed ? WALKING : STANDING)].push(person);
  const sets = crowds.map((crowd, cut) => {
    if (!crowd.length) return null;
    const geometry = figure(CUTS[cut]), mesh = new THREE.InstancedMesh(geometry, material, crowd.length), colors = { shirt: TOPS, legs: BOTTOMS, skin: SKINS, hair: HAIRS };
    for (const [name, list] of Object.entries(colors)) {
      const values = new Float32Array(crowd.length * 3);
      crowd.forEach((_, i) => tint.set(pick(list)).toArray(values, i * 3));
      geometry.setAttribute(name, new THREE.InstancedBufferAttribute(values, 3));
    }
    mesh.frustumCulled = false; // the crowd is spread along the whole street
    group.add(mesh);
    return { mesh, crowd };
  }).filter(Boolean);
  const m = new THREE.Matrix4(), at = new THREE.Vector3(), turn = new THREE.Quaternion(), size = new THREE.Vector3(), lean = new THREE.Euler();
  const put = (mesh, i, person, t) => {
    const walking = person.speed !== 0, beat = t * 7 + person.x * 3 + i;
    lean.set(walking ? 0.05 : 0, walking ? (person.speed > 0 ? 1 : -1) * Math.PI / 2 : person.face + Math.sin(t * 0.4 + i * 2.1) * 0.25, walking ? Math.sin(beat) * 0.04 : Math.sin(t * 0.9 + i) * 0.015);
    m.compose(at.set(person.x, ground + (walking ? Math.abs(Math.sin(beat)) * 0.008 : 0), person.z), turn.setFromEuler(lean), size.setScalar(person.s));
    mesh.setMatrixAt(i, m);
  };
  return {
    group,
    // t: seconds, for the sway of those who stand. dt: seconds since the last picture, for the way of those who walk. reach: the street's half length
    set(t, dt, reach) {
      for (const { mesh, crowd } of sets) {
        crowd.forEach((person, i) => {
          if (person.speed) { person.x += person.speed * dt; if (person.x > reach) person.x = -reach; else if (person.x < -reach) person.x = reach; }
          put(mesh, i, person, t);
        });
        mesh.instanceMatrix.needsUpdate = true;
      }
    },
  };
}
