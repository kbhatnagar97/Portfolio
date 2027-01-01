// The eight apps for the orbit, each about one unit in radius. Six are the 3D models of the apps themselves (lib/apps, lib/mitthu).
// Hapnin and Two Cents Daily have none, so theirs are made here.
// make() gives back { g, set(open, time) }: open 0 is shut, 1 is open enough to see what is inside.
import * as THREE from 'three';
import { V, std, rng, lerp, clamp, smooth } from './kit.js';
import { metal, gloss, mesh, rbox, cyl, ball, hoop, gear, many, around, paint } from './bits.js';
import { fuse } from './fuse.js';
import { makePlanet } from './apps/planet.js';
import { makeSky } from './apps/sky.js';
import { makeLaptop, makePhone, STARTED, CARRIED } from './apps/devices.js';
import { makeSoundField } from './apps/soundfield.js';
import { Brain } from './mitthu/brain.js';

const PI = Math.PI, TAU = PI * 2;
const light = (color, power = 2.4) => new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power), toneMapped: false });
const brass = () => metal('#d9a441', 0.24), steel = () => metal('#c9ccd2', 0.26), copper = () => metal('#b87333', 0.3);
const pivot = (at, ...kids) => { const g = new THREE.Group(); g.position.copy(at); kids.forEach((k) => g.add(k)); return g; };
const whole = (...kids) => { const g = new THREE.Group(); kids.forEach((k) => g.add(k)); return g; };
const spots = (list) => list.map(([x, y, z, more]) => ({ x, y, z, ...more }));

// One row of chance runs through the map, the windows and the town, each taking up where the one before left off.
// A picture may be painted again at any time, so each starts the row anew and skips what came before it
const MAP_DRAWS = 28, WINDOW_DRAWS = 96;
const chance = (skip) => { const R = rng(5); for (let i = 0; i < skip; i++) R(); return R; };

