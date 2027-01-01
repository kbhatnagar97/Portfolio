// What stands beside the track: masts, stands full of people, pits, gantries, walls of tyres, trees.
import * as THREE from 'three';
import { V, std, rng, lerp } from '../kit.js';
import { mesh, rbox, cyl, many, metal, gloss } from '../bits.js';
import { bright, bar, group, picture } from '../machines/workshop.js';
import { fuse } from '../fuse.js';
import { font } from '../stage.js';

const INK = '#F3EFE2', GOLD = '#F6D743', RED = '#D2452D', NIGHT = '#0a1512';
const paint = { steel: metal('#aab3b8', 0.36), dark: std('#141b1a', { roughness: 0.5, metalness: 0.4 }), white: gloss('#e9e6dc'), red: gloss(RED), gold: metal('#F3BD63', 0.22), concrete: std('#6d7a74', { roughness: 0.9 }), glass: std('#0d2a2c', { roughness: 0.08, metalness: 0.6 }) };
export { paint };

// a floodlight on a lattice mast, leaning over the track. Its beam falls along z
export const MAST = 1.55;
export function mast() {
  const legs = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, z]) => bar(V(x * 0.07, 0, z * 0.07), V(x * 0.028, MAST, z * 0.028), 0.008, paint.steel, 6)), ties = [];
  for (let i = 0; i < 9; i++) { const y = (i / 9) * MAST, w = lerp(0.07, 0.028, i / 9), w2 = lerp(0.07, 0.028, (i + 1) / 9), y2 = ((i + 1) / 9) * MAST, s = i % 2 ? 1 : -1; ties.push(bar(V(-w * s, y, w), V(w2 * s, y2, w2), 0.004, paint.steel, 5), bar(V(w * s, y, -w), V(-w2 * s, y2, -w2), 0.004, paint.steel, 5), bar(V(w, y, w * s), V(w2, y2, -w2 * s), 0.004, paint.steel, 5)); }
  const head = group(rbox(0.44, 0.24, 0.05, 0.01, paint.dark), rbox(0.48, 0.02, 0.09, 0.006, paint.steel, 0, 0.13, 0.02)), lamp = bright('#fff3cf', 3.4);
  for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++) { const x = (i - 1.5) * 0.105, y = (j - 0.5) * 0.11, ring = mesh(new THREE.TorusGeometry(0.041, 0.007, 6, 18), paint.steel, x, y, 0.034), bulb = mesh(new THREE.CircleGeometry(0.037, 18), lamp, x, y, 0.033); head.add(ring, bulb); }
  head.position.set(0, MAST + 0.08, 0.04);
  head.rotation.x = 0.62;
  return fuse(legs, ties, head, rbox(0.22, 0.05, 0.22, 0.01, paint.concrete, 0, 0.02, 0));
}
// the light in the air under a mast, thinner the further it falls
export function beam() {
  const g = new THREE.ConeGeometry(1.15, 2.2, 28, 8, true).translate(0, -1.1, 0), at = g.attributes.position, tint = [];
  for (let i = 0; i < at.count; i++) { const near = Math.max(0, 1 + at.getY(i) / 2.2); tint.push(near * near * 0.13, near * near * 0.12, near * near * 0.085); }
  g.setAttribute('color', new THREE.Float32BufferAttribute(tint, 3));
  g.rotateX(-0.42);
  return new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor, transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }));
}

