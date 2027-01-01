// The clockwork in the chest: a train of four arbors whose teeth really mesh, an escape wheel that goes on tick by tick,
// a pallet fork, and a balance that swings on its hairspring, all on a brass plate under bridges with jewels and blued screws.
import * as THREE from 'three';
import { breath } from '../../../lib/breath.js';
import { box, fuse, gear, metal, piece, ring, rod, spiral } from './parts.js';

const MODULE = 0.0015; // the radius a wheel gets for each tooth
const APART = 1.107; // how far apart two meshing wheels stand, in sums of their radii
const TOOTH = 0.35, GAP = 0.85; // where the middle of a tooth and the middle of a gap lie within one step of gear()
const TAU = Math.PI * 2, HALF_PI = Math.PI / 2, RAD = Math.PI / 180;
const BRASS = '#c9a24d', GILT = '#e2bf6a', STEEL = '#b4bac2', DARK = '#1c1f24', BLUED = '#2c4fa8', RUBY = '#c2163f';
// each arbor: the small pinion that is driven, the wheel it carries on, and the direction it lies in from the one that drives it, in degrees
const TRAIN = [{ wheel: 20, at: [-0.022, 0.045] }, { pinion: 12, wheel: 20, from: -25 }, { pinion: 11, wheel: 18, from: -115 }, { pinion: 10, wheel: 15, from: 200 }];
const BALANCE = { at: [0.03, -0.07], r: 0.024, swing: 1.9 }, FORK = { at: [-0.004, -0.058], rock: 0.16 };
const PLATE = { at: [-0.003, -0.01], size: [0.132, 0.186] };
const LAYER = [0.003, 0.0105], THICK = 0.0042, BRIDGE = 0.019; // heights above the plate
const BEATS = [3, 7]; // ticks a second, asleep and wide awake

const screw = (x, y, z, r = 0.0032) => [piece(rod(r, 0.003, 14), BLUED, [x, y, z], [HALF_PI, 0, 0]), piece(box(r * 1.7, r * 0.3, 0.0008, 0.0002), DARK, [x, y, z + 0.0016], [0, 0, x * 90 + y * 70])];
const jewel = (x, y, z) => [piece(ring(0.0042, 0.0011, 16), GILT, [x, y, z]), piece(rod(0.0034, 0.0016, 14), RUBY, [x, y, z], [HALF_PI, 0, 0])];
// a bridge: a rounded bar from one place to another, standing on two posts
const bridge = (a, b, wide = 0.014) => {
  const dx = b[0] - a[0], dy = b[1] - a[1], long = Math.hypot(dx, dy) + wide, mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], turn = Math.atan2(dy, dx);
  return [piece(box(long, wide, 0.003, 0.0012), BRASS, [mid[0], mid[1], BRIDGE], [0, 0, turn])];
};

