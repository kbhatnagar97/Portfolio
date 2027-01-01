// What makes a row of houses a lived in street: balconies with their plants, coolers under windows, signs that stick out over the pavement,
// aerials on the roofs, and strings of colored bulbs across the street to the hall.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const RAILS = ['#3a342e', '#e9e0d0', '#a8553a', '#5d6f66', '#d8cdb8'];
const SIGNS = ['#b8402a', '#2f4a7a', '#e0a33e', '#3d6b58', '#f3ead9', '#d97b5a'];
const BULBS = ['#ffd9a0', '#ff8a5c', '#ffe9c4', '#7fd0c0', '#ffd9a0', '#ffb347'];
const BULB_GAP = 0.17, SAG = 0.13;

// many copies of one plain shape, each with its own place, size, turn and color
export function many(geometry, material, items) {
  const mesh = new THREE.InstancedMesh(geometry, material, items.length), m = new THREE.Matrix4(), q = new THREE.Quaternion(), at = new THREE.Vector3(), size = new THREE.Vector3(), tint = new THREE.Color(), turn = new THREE.Euler();
  items.forEach(({ p, s = [1, 1, 1], r = [0, 0, 0], c }, i) => {
    mesh.setMatrixAt(i, m.compose(at.set(...p), q.setFromEuler(turn.set(...r)), size.set(...s)));
    if (c) mesh.setColorAt(i, tint.set(c));
  });
  return mesh;
}

// houses: the plan of the city. ground, shop, floor: heights. baysOf(house): how many windows wide its front is. strings: [[from, to]] places a string of bulbs hangs between
export function createFittings({ houses, ground, shop, floor, baysOf, strings, random }) {
  const group = new THREE.Group(), unit = new THREE.BoxGeometry(1, 1, 1), pick = (list) => list[Math.floor(random() * list.length)];
  const boxes = [], glowing = [];
  for (const b of houses) {
    const top = ground + b.high, streetSide = b.front === 1.2;
    for (let i = 0, n = Math.floor(random() * 3); i < n; i++) boxes.push({ p: [b.x + (random() - 0.5) * (b.wide - 0.5), top + 0.2 + random() * 0.1, b.z + (random() - 0.5) * (b.deep - 0.5)], s: [0.012, 0.4 + random() * 0.3, 0.012], c: '#3a3530' });
    if (b.front > 2 || b.front < -2) continue; // only the two rows the lens comes near
    const bays = baysOf(b), cell = b.wide / bays, face = b.front, kind = random(), rail = pick(RAILS);
    const columns = kind < 0.35 ? [] : kind < 0.8 ? [Math.floor(random() * bays), Math.floor(random() * bays)] : Array.from({ length: bays }, (_, i) => i);
    for (const col of new Set(columns)) for (let j = 1; j < b.floors; j++) {
      if (kind >= 0.8 && (j + col) % 2) continue;
      const x = b.x - b.wide / 2 + (col + 0.5) * cell, y = ground + shop + j * floor + 0.09, wide = cell * 0.8;
      boxes.push({ p: [x, y, face + 0.06], s: [wide, 0.018, 0.12], c: '#cfc4b0' }, { p: [x, y + 0.05, face + 0.116], s: [wide, 0.085, 0.01], c: rail }, { p: [x - wide / 2, y + 0.05, face + 0.06], s: [0.01, 0.085, 0.12], c: rail }, { p: [x + wide / 2, y + 0.05, face + 0.06], s: [0.01, 0.085, 0.12], c: rail });
      if (random() < 0.45) boxes.push({ p: [x + (random() - 0.5) * wide * 0.5, y + 0.1, face + 0.1], s: [0.05 + random() * 0.05, 0.035, 0.035], c: pick(['#5d7d49', '#7a9858', '#87a262']) });
    }
    for (let i = 0, n = 1 + Math.floor(random() * 3); i < n; i++) {
      const col = Math.floor(random() * bays), j = 1 + Math.floor(random() * Math.max(1, b.floors - 1));
      boxes.push({ p: [b.x - b.wide / 2 + (col + 0.5) * cell + cell * 0.2, ground + shop + j * floor + 0.05, face + 0.035], s: [0.1, 0.065, 0.07], c: '#d9d6cf' });
    }
    if (streetSide && random() < 0.7) glowing.push({ p: [b.x + (random() < 0.5 ? -1 : 1) * (b.wide / 2 - 0.1), ground + shop + 0.3 + random() * 0.25, face + 0.1], s: [0.022, 0.3 + random() * 0.14, 0.15], c: pick(SIGNS) });
  }
  // signs are paint by day and light boxes by night
  const lit = { value: 0 }, signPaint = new THREE.MeshStandardMaterial({ roughness: 0.5 });
  signPaint.onBeforeCompile = (shader) => { shader.uniforms.lit = lit; shader.fragmentShader = `uniform float lit;\n${shader.fragmentShader}`.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * lit;'); };
  group.add(many(unit, new THREE.MeshStandardMaterial({ roughness: 0.85 }), boxes), many(unit, signPaint, glowing));

  // strings of bulbs: each hangs in a curve between its two ends
  const wires = [], bulbs = [], a = new THREE.Vector3(), b = new THREE.Vector3(), mid = new THREE.Vector3();
  for (const [from, to] of strings) {
    a.set(...from); b.set(...to); mid.addVectors(a, b).multiplyScalar(0.5); mid.y -= SAG * 2;
    const curve = new THREE.QuadraticBezierCurve3(a.clone(), mid.clone(), b.clone()), count = Math.max(4, Math.round(a.distanceTo(b) / BULB_GAP));
    wires.push(new THREE.TubeGeometry(curve, 20, 0.0035, 4));
    for (let i = 1; i < count; i++) { const at = curve.getPoint(i / count); bulbs.push({ p: [at.x, at.y - 0.02, at.z], s: [0.03, 0.036, 0.03], c: BULBS[(i + bulbs.length) % BULBS.length] }); }
  }
  const bulbLight = new THREE.MeshBasicMaterial({ toneMapped: false });
  const cable = new THREE.Mesh(mergeGeometries(wires), new THREE.MeshStandardMaterial({ color: '#2a2622', roughness: 0.7 }));
  group.add(cable, many(new THREE.SphereGeometry(0.5, 8, 6), bulbLight, bulbs));
  return {
    group,
    // lamp: how far the evening lights are on, 0 to 1. t: seconds, for the flicker
    set(lamp, t) { lit.value = lamp * 1.6; bulbLight.color.setScalar(0.5 + lamp * (2.6 + 0.25 * Math.sin(t * 5.0))); },
  };
}
