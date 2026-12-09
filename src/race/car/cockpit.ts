// The handles of gdd 13.2 and car-realism 4.4: the steering wheel with grips, rev lights, display, buttons, rotaries
// and paddles; the gloves fixed to the grips; the arms, which reach from the gloves to the shoulders; the helmet.
// Steering wheel space: origin at the hub, x right, y up, z toward the driver.
import { Color, CylinderGeometry, Group, InstancedMesh, Matrix4, Mesh, PlaneGeometry, SphereGeometry, Vector3 } from 'three';
import type { BufferGeometry } from 'three';
import type { IBuildJob } from '../contracts';
import {
  around,
  clamp,
  detailed,
  lerp,
  mergeParts,
  mirrorX,
  path3,
  plate,
  se,
  setConst,
  smoothstep,
  steps,
  surface,
  sweep,
  toIndexed,
} from './geometry';
import type { TRing } from './geometry';
import type { ICarMaterials } from './materials';
import { keep } from './parts';
import { COLOURS, HELMET_CENTRE, STEERING_WHEEL_CENTRE, STEERING_WHEEL_TILT } from './spec';
import { FACE_LAYOUT } from './textures';

const TAU = Math.PI * 2;
const TRIM_ATTRIBUTES = ['position', 'normal', 'color', 'aSurface', 'aLed'] as const;

/** Gives a trim piece its colour (sRGB hex), roughness, metalness and rev light index (-1 for none). */
const finish = (geometry: BufferGeometry, hex: number, rough: number, metal = 0, led = -1) => {
  const c = new Color(hex);
  setConst(geometry, 'color', [c.r, c.g, c.b]);
  setConst(geometry, 'aSurface', [rough, metal]);
  setConst(geometry, 'aLed', [led]);
  return keep(toIndexed(geometry), TRIM_ATTRIBUTES);
};

const CARBON_GLOSS = 0x1c1d21;
const BUTYL = 0x1a1a1c;
const GLOVE_ROUGHNESS = 0.85;
const SUIT_ROUGHNESS = 0.9;

// Body 0.28 x 0.15 x 0.035: a wide top for the lights and display, shoulders over the grips, a cut away bottom.
const BODY_OUTLINE: [number, number][] = [
  [-0.1, 0.072],
  [0.1, 0.072],
  [0.138, 0.052],
  [0.142, -0.02],
  [0.13, -0.07],
  [0.09, -0.078],
  [0.04, -0.062],
  [-0.04, -0.062],
  [-0.09, -0.078],
  [-0.13, -0.07],
  [-0.142, -0.02],
  [-0.138, 0.052],
];
const BODY_DEPTH = 0.035;
const FRONT = BODY_DEPTH / 2;

/** The face plate texture spans this rectangle; FACE_LAYOUT positions are fractions of it. */
const PLATE = { x: -0.098, y: -0.068, width: 0.196, height: 0.126 };
const onPlate = (u: number, v: number) => [PLATE.x + PLATE.width * u, PLATE.y + PLATE.height * v] as const;

const LED_COUNT = 15;
const LED_PITCH = 0.013;
const LED_Y = 0.062;
const DISPLAY = { y: 0.026, width: 0.095, height: 0.055 };

// button caps: the eight labelled ones first, in BUTTONS order, then four plain ones
const BUTTON_COLOURS = [0xffc21a, 0xc9ced6, 0x2f6fe0, 0xe0233a, 0xff7a1a, 0x2bd46a, 0x8a4fd8, 0x2fc4d8, 0x3a3c42, 0x3a3c42, 0x3a3c42, 0x3a3c42];

const PADDLE_TRAVEL = 7 * (Math.PI / 180);
const PADDLE_HINGE = [0.058, 0.0, -0.03] as const;

/** 1 along a part, then falling as a quarter circle to 0 over its last stretch from `from` to 1: a rounded end. */
const rounded = (t: number, from: number) => (t <= from ? 1 : Math.sqrt(Math.max(0, 1 - ((t - from) / (1 - from)) ** 2)));

