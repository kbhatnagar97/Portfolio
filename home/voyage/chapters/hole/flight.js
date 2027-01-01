// The flight down the river of light, from the moment he turns away from the hole to the dive at the dark drop where the Earth will be.
// Three pictures in one unbroken move: the launch, seen over his shoulder. His gold visor with everything that lies ahead mirrored in it, then the same view from inside his helmet. The dive, from behind him.
import * as THREE from 'three';
import { damp, during, seg, smooth } from '../../engine/clock.js';
import { VIEW, createHelmet } from './helmet.js';
import { createMirror } from './mirror.js';

export const BEGINS = 5.5; // the chapter's own moments end here and the flight's begin
const SIZE = 0.62;
// From STRAIGHT to OUT he flies dead straight at one speed, so the lens can ride on his helmet without drifting off it
const STRAIGHT = 6.7, LINE = [0.62, 2.0, 25.0], PER = [-0.3, 0.3, 24]; // where he is then, and how far he goes in one screen
const HEAD = [0.03, 0.21, 0.41], FACE = [0, -0.34, 0.94], AHEAD = [0, 0.02, 1]; // his helmet from his middle while he flies, which way its glass looks, and where he is going
const GLASS = 7.04, IN = 7.06, OUT = 7.66, END = 8.6; // the lens touches the glass, is inside, leaves again
const PIN = 0.012; // a moment this close to a sudden turn keeps the curve from swinging wide before and after it
const LEAD = [0.45, 0.4, 3.0]; // the spark keeps this far ahead of him and to one side, so its line never runs through his helmet
const STEADY = [6.45, 6.74, IN, IN + 0.02]; // while the lens is on his visor he holds his head still, however fast the scroll shakes the rest of him
// his head with its glass turned the way FACE says, the crown up
const FACING = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3(1, 0, 0), new THREE.Vector3(...FACE).cross(new THREE.Vector3(1, 0, 0)).normalize(), new THREE.Vector3(...FACE).normalize()));
const him = (t) => LINE.map((v, i) => v + PER[i] * (t - STRAIGHT));
const head = (t, far = 0, way = FACE) => him(t).map((v, i) => v + HEAD[i] + way[i] * far);
const lead = (t, more = 1) => him(t).map((v, i) => v + LEAD[i] * more);
const riding = (t) => ({ t, at: head(t), look: head(t, 30, AHEAD), fov: VIEW, roll: 0 });
const flying = (t) => ({ t, at: him(t), turn: [360, 64, 0], size: SIZE, pose: 'fly', life: 0.3 });

