// What the robots are made of: worn enamel, brass, blued steel and ruby, and the patterns watchmakers cut into metal.
import * as THREE from 'three';
import { canvas, tex, rng, std, FONT } from '../kit.js';
import { metal, glow, gloss } from '../bits.js';

const TAU = Math.PI * 2;

const painted = (size, draw, { srgb = true, repeat = 0 } = {}) => {
  const [c, x] = canvas(size, size);
  draw(x, size);
  const t = tex(c, srgb);
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat, repeat); }
  return t;
};

// fine scratches and rubbed spots, used as roughness: light is dull, dark is polished
const wear = () => painted(1024, (x, n) => {
  const R = rng(5);
  x.fillStyle = '#8c8c8c';
  x.fillRect(0, 0, n, n);
  for (let i = 0; i < 70; i++) {
    const X = R() * n, Y = R() * n, r = 30 + R() * 130, g = x.createRadialGradient(X, Y, 0, X, Y, r);
    g.addColorStop(0, R() < 0.5 ? 'rgba(210,210,210,.28)' : 'rgba(60,60,60,.3)');
    g.addColorStop(1, 'rgba(128,128,128,0)');
    x.fillStyle = g;
    x.fillRect(X - r, Y - r, r * 2, r * 2);
  }
  for (let i = 0; i < 420; i++) {
    const X = R() * n, Y = R() * n, a = R() * TAU, l = 8 + R() * R() * 150;
    x.strokeStyle = R() < 0.6 ? `rgba(240,240,240,${0.12 + R() * 0.4})` : 'rgba(20,20,20,.35)';
    x.lineWidth = 0.6 + R() * 1.3;
    x.beginPath();
    x.moveTo(X, Y);
    x.quadraticCurveTo(X + Math.cos(a) * l * 0.5 + R() * 8, Y + Math.sin(a) * l * 0.5, X + Math.cos(a) * l, Y + Math.sin(a) * l);
    x.stroke();
  }
}, { srgb: false, repeat: 1 });

// Geneva stripes: broad polished waves with hairlines inside
const stripes = () => painted(512, (x, n) => {
  const g = x.createLinearGradient(0, 0, n, 0);
  [['#8f939c', 0], ['#eef0f4', 0.46], ['#fbfcff', 0.56], ['#a4a8b1', 0.97], ['#6e727b', 1]].forEach(([c, at]) => g.addColorStop(at, c));
  x.fillStyle = g;
  x.fillRect(0, 0, n, n);
  for (let i = 0; i < n; i += 5) { x.fillStyle = i % 2 ? 'rgba(255,255,255,.14)' : 'rgba(20,24,34,.12)'; x.fillRect(i, 0, 1.6, n); }
}, { repeat: 7.5 });

// perlage: rows of small turned circles that overlap like scales
const perlage = () => painted(512, (x, n) => {
  const k = 8, s = n / k;
  x.fillStyle = '#9a9da6';
  x.fillRect(0, 0, n, n);
  for (let j = -1; j <= k; j++) for (let i = -1; i <= k; i++) {
    const X = (i + 0.5) * s, Y = (j + 0.5) * s, g = x.createConicGradient(0.6, X, Y);
    ['#6f737c', '#eceef3', '#7b7f88', '#c3c6ce', '#6f737c', '#f4f6fa', '#7d818a', '#bfc3cb', '#6f737c'].forEach((c, q, all) => g.addColorStop(q / (all.length - 1), c));
    x.fillStyle = g;
    x.beginPath();
    x.arc(X, Y, s * 0.64, 0, TAU);
    x.fill();
    x.strokeStyle = 'rgba(30,34,44,.4)';
    x.lineWidth = 1;
    for (let r = 0.2; r < 0.66; r += 0.11) { x.beginPath(); x.arc(X, Y, s * r, 0, TAU); x.stroke(); }
  }
}, { repeat: 1.7 });

// words cut into a ring of metal, read from the front
export const engraved = (text, color = '#d9a441') => painted(1024, (x, n) => {
  x.fillStyle = color;
  x.fillRect(0, 0, n, n);
  x.translate(n / 2, n / 2);
  for (let i = 0; i < 240; i++) { x.save(); x.rotate((i / 240) * TAU); x.fillStyle = 'rgba(40,24,4,.75)'; x.fillRect(-1, -n * 0.492, 2, i % 5 ? 7 : 14); x.restore(); }
  x.font = `700 21px ${FONT}`;
  x.textAlign = 'center';
  x.fillStyle = '#2a1a06';
  const letters = [...text], step = TAU / letters.length;
  letters.forEach((c, i) => { x.save(); x.rotate(i * step); x.fillText(c, 0, -n * 0.459); x.restore(); });
});