/** Rows across a rounded end from its base to its pole, in rising order, closer together where the radius falls fast. */
const domeRows = (base: number, pole: number, count: number) => {
  const rows: number[] = [];
  for (let i = 0; i <= count; i++) rows.push(lerp(base, pole, Math.sin((Math.PI / 2) * (i / count))));
  return rows.sort((p, q) => p - q);
};

/** The right grip: a rubber handle over the body's edge, bulging out at mid height, ridged at the back between fingers. */
const GRIP = { x: 0.118, bulge: 0.006, bottom: -0.07, top: 0.05, z: -0.004, halfX: 0.02, halfZ: 0.026, ridges: 4.5 };
const gripX = (y: number) => GRIP.x + GRIP.bulge * Math.sin((Math.PI * (y - GRIP.bottom)) / (GRIP.top - GRIP.bottom));

const grip = (detail: number) =>
  sweep(
    (t, out) => {
      const y = lerp(GRIP.bottom, GRIP.top, t);
      return out.set(gripX(y), y, GRIP.z);
    },
    (t, v, out) => {
      // finger ridges ride on the back of the grip, where the fingers wrap round it; the ends close over
      const a = TAU * v;
      const ridge = 1 + 0.12 * Math.max(0, -Math.sin(a)) * Math.max(0, Math.sin(TAU * GRIP.ridges * t)) ** 2;
      const end = Math.min(1, Math.sqrt(Math.min(t, 1 - t) / 0.05));
      return out.set(GRIP.halfX * ridge * end * Math.cos(a), GRIP.halfZ * ridge * end * Math.sin(a));
    },
    steps(detailed(28, detail, 14)),
    detailed(16, detail, 8),
    new Vector3(0, 0, 1),
    { flip: true },
  );

/** Back of the right hand on the grip's outer face, from the knuckles to the wrist, which is narrower and lower. */
const HAND = { x: 0.158, y: -0.01, knuckles: -0.012, wrist: 0.07, halfThickness: 0.0155, halfBreadth: 0.047 };
/** The forearm starts at the middle of the hand's wrist end. */
const WRIST = new Vector3(HAND.x, HAND.y - 0.006, HAND.wrist);

const hand = (rows: number, segments: number) =>
  surface(
    (lat) => {
      const along = se(Math.sin(lat), 3);
      const c = se(Math.cos(lat), 3);
      const k = smoothstep(-0.3, 1, along);
      const z = lerp(HAND.knuckles, HAND.wrist, (along + 1) / 2);
      const y = HAND.y - 0.006 * k;
      const breadth = HAND.halfBreadth * (1 - 0.34 * k);
      return (v, out) => {
        const lon = TAU * v;
        out.set(HAND.x + HAND.halfThickness * c * se(Math.cos(lon), 3), y + breadth * c * se(Math.sin(lon), 3), z);
      };
    },
    steps(rows, -Math.PI / 2, Math.PI / 2),
    segments,
    { flip: true },
  );

/** A finger or thumb: a tube along path(t) of radius(t), its section squashed across `up`, closing to a rounded tip. */
const digit = (
  path: (t: number, out: Vector3) => Vector3,
  radius: (t: number) => number,
  squash: number,
  rows: number,
  segments: number,
  up: Vector3,
) =>
  sweep(
    path,
    (t, v, out) => {
      const r = radius(t) * rounded(t, 0.85);
      return out.set(r * (1 + squash) * Math.cos(TAU * v), r * (1 - squash) * Math.sin(TAU * v));
    },
    [...steps(rows - 3, 0, 0.85), ...domeRows(0.85, 1, 3).slice(1)],
    segments,
    up,
    { flip: true },
  );

// little finger to index, bottom to top: radius, and how far round the grip each one curls in radians
const FINGERS = [
  { radius: 0.0083, reach: 1.9 },
  { radius: 0.0093, reach: 2.05 },
  { radius: 0.0098, reach: 2.1 },
  { radius: 0.0094, reach: 2.0 },
];

