// The sky of Astrolenz: its armillary sphere, with the Sun and the Moon riding on their paths, the twelve signs
// drawn from real stars round the outside, and one of them large in the middle.
import * as THREE from 'three';
import { V, clamp, smooth } from '../kit.js';
import { ball, cyl, wire, mesh, glow } from '../bits.js';
import { fuse } from '../fuse.js';
import { ZODIAC } from './zodiac.js';

const PI = Math.PI, TAU = PI * 2, UP = V(0, 1, 0), LEO = 4;
const TILT = 0.41; // the Sun's path leans 23.4 degrees
const HOLD = 6; // seconds each sign stays in the middle
const lamp = (color, power, grains = 1) => { const m = glow(color); m.color.multiplyScalar(power); m.userData.grains = grains; return m; };

// Apparent magnitude to brightness, as the app does it
const shine = (magnitude) => clamp((6.5 - magnitude) / 5.6, 0.12, 1);

// a sign as rods between beads, one unit in radius
function figure({ stars, lines }, rod, bead, thick, size) {
  const at = stars.map(([x, y]) => V(x, y, 0));
  return fuse(lines.map(([a, b]) => {
    const way = at[b].clone().sub(at[a]), long = Math.max(0.01, way.length() - 0.09), m = cyl(thick, long, rod, 0, 0, 0, 6);
    m.position.copy(at[a]).add(at[b]).multiplyScalar(0.5);
    m.quaternion.setFromUnitVectors(UP, way.normalize());
    return m;
  }), stars.map(([x, y, magnitude]) => ball(size * (0.35 + shine(magnitude)), bead, x, y, 0, 10)));
}

// r: how far out the rings are. heart: whether one sign stands in the middle. signs: whether all twelve stand round the outside
export function makeSky(r = 0.9, { heart = true, signs = true, thin = 0.0055, power = 1 } = {}) {
  const gold = lamp('#e9b949', 1.5 * power, 1.4), pale = lamp('#ffe6a6', 0.75 * power), white = lamp('#fff4e3', 2.4 * power, 1.6), line = lamp('#f2c869', 1.3 * power, 4);
  const tube = r * thin, upright = (turn) => { const m = mesh(new THREE.TorusGeometry(r, tube, 6, 120), pale); m.rotation.y = turn; return m; };
  const g = new THREE.Group(), face = new THREE.Group(), spin = new THREE.Group(), sunPath = new THREE.Group(), moonPath = new THREE.Group();
  const sun = ball(r * 0.05, lamp('#ffe2a8', 3 * power, 2), 0, 0, 0, 24), moon = ball(r * 0.032, white, 0, 0, 0, 20);
  sunPath.rotation.z = TILT;
  sunPath.add(wire(r, tube * 1.5, gold, 0, 120), sun);
  // the twelve signs stand along the Sun's path, each facing out
  const belt = new THREE.Group();
  if (signs) ZODIAC.forEach((sign, i) => {
    const one = figure(sign, line, white, 0.022, 0.065), seat = new THREE.Group();
    one.position.z = r * 1.06;
    one.scale.setScalar(r * 0.2);
    seat.rotation.y = -(i / 12) * TAU;
    seat.add(one);
    belt.add(seat);
  });
  if (signs) sunPath.add(fuse(belt));
  moonPath.rotation.set(0, 0.9, -0.5);
  moonPath.add(wire(r * 0.9, tube, pale, 0, 120), moon);
  spin.add(fuse(wire(r, tube, pale, 0, 120), upright(0), upright(PI / 2)), sunPath, moonPath);
  face.rotation.set(0.32, 0, -0.18);
  face.add(spin, cyl(tube, r * 2.5, pale, 0, 0, 0, 6));
  g.add(face);
  const hearts = heart ? ZODIAC.map((sign) => { const m = figure(sign, line, white, 0.014, 0.05); m.visible = false; g.add(m); return m; }) : [];
  return { g, set(open, t) {
    spin.rotation.y = t * 0.12;
    const a = t * 0.35 + 0.8, b = 2 - t * 0.22;
    sun.position.set(Math.cos(a) * r, 0, Math.sin(a) * r);
    moon.position.set(Math.cos(b) * r * 0.9, 0, Math.sin(b) * r * 0.9);
    if (!heart) return;
    const now = t / HOLD, turn = now - Math.floor(now), size = smooth(clamp(turn * 6 + (t === 0 ? 1 : 0))) * smooth(clamp((1 - turn) * 6));
    hearts.forEach((m, i) => { m.visible = i === (LEO + Math.floor(now)) % 12; if (m.visible) { m.scale.setScalar(r * (0.6 + 0.12 * open) * Math.max(0.001, size)); m.rotation.y = Math.sin(t * 0.5) * 0.3; } });
  } };
}