// a covered stand with rows of seats. Its front looks along z
export const STAND = { long: 2.5, rows: 7, deep: 0.13, high: 0.085 };
export function stand() {
  const { long, rows, deep, high } = STAND, seats = [], frame = [];
  const seat = new THREE.BoxGeometry(0.075, 0.05, 0.02), shades = [std('#e9e6dc', { roughness: 0.6 }), std('#1f7a5a', { roughness: 0.6 })], places = [[], []];
  for (let r = 0; r < rows; r++) {
    frame.push(rbox(long, high, deep, 0.004, paint.concrete, 0, r * high + high / 2, -r * deep));
    for (let i = 0; i < 26; i++) places[Math.abs(i - 12.5) < r * 1.4 + 1.5 ? 1 : 0].push({ x: (i - 12.5) * 0.092, y: (r + 1) * high + 0.03, z: -r * deep - 0.045 });
  }
  shades.forEach((m, i) => seats.push(many(seat, m, places[i])));
  const back = -rows * deep, roofY = rows * high + 0.42;
  for (let i = 0; i < 6; i++) { const x = lerp(-long / 2 + 0.05, long / 2 - 0.05, i / 5); frame.push(bar(V(x, 0, back), V(x, roofY, back), 0.014, paint.steel, 8), bar(V(x, roofY, back - 0.03), V(x, roofY + 0.09, 0.12), 0.01, paint.steel, 8), bar(V(x, roofY * 0.72, back), V(x, roofY + 0.05, -rows * deep * 0.42), 0.008, paint.steel, 6)); }
  const roof = rbox(long + 0.12, 0.022, 1.16, 0.006, paint.white, 0, roofY + 0.07, back / 2 + 0.04), edge = rbox(long + 0.12, 0.075, 0.02, 0.006, paint.red, 0, roofY + 0.115, 0.17), lamps = many(new THREE.BoxGeometry(0.1, 0.012, 0.03), bright('#fff0cc', 2.4), Array.from({ length: 12 }, (_, i) => ({ x: (i - 5.5) * 0.2, y: roofY + 0.07, z: 0.1 })));
  roof.rotation.x = -0.09;
  const rail = [0.06, 0.1].map((y) => bar(V(-long / 2, high + y, 0.05), V(long / 2, high + y, 0.05), 0.004, paint.steel, 5)), sides = [-1, 1].map((s) => rbox(0.02, 0.44, rows * deep * 0.9, 0.004, paint.dark, s * (long / 2 + 0.01), 0.2, back / 2));
  const wall = rbox(long, 0.1, 0.03, 0.006, paint.dark, 0, 0.05, 0.085);
  return fuse(seats, frame, roof, edge, lamps, rail, sides, wall);
}
// people for every stand. at: the seats, as [x, y, z]. They get up in a wave
export function crowd(at) {
  const body = new THREE.CylinderGeometry(0.016, 0.024, 0.07, 6).translate(0, 0.03, 0), head = new THREE.IcosahedronGeometry(0.018, 1).translate(0, 0.082, 0), random = rng(8), clock = { value: 0 };
  const shirts = ['#F6D743', '#D2452D', '#EDEAE0', '#2F9E6E', '#4F86C6', '#F08A4B', '#1d2a26', '#B9A4FF'], skins = ['#8d5a3c', '#a96f4b', '#c68d62', '#6b412a', '#e0ab82'];
  const wave = (material) => { material.onBeforeCompile = (s) => { s.uniforms.clock = clock; s.vertexShader = 'uniform float clock;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  float spot = instanceMatrix[3].x * 2.1 + instanceMatrix[3].z * 2.1; transformed.y += 0.055 * pow(max(0.0, sin(clock * 1.7 - spot * 0.5)), 6.0) + 0.006 * sin(clock * 7.0 + spot * 31.0);'); }; return material; };
  const place = at.map(([x, y, z, ry]) => ({ x, y, z, ry: ry + (random() - 0.5) * 0.5, s: 0.9 + random() * 0.25 })), cloth = many(body, wave(std('#ffffff', { roughness: 0.8 })), place), skin = many(head, wave(std('#ffffff', { roughness: 0.6 })), place), c = new THREE.Color();
  at.forEach((_, i) => { cloth.setColorAt(i, c.set(shirts[Math.floor(random() * shirts.length)])); skin.setColorAt(i, c.set(skins[Math.floor(random() * skins.length)])); });
  return { g: group(cloth, skin), clock };
}