/** Finger k of the right hand, in the k-th groove of the grip: from the knuckle round the grip's back to its inner side. */
const finger = (k: number, rows: number, segments: number) => {
  const { radius, reach } = FINGERS[k];
  const y = GRIP.bottom + ((GRIP.top - GRIP.bottom) * (1.5 + 2 * k)) / (2 * GRIP.ridges);
  const x = gripX(y);
  return digit(
    (t, out) => {
      // the knuckle stands off the grip; from there the finger closes onto it
      const hug = smoothstep(0, 0.45, t);
      const a = lerp(-0.25, reach, t);
      const rx = lerp(0.04, GRIP.halfX + radius, hug);
      const rz = lerp(0.038, GRIP.halfZ + radius, hug);
      return out.set(x + rx * Math.cos(a), y, GRIP.z - rz * Math.sin(a));
    },
    (t) => radius * (1 - 0.2 * t),
    0,
    rows,
    segments,
    new Vector3(0, 1, 0),
  );
};

/** The right thumb, from the heel of the hand over the front of the grip to the edge of the face plate. */
const THUMB: [number, number, number][] = [
  [0.155, 0.002, 0.052],
  [0.142, 0.02, 0.04],
  [0.123, 0.033, 0.034],
  [0.105, 0.04, 0.03],
];

/** The right glove: the back of the hand on the grip's outer face, four fingers curled round its back, the thumb on its front. */
const glove = (detail: number) => {
  const rows = detailed(9, detail, 6);
  const segments = detailed(8, detail, 6);
  const parts = [hand(detailed(12, detail, 8), detailed(16, detail, 10))];
  for (let k = 0; k < FINGERS.length; k++) parts.push(finger(k, rows, segments));
  parts.push(
    digit((t, out) => path3(THUMB, t, out), (t) => lerp(0.0125, 0.0095, t), 0.12, rows, detailed(10, detail, 7), new Vector3(0, 0, 1)),
  );
  return parts.map((part) => finish(part, COLOURS.navy, GLOVE_ROUGHNESS));
};

const knurled = (radius: number, height: number, segments: number) => {
  const geometry = new CylinderGeometry(radius, radius, height, segments, 1);
  const p = geometry.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const r = Math.hypot(p.getX(i), p.getZ(i));
    if (r < radius * 0.99) continue;
    const k = Math.round((Math.atan2(p.getZ(i), p.getX(i)) / TAU) * segments);
    const scale = k % 2 === 0 ? 1 : 0.9;
    p.setXYZ(i, p.getX(i) * scale, p.getY(i), p.getZ(i) * scale);
  }
  geometry.computeVertexNormals();
  return geometry.rotateX(Math.PI / 2);
};

