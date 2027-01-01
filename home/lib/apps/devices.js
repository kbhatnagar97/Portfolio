// The laptop and the phone from ContextBridge's own home page, in centimetres, with a chat running on both.
// The same shapes as in the app, with fewer points along each curve, because here they move.
import * as THREE from 'three';
import { toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { fuse } from '../fuse.js';
import { std } from '../kit.js';
import { metal, mesh, paint, say } from '../bits.js';

const LAPTOP = { width: 31.26, depth: 22.1, height: 1.02, lid: 21.5, thick: 0.42, corner: 1.2, lean: THREE.MathUtils.degToRad(19) };
const PHONE = { width: 7.2, height: 15, depth: 0.8, inset: 0.27 };
const PITCH = { x: 1.9, y: 1.87 }, GAP = 0.27; // one key and the gap beside it
const KEYS = { width: 14.5 * PITCH.x + 0.12, depth: 6 * PITCH.y + 0.12, z: -4.15 }, PAD = { width: 13.2, depth: 8, z: 6.42 };
// how wide the keys of each row are, and what is on them
const ROWS = [
  [[1.5, 'esc'], ...Array.from({ length: 12 }, (_, i) => [1, `F${i + 1}`]), [1]],
  [...'~1234567890-='].map((c) => [1, c]).concat([[1.5, 'delete']]),
  [[1.5, 'tab'], ...[...'QWERTYUIOP[]\\'].map((c) => [1, c])],
  [[1.75, 'caps lock'], ...[...'ASDFGHJKL;\''].map((c) => [1, c]), [1.75, 'return']],
  [[2.25, 'shift'], ...[...'ZXCVBNM,./'].map((c) => [1, c]), [2.25, 'shift']],
  [[1, 'fn'], [1, '⌃'], [1, '⌥'], [1.25, '⌘'], [5], [1.25, '⌘'], [1, '⌥'], [1, '◀'], [1, '▲'], [1, '▶']],
];

// new ones for each device: in the orbit they are cast from gas, in a room they are not
const faint = (m) => { m.userData.grains = 0.25; return m; }; // as grains of light, the chat matters more than the case
const finishes = () => ({
  aluminium: faint(metal('#dfe0e2', 0.34)), titanium: faint(metal('#c9c8c6', 0.26)), glass: std('#020203', { roughness: 0.08 }), gasket: std('#0c0c0d', { roughness: 0.7 }), key: std('#101113', { roughness: 0.5 }), band: std('#8a8987', { roughness: 0.5 }),
});

// a rectangle whose corners ease in and out of the curve, as on real devices
function outline(width, height, radius, steps = 10) {
  const w = width / 2, h = height / 2, reach = Math.min(radius * 1.28, w, h), points = [], bend = (v) => Math.sign(v) * Math.abs(v) ** 0.8;
  [[w - reach, h - reach], [reach - w, h - reach], [reach - w, reach - h], [w - reach, reach - h]].forEach(([x, y], corner) => {
    for (let i = 0; i <= steps; i++) { const a = (corner + i / steps) * (Math.PI / 2); points.push(new THREE.Vector2(x + bend(Math.cos(a)) * reach, y + bend(Math.sin(a)) * reach)); }
  });
  return points;
}
const plate = (points, thick, bevel, material, rounds = 3) => new THREE.Mesh(toCreasedNormals(new THREE.ExtrudeGeometry(new THREE.Shape(points), { depth: thick - 2 * bevel, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: rounds }).translate(0, 0, bevel), 0.5), material);
const flat = (m, thick, top, x = 0, z = 0) => { m.rotation.x = -Math.PI / 2; m.position.set(x, top - thick, z); return m; };

// a lit screen with round corners. draw(x, w, h) in pixels
function screen(width, height, radius, draw, px) {
  const g = new THREE.ShapeGeometry(new THREE.Shape(outline(width, height, radius))), at = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < at.count; i++) uv.setXY(i, at.getX(i) / width + 0.5, at.getY(i) / height + 0.5);
  const map = paint(px, Math.round((px * height) / width), draw);
  const lit = std('#ffffff', { map, emissive: '#ffffff', emissiveMap: map, emissiveIntensity: 0.55, roughness: 0.35 });
  lit.userData.grains = 5;
  lit.userData.asLight = (color) => (Math.max(color.r, color.g, color.b) < 0.03 ? color.set('#0a2a6e') : color.multiplyScalar(1.6));
  return new THREE.Mesh(g, lit);
}

const broken = (x, text, wide) => {
  const lines = [''];
  for (const word of text.split(' ')) { const longer = `${lines.at(-1)} ${word}`.trim(); if (x.measureText(longer).width > wide) lines.push(word); else lines[lines.length - 1] = longer; }
  return lines;
};
// a chat: the name of the AI on top, then who said what. { who, color, talk: [[mine, words], ...] }
const chat = ({ who, color, talk }, size) => (x, w, h) => {
  x.fillStyle = '#121316';
  x.fillRect(0, 0, w, h);
  x.fillStyle = color;
  x.fillRect(0, 0, w, size * 2.6);
  say(x, who, size * 1.2, size * 1.75, size * 1.25, '#ffffff', 800);
  let y = size * 3.9;
  for (const [mine, words] of talk) {
    x.font = `600 ${size}px "Hanken Grotesk", system-ui, sans-serif`;
    const lines = broken(x, words, w * 0.66), wide = Math.max(...lines.map((l) => x.measureText(l).width)) + size * 1.6, tall = lines.length * size * 1.35 + size * 1.1, left = mine ? w - wide - size : size;
    x.fillStyle = mine ? '#efece3' : '#34363d';
    x.beginPath();
    x.roundRect(left, y, wide, tall, size * 0.9);
    x.fill();
    lines.forEach((l, i) => say(x, l, left + size * 0.8, y + size * 1.55 + i * size * 1.35, size, mine ? '#1b1a16' : '#ffffff', 600));
    y += tall + size * 0.75;
  }
};

