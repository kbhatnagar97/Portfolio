// The lie of the land: where the track runs as it winds up the hill, and the surfaces that follow it.
import * as THREE from 'three';
import { V, lerp, clamp, smooth, seg, rng } from '../kit.js';
import { breath } from '../breath.js';

export const TURNS = 2.6;
export const HALF = 0.62; // half the width of the road
const TAU = Math.PI * 2;
const WIDE = 12, NARROW = 3.2, RISE = 3.9, START = 0.6; // radius at the foot, radius at the top, height gained, first angle
export const FOOT = -2.6; // height of the ground
const STEP = 1 / TURNS; // one lap further up

const angle = (t) => t * TAU * TURNS + START;
// the bends repeat every lap, so two laps never come nearer to each other
const radius = (t) => lerp(WIDE, NARROW, t) + 0.55 * Math.sin(angle(t) * 3 + 1) + 0.25 * Math.sin(angle(t) * 5);
export const bend = (t) => Math.sin(angle(t) * 3 + 1);

const middle = (t) => V(Math.cos(angle(t)) * radius(t), FOOT + 0.06 + Math.max(0, t) * RISE, Math.sin(angle(t)) * radius(t));

// which way the track goes at t, and which way is out, away from the hill
function measured(t) {
  const at = middle(t), ahead = middle(t + 0.0008).sub(middle(t - 0.0008)).normalize();
  return { t, at, ahead, out: V(-ahead.z, 0, ahead.x).normalize().multiplyScalar(-1) };
}
// a surface asks for the same two places many times in a row, so the last two answers are kept
let kept = measured(0), before = measured(1);
function frame(t) {
  if (t === kept.t) return kept;
  [kept, before] = t === before.t ? [before, kept] : [measured(t), kept];
  return kept;
}
export function frameAt(t) {
  const { at, ahead, out } = frame(t);
  return { at: at.clone(), ahead: ahead.clone(), out: out.clone() };
}
// a point beside the track: across is how far out, up is how high
export function beside(t, across = 0, up = 0) {
  const { at, out } = frame(t);
  return at.clone().addScaledVector(out, across).add(V(0, up, 0));
}

// a strip that follows the track between two edges. edge(t, k) gives a point, k from 0 to 1 across
export function strip({ from = 0, to = 1, n = 600, across = 1, edge, along = 90, color = null }) {
  const row = across + 1, points = (n + 1) * row, at = new Float32Array(points * 3), uv = new Float32Array(points * 2);
  const tint = color && new Float32Array(points * 3), index = new (points > 65535 ? Uint32Array : Uint16Array)(n * across * 6);
  let into = 0;
  for (let i = 0; i <= n; i++) {
    const t = lerp(from, to, i / n);
    for (let j = 0; j <= across; j++) {
      const p = edge(t, j / across), a = i * row + j;
      at.set([p.x, p.y, p.z], a * 3);
      uv.set([j / across, t * along], a * 2);
      if (color) tint.set(color(p, t, j / across), a * 3);
      if (i < n && j < across) { index.set([a, a + 1, a + row, a + 1, a + row + 1, a + row], into); into += 6; }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(at, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  if (color) g.setAttribute('color', new THREE.BufferAttribute(tint, 3));
  g.setIndex(new THREE.BufferAttribute(index, 1));
  g.computeVertexNormals();
  return g;
}
export const flat = (inner, outer, lift = 0) => (t, k) => beside(t, lerp(inner, outer, k), lift);
export const standing = (across, low, high) => (t, k) => beside(t, across, lerp(low, high, k));

// Light from the masts is worked out once and kept in the colors, so a floodlit night costs nothing to draw
export const lamplight = (masts, dark = 0.3, power = 1.15) => (p) => {
  let sum = dark;
  for (const m of masts) { const d = m.distanceToSquared(p); if (d < 30) sum += power / (1 + d * 0.62); }
  return Math.min(1.75, sum);
};

// how much level ground there is beside the road, before the hill goes on. The pits need more
export const shelf = (t, pitsEnd) => lerp(2.15, 1.15, smooth(seg(t, pitsEnd - 0.01, pitsEnd + 0.03)));
const OUTSIDE = 0.98;
const TOP = { r: 1.7, y: FOOT + RISE + 0.35 };

const bumps = (seed) => {
  const random = rng(seed), waves = Array.from({ length: 7 }, () => ({ x: (random() - 0.5) * 5, y: (random() - 0.5) * 5, z: (random() - 0.5) * 5, shift: random() * 7, a: 0.5 + random() }));
  return (p) => waves.reduce((sum, w) => sum + Math.sin(p.x * w.x + p.y * w.y + p.z * w.z + w.shift) * w.a, 0) / 7;
};

// the hill itself, in three strips: up from one lap to the next, down to the ground outside, and over the top
export async function hill({ light, pitsEnd, small }) {
  const n = small ? 420 : 900, across = small ? 8 : 14, rough = bumps(4);
  const slope = (from, to, amount = 0.16) => (t, k) => {
    const a = from(t), b = to(t), p = a.clone().lerp(b, k);
    p.y = lerp(a.y, b.y, smooth(k));
    const soft = Math.sin(k * Math.PI) * amount;
    return p.add(V(rough(p), rough(p.clone().multiplyScalar(1.7)) * 0.8, rough(p.clone().multiplyScalar(-1.3))).multiplyScalar(soft * 1.6));
  };
  const grass = (p, t, k) => {
    const steep = Math.sin(k * Math.PI), patch = 0.5 + 0.5 * rough(p.clone().multiplyScalar(2.4)), l = light(p) * 0.92;
    return [lerp(0.07, 0.17, patch) * l * lerp(1, 1.1, steep), lerp(0.36, 0.56, patch) * l * lerp(1, 0.75, steep), lerp(0.17, 0.23, patch) * l];
  };
  const inner = (t) => beside(t, -shelf(t, pitsEnd), -0.03), outer = (t) => beside(t, OUTSIDE, -0.03);
  const down = (t) => { const tall = Math.max(0, t) * RISE; const p = beside(t, OUTSIDE + 0.5 + tall * 0.95); p.y = FOOT; return p; };
  const over = (t) => V(Math.cos(angle(t)) * TOP.r, TOP.y, Math.sin(angle(t)) * TOP.r);
  // where the road ends the hill is cut off. This closes it
  const low = (k) => inner(1 - STEP).lerp(over(1 - STEP), k), high = (k) => (k < 0.5 ? outer(1).lerp(inner(1), k * 2) : inner(1).lerp(over(1), k * 2 - 1));
  const strips = [
    { n: 30, across: 4, edge: (s, k) => low(s).lerp(high(s), k), color: grass },
    { from: 0, to: 1 - STEP, n, across, edge: slope(inner, (t) => outer(t + STEP)), color: grass },
    { from: -0.05, to: STEP, n: n >> 1, across, edge: slope(down, outer, 0.1), color: grass },
    { from: 1 - STEP, to: 1, n: n >> 1, across, edge: slope(inner, over, 0.08), color: grass },
    // the level ground the road lies on
    { from: -0.05, to: 1, n, across: 4, edge: (t, k) => beside(t, lerp(-shelf(t, pitsEnd), OUTSIDE, k), -0.03), color: (p) => grass(p, 0, 0) },
  ];
  const shapes = [];
  for (const one of strips) { shapes.push(strip(one)); await breath(); }
  return shapes;
}
export const top = TOP;

// a turn that puts a thing beside the track with its back to the hill: its front looks out
export const facingOut = (t) => { const { out } = frameAt(t); return Math.atan2(out.x, out.z); };
export const lapOf = (t) => clamp(t) * TURNS;