const wheelTrim = (detail: number) => {
  const parts: BufferGeometry[] = [finish(plate(BODY_OUTLINE, BODY_DEPTH, 'xy', 0, 0.012), CARBON_GLOSS, 0.3)];
  for (const part of [finish(grip(detail), BUTYL, 0.88), ...glove(detail)]) parts.push(part, mirrorX(part));
  // the light bar housing, then 15 domes on a 13 mm pitch
  parts.push(finish(plate([[-0.099, 0.0565], [0.099, 0.0565], [0.099, 0.068], [-0.099, 0.068]], 0.002, 'xy', FRONT + 0.001, 0.003), 0x0a0a0c, 0.3));
  for (let k = 0; k < LED_COUNT; k++) {
    const dome = new SphereGeometry(0.0034, around(8, detail, 5), around(3, detail, 2), 0, TAU, 0, Math.PI / 2).rotateX(Math.PI / 2);
    parts.push(finish(dome.translate((k - (LED_COUNT - 1) / 2) * LED_PITCH, LED_Y, FRONT + 0.002), 0x1d1f22, 0.2, 0, k));
  }
  FACE_LAYOUT.buttons.forEach(([u, v], i) => {
    const [x, y] = onPlate(u, v);
    const cap = new CylinderGeometry(0.0065, 0.0065, 0.004, around(12, detail, 6)).rotateX(Math.PI / 2).translate(x, y, FRONT + 0.0026);
    parts.push(finish(cap, BUTTON_COLOURS[i], 0.4));
  });
  for (const [u, v] of FACE_LAYOUT.rotaries) {
    const [x, y] = onPlate(u, v);
    // an even count, so the knurl's ridges and grooves alternate all the way round
    // graphite, not bright aluminium, which mirrors the sunlit sky behind the driver as white blobs
    parts.push(finish(knurled(0.008, 0.008, 2 * around(10, detail, 4)).translate(x, y, FRONT + 0.0045), 0x7f848d, 0.4, 1));
  }
  // clutch paddles below, fixed; the shift paddles move and are separate meshes
  const clutch = finish(
    plate([[0.02, -0.065], [0.11, -0.077], [0.115, -0.057], [0.025, -0.05]], 0.004, 'xy', -0.03, 0.006),
    CARBON_GLOSS,
    0.35,
  );
  parts.push(clutch, mirrorX(clutch));
  const hub = new CylinderGeometry(0.026, 0.026, 0.02, around(14, detail, 8));
  const column = new CylinderGeometry(0.018, 0.022, 0.14, around(12, detail, 6));
  parts.push(finish(hub.rotateX(Math.PI / 2).translate(0, 0, -FRONT - 0.01), 0x2a2c30, 0.35, 0.8));
  parts.push(finish(column.rotateX(Math.PI / 2).translate(0, 0, -FRONT - 0.09), 0x202226, 0.4, 0.6));
  return mergeParts(parts, TRIM_ATTRIBUTES);
};

const paddle = () => {
  const [hx, hy, hz] = PADDLE_HINGE;
  const outline: [number, number][] = [
    [0.058, 0.0],
    [0.128, 0.012],
    [0.134, 0.05],
    [0.064, 0.036],
  ];
  return finish(plate(outline, 0.004, 'xy', hz, 0.006).translate(-hx, -hy, -hz), CARBON_GLOSS, 0.35);
};

// Arms: two bones from a fixed shoulder in body space (right side; the left mirrors it) to the wrist on the glove.
const SHOULDER = new Vector3(0.165, 0.575, 0.02);
const UPPER_ARM = 0.31;
const FOREARM = 0.27;
/** The elbows hang outward and down from the line between shoulder and wrist. */
const ELBOW_POLE = new Vector3(0.3, -0.92, 0.15).normalize();
/** The glove's gauntlet reaches this far up the forearm. */
const CUFF = 0.08;
/** Half the width of the suit's stripe along the top of each sleeve, as an angle round the sleeve. */
const STRIPE_HALF_WIDTH = 0.1;

/** Radius of a sleeve at z, the length along it, and angle a, which runs from +x over the top (+y). */
type TProfile = (z: number, a: number) => number;

const sleeveRing =
  (profile: TProfile, from: number, to: number): TRing =>
  (z) =>
  (v, out) => {
    const a = lerp(from, to, v);
    const r = profile(z, a);
    out.set(r * Math.cos(a), r * Math.sin(a), z);
  };

/** A stretch of sleeve over `rows` in one colour; striped, it carries the suit's red stripe along its top. */
const stretch = (profile: TProfile, rows: readonly number[], segments: number, hex: number, rough: number, striped = false) => {
  if (!striped) return [finish(surface(sleeveRing(profile, 0, TAU), rows, segments, { flip: true }), hex, rough)];
  const top = Math.PI / 2;
  const w = STRIPE_HALF_WIDTH;
  const open = { flip: true, closedV: false };
  return [
    finish(surface(sleeveRing(profile, top + w, top - w + TAU), rows, segments - 2, open), hex, rough),
    finish(surface(sleeveRing(profile, top - w, top + w), rows, 2, open), COLOURS.red, rough),
  ];
};

/**
 * Bakes the cockpit's shade into an arm's colours, from `from` at z 0 to `to` at z `length` and a quarter darker underneath:
 * the tub's sides and the driver's body hide the elbows and shoulders from the sky, which the lighting alone cannot know.
 */
