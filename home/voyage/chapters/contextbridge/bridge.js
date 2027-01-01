// The bridge itself: two riveted towers, a girder deck on a truss, two main cables with their sag, and the hangers between cable and deck, which are strings.
// Measures are the bridge's own: it runs along x, the road is at height 0, the towers stand at plus and minus SPAN.half.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { lerp, rng } from '../../engine/clock.js';

export const SPAN = { half: 7, end: 24, top: 5.4, low: 0.55, wide: 0.85 };
const ROAD = { from: -25, to: 37 }; // the road runs on past both anchorages and out through the skin of its world
export const RAIL = { z: SPAN.wide + 0.22, y: -0.27 }; // the line the capsules ride, on the side the lens is on
const DECK = { deep: 0.5, truss: 1.2, step: 0.5 };
const LEG = { wide: 0.46, deep: 0.42, foot: -11 };
const SIDE_SAG = 0.7;
const HANGER = { step: 0.5, wire: 0.013, clear: 0.4, hum: 0.011, most: 0.11 };
const RIVET = { size: 0.021, step: 0.14 };
const UP = new THREE.Vector3(0, 1, 0), ALONG = new THREE.Vector3(1, 0, 0);

// how high the main cable hangs over the road: a parabola between the towers, a shallower one out to each anchor
export const cableHeight = (x) => {
  const a = Math.abs(x);
  if (a <= SPAN.half) return SPAN.low + (SPAN.top - SPAN.low) * (a / SPAN.half) ** 2;
  const u = (a - SPAN.half) / (SPAN.end - SPAN.half);
  return lerp(SPAN.top, 0.25, u) - SIDE_SAG * 4 * u * (1 - u);
};

const box = (w, h, d, x = 0, y = 0, z = 0) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
const beam = (from, to, thick) => {
  const a = new THREE.Vector3(...from), way = new THREE.Vector3(...to).sub(a), g = new THREE.BoxGeometry(way.length(), thick, thick);
  return g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(ALONG, way.clone().normalize())).translate(...a.addScaledVector(way, 0.5).toArray());
};
const every = (from, to, step, make) => { const out = []; for (let v = from; v <= to + 1e-6; v += step) out.push(make(v)); return out.flat(); };

function deckParts() {
  const long = ROAD.to - ROAD.from, mid = (ROAD.to + ROAD.from) / 2, sides = [1, -1], parts = [];
  for (const s of sides) {
    const z = s * SPAN.wide;
    parts.push(box(long, DECK.deep, 0.04, mid, -DECK.deep / 2, z), box(long, 0.05, 0.2, mid, -0.025, z), box(long, 0.05, 0.2, mid, -DECK.deep + 0.025, z)); // an I girder: web and two flanges
    parts.push(box(long, 0.07, 0.09, mid, -DECK.truss, z)); // the truss's lower chord
    parts.push(box(long, 0.025, 0.025, mid, 0.3, z), box(long, 0.02, 0.02, mid, 0.18, z)); // hand rails
  }
  parts.push(...every(ROAD.from, ROAD.to, DECK.step, (x) => sides.flatMap((s) => [box(0.035, DECK.deep - 0.1, 0.11, x, -DECK.deep / 2, s * (SPAN.wide + 0.035)), box(0.03, 0.3, 0.03, x, 0.15, s * SPAN.wide)])));
  parts.push(...every(ROAD.from, ROAD.to - 1, 1, (x) => [
    ...sides.flatMap((s) => [beam([x, -DECK.deep, s * SPAN.wide], [x + 0.5, -DECK.truss, s * SPAN.wide], 0.05), beam([x + 0.5, -DECK.truss, s * SPAN.wide], [x + 1, -DECK.deep, s * SPAN.wide], 0.05)]),
    box(0.07, 0.28, SPAN.wide * 2, x, -DECK.deep + 0.16, 0), box(0.05, 0.05, SPAN.wide * 2, x + 0.5, -DECK.truss, 0),
    beam([x, -DECK.truss, -SPAN.wide], [x + 0.5, -DECK.truss, SPAN.wide], 0.03), beam([x + 0.5, -DECK.truss, SPAN.wide], [x + 1, -DECK.truss, -SPAN.wide], 0.03),
    box(0.03, 0.16, 0.16, x + 0.25, RAIL.y + 0.02, SPAN.wide + 0.1), // the brackets that carry the capsule rail
  ]));
  return parts;
}