// a paper map that unfolds, with the city standing up out of it
function city() {
  const W = 0.42, map = paint(512, 512, (x, w) => {
    const R = chance(0);
    x.fillStyle = '#f7f0e2'; x.fillRect(0, 0, w, w); x.strokeStyle = '#9cc7e8'; x.lineWidth = 46; x.beginPath(); x.moveTo(-10, 330); x.bezierCurveTo(160, 250, 250, 430, 530, 300); x.stroke();
    x.fillStyle = '#bfe0a8'; for (let i = 0; i < 7; i++) x.fillRect(R() * w, R() * w, 36 + R() * 46, 30 + R() * 40);
    x.strokeStyle = '#d8cbb2'; for (let i = 0; i < 18; i++) { x.lineWidth = i % 5 ? 3 : 9; x.beginPath(); x.moveTo((i / 17) * w, 0); x.lineTo((i / 17) * w, w); x.moveTo(0, (i / 17) * w); x.lineTo(w, (i / 17) * w); x.stroke(); }
    x.strokeStyle = '#ff4b38'; x.lineWidth = 6; x.setLineDash([14, 10]); x.beginPath(); x.moveTo(30, 470); x.lineTo(210, 260); x.lineTo(330, 280); x.lineTo(480, 60); x.stroke();
  });
  const windows = paint(128, 256, (x) => { const R = chance(MAP_DRAWS); x.fillStyle = '#20222a'; x.fillRect(0, 0, 128, 256); for (let j = 0; j < 16; j++) for (let i = 0; i < 6; i++) { const v = R(); x.fillStyle = v < 0.17 ? '#ffd08a' : v < 0.24 ? '#fff1d6' : v < 0.42 ? '#6b4c2c' : '#0f1014'; x.fillRect(i * 21 + 4, j * 16 + 3, 13, 9); } });
  const wall = std('#ffffff', { map: windows, emissive: '#ffffff', emissiveMap: windows, emissiveIntensity: 1.3, roughness: 0.4 }), roof = std('#30323b', { metalness: 0.4, roughness: 0.4 }), red = std('#ff4b38', { emissive: '#ff4b38', emissiveIntensity: 0.5, roughness: 0.3, clearcoat: 0.6 }), paper = std('#ffffff', { map, roughness: 0.85 }), edge = std('#e6d9bf', { roughness: 0.9 });
  wall.userData.shard = new THREE.Color('#ffb45e');
  const R = chance(MAP_DRAWS + WINDOW_DRAWS);
  const strips = [-1.5, -0.5, 0.5, 1.5].map((i, n) => {
    const sheet = new THREE.BoxGeometry(W, 0.016, 1.36), uv = sheet.attributes.uv; for (let k = 0; k < uv.count; k++) uv.setX(k, (n + uv.getX(k)) / 4);
    const blocks = []; for (let a = 0; a < 3; a++) for (let b = 0; b < 9; b++) { const z = -0.6 + b * 0.15, x = -0.13 + a * 0.13, far = Math.hypot(i * W + x, z); if (R() < 0.16 || Math.abs(z - i * 0.18) < 0.05) continue; const h = 0.07 + Math.pow(clamp(1 - far / 0.95), 1.4) * 0.72 * (0.35 + R() * 0.8), s = 0.078 + R() * 0.03; blocks.push(new THREE.Mesh(new THREE.BoxGeometry(s, h, s).translate(x, h / 2, z), R() < 0.1 ? red : [wall, wall, roof, roof, wall, wall])); if (h > 0.4) blocks.push(cyl(0.004, 0.14, steel(), x, h + 0.07, z, 6), rbox(s * 0.6, 0.03, s * 0.6, 0.005, roof, x, h + 0.015, z)); }
    const paperPart = fuse(new THREE.Mesh(sheet, [edge, edge, paper, edge, edge, edge])), town = fuse(blocks); town.position.y = 0.008;
    return { hinge: whole(paperPart, town), town, i };
  });
  const pinShape = [new THREE.SphereGeometry(0.05, 20, 14), new THREE.ConeGeometry(0.045, 0.13, 18).rotateX(PI).translate(0, -0.08, 0)], pinRed = gloss('#ff4b38', { emissive: '#ff4b38', emissiveIntensity: 0.7 });
  const pins = [[-0.5, -0.3], [-0.22, 0.38], [0.18, -0.06], [0.36, 0.42], [0.56, -0.36]].map(([x, z]) => { const p = fuse(pinShape.map((s) => new THREE.Mesh(s, pinRed)), ball(0.021, light('#ffffff', 1.6), 0, 0.012, 0.036, 12)); p.position.set(x, 0, z); return p; });
  const g = whole(...strips.map((s) => s.hinge), ...pins); g.position.y = -0.2;
  return { g: whole(g), set(open, t) {
    const fold = lerp(0.62, 0.05, open), c = Math.cos(fold), s = Math.sin(fold);
    strips.forEach(({ hinge, town, i }, n) => { const up = n % 2 ? -1 : 1; hinge.rotation.z = up * fold * 0.55; hinge.position.set(i * W * lerp(0.84, 1, c), (s * W * 0.14) * (n === 1 || n === 2 ? 1 : 0.4), 0); town.scale.y = lerp(0.72, 1.12, open); });
    pins.forEach((p, i) => (p.position.y = 0.52 + (i === 2 ? 0.32 : 0) + open * 0.1 + Math.abs(Math.sin(t * 1.7 + i)) * 0.06));
  } };
}

// The Earth of OrbitalSpace: its tiles stand up as it opens
const planet = ({ earth }) => makePlanet({ earth });

// the sky of Astrolenz
function sky() {
  const bare = makeSky(0.92, { signs: false }); // as grains of light the twelve outer signs only blur the rings
  bare.set(0, 0);
  return { ...makeSky(0.92), shape: bare.g };
}