const occlude = (geometry: BufferGeometry, length: number, from: number, to: number) => {
  const p = geometry.getAttribute('position');
  const n = geometry.getAttribute('normal');
  const c = geometry.getAttribute('color');
  for (let i = 0; i < p.count; i++) {
    const k = lerp(from, to, clamp(p.getZ(i) / length, 0, 1)) * (0.875 + 0.125 * n.getY(i));
    c.setXYZ(i, c.getX(i) * k, c.getY(i) * k, c.getZ(i) * k);
  }
  return geometry;
};

/** Oblique creases where a sleeve rucks up toward the bend of the elbow, between z0 and z1. */
const creases = (z: number, a: number, z0: number, z1: number) =>
  0.04 * smoothstep(z0, z0 + 0.02, z) * (1 - smoothstep(z1 - 0.02, z1, z)) * Math.sin((TAU * (z - z0)) / 0.03 + 1.3 * Math.cos(a));

/** Wrist (z 0) to elbow (z FOREARM): the glove's gauntlet with its strap, then the suit sleeve; both ends closed and rounded. */
const forearm = (detail: number) => {
  const segments = detailed(16, detail, 10);
  const cuff: TProfile = (z) => 0.0305 + 0.0055 * smoothstep(0.02, 0.07, z) - 0.0015 * smoothstep(0.072, CUFF, z);
  const strap: TProfile = (z, a) => cuff(z, a) + 0.0018 * Math.max(0, 1 - ((z - 0.017) / 0.009) ** 6);
  // the sleeve starts inside the cuff, so the gap under the cuff's edge shows cloth rather than sky
  const sleeve: TProfile = (z, a) =>
    (0.032 + 0.011 * smoothstep(CUFF, 0.2, z) - 0.002 * smoothstep(0.23, FOREARM, z)) *
    (1 + 0.05 * Math.exp(-(((z - 0.095) / 0.012) ** 2)) + creases(z, a, 0.17, FOREARM));
  const elbow = sleeve(FOREARM, 0);
  const pin = CUFF - 0.004;
  const parts = mergeParts(
    [
      // the wrist inside the glove, closed so that a bent wrist never opens a hole
      ...stretch((z) => 0.0305 * rounded(-z / 0.012, 0), domeRows(0, -0.012, 3), segments, COLOURS.navy, GLOVE_ROUGHNESS),
      ...stretch(cuff, steps(1, 0, 0.008), segments, COLOURS.navy, GLOVE_ROUGHNESS),
      ...stretch(strap, steps(4, 0.008, 0.026), segments, COLOURS.red, 0.6),
      ...stretch(cuff, steps(4, 0.026, pin), segments, COLOURS.navy, GLOVE_ROUGHNESS),
      ...stretch(cuff, steps(1, pin, CUFF), segments, COLOURS.yellow, 0.6),
      ...stretch(
        sleeve,
        [...steps(5, 0.065, 0.17), ...steps(detailed(12, detail, 6), 0.17, FOREARM).slice(1)],
        segments,
        COLOURS.navy,
        SUIT_ROUGHNESS,
        true,
      ),
      ...stretch((z) => elbow * rounded((z - FOREARM) / 0.035, 0), domeRows(FOREARM, FOREARM + 0.035, 4), segments, COLOURS.navy, SUIT_ROUGHNESS),
    ],
    TRIM_ATTRIBUTES,
  );
  return occlude(parts, FOREARM, 1, 0.55);
};