function towerParts(x) {
  const parts = [], { top, wide } = SPAN, portal = [2.1, top - 0.55];
  for (const s of [1, -1]) {
    const z = s * wide;
    parts.push(box(LEG.wide, top + 0.6, LEG.deep, x, (top - 0.6) / 2, z), box(LEG.wide + 0.16, -0.6 - LEG.foot, LEG.deep + 0.12, x, (LEG.foot - 0.6) / 2, z));
    parts.push(box(LEG.wide + 0.14, 0.12, LEG.deep + 0.12, x, top + 0.06, z), box(LEG.wide + 0.08, 0.07, LEG.deep + 0.07, x, top - 0.12, z));
    parts.push(...every(LEG.foot + 1.2, top - 0.8, 1.2, (y) => box(LEG.wide + (y < -0.6 ? 0.22 : 0.05), 0.045, LEG.deep + (y < -0.6 ? 0.18 : 0.05), x, y, z))); // where one plate is joined to the next
  }
  for (const y of portal) parts.push(box(0.36, 0.34, wide * 2, x, y, 0), box(0.42, 0.04, wide * 2, x, y + 0.19, 0), box(0.42, 0.04, wide * 2, x, y - 0.19, 0));
  const cross = (low, high) => parts.push(beam([x, low, -wide + 0.2], [x, high, wide - 0.2], 0.09), beam([x, low, wide - 0.2], [x, high, -wide + 0.2], 0.09));
  const mid = (portal[0] + portal[1]) / 2;
  cross(portal[0] + 0.2, mid); cross(mid, portal[1] - 0.2);
  parts.push(box(0.2, 0.2, wide * 2, x, mid, 0));
  for (let y = -1.5; y > LEG.foot + 2.5; y -= 2.6) { cross(y - 2.4, y); parts.push(box(0.24, 0.2, wide * 2, x, y, 0)); }
  return parts;
}

// where a main cable comes down and is held: a heavy block on each side of the road, tied under it, on a pier of its own
function anchorParts(x) {
  const parts = [box(1.5, 0.5, SPAN.wide * 2 + 0.7, x, -DECK.truss - 0.3, 0), box(1.1, -LEG.foot - DECK.truss - 0.5, 1.5, x, (LEG.foot - DECK.truss - 0.5) / 2, 0)];
  for (const s of [1, -1]) parts.push(box(1.7, 1.5, 0.34, x, -0.35, s * (SPAN.wide + 0.2)), box(1.9, 0.1, 0.42, x, 0.43, s * (SPAN.wide + 0.2)));
  return parts;
}

// rivet heads along the towers' plates and the girder's flanges, on the faces the lens can see
function rivets(material) {
  const head = new THREE.SphereGeometry(RIVET.size, 6, 3, 0, Math.PI * 2, 0, Math.PI / 2), spots = [], near = new THREE.Vector3(0, 0, 1);
  const put = (x, y, z, out) => spots.push([x, y, z, out]);
  for (const x of [-SPAN.half, SPAN.half]) for (let y = LEG.foot + 4; y < SPAN.top; y += RIVET.step) {
    const low = y < -0.6, w = LEG.wide / 2 + (low ? 0.08 : 0), d = LEG.deep / 2 + (low ? 0.06 : 0);
    for (const s of [1, -1]) {
      put(x + s * (w - 0.05), y, SPAN.wide + d, near);
      put(x + s * w, y, SPAN.wide + d - 0.05, ALONG.clone().multiplyScalar(s));
      put(x + s * w, y, SPAN.wide - d + 0.05, ALONG.clone().multiplyScalar(s));
    }
  }
  for (let x = ROAD.from; x < ROAD.to; x += RIVET.step) for (const y of [-0.07, -DECK.deep + 0.07]) put(x, y, SPAN.wide + 0.02, near);
  const mesh = new THREE.InstancedMesh(head, material, spots.length), m = new THREE.Matrix4(), q = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1), at = new THREE.Vector3();
  spots.forEach(([x, y, z, out], i) => mesh.setMatrixAt(i, m.compose(at.set(x, y, z), q.setFromUnitVectors(UP, out), one)));
  return mesh;
}

function cableParts() {
  const points = (z) => every(-SPAN.end, SPAN.end, 0.25, (x) => new THREE.Vector3(x, cableHeight(x), z)), parts = [];
  for (const s of [1, -1]) {
    const z = s * SPAN.wide;
    parts.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points(z), false, 'catmullrom', 0.2), 420, 0.062, 10));
    for (const x of [-SPAN.half, SPAN.half]) parts.push(new THREE.CylinderGeometry(0.2, 0.2, LEG.deep + 0.14, 24).rotateX(Math.PI / 2).translate(x, SPAN.top + 0.02, z)); // the saddle the cable runs over
    parts.push(new THREE.CylinderGeometry(0.028, 0.028, SPAN.end * 2, 10).rotateZ(Math.PI / 2).translate(0, RAIL.y, s * RAIL.z));
  }
  return parts;
}

// where the hangers stand: both sides, all along, except where a tower is in the way
function hangerSpots() {
  const spots = [];
  for (let x = -SPAN.end + 1; x <= SPAN.end - 1; x += HANGER.step) {
    if (Math.abs(Math.abs(x) - SPAN.half) < HANGER.clear) continue;
    for (const s of [1, -1]) spots.push({ x, z: s * SPAN.wide, long: cableHeight(x) });
  }
  return spots;
}