// the laptop and the phone of ContextBridge, and what was said on one jumping over to the other
function devices() {
  const laptop = makeLaptop(STARTED), phone = makePhone(CARRIED), SIZE = 0.047, colors = ['#ffffff', '#ffe27a', '#ffffff', '#ffe27a'];
  laptop.fold(1);
  laptop.g.scale.setScalar(SIZE);
  phone.g.scale.setScalar(SIZE * 1.25);
  const notes = colors.map((c, i) => { const n = fuse(rbox(0.2, 0.1, 0.016, 0.03, std(c, { roughness: 0.5, emissive: c, emissiveIntensity: 0.55 }), 0, 0, 0), [0.13, 0.085].map((w, k) => rbox(w, 0.012, 0.004, 0.002, std('#17181d'), -0.02 + k * -0.02, 0.018 - k * 0.034, 0.01))); n.userData.at = i / colors.length; return n; });
  return { g: whole(laptop.g, phone.g, ...notes), set(open, t) {
    laptop.g.position.set(-0.26 - open * 0.14, -0.5, -0.12);
    laptop.g.rotation.y = 0.32;
    phone.g.position.set(0.68 + open * 0.16, -0.08 + Math.sin(t * 1.1) * 0.02, 0.34);
    phone.g.rotation.set(-0.04, -0.34, -0.05);
    notes.forEach((n) => { const k = (n.userData.at + t * 0.11) % 1, high = Math.sin(k * PI); n.position.set(lerp(-0.3, 0.8, k), lerp(0.05, 0.1, k) + high * (0.42 + open * 0.3), lerp(0, 0.42, k)); n.rotation.set(0, lerp(0.3, -0.3, k), (0.5 - k) * 0.5); n.scale.setScalar(Math.max(0.001, smooth(clamp(high * 3)))); });
  } };
}

// the 3D man of Habit Tracker, squatting with his bar
function lifter({ man }) {
  if (!man) return spare();
  const SIZE = 0.98, holder = whole(man.g), shape = whole(man.statue(0.42));
  for (const one of [holder, shape]) { one.scale.setScalar(SIZE); one.position.y = -0.88 * SIZE; }
  man.set(0);
  return { g: whole(holder), shape: whole(shape), set: (open, t) => man.set(t / man.seconds) };
}

// VideoNote's field of sound
function field() {
  const sound = makeSoundField({ across: 26, gap: 0.078, high: 0.62 });
  sound.g.position.y = -0.22;
  return { g: whole(sound.g), set: sound.set };
}

// Mitthu himself, from his own app. He waves when somebody comes near
function parrot({ bird }) {
  // a plain stand-in for his body, for whoever needs to know where he is solid
  const shape = whole(ball(0.4, std('#239c9e'), 0, 0.42, 0, 24), ball(0.42, std('#ffe1b4'), 0, -0.3, 0.05, 24), ball(0.2, std('#ff7570'), 0, 0.05, 0.16, 16)), brain = new Brain();
  let near = false, last = 0;
  bird.tall(1.9);
  bird.g.position.y = -0.95;
  return { g: whole(bird.g), shape, set(open, t) {
    if (open > 0.6 && !near) brain.play('wave');
    near = open > 0.6;
    const { pose, sway } = brain.step(clamp(t - last, 0, 0.05));
    last = t;
    bird.wear(pose, sway, t);
  } };
}