// a turned rosette with a picture cut in its middle: the lid of the watch case
export const rosette = (icon, color) => painted(1024, (x, n) => {
  const c = n / 2;
  x.fillStyle = color;
  x.fillRect(0, 0, n, n);
  x.translate(c, c);
  for (let ring = 0; ring < 46; ring++) {
    const r = c * (0.42 + ring * 0.0125);
    x.strokeStyle = ring % 2 ? 'rgba(0,0,0,.3)' : 'rgba(255,255,255,.34)';
    x.lineWidth = 2.4;
    x.beginPath();
    for (let i = 0; i <= 360; i++) { const a = (i / 360) * TAU, q = r + Math.sin(a * 24 + ring * 0.36) * 7; x.lineTo(Math.cos(a) * q, Math.sin(a) * q); }
    x.stroke();
  }
  x.fillStyle = 'rgba(0,0,0,.2)';
  x.beginPath();
  x.arc(0, 0, c * 0.41, 0, TAU);
  x.fill();
  Object.assign(x, { lineCap: 'round', lineJoin: 'round', lineWidth: 17 });
  for (const [shift, ink] of [[3, 'rgba(255,255,255,.5)'], [0, '#1b140c']]) {
    x.save();
    x.translate(shift, shift);
    Object.assign(x, { strokeStyle: ink, fillStyle: ink });
    icon(x, c * 0.27);
    x.restore();
  }
});

// the inside of the lid, signed the way a watchmaker signs
export const signature = (name) => painted(1024, (x, n) => {
  x.fillStyle = '#c3c8d2';
  x.fillRect(0, 0, n, n);
  x.translate(n / 2, n / 2);
  x.rotate(Math.PI); // the lid is seen from behind once it is open
  for (let r = 20; r < n * 0.5; r += 6) { x.strokeStyle = r % 12 ? 'rgba(255,255,255,.3)' : 'rgba(40,46,60,.16)'; x.lineWidth = 2; x.beginPath(); x.arc(0, 0, r, 0, TAU); x.stroke(); }
  x.fillStyle = '#232833';
  x.textAlign = 'center';
  const words = name.split(' '), half = Math.ceil(words.length / 2), lines = words.length > 1 ? [words.slice(0, half).join(' '), words.slice(half).join(' ')] : words;
  x.font = `700 84px ${FONT}`;
  const widest = Math.max(...lines.map((l) => x.measureText(l).width)), size = Math.min(104, (84 * 620) / widest);
  x.font = `700 ${size}px ${FONT}`;
  lines.forEach((l, i) => x.fillText(l, 0, (i - (lines.length - 1) / 2) * size * 1.08 - 20));
  x.font = `500 44px ${FONT}`;
  x.fillText('One of five', 0, size * 1.1 + 62);
});

// one set for all five robots
export function finishes() {
  const rough = wear(), geneva = stripes(), turned = perlage();
  return {
    brass: metal('#e0ab4c', 0.24), dimBrass: metal('#a97a30', 0.36), steel: metal('#d3d7de', 0.2), dark: std('#1a1c21', { metalness: 0.8, roughness: 0.5, roughnessMap: rough }), black: std('#0b0c0f', { metalness: 0.4, roughness: 0.6 }),
    blued: metal('#2c4fd0', 0.2), copper: metal('#c77b45', 0.3), ruby: gloss('#d3123f', { emissive: '#7a0020', emissiveIntensity: 0.6, roughness: 0.08 }), rubber: std('#22242a', { roughness: 0.85 }),
    bridge: metal('#dfe2ea', 0.42, { map: geneva }), plate: metal('#c9cdd8', 0.5, { map: turned }),
    glass: std('#050608', { metalness: 0.2, roughness: 0.05, clearcoat: 1, envMapIntensity: 0.3 }), lens: std('#2b1760', { metalness: 0.9, roughness: 0.04, clearcoat: 1, iridescence: 1, iridescenceIOR: 1.6 }),
    slot: glow('#08080a'),
    enamel: (color) => std(color, { metalness: 0.04, roughness: 0.6, roughnessMap: rough, clearcoat: 0.8, clearcoatRoughness: 0.18 }),
    wire: ['#e4483b', '#f2b632', '#2f8de0', '#e9ecf2', '#38b26b'].map((c) => std(c, { roughness: 0.45, clearcoat: 0.5 })),
  };
}