function keyboard(F) {
  const caps = [], legends = [];
  ROWS.forEach((row, r) => {
    let left = -7.25 * PITCH.x;
    const z = KEYS.z + (r - 2.5) * PITCH.y;
    for (const [wide, words] of row) {
      const x = left + (wide * PITCH.x) / 2;
      caps.push(flat(plate(outline(wide * PITCH.x - GAP, PITCH.y - GAP, 0.19, 3), 0.17, 0.035, F.key, 1), 0.17, -0.02, x, z));
      if (words) legends.push([words, x, z]);
      left += wide * PITCH.x;
    }
  });
  const map = paint(1024, Math.round((1024 * KEYS.depth) / KEYS.width), (x, w) => {
    const u = w / KEYS.width;
    x.clearRect(0, 0, w, x.canvas.height);
    x.textBaseline = 'middle';
    x.textAlign = 'center';
    x.fillStyle = '#f4f5f6';
    for (const [words, at, z] of legends) { x.font = `500 ${(words.length > 1 ? 0.42 : 0.74) * u}px system-ui, sans-serif`; x.fillText(words, (at + KEYS.width / 2) * u, (z - KEYS.z + KEYS.depth / 2) * u); }
  });
  const print = mesh(new THREE.PlaneGeometry(KEYS.width, KEYS.depth).rotateX(-Math.PI / 2), std('#ffffff', { map, transparent: true, alphaTest: 0.35, roughness: 0.6 }), 0, -0.012, KEYS.z);
  return { caps, print };
}

export function makeLaptop(talk) {
  const F = finishes(), { width: w, depth: d, height: h, lid, thick, corner, lean } = LAPTOP, { caps, print } = keyboard(F), top = new THREE.Group(), g = new THREE.Group();
  const body = plate(outline(w, d, corner), h, 0.34, F.aluminium, 5);
  g.add(fuse(flat(body, h, -0.2), flat(plate(outline(KEYS.width + 0.2, KEYS.depth + 0.2, 0.3), 0.03, 0, F.gasket), 0.03, -0.185, 0, KEYS.z), caps, flat(plate(outline(PAD.width + 0.12, PAD.depth + 0.12, 0.42), 0.02, 0, F.gasket), 0.02, -0.19, 0, PAD.z), flat(plate(outline(PAD.width, PAD.depth, 0.4), 0.04, 0.015, F.aluminium), 0.04, -0.165, 0, PAD.z)), print);
  const hinge = mesh(new THREE.CylinderGeometry(0.42, 0.42, w - 4.4, 24), F.gasket, 0, -0.1, -d / 2 + 0.44);
  hinge.rotation.z = Math.PI / 2;
  const shell = plate(outline(w, lid, corner), thick, 0.07, F.aluminium), glass = plate(outline(w - 0.26, lid - 0.26, corner - 0.12), 0.05, 0.02, F.glass), lit = screen(w - 1, lid - 1.55, 0.5, chat(talk, 30), 1024);
  shell.position.y = glass.position.y = lid / 2;
  glass.position.z = thick - 0.012;
  lit.position.set(0, lid / 2 + 0.275, thick + 0.05);
  top.add(fuse(shell, glass), lit);
  top.position.set(0, 0.02, -d / 2 + 0.24);
  g.add(hinge, top);
  return { g, lit, fold: (open) => (top.rotation.x = THREE.MathUtils.lerp(Math.PI / 2, -lean, open)) };
}

export function makePhone(talk) {
  const F = finishes(), { width: w, height: h, depth: d, inset } = PHONE, g = new THREE.Group();
  const glass = plate(outline(w - 0.25, h - 0.25, 1.09), 0.06, 0.02, F.glass);
  glass.position.z = d - 0.045;
  const button = (side, y, long) => { const m = plate(outline(long, 0.27, 0.13, 4), 0.14, 0.035, F.titanium, 1); m.rotation.set(0, side * (Math.PI / 2), Math.PI / 2, 'YXZ'); m.position.set(side * (w / 2 - 0.075), y, d / 2); return m; };
  const breaks = [1, -1].map((s) => mesh(new THREE.BoxGeometry(w + 0.004, 0.055, d - 0.32), F.band, 0, s * (h / 2 - 1.75), d / 2));
  const lit = screen(w - inset * 2, h - inset * 2, 1.0, chat(talk, 44), 640);
  lit.position.z = d + 0.03;
  g.add(fuse(plate(outline(w, h, 1.18, 14), d, 0.15, F.titanium, 5), glass, breaks, button(-1, 4.1, 0.62), button(-1, 2.6, 1.15), button(-1, 1.15, 1.15), button(1, 2.1, 1.8)), lit);
  return { g, lit };
}

// one chat, begun on the laptop and picked up on the phone
export const STARTED = { who: 'ChatGPT', color: '#10a37f', talk: [[true, 'Help me plan the launch'], [false, 'Here are three ways to do it.'], [true, 'The second one. Keep it simple.'], [false, 'Good. First the page, then the emails.']] };
export const CARRIED = { who: 'Claude', color: '#d97757', talk: [[true, 'Pick it up from here'], [false, 'You chose the second plan and want it simple.'], [false, 'Shall I write the first email?'], [true, 'Yes please']] };