// a bridge over the track with a lit board on it. The track runs along z
export function gantry(text, small, { lights = false } = {}) {
  const wide = 0.92, high = 0.98, legs = [-1, 1].flatMap((s) => [bar(V(s * wide, 0, -0.07), V(s * wide, high, -0.07), 0.02, paint.steel), bar(V(s * wide, 0, 0.07), V(s * wide, high, 0.07), 0.02, paint.steel), ...[0, 1, 2, 3].map((i) => bar(V(s * wide, i * 0.24, i % 2 ? -0.07 : 0.07), V(s * wide, (i + 1) * 0.24, i % 2 ? 0.07 : -0.07), 0.007, paint.steel, 6))]);
  const beams = [[high, -0.07], [high, 0.07], [high + 0.3, -0.07], [high + 0.3, 0.07]].map(([y, z]) => bar(V(-wide - 0.08, y, z), V(wide + 0.08, y, z), 0.014, paint.steel)), ties = Array.from({ length: 12 }, (_, i) => bar(V(lerp(-wide, wide, i / 12), high + (i % 2 ? 0.3 : 0), 0.07), V(lerp(-wide, wide, (i + 1) / 12), high + (i % 2 ? 0 : 0.3), 0.07), 0.006, paint.steel, 6));
  const map = picture(1024, 168, (x, w, h) => { x.fillStyle = NIGHT; x.fillRect(0, 0, w, h); x.fillStyle = GOLD; x.textAlign = 'center'; x.font = font('barlow', 800, 104); const k = Math.min(1, 940 / x.measureText(text).width); x.font = font('barlow', 800, 104 * k); x.fillText(text, w / 2, 100); x.fillStyle = INK; x.font = font('barlow', 600, 44); x.fillText(small, w / 2, 148); });
  const lit = new THREE.MeshBasicMaterial({ map, toneMapped: false }), boards = [1, -1].map((s) => { const b = mesh(new THREE.PlaneGeometry(1.74, 0.286), lit, 0, high + 0.15, s * 0.092); b.rotation.y = s > 0 ? 0 : Math.PI; return b; });
  const g = group(fuse(legs, beams, ties, rbox(1.78, 0.32, 0.12, 0.01, paint.dark, 0, high + 0.15, 0), [-1, 1].map((s) => rbox(0.14, 0.05, 0.26, 0.01, paint.concrete, s * wide, 0.02, 0))), ...boards);
  if (!lights) return { g, lamps: [] };
  // five red lamps that light one by one, and go out for the start
  const lamps = Array.from({ length: 5 }, (_, i) => { const off = [1, -1].map((s) => { const hood = cyl(0.056, 0.05, paint.dark, 0, 0, 0, 24), face = mesh(new THREE.CircleGeometry(0.044, 24), bright('#ff2a1a', 0.1), 0, 0, 0.027); hood.rotation.x = Math.PI / 2; const one = group(hood, face); one.position.set((i - 2) * 0.17, high - 0.1, s * 0.06); one.rotation.y = s > 0 ? 0 : Math.PI; g.add(one); return face.material; }); return off; });
  return { g, lamps };
}

// a big sign on the slope that tells what the next stretch is. Front along z
export function sign(name, when, figure) {
  const map = picture(1024, 420, (x, w, h) => { x.fillStyle = INK; x.fillRect(0, 0, w, h); x.fillStyle = '#0F3D2E'; x.fillRect(0, 0, 26, h); x.textAlign = 'left'; x.font = font('barlow', 700, 132, 1); const k = Math.min(1, 900 / x.measureText(name).width); x.font = font('barlow', 700, 132 * k, 1); x.fillText(name, 72, 150); x.font = font('barlow', 600, 62); x.fillStyle = '#3c5a4e'; x.fillText(when, 74, 232); x.fillStyle = RED; x.font = font('barlow', 800, 128); x.fillText(figure, 72, 372); });
  const front = mesh(new THREE.PlaneGeometry(1.5, 0.615), new THREE.MeshBasicMaterial({ map, toneMapped: false }), 0, 0.72, 0.022);
  return group(fuse(rbox(1.56, 0.67, 0.04, 0.012, paint.dark, 0, 0.72, 0), [-0.6, 0, 0.6].map((x) => bar(V(x, 0, -0.05), V(x, 0.9, -0.05), 0.02, paint.steel)), [-0.6, 0.6].map((x) => bar(V(x, 0.05, -0.4), V(x, 0.75, -0.05), 0.012, paint.steel))), front);
}

// one garage of the pits: open door, lit inside, tools on the wall. Front along z
export function garage(i) {
  const color = [RED, GOLD, '#2F9E6E', '#4F86C6', '#F08A4B', '#B9A4FF'][i % 6], team = gloss(color), inside = bright('#ffe9bd', 0.8), w = 0.86, d = 0.66, h = 0.5, random = rng(i + 3);
  const shell = [rbox(w, 0.03, d, 0.006, paint.concrete, 0, 0.012, -d / 2), rbox(0.03, h, d, 0.006, paint.white, -w / 2, h / 2, -d / 2), rbox(0.03, h, d, 0.006, paint.white, w / 2, h / 2, -d / 2), rbox(w, h, 0.03, 0.006, paint.white, 0, h / 2, -d), rbox(w + 0.03, 0.045, d + 0.18, 0.01, paint.dark, 0, h + 0.02, -d / 2 + 0.07), rbox(w + 0.03, 0.12, 0.03, 0.006, team, 0, h - 0.05, 0.13)];
  const door = Array.from({ length: 4 }, (_, k) => rbox(w - 0.05, 0.024, 0.02, 0.004, paint.steel, 0, h - 0.13 - k * 0.028, 0.01)), lamps = [-0.22, 0.22].map((x) => mesh(new THREE.BoxGeometry(0.3, 0.012, 0.05), inside, x, h - 0.03, -d * 0.45)), glow = mesh(new THREE.PlaneGeometry(w - 0.06, h - 0.1), std('#ffdf9f', { emissive: '#ffcf80', emissiveIntensity: 0.32 }), 0, h / 2, -d + 0.02);
  const bench = [rbox(0.5, 0.03, 0.14, 0.004, paint.steel, 0.1, 0.17, -d + 0.1), rbox(0.46, 0.13, 0.12, 0.004, team, 0.1, 0.09, -d + 0.1), ...Array.from({ length: 9 }, (_, k) => rbox(0.016 + random() * 0.03, 0.03 + random() * 0.05, 0.02, 0.003, k % 3 ? paint.steel : team, -0.1 + k * 0.05, 0.28 + (k % 2) * 0.05, -d + 0.03))];
  const tyres = [0, 1, 2].flatMap((k) => [cyl(0.055, 0.045, paint.dark, -0.3, 0.05 + k * 0.047, -0.2, 20), cyl(0.028, 0.047, paint.steel, -0.3, 0.05 + k * 0.047, -0.2, 14)]), windows = Array.from({ length: 5 }, (_, k) => rbox(0.13, 0.12, 0.01, 0.003, paint.glass, (k - 2) * 0.16, h + 0.18, -0.02)), upper = [rbox(w, 0.26, d * 0.8, 0.01, paint.white, 0, h + 0.17, -d * 0.42), rbox(w + 0.04, 0.03, d * 0.95, 0.008, paint.dark, 0, h + 0.315, -d * 0.42)];
  return [shell, door, lamps, glow, bench, tyres, windows, upper];
}