export const camera = [
  { t: BEGINS, at: [1.9, 1.9, 11.4], look: [0.95, 1.86, 13.4], fov: 28, roll: 2, shift: [0.12, 0], tallShift: [0, 0.03], tallFov: 0.8 },
  { t: 6.1, at: [3.0, 1.6, 12.4], look: [0.9, 2.05, 16.6], fov: 38, roll: 5, shift: [0.04, 0], tallShift: [0, 0], tallFov: 0.9 },
  { t: 6.3, at: [3.9, 1.75, 17.6], look: [0.8, 1.95, 18.3], fov: 36, roll: 2, shift: [0, 0], tallFov: 1.2 },
  { t: 6.5, at: [2.5, 1.45, 23.6], look: [0.72, 2.1, 21.3], fov: 34, roll: -3, shift: [0, 0], tallFov: 1.1 },
  { t: 6.76, at: head(6.76, 1.5), look: head(6.76), fov: 32, roll: -1.5, tallFov: 1 },
  { t: 6.9, at: head(6.9, 0.47), look: head(6.9), fov: 30, roll: 0 },
  { t: 6.99, at: head(6.99, 0.45), look: head(6.99), fov: 30, roll: 0 },
  { t: GLASS - PIN, at: head(GLASS - PIN, 0.26), look: head(GLASS - PIN), fov: 30 },
  { t: GLASS, at: head(GLASS, 0.2), look: head(GLASS), fov: 30 },
  riding(IN), riding(IN + PIN), riding(OUT - 0.04),
  { t: OUT + 0.06, at: head(OUT + 0.06, 0.8, AHEAD), look: head(OUT + 0.06, 30, AHEAD), fov: 44, roll: 0 },
  { t: 7.86, at: [1.5, 3.0, 50.6], look: [0.2, 2.5, 57], fov: 42, roll: -3, shift: [0, 0], tallShift: [-0.2, 0], tallFov: 1.1 },
  { t: 8.02, at: [1.9, 3.5, 53.2], look: [0.2, 2.5, 60], fov: 40, roll: -4, tallShift: [-0.34, 0.04] },
  { t: 8.3, at: [1.2, 3.8, 62.5], look: [0.45, 2.9, 74], fov: 38, roll: -2, tallShift: [-0.16, 0.08] },
  { t: END, at: [0.3, 4.1, 74.9], look: [0.4, 3.2, 90], fov: 36, roll: 0, shift: [0, 0], tallShift: [0, 0], tallFov: 1 },
];
export const suit = [
  { t: BEGINS, at: [0.9, 1.52, 13.4], turn: [190, -4, 3], size: SIZE, pose: 'reach', lamps: 0 },
  { t: 5.95, at: [0.95, 1.7, 14.6], turn: [262, 10, 0], size: SIZE, pose: 'float', lamps: 0 },
  { t: 6.42, at: [0.74, 1.92, 19.4], turn: [352, 58, 6], size: SIZE, pose: 'chase', life: 1 },
  flying(STRAIGHT), flying(6.9), flying(IN), flying(OUT), flying(OUT + 0.06),
  { t: 7.98, at: [0.3, 2.5, 55.2], turn: [360, 60, 6], size: SIZE, pose: 'chase', life: 1 },
  { t: 8.3, at: [0.4, 2.85, 66.6], turn: [360, 54, 5], size: SIZE, pose: 'dive' },
  { t: END, at: [0.5, 3.3, 79], turn: [360, 46, 4], size: SIZE, pose: 'dive' },
];
export const spark = [
  { t: BEGINS, at: [0.62, 1.62, 12.55], power: 1.1, big: 0.03 },
  { t: 5.9, at: [1.6, 2.0, 16.4], power: 1.2, big: 0.05 },
  { t: 6.42, at: [1.1, 2.3, 22.0], power: 1.3, big: 0.05 },
  { t: STRAIGHT, at: lead(STRAIGHT), power: 1.3, big: 0.05 },
  { t: 6.99, at: lead(6.99), power: 1.3 },
  { t: GLASS, at: lead(GLASS), power: 0 }, // nothing may shine over the glass while the lens is in it
  { t: IN, at: lead(IN), power: 0 },
  { t: IN + 0.06, at: lead(IN + 0.06), power: 1.3, big: 0.05 },
  { t: OUT, at: lead(OUT), power: 1.3, big: 0.05 },
  { t: 7.98, at: [0.35, 3.1, 60.2], power: 1.3, big: 0.06 },
  { t: END, at: [1.0, 3.9, 90], power: 1.3, big: 0.1 },
];
export const air = [
  { t: 5.45, top: '#081642', low: '#020512', mist: '#2a55e6', misty: 0.8, sun: [0.75, 0.35, -0.6], sunTint: '#ffe6c8', sunPower: 3, fill: 0.4, rim: '#0a1a44', mirror: 1 },
  { t: 6.6, top: '#0a2266', low: '#030a22', mist: '#2f66ff', misty: 1.1, sun: [0.75, 0.6, 0.3], sunTint: '#eaf1ff', sunPower: 3.8, fill: 0.7, rim: '#12307a', mirror: 0.5, room: 26, dust: 0.9 },
  { t: 6.98, dust: 0.9, dim: 0.42 },
  { t: GLASS, dust: 0 },
  { t: IN, dust: 0, dim: 0.42 },
  { t: IN + 0.1, dust: 0.6, dim: 0.9 }, // inside, the corners of the picture are the dark of the helmet
  { t: OUT - 0.06, dust: 0.6, dim: 0.9 },
  { t: OUT + 0.08, dust: 0.9, dim: 0.42 },
  { t: END, top: '#07143c', low: '#02040e', mist: '#1f48c8', misty: 0.6, sun: [-0.7, 0.5, 0.1], sunTint: '#ffffff', sunPower: 3, fill: 0.5, rim: '#081638', mirror: 0, room: 40, glow: 0.12 },
];
export const lens = [
  { t: 5.9, focus: 'suit', opening: 0.02, blur: 0.032 },
  { t: 6.42, focus: 'suit', opening: 0.016, blur: 0.03 },
  { t: STRAIGHT, focus: head(STRAIGHT, 0.1), opening: 0.02, blur: 0.03 },
  { t: 6.9, focus: head(6.9, 0.07), opening: 0.012, blur: 0.03 },
  { t: GLASS - PIN, focus: head(GLASS - PIN, 0.07), opening: 0.012, blur: 0.03 },
  { t: GLASS, focus: head(GLASS, 0.07), opening: 0.012, blur: 0.03 },
  { t: IN, focus: lead(IN), opening: 0.012, blur: 0.03 },
  { t: IN + PIN, focus: lead(IN + PIN), opening: 0.012, blur: 0.03 },
  { t: OUT, focus: lead(OUT), opening: 0.012, blur: 0.03 },
  { t: OUT + 0.1, focus: lead(OUT + 0.1), opening: 0.012, blur: 0.03 },
  { t: 8.0, focus: 'suit', opening: 0.014, blur: 0.03 },
  { t: END, focus: 'suit', opening: 0.014, blur: 0.03 },
];