export async function createMovement() {
  const steel = metal(), group = new THREE.Group(), fixed = [piece(box(...PLATE.size, 0.004, 0.0015), BRASS, [...PLATE.at, -0.002])];
  // ---- where every arbor stands, how fast it turns and how it is turned at the start so that tooth meets gap ----
  const arbors = [];
  for (const [i, a] of TRAIN.entries()) {
    const before = arbors[i - 1], wheelR = a.wheel * MODULE;
    if (!before) { arbors.push({ ...a, wheelR, speed: 1, way: 1, phase: 0 }); continue; }
    const pinionR = a.pinion * MODULE, far = APART * (before.wheelR + pinionR), dir = a.from * RAD, stepA = TAU / before.wheel, stepB = TAU / a.pinion;
    arbors.push({ ...a, wheelR, pinionR, at: [before.at[0] + Math.cos(dir) * far, before.at[1] + Math.sin(dir) * far], speed: (before.speed * before.wheel) / a.pinion, way: -before.way, phase: dir + Math.PI - stepB * (TOOTH + GAP - (dir - before.phase) / stepA) });
  }
  const last = arbors.at(-1), perBeat = TAU / last.wheel / 2 / last.speed; // the first arbor's turn for one tick: the escape wheel lets half a tooth through
  for (const [i, a] of arbors.entries()) {
    const pieces = [piece(gear(a.wheel, a.wheelR, THICK), i === arbors.length - 1 ? STEEL : i % 2 ? GILT : BRASS, [0, 0, LAYER[i % 2]]), piece(rod(0.0022, BRIDGE + 0.004, 10), STEEL, [0, 0, BRIDGE / 2], [HALF_PI, 0, 0])];
    if (a.pinion) pieces.push(piece(gear(a.pinion, a.pinionR, THICK * 1.5), STEEL, [0, 0, LAYER[(i + 1) % 2]]));
    a.mesh = new THREE.Mesh(fuse(pieces), steel);
    await breath();
    a.mesh.position.set(a.at[0], a.at[1], 0);
    group.add(a.mesh);
    fixed.push(...jewel(a.at[0], a.at[1], BRIDGE + 0.0018));
  }
  // the first wheel sits on the spring barrel
  fixed.push(piece(rod(arbors[0].wheelR * 0.78, 0.007, 40), DARK, [...arbors[0].at, LAYER[1] + 0.002], [HALF_PI, 0, 0]), piece(ring(arbors[0].wheelR * 0.78, 0.0012, 40), GILT, [...arbors[0].at, LAYER[1] + 0.0056]));
  fixed.push(...bridge(arbors[0].at, arbors[1].at), ...bridge(arbors[2].at, last.at, 0.012));
  for (const a of arbors) for (const s of [-1, 1]) fixed.push(...screw(a.at[0] + s * 0.0075, a.at[1] + (a === arbors[0] || a === arbors[1] ? 0 : s * 0.001), BRIDGE + 0.0018, 0.0022));
  const [pw, ph] = PLATE.size.map((v) => v / 2 - 0.008);
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) fixed.push(...screw(PLATE.at[0] + sx * pw, PLATE.at[1] + sy * ph, 0.0012), piece(rod(0.004, BRIDGE, 10), STEEL, [PLATE.at[0] + sx * pw, PLATE.at[1] + sy * ph * 0.62, BRIDGE / 2 - 0.002], [HALF_PI, 0, 0]));
  // the balance cock, and the stud its hairspring is pinned to
  const { at: [bx, by], r } = BALANCE;
  fixed.push(piece(box(0.05, 0.011, 0.003, 0.0012), GILT, [bx + 0.012, by, BRIDGE + 0.001]), ...jewel(bx, by, BRIDGE + 0.003), ...screw(bx + 0.03, by, BRIDGE + 0.003, 0.0026), piece(rod(0.0016, 0.012, 8), STEEL, [bx + 0.013, by + 0.003, BRIDGE - 0.005], [HALF_PI, 0, 0]));
  const plate = new THREE.Mesh(fuse(fixed), steel);
  await breath();

  const rim = [piece(ring(r, 0.0024, 48), GILT), piece(rod(0.0035, 0.006, 14), STEEL, [0, 0, 0], [HALF_PI, 0, 0]), piece(rod(0.0016, BRIDGE, 8), STEEL, [0, 0, 0.002], [HALF_PI, 0, 0])];
  for (let i = 0; i < 3; i++) rim.push(piece(box(r, 0.0026, 0.0016, 0.0005), GILT, [Math.cos((i * TAU) / 3) * r * 0.5, Math.sin((i * TAU) / 3) * r * 0.5, 0], [0, 0, (i * TAU) / 3]));
  for (let i = 0; i < 12; i++) rim.push(piece(rod(0.0013, 0.003, 8), i % 3 ? BRASS : BLUED, [Math.cos((i * TAU) / 12) * (r + 0.0028), Math.sin((i * TAU) / 12) * (r + 0.0028), 0], [0, 0, (i * TAU) / 12 + HALF_PI]));
  const balance = new THREE.Mesh(fuse(rim), steel), hair = new THREE.Mesh(spiral(0.0035, 0.0138, 5.5, 0.00045), new THREE.MeshStandardMaterial({ color: BLUED, roughness: 0.3, metalness: 0.9 }));
  balance.position.set(bx, by, 0.009);
  hair.position.set(bx, by, 0.0135);
  const fork = new THREE.Mesh(fuse([piece(box(0.034, 0.0032, 0.002, 0.0006), STEEL, [0, 0, 0]), piece(box(0.012, 0.003, 0.002, 0.0006), STEEL, [-0.017, 0.004, 0], [0, 0, 0.9]), piece(box(0.012, 0.003, 0.002, 0.0006), STEEL, [-0.017, -0.004, 0], [0, 0, -0.9]), piece(rod(0.0012, 0.004, 8), RUBY, [-0.021, 0.0075, 0.001], [HALF_PI, 0, 0]), piece(rod(0.0012, 0.004, 8), RUBY, [-0.021, -0.0075, 0.001], [HALF_PI, 0, 0]), piece(rod(0.0018, 0.012, 8), STEEL, [0, 0, 0.004], [HALF_PI, 0, 0])]), steel);
  fork.position.set(...FORK.at, LAYER[0]);
  fork.userData.rest = Math.atan2(last.at[1] - FORK.at[1], last.at[0] - FORK.at[0]) + Math.PI;
  group.add(plate, balance, hair, fork);

  let beat = 0;
  return {
    group,
    // power: 0..1 how awake the robot is. Gives back the ticks a second
    set(dt, power) {
      const rate = BEATS[0] + (BEATS[1] - BEATS[0]) * power;
      beat += dt * rate;
      // a tick lets the train go on for the first third of a beat, then it stands until the next
      const whole = Math.floor(beat), part = Math.min(1, (beat - whole) * 3), turned = (whole + part * part * (3 - 2 * part)) * perBeat;
      for (const a of arbors) a.mesh.rotation.z = a.way * a.speed * turned + a.phase;
      const swing = Math.sin(beat * Math.PI);
      balance.rotation.z = swing * BALANCE.swing;
      hair.rotation.z = swing * BALANCE.swing * 0.5;
      hair.scale.setScalar(1 + swing * 0.06);
      fork.rotation.z = fork.userData.rest + Math.tanh(Math.cos(beat * Math.PI) * 5) * FORK.rock;
      return rate;
    },
  };
}