/** Elbow (z 0) to shoulder (z UPPER_ARM): suit sleeve, creased at the elbow; both ends closed and rounded. */
const upperArm = (detail: number) => {
  const segments = detailed(16, detail, 10);
  const sleeve: TProfile = (z, a) => (0.038 + 0.012 * smoothstep(0, 0.12, z)) * (1 + creases(z, a, 0, 0.09));
  const elbow = sleeve(0, 0);
  const shoulder = sleeve(UPPER_ARM, 0);
  const parts = mergeParts(
    [
      ...stretch((z) => elbow * rounded(-z / 0.03, 0), domeRows(0, -0.03, 3), segments, COLOURS.navy, SUIT_ROUGHNESS),
      ...stretch(
        sleeve,
        [...steps(detailed(8, detail, 4), 0, 0.1), ...steps(4, 0.1, UPPER_ARM).slice(1)],
        segments,
        COLOURS.navy,
        SUIT_ROUGHNESS,
        true,
      ),
      ...stretch((z) => shoulder * rounded((z - UPPER_ARM) / 0.04, 0), domeRows(UPPER_ARM, UPPER_ARM + 0.04, 3), segments, COLOURS.navy, SUIT_ROUGHNESS),
    ],
    TRIM_ATTRIBUTES,
  );
  return occlude(parts, UPPER_ARM, 0.55, 0.35);
};

// Helmet (car-realism 4.4): a superellipsoid shell whose texture runs around from the left, and a mirrored visor.
const HELMET = { ax: 0.118, ay: 0.135, az: 0.145, n: 2.3, chin: -0.62 };

const helmetRing = (offset: number, lon0: number, lon1: number) => (t: number) => {
  const lat = lerp(HELMET.chin, Math.PI / 2, t);
  const y = HELMET.ay * se(Math.sin(lat), HELMET.n);
  const c = se(Math.cos(lat), HELMET.n);
  return (v: number, out: Vector3) => {
    const lon = TAU * lerp(lon0, lon1, v);
    out.set(-(HELMET.ax + offset) * c * se(Math.cos(lon), HELMET.n), y, -(HELMET.az + offset) * c * se(Math.sin(lon), HELMET.n));
  };
};

export interface ICockpit {
  readonly wheel: Group; // in body space; tcam and cockpit views only
  readonly arms: Group; // in body space; tcam and cockpit views only
  readonly helmet: Group; // in body space; hidden in the cockpit view, where the eye is inside it
  /** Wheel angle (positive turns left), shift paddle pulls 0..1, helmet lean and look angles. */
  pose(wheelAngle: number, upshift: number, downshift: number, lean: number, look: number): void;
  dispose(): void;
}

