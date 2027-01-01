// The room the program stands in: a curved wall of monitors, a console with lit keys bent around the operator, cables across the deck.
// Everything is laid out on circles around the operator's seat, so every screen faces it.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { LIGHT } from '../../engine/picture.js';

export const SEAT = 12; // how far in front of the main screen the circles' middle lies
const WALL = 12, FLOOR = -4.2;
const DESK = { front: 5.5, back: 8.2, low: -1.75, rise: 0.45, span: 0.86 }; // the console: radii from the seat, height of its front edge, how much it rises to the back, half its angle
const WING = [3.5, 2.2]; // a side monitor
const FLOWKEYS = 5;
const PALETTE = ['#39424d', '#39424d', '#39424d', '#56616e', '#ffb347', '#6fe39a', '#7fe7ff', '#ff7a7a', '#eaf0f5'].map((c) => new THREE.Color(c));

const polar = (r, a, y, out) => out.set(r * Math.sin(a), y, SEAT - r * Math.cos(a));
const deskY = (r) => DESK.low + ((r - DESK.front) / (DESK.back - DESK.front)) * DESK.rise;

export function createDesk({ small, flows }) {
  const group = new THREE.Group(), v = new THREE.Vector3(), m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(0, 0, 0, 'YXZ'), s = new THREE.Vector3(), tilt = Math.atan(DESK.rise / (DESK.back - DESK.front));
  const steel = new THREE.MeshStandardMaterial({ color: '#1a1f27', roughness: 0.42, metalness: 0.75 }), dark = new THREE.MeshStandardMaterial({ color: '#0e1217', roughness: 0.6, metalness: 0.4 });
  const glassOf = (map) => new THREE.MeshBasicMaterial({ map, toneMapped: false, color: '#c9ced4' });
  const placed = (geometry, x, y, z, turn = 0, lean = 0) => { geometry.rotateX(lean); geometry.rotateY(turn); geometry.translate(x, y, z); return geometry; };

  // ---- the main monitor: a frame that is cut to the size of the program it carries ----
  const main = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), glassOf(null)), frame = new THREE.Mesh(new THREE.BufferGeometry(), steel);
  frame.castShadow = true;
  group.add(main, frame);

  // ---- side monitors: an inner pair on each side for the other workflows, an outer pair for their numbers ----
  const wingShape = new RoundedBoxGeometry(WING[0] + 0.26, WING[1] + 0.26, 0.2, 3, 0.05), wingGlass = new THREE.PlaneGeometry(...WING);
  const wings = Array.from({ length: 8 }, (_, i) => {
    const holder = new THREE.Group(), glass = new THREE.Mesh(wingGlass, glassOf(null)), box = new THREE.Mesh(wingShape, steel);
    glass.position.z = 0.105;
    box.castShadow = true;
    holder.add(box, glass);
    group.add(holder);
    return { holder, glass, side: i % 2 ? 1 : -1, row: i & 2 ? -1 : 1, outer: i >= 4 };
  });

  // ---- the wall behind, the deck, the racks, the lamp ring: one piece of dark metal ----
  const parts = [];
  for (let a = -84; a <= 60; a += 12) { const r = (a * Math.PI) / 180; polar(WALL + 1.4, r, 1.2, v); parts.push(placed(new THREE.BoxGeometry(2.86, 13, 0.3), v.x, v.y, v.z, -r)); polar(WALL + 1.15, r + 0.105, 1.2, v); parts.push(placed(new THREE.BoxGeometry(0.14, 13, 0.5), v.x, v.y, v.z, -r - 0.105)); }
  for (const a of [-1.18, -1.36]) { polar(WALL + 0.2, a, FLOOR + 2.6, v); parts.push(placed(new THREE.BoxGeometry(1.9, 5.2, 1.4), v.x, v.y, v.z, -a)); }
  parts.push(placed(new THREE.BoxGeometry(0.7, 6, 0.5), 0, FLOOR + 3, -0.65));
  parts.push(placed(new THREE.TorusGeometry(9.4, 0.12, 8, 96), 0, 7.2, SEAT - 3.5, 0, Math.PI / 2));
  // thin lamps down the wall's ribs and under the console's lip
  const strips = [];
  for (let a = -66; a <= 54; a += 24) { const r = (a * Math.PI) / 180 + 0.105; polar(WALL + 0.88, r, 1.6, v); strips.push(placed(new THREE.BoxGeometry(0.05, 9, 0.02), v.x, v.y, v.z, -r)); }
  const lampStrips = new THREE.Mesh(mergeGeometries(strips.map((g) => g.toNonIndexed())), new THREE.MeshBasicMaterial({ color: '#6f93c9' }));
  group.add(lampStrips);
  const wall = new THREE.Mesh(mergeGeometries(parts.map((g) => g.toNonIndexed())), dark);
  wall.receiveShadow = true;
  const floor = new THREE.Mesh(new THREE.CircleGeometry(24, 64).rotateX(-Math.PI / 2).translate(0, FLOOR, SEAT - 6), new THREE.MeshStandardMaterial({ color: '#10141a', roughness: 0.36, metalness: 0.55 }));
  floor.receiveShadow = true;
  group.add(wall, floor);

  // ---- the console ----
  const profile = [[DESK.front, FLOOR], [DESK.front, DESK.low - 0.14], [DESK.front + 0.08, DESK.low], [DESK.back - 0.08, DESK.low + DESK.rise], [DESK.back, DESK.low + DESK.rise - 0.1], [DESK.back - 0.5, FLOOR]].map(([r, y]) => new THREE.Vector2(r, y));
  const desk = new THREE.Mesh(new THREE.LatheGeometry(profile, 48, -DESK.span, DESK.span * 2), new THREE.MeshStandardMaterial({ color: '#151a21', roughness: 0.3, metalness: 0.7, side: THREE.DoubleSide }));
  desk.rotation.y = Math.PI;
  desk.position.z = SEAT;
  desk.castShadow = desk.receiveShadow = true;
  group.add(desk);

  // the screen's light lying on the console's top: the same picture, upside down and fading towards us
  const ACROSS = 24, DEEP = 6, shine = new THREE.BufferGeometry(), at = [], uv = [], tone = [], index = [];
  for (let j = 0; j <= DEEP; j++) for (let i = 0; i <= ACROSS; i++) {
    const r = DESK.back - 0.12 - (j / DEEP) * (DESK.back - DESK.front - 0.3), a = (i / ACROSS - 0.5) * 2 * 0.5, k = (1 - j / DEEP) ** 1.4 * (1 - Math.abs(i / ACROSS - 0.5) * 1.2);
    polar(r, a, deskY(r) + 0.012, v);
    at.push(v.x, v.y, v.z); uv.push(i / ACROSS, 0.1 + (j / DEEP) * 0.8); tone.push(k, k, k);
    if (i < ACROSS && j < DEEP) { const n = j * (ACROSS + 1) + i; index.push(n, n + ACROSS + 1, n + 1, n + 1, n + ACROSS + 1, n + ACROSS + 2); }
  }
  shine.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  shine.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  shine.setAttribute('color', new THREE.Float32BufferAttribute(tone, 3));
  shine.setIndex(index);
  const mirror = new THREE.Mesh(shine, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
  mirror.layers.set(LIGHT);
  group.add(mirror);

  // ---- keys: dark caps with a small light on each, in banks, and five large ones in the middle, one per workflow ----
  const spots = [];
  for (let i = 0; i < FLOWKEYS; i++) spots.push({ r: 6.35, a: (i - (FLOWKEYS - 1) / 2) * 0.1, big: 3.1 });
  for (let row = 0; row < 7; row++) {
    const r = 5.86 + row * 0.33, step = 0.25 / r;
    for (let a = -DESK.span + 0.08; a < DESK.span - 0.08; a += step) {
      if (Math.sin(a * 11 + row * 0.3) > 0.8 || Math.sin(a * 5.3 + 1 + (row > 3 ? 2 : 0)) > 0.9) continue; // gaps between the banks
      if (Math.abs(a) < 0.31 && r > 6 && r < 6.75) continue; // room for the five
      spots.push({ r, a, big: 1 });
    }
  }
  const racks = [];
  for (const a of [-1.18, -1.36]) for (let i = 0; i < 40; i++) racks.push({ a, x: ((i % 5) - 2) * 0.3, y: FLOOR + 1.2 + Math.floor(i / 5) * 0.46 });
  const count = spots.length + racks.length;
  const caps = new THREE.InstancedMesh(new THREE.BoxGeometry(0.19, 0.07, 0.19), new THREE.MeshStandardMaterial({ color: '#232a33', roughness: 0.5, metalness: 0.3 }), spots.length);
  const lamps = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.1, 0.1), new THREE.MeshBasicMaterial({ toneMapped: false }), count);
  spots.forEach(({ r, a, big }, i) => {
    polar(r, a, deskY(r) + 0.03, v);
    e.set(tilt, -a, 0);
    caps.setMatrixAt(i, m.compose(v, q.setFromEuler(e), s.set(big, 1, big * 0.8)));
    polar(r, a, deskY(r) + 0.072, v);
    e.set(tilt - Math.PI / 2, -a, 0);
    lamps.setMatrixAt(i, m.compose(v, q.setFromEuler(e), s.set(big * 1.05, big * 0.8, 1)));
    lamps.setColorAt(i, PALETTE[(i * 7) % PALETTE.length]);
  });
  racks.forEach(({ a, x, y }, k) => {
    polar(WALL + 0.2 - 0.71, a, y, v);
    v.x += Math.cos(a) * x; v.z += Math.sin(a) * x;
    e.set(0, -a, 0);
    lamps.setMatrixAt(spots.length + k, m.compose(v, q.setFromEuler(e), s.set(1.2, 0.7, 1)));
    lamps.setColorAt(spots.length + k, PALETTE[(k * 5) % PALETTE.length]);
  });
  caps.castShadow = caps.receiveShadow = true;
  group.add(caps, lamps);

  // ---- cables on the deck, each with a light running through it ----
  const RUNS = small ? 4 : 7, SAMPLES = 40, lines = [], tubes = [];
  for (let i = 0; i < RUNS; i++) {
    const a = -1.3 + (i / (RUNS - 1)) * 2.1, bend = Math.sin(i * 2.3) * 0.25, curve = new THREE.CatmullRomCurve3([polar(DESK.back - 0.7, a * 0.5, FLOOR + 0.5, new THREE.Vector3()), polar(DESK.back + 0.4, a * 0.6 + bend * 0.3, FLOOR + 0.09, new THREE.Vector3()), polar(10.4, a * 0.85 + bend, FLOOR + 0.09, new THREE.Vector3()), polar(WALL + 0.9, a, FLOOR + 0.09, new THREE.Vector3()), polar(WALL + 1.1, a, FLOOR + 2.4, new THREE.Vector3())]);
    tubes.push(new THREE.TubeGeometry(curve, 48, 0.075, 6).toNonIndexed());
    lines.push(new Float32Array(curve.getSpacedPoints(SAMPLES - 1).flatMap((p) => [p.x, p.y, p.z])));
  }
  const cables = new THREE.Mesh(mergeGeometries(tubes), new THREE.MeshStandardMaterial({ color: '#222933', roughness: 0.5, metalness: 0.3 }));
  cables.castShadow = true;
  const beads = new THREE.InstancedMesh(new THREE.SphereGeometry(0.07, 10, 8), new THREE.MeshBasicMaterial({ color: '#ffb347', blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, toneMapped: false }), RUNS * 2);
  beads.layers.set(LIGHT);
  beads.frustumCulled = false;
  group.add(cables, beads);

  // ---- light: what the screens throw into the room ----
  const glow = new THREE.PointLight('#ffb347', 30, 22, 1.5);
  glow.position.set(0, 0.6, 3.2);
  group.add(glow);

  const accent = new THREE.Color(), was = new THREE.Color();
  let seed = 7, lit = -1;
  const next = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  return {
    group, main, wings, glow, lights: [mirror, beads],
    targets: wings.filter((w) => !w.outer).map((w) => w.glass),
    // cut the main monitor to the program's size and hang the side monitors beside it
    shape(wide, high, middle) {
      main.scale.set(wide, high, 1);
      main.position.set(0, middle, 0);
      frame.geometry.dispose();
      frame.geometry = new RoundedBoxGeometry(wide + 0.44, high + 0.44, 0.34, 3, 0.08).translate(0, middle, -0.18);
      const half = Math.asin(Math.min(0.9, (wide / 2 + 0.3) / WALL)), each = (WING[0] / 2 + 0.22) / WALL;
      for (const w of wings) {
        const a = w.side * (half + each + (w.outer ? each * 2 + 0.03 : 0.02));
        polar(WALL, a, middle + w.row * (WING[1] / 2 + 0.2), w.holder.position);
        w.holder.rotation.y = -a;
        w.holder.visible = !small || !w.outer;
      }
    },
    // which of the five large keys is lit, in that workflow's color
    choose(i) {
      if (i === lit) return;
      lit = i;
      accent.set(flows[i].accent);
      glow.color.copy(accent).lerp(was.set('#ffffff'), 0.35);
      beads.material.color.copy(accent);
      for (let k = 0; k < FLOWKEYS; k++) lamps.setColorAt(k, was.set(flows[k].accent).multiplyScalar(k === i ? 1 : 0.16));
      lamps.instanceColor.needsUpdate = true;
    },
    // t: seconds. beat: 0 to 1, how lately a stage lit up
    set(t, beat, still) {
      glow.intensity = 9 + beat * 5;
      mirror.material.opacity = 0.26 + beat * 0.1;
      if (!still) { for (let n = 0; n < 3; n++) lamps.setColorAt(FLOWKEYS + Math.floor(next() * (count - FLOWKEYS)), PALETTE[Math.floor(next() * PALETTE.length)]); lamps.instanceColor.needsUpdate = true; }
      for (let i = 0; i < RUNS * 2; i++) {
        const line = lines[i % RUNS], k = (t * 0.16 + i * 0.37) % 1, f = k * (SAMPLES - 1), n = Math.min(SAMPLES - 2, Math.floor(f)) * 3, part = f - n / 3;
        beads.setMatrixAt(i, m.makeTranslation(line[n] + (line[n + 3] - line[n]) * part, line[n + 1] + (line[n + 4] - line[n + 1]) * part + 0.04, line[n + 2] + (line[n + 5] - line[n + 2]) * part));
      }
      beads.instanceMatrix.needsUpdate = true;
    },
    reflect(map) { mirror.material.map = map; mirror.material.needsUpdate = true; },
  };
}