// a thick coin that opens like a locket on a tiny stage
function coin() {
  const b = metal('#d9a441', 0.3), deepGold = metal('#a8772a', 0.38), red = gloss('#d2452d'), paperMat = std('#ebddbe', { roughness: 0.9 }), blue = std('#2a7a8c', { roughness: 0.85 }), R = 0.82;
  const struck = paint(512, 512, (x, w) => { const m = w / 2; x.fillStyle = '#808080'; x.fillRect(0, 0, w, w); x.strokeStyle = '#ffffff'; x.lineWidth = 10; x.beginPath(); x.arc(m, m, 226, 0, TAU); x.stroke(); x.fillStyle = '#ffffff'; for (let i = 0; i < 48; i++) { const a = (i / 48) * TAU; x.beginPath(); x.arc(m + Math.cos(a) * 204, m + Math.sin(a) * 204, 6, 0, TAU); x.fill(); } x.font = '800 250px "Bricolage Grotesque", system-ui, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('2¢', m, m + 14); }, { color: false });
  const plate = () => metal('#e0ac49', 0.3, { bumpMap: struck, bumpScale: 9 }); // both faces are struck from one picture
  const rim = fuse(hoop(R, R - 0.1, 0.15, b, 0, 0.018, 128), many(new THREE.BoxGeometry(0.012, 0.13, 0.02), deepGold, around(110, R + 0.001)), cyl(R - 0.1, 0.02, blue, 0, -0.055, 0, 96)), back = mesh(new THREE.CircleGeometry(R - 0.05, 96).rotateX(PI / 2), plate(), 0, -0.076, 0);
  const lid = whole(fuse(hoop(R, R - 0.08, 0.05, b, 0, 0.012, 128), many(new THREE.BoxGeometry(0.012, 0.042, 0.02), deepGold, around(110, R + 0.001)), cyl(R - 0.07, 0.016, deepGold, 0, 0, 0, 96)), mesh(new THREE.CircleGeometry(R - 0.06, 96).rotateX(-PI / 2), plate(), 0, 0.02, 0)), lidHinge = pivot(V(0, 0.1, -R)); lid.position.set(0, 0, R); lidHinge.add(lid);
  const hinge = fuse([-0.16, 0, 0.16].map((x) => cyl(0.032, 0.12, steel(), x, 0.06, -R - 0.012, 20).rotateZ(PI / 2)));
  const drape = (s) => { const folds = Array.from({ length: 7 }, (_, i) => mesh(new THREE.CapsuleGeometry(0.032, 0.62 - i * 0.05, 5, 12).rotateX(PI / 2), red, s * (0.52 - i * 0.045), 0.02 + (i % 2) * 0.014, 0.0)); return fuse(folds); }, curtains = [drape(-1), drape(1)];
  const stage = fuse(rbox(1.02, 0.05, 0.12, 0.01, copper(), 0, -0.01, 0.42), many(new THREE.SphereGeometry(0.018, 12, 8), light('#ffe2a0', 3), Array.from({ length: 11 }, (_, i) => ({ x: (i - 5) * 0.09, y: 0.03, z: 0.4 }))), many(new THREE.SphereGeometry(1, 14, 8).scale(0.075, 0.03, 0.06), red, Array.from({ length: 9 }, (_, i) => ({ x: (i - 4) * 0.125, y: 0.03, z: -0.46 + Math.abs(i - 4) * 0.028 }))));
  const actor = (x, c, hat) => { const g = fuse(rbox(0.13, 0.03, 0.2, 0.02, std(c, { roughness: 0.9 }), 0, 0, 0.06), cyl(0.072, 0.03, paperMat, 0, 0, -0.1, 28), rbox(0.1, 0.032, 0.05, 0.006, std(hat, { roughness: 0.9 }), 0, 0.002, -0.175), many(new THREE.SphereGeometry(0.0095, 8, 6), std('#17120f'), spots([[-0.024, 0.017, -0.105], [0.024, 0.017, -0.105]]))); g.position.set(x, 0, 0.12); return g; };
  const actors = [actor(-0.16, '#f2b632', '#1d2a4a'), actor(0.16, '#4b7bd8', '#d2452d')], bubble = fuse(cyl(0.085, 0.025, std('#ffffff', { roughness: 0.8, emissive: '#ffffff', emissiveIntensity: 0.4 }), 0, 0, 0, 32), many(new THREE.SphereGeometry(0.012, 8, 6), std('#d2452d'), spots([[-0.035, 0.014, 0], [0, 0.014, 0], [0.035, 0.014, 0]])));
  const tilt = whole(rim, back, lidHinge, hinge, ...curtains, stage, ...actors, bubble); tilt.rotation.x = PI / 2;
  return { g: whole(tilt), set(open, t) {
    lidHinge.rotation.x = -open * 1.9; curtains.forEach((c, i) => { const s = i ? 1 : -1; c.position.x = s * lerp(-0.2, 0.06, open); });
    actors.forEach((a, i) => { a.position.y = open * 0.09; a.rotation.y = Math.sin(t * 2.4 + i * 2) * 0.16; }); bubble.position.set(0, 0.05 + open * 0.16, -0.26); bubble.scale.setScalar(Math.max(0.001, smooth(open) * (1 + 0.06 * Math.sin(t * 4))));
  } };
}

const MAKERS = { orbitalspace: planet, hapnin: city, astrolenz: sky, contextbridge: devices, habit: lifter, videonote: field, mitthu: parrot, twocents: coin };
// an app without a machine of its own yet travels as a plain gear
const spare = () => { const wheel = gear(0.8, 40, 0.16, brass(), { bore: 0.16, holes: 6 }); wheel.rotation.x = PI / 2; const g = whole(wheel); return { g, set: (open, t) => (g.rotation.z = t * 0.3) }; };
export const makeMini = (id, parts) => { const m = (MAKERS[id] || spare)(parts); m.set(0, 0); return m; };