const createCockpit = (materials: ICarMaterials, detail: number, trimGeometry: BufferGeometry): ICockpit => {
  const wheel = new Group();
  wheel.position.fromArray(STEERING_WHEEL_CENTRE);
  wheel.rotation.x = STEERING_WHEEL_TILT;
  const faceGeometry = new PlaneGeometry(PLATE.width, PLATE.height).translate(
    PLATE.x + PLATE.width / 2,
    PLATE.y + PLATE.height / 2,
    FRONT + 0.0006,
  );
  const displayGeometry = new PlaneGeometry(DISPLAY.width, DISPLAY.height).translate(0, DISPLAY.y, FRONT + 0.0009);
  const paddleGeometry = paddle();
  const right = new Mesh(paddleGeometry, materials.trim);
  const left = new Mesh(paddleGeometry, materials.trim);
  right.position.fromArray(PADDLE_HINGE);
  left.position.set(-PADDLE_HINGE[0], PADDLE_HINGE[1], PADDLE_HINGE[2]);
  left.scale.x = -1;
  wheel.add(
    new Mesh(trimGeometry, materials.trim),
    new Mesh(faceGeometry, materials.face),
    new Mesh(displayGeometry, materials.display),
    right,
    left,
  );

  const forearms = new InstancedMesh(forearm(detail), materials.trim, 2);
  const upperArms = new InstancedMesh(upperArm(detail), materials.trim, 2);
  // two instances each that move every frame; their bounds would go stale
  forearms.frustumCulled = false;
  upperArms.frustumCulled = false;
  const arms = new Group();
  arms.add(forearms, upperArms);

  const helmet = new Group();
  const pivot = new Vector3(HELMET_CENTRE[0], HELMET_CENTRE[1] - 0.1, HELMET_CENTRE[2] + 0.02); // the neck
  helmet.position.copy(pivot);
  const rows = steps(detailed(32, detail, 12));
  const shellGeometry = surface(helmetRing(0, 0, 1), rows, detailed(56, detail, 20));
  const visorGeometry = surface(helmetRing(0.003, 0.15, 0.35), steps(detailed(8, detail, 4), 0.4, 0.57), detailed(18, detail, 8), {
    closedV: false,
  });
  for (const geometry of [shellGeometry, visorGeometry]) {
    geometry.translate(HELMET_CENTRE[0] - pivot.x, HELMET_CENTRE[1] - pivot.y, HELMET_CENTRE[2] - pivot.z);
  }
  visorGeometry.deleteAttribute('uv');
  helmet.add(new Mesh(shellGeometry, materials.helmet), new Mesh(visorGeometry, materials.visor));

  const wrist = new Vector3();
  const elbow = new Vector3();
  const shoulder = new Vector3();
  const reach = new Vector3();
  const bend = new Vector3();
  const up = new Vector3(0, 1, 0);
  const m = new Matrix4();

  return {
    wheel,
    arms,
    helmet,
    pose(wheelAngle, upshift, downshift, lean, look) {
      wheel.rotation.z = wheelAngle;
      wheel.updateMatrix();
      right.rotation.y = -PADDLE_TRAVEL * upshift;
      left.rotation.y = PADDLE_TRAVEL * downshift;
      for (let i = 0; i < 2; i++) {
        const side = i === 0 ? -1 : 1;
        wrist.set(side * WRIST.x, WRIST.y, WRIST.z).applyMatrix4(wheel.matrix);
        shoulder.set(side * SHOULDER.x, SHOULDER.y, SHOULDER.z);
        // the elbow sits where both bones meet, bent toward the pole; past about 120 degrees the arms cross by themselves
        reach.subVectors(wrist, shoulder);
        const d = clamp(reach.length(), UPPER_ARM - FOREARM + 1e-3, UPPER_ARM + FOREARM - 1e-3);
        reach.normalize();
        bend.set(side * ELBOW_POLE.x, ELBOW_POLE.y, ELBOW_POLE.z);
        bend.addScaledVector(reach, -bend.dot(reach)).normalize();
        const cos = (UPPER_ARM * UPPER_ARM + d * d - FOREARM * FOREARM) / (2 * UPPER_ARM * d);
        elbow.copy(shoulder).addScaledVector(reach, UPPER_ARM * cos).addScaledVector(bend, UPPER_ARM * Math.sqrt(1 - cos * cos));
        forearms.setMatrixAt(i, m.lookAt(elbow, wrist, up).setPosition(wrist));
        upperArms.setMatrixAt(i, m.lookAt(shoulder, elbow, up).setPosition(elbow));
      }
      forearms.instanceMatrix.needsUpdate = true;
      upperArms.instanceMatrix.needsUpdate = true;
      helmet.rotation.set(0, look, lean);
    },
    dispose() {
      for (const geometry of [
        trimGeometry,
        faceGeometry,
        displayGeometry,
        paddleGeometry,
        forearms.geometry,
        upperArms.geometry,
        shellGeometry,
        visorGeometry,
      ]) {
        geometry.dispose();
      }
      forearms.dispose();
      upperArms.dispose();
    },
  };
};

/** Load jobs that build the steering wheel, then the driver; the second hands the finished cockpit to `ready`. */
export const cockpitJobs = (detail: number, materials: () => ICarMaterials, ready: (cockpit: ICockpit) => void): IBuildJob[] => {
  let trim: BufferGeometry | null = null;
  return [
    {
      label: 'steering wheel',
      weight: 1,
      run: () => {
        trim = wheelTrim(detail);
      },
    },
    {
      label: 'driver',
      weight: 1,
      run: () => {
        if (!trim) throw new Error('cockpit built out of order: no steering wheel yet');
        ready(createCockpit(materials(), detail, trim));
      },
    },
  ];
};