// each hanger is one string: its bow is worked out here every picture and bent in the shader, fixed at both ends
function createHangers(material) {
  const spots = hangerSpots(), wire = new THREE.CylinderGeometry(1, 1, 1, 5, 14, true).translate(0, 0.5, 0), bow = new THREE.InstancedBufferAttribute(new Float32Array(spots.length), 1);
  wire.setAttribute('aBow', bow);
  const strung = material.clone();
  strung.defines = { USE_UV: '' };
  strung.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nattribute float aBow;')
      .replace('#include <project_vertex>', 'vec4 mvPosition = instanceMatrix * vec4(transformed, 1.0);\nmvPosition.x += aBow * sin(3.14159265 * uv.y);\nmvPosition = modelViewMatrix * mvPosition;\ngl_Position = projectionMatrix * mvPosition;');
  };
  strung.customProgramCacheKey = () => 'bridge hanger';
  const mesh = new THREE.InstancedMesh(wire, strung, spots.length), m = new THREE.Matrix4(), random = rng(7);
  const clamps = [], strings = spots.map((spot, i) => {
    mesh.setMatrixAt(i, m.makeScale(HANGER.wire, spot.long, HANGER.wire).setPosition(spot.x, 0, spot.z));
    clamps.push(new THREE.CylinderGeometry(0.082, 0.082, 0.09, 12).rotateZ(Math.PI / 2).translate(spot.x, spot.long, spot.z), box(0.05, 0.07, 0.05, spot.x, 0.035, spot.z));
    return { ...spot, swing: 0, phase: random() * 6.28, pitch: 16 / Math.sqrt(spot.long + 0.4), side: 0 };
  });
  return { mesh, strings, bow, clamps };
}

export function createBridge() {
  const paint = new THREE.MeshPhysicalMaterial({ color: '#191710', metalness: 0.5, roughness: 0.44, clearcoat: 0.35, clearcoatRoughness: 0.4 });
  const steel = new THREE.MeshPhysicalMaterial({ color: '#b4bac4', metalness: 1, roughness: 0.3 });
  const road = new THREE.MeshStandardMaterial({ color: '#23211c', roughness: 0.85 });
  const g = new THREE.Group(), hangers = createHangers(steel), mid = new THREE.Vector3();
  g.add(
    new THREE.Mesh(mergeGeometries([...deckParts(), ...towerParts(-SPAN.half), ...towerParts(SPAN.half), ...anchorParts(-SPAN.end), ...anchorParts(SPAN.end), ...anchorParts((SPAN.end + ROAD.to) / 2)]), paint),
    new THREE.Mesh(mergeGeometries([...cableParts(), ...hangers.clamps]), steel),
    new THREE.Mesh(box(ROAD.to - ROAD.from, 0.06, SPAN.wide * 2 - 0.04, (ROAD.to + ROAD.from) / 2, -0.05, 0), road),
    rivets(paint), hangers.mesh,
  );
  return {
    g, paint, steel, hangers: hangers.strings.length,
    // the strings hum a little in the wind, and ring when the pointer is drawn across them
    set({ t, dt, ptr, camera }) {
      const ring = Math.exp(-dt * 0.9), awake = ptr.awake > 0.5;
      hangers.strings.forEach((s, i) => {
        mid.set(s.x, s.long * 0.5, s.z).applyMatrix4(g.matrixWorld).project(camera);
        const side = Math.sign(mid.x - ptr.sx), across = awake && s.side && side !== s.side && Math.abs(mid.z) < 1 && Math.abs(mid.y - ptr.sy) < 0.7;
        if (across) s.swing = Math.min(HANGER.most, s.swing + 0.03 + Math.abs(ptr.vx) * 0.03);
        s.side = side; s.seen = mid.x;
        s.swing *= ring;
        s.phase += dt * s.pitch;
        hangers.bow.array[i] = (s.swing + HANGER.hum * Math.sqrt(s.long) * (0.6 + 0.4 * Math.sin(t * 0.5 + s.x * 0.4))) * Math.sin(s.phase);
      });
      hangers.bow.needsUpdate = true;
    },
    // ring the strings nearest one place across the screen, the nearest one loudest
    pluckNear(across, power = 0.1) { for (const s of hangers.strings) s.swing = Math.max(s.swing, power * Math.exp(-(((s.seen - across) * 9) ** 2))); },
    // ring the string a capsule passes under, on the side it rides
    pluckAt(x, power = 0.05) { for (const s of hangers.strings) if (s.z > 0 && Math.abs(s.x - x) < HANGER.step * 0.25) s.swing = Math.max(s.swing, power); },
  };
}