// ---- the readings on the display. Every number is worked out from where things are in this very picture ----
const SHOWN = [IN, OUT - 0.01];
const pinned = (wide, tall) => (out, ctx) => { const [x, y] = ctx.tall ? tall : wide; return out.set(x, y, 0.5).unproject(ctx.camera); };
export const marks = [
  { at: SHOWN, phone: true, side: 'l', reach: 56, on: (out, ctx) => out.copy(ctx.spark.at), lines: (ctx, { flight }) => [`spark ${flight.toSpark.toFixed(2)} radii ahead`, `${flight.speed.toFixed(1)} radii a second`] },
  { at: SHOWN, phone: true, side: 'b', reach: 64, on: (out, ctx, { flight }) => out.copy(flight.next), lines: (ctx, { flight }) => ['OrbitalSpace', `${flight.toNext.toFixed(1)} radii to go`] },
  { at: SHOWN, phone: true, side: 'r', reach: 30, on: pinned([-0.62, -0.42], [-0.8, -0.3]), lines: (ctx, { flight }) => [`${flight.fromHole.toFixed(2)} radii from the hole`, `time runs ${((1 - Math.sqrt(1 - 1 / flight.fromHole)) * 100).toFixed(2)}% slower`] },
  { at: SHOWN, phone: true, side: 'r', reach: 30, on: pinned([0.42, -0.42], [-0.8, -0.47]), lines: (ctx, { flight }, c) => [`pulse ${Math.round(flight.pulse)} a minute`, `T+ ${String(Math.floor(c)).padStart(2, '0')}:${String(Math.floor((c % 1) * 60)).padStart(2, '0')}`] },
];

// worlds: where the eight apps' worlds stand, as vectors. tints: their colors
export function createFlight({ worlds, tints }) {
  const mirror = createMirror({ worlds, tints }), helmet = createHelmet(mirror.u), middle = new THREE.Vector3(), corner = new THREE.Vector3();
  const read = { next: worlds[0], toNext: 0, toSpark: 0, fromHole: 1, speed: 0, pulse: 64, head: new THREE.Vector3() }, was = new THREE.Vector3(), passed = new THREE.Vector3();
  const chest = new THREE.Quaternion(), held = new THREE.Quaternion();
  let known = false, bone;
  // the astronaut is only met once the road runs: his visor gets its mirror then, and we find the middle of his helmet as his head carries it
  const meet = (man) => {
    const { index, attributes: { position } } = man.visor.geometry;
    for (let i = 0; i < index.count; i++) middle.add(corner.fromBufferAttribute(position, index.getX(i)));
    bone = man.bones.head;
    middle.divideScalar(index.count).applyMatrix4(man.visor.bindMatrix).applyMatrix4(man.skeleton.boneInverses[man.skeleton.bones.indexOf(bone)]);
    mirror.attach(man);
  };
  return {
    mesh: helmet.mesh, read,
    set(c, ctx) {
      const man = ctx.suit.suit, body = ctx.suit.at, shown = c > BEGINS && c < END + 0.6;
      if (!bone) meet(man);
      man.root.updateMatrixWorld(true);
      const steady = during(c, ...STEADY);
      if (steady > 0) { bone.quaternion.slerp(held.copy(bone.parent.getWorldQuaternion(chest)).invert().multiply(FACING), steady); bone.updateMatrixWorld(true); }
      read.head.copy(middle).applyMatrix4(bone.matrixWorld);
      // and his helmet stays exactly where the lens expects it
      if (steady > 0) { man.root.position.addScaledVector(passed.fromArray(head(c)).sub(read.head), steady); read.head.addScaledVector(passed, steady); }
      mirror.set(ctx, { seen: during(c, 5.9, 6.4, END + 0.1, END + 0.5), at: read.head, next: read.next, behind: passed.copy(body).add(corner.set(LEAD[0], LEAD[1], -1)) });
      if (!shown) { helmet.mesh.visible = false; known = false; return; }

      if (!known) was.copy(body);
      known = true;
      if (ctx.dt > 0) read.speed = damp(read.speed, was.distanceTo(body) / ctx.dt, 5, ctx.dt);
      was.copy(body);
      read.toNext = body.distanceTo(read.next);
      read.toSpark = body.distanceTo(ctx.spark.at);
      read.fromHole = body.length();
      read.pulse = damp(read.pulse, 62 + 46 * ctx.heat, 1.5, ctx.dt);

      const through = during(c, GLASS - 0.035, GLASS + 0.004, IN + 0.004, IN + 0.075), inside = c < IN ? 0 : 1 - smooth(seg(c, OUT - 0.01, OUT + 0.055));
      helmet.set(ctx, { inside, through, open: 0.96 + 1.4 * smooth(seg(c, OUT - 0.04, OUT + 0.055)), spark: ctx.spark.at, worlds, pulse: read.pulse, slide: c * 9, eye: read.head });
      // from inside nothing of him is to be seen, and on the way out he is behind the lens
      if (c > GLASS + 0.003 && c < OUT + 0.05) man.root.visible = false;
    },
  };
}