export function podium() {
  const steps = [[0, 0.34, GOLD], [-0.44, 0.24, '#c9ccd2'], [0.44, 0.17, '#c07a45']].flatMap(([x, h, color]) => [rbox(0.42, h, 0.4, 0.014, paint.white, x, h / 2, 0), rbox(0.42, 0.024, 0.405, 0.008, gloss(color), x, h, 0)]);
  const cup = new THREE.Mesh(new THREE.LatheGeometry([[0.001, 0], [0.09, 0], [0.09, 0.03], [0.03, 0.05], [0.022, 0.12], [0.05, 0.16], [0.105, 0.24], [0.12, 0.36], [0.112, 0.36], [0.095, 0.25], [0.04, 0.18], [0.001, 0.17]].map(([x, y]) => new THREE.Vector2(x, y)), 48), paint.gold), ears = [-1, 1].map((s) => { const e = mesh(new THREE.TorusGeometry(0.06, 0.01, 8, 24), paint.gold, s * 0.125, 0.29, 0); return e; });
  const trophy = group(cup, ears);
  trophy.position.y = 0.352;
  trophy.scale.setScalar(1.35);
  return fuse(steps, trophy);
}

export const tree = (kind) => {
  const leaf = std(kind ? '#174f36' : '#1d6040', { roughness: 0.9, flatShading: true }), trunk = std('#3a2a1c', { roughness: 0.9 });
  if (kind) return fuse(cyl(0.02, 0.12, trunk, 0, 0.06, 0, 6), [[0.17, 0.26, 0.2], [0.135, 0.22, 0.33], [0.09, 0.19, 0.45]].map(([r, h, y]) => mesh(new THREE.ConeGeometry(r, h, 9), leaf, 0, y, 0)));
  return fuse(cyl(0.018, 0.16, trunk, 0, 0.08, 0, 6), [[0.13, 0, 0.24, 0], [0.09, 0.09, 0.2, 0.04], [0.085, -0.08, 0.22, -0.05], [0.08, 0.02, 0.33, -0.03]].map(([r, x, y, z]) => mesh(new THREE.IcosahedronGeometry(r, 1), leaf, x, y, z)));
};

export const tyre = () => fuse(mesh(new THREE.TorusGeometry(0.052, 0.024, 7, 16).rotateX(Math.PI / 2), std('#ffffff', { roughness: 0.75 })));

// the gold ring that rides the whole page, here with a tread so you can see it roll
export function rider() {
  const rim = metal('#F3BD63', 0.16, { emissive: '#F3BD63', emissiveIntensity: 0.4 }), tread = many(new THREE.BoxGeometry(0.018, 0.02, 0.1), metal('#ffdf9a', 0.25), Array.from({ length: 48 }, (_, i) => { const a = (i / 48) * Math.PI * 2; return { x: Math.cos(a) * 0.352, y: Math.sin(a) * 0.352, rz: a }; }));
  return group(mesh(new THREE.TorusGeometry(0.3, 0.052, 20, 96), rim), mesh(new THREE.TorusGeometry(0.238, 0.008, 8, 80), bright('#ffe0a0', 1.6)), tread);
}
