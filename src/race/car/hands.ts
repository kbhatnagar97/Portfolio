// The driver's gloves on the steering wheel and the sleeves behind them. A glove is one smooth skin over simple bones:
// the bones make a distance field, blended where the flesh is and kept apart between the fingers, and the field is
// turned into a mesh once at load. Wheel space, metres: x right, y up, z toward the driver. Built for the right hand.
import { BufferAttribute, BufferGeometry, Color, Group, Mesh, Quaternion, Vector3, type Matrix4, type MeshStandardMaterial } from 'three';
import { lerp, orient, setConst, steps, surface, toIndexed } from './geometry';
import { keep } from './parts';

type TPoint = readonly [x: number, y: number, z: number];
interface IBone {
  readonly from: TPoint;
  readonly to: TPoint;
  readonly r0: number;
  readonly r1: number;
}

const ATTRIBUTES = ['position', 'normal', 'color', 'aSurface'] as const;
const GRIP = { x: 0.146, z: -0.01 }; // the moulded grip the hand closes round, standing nearly upright
const WRIST: TPoint = [0.182, -0.036, 0.066];
const KNUCKLES: readonly TPoint[] = [[0.178, 0.036, 0], [0.183, 0.013, -0.006], [0.182, -0.01, -0.006], [0.176, -0.031, 0]];
const BENDS: readonly TPoint[] = [[0.158, 0.04, -0.034], [0.161, 0.017, -0.039], [0.16, -0.006, -0.038], [0.157, -0.028, -0.033]];
const TIPS: readonly TPoint[] = [[0.128, 0.038, -0.034], [0.127, 0.015, -0.037], [0.127, -0.008, -0.036], [0.129, -0.03, -0.032]];
const THUMB: readonly TPoint[] = [[0.173, -0.014, 0.042], [0.16, 0.022, 0.031], [0.136, 0.041, 0.017]];
// where the elbow rests in the cockpit, body space, for the right arm: a driver lies back, so the forearms run nearly level
const ELBOW: TPoint = [0.24, 0.575, 0.0];
const GIVE = { elbow: [0.45, 0.15, 0.4], wrist: 0.32, most: 0.55 } as const; // how far an elbow follows its wrist, and the wrist turns back on the grip

const bone = (from: TPoint, to: TPoint, r0: number, r1: number): IBone => ({ from, to, r0, r1 });
const FINGERS = KNUCKLES.map((knuckle, i) => [bone(knuckle, BENDS[i], 0.0132, 0.0115), bone(BENDS[i], TIPS[i], 0.0115, 0.0098)]);
const PALM = [...KNUCKLES.map((knuckle) => bone(WRIST, knuckle, 0.0155, 0.0142)), bone(WRIST, THUMB[0], 0.0165, 0.0165)];
const THUMB_BONES = [bone(THUMB[0], THUMB[1], 0.0168, 0.0135), bone(THUMB[1], THUMB[2], 0.0135, 0.0112)];
const CUFF = bone(WRIST, [0.184, -0.044, 0.08], 0.0215, 0.0215); // the end of the glove, inside the sleeve's mouth
// the stripe along the back of the hand, from the cuff to the first knuckle, where the driver's own eye sees it
const STRIPE = bone([0.183, -0.022, 0.08], [0.179, 0.047, 0.011], 0, 0);

const distance = (b: IBone, x: number, y: number, z: number) => {
  const ax = b.to[0] - b.from[0];
  const ay = b.to[1] - b.from[1];
  const az = b.to[2] - b.from[2];
  const px = x - b.from[0];
  const py = y - b.from[1];
  const pz = z - b.from[2];
  const t = Math.min(1, Math.max(0, (px * ax + py * ay + pz * az) / (ax * ax + ay * ay + az * az)));
  return Math.hypot(px - ax * t, py - ay * t, pz - az * t) - lerp(b.r0, b.r1, t);
};
/** Two shapes as one, their join filled over about k metres. */
const blend = (a: number, b: number, k: number) => {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
};
const chain = (bones: readonly IBone[], k: number, x: number, y: number, z: number) => {
  let d = Infinity;
  for (const b of bones) d = d === Infinity ? distance(b, x, y, z) : blend(d, distance(b, x, y, z), k);
  return d;
};
const glove = (x: number, y: number, z: number) => {
  let fingers = Infinity;
  for (const finger of FINGERS) {
    const d = chain(finger, 0.006, x, y, z);
    fingers = fingers === Infinity ? d : blend(fingers, d, 0.0022);
  }
  const palm = chain(PALM, 0.014, x, y, z);
  const hand = blend(blend(palm, fingers, 0.009), chain(THUMB_BONES, 0.008, x, y, z), 0.01);
  return blend(hand, distance(CUFF, x, y, z), 0.008);
};

/** A mesh of where a field crosses zero: a vertex in every cell the skin passes, a quad round every edge it cuts. */
const skin = (field: (x: number, y: number, z: number) => number, low: TPoint, high: TPoint, cell: number) => {
  const n = [0, 1, 2].map((k) => Math.ceil((high[k] - low[k]) / cell) + 1);
  const stride = [1, n[0], n[0] * n[1]];
  const values = new Float32Array(n[0] * n[1] * n[2]);
  for (let k = 0, i = 0; k < n[2]; k++) for (let j = 0; j < n[1]; j++) for (let h = 0; h < n[0]; h++, i++) values[i] = field(low[0] + h * cell, low[1] + j * cell, low[2] + k * cell);
  const vertex = new Int32Array(values.length).fill(-1);
  const position: number[] = [];
  const index: number[] = [];
  const sum = [0, 0, 0];
  const each = (from: number, visit: (i: number, at: readonly number[]) => void) => {
    for (let k = from; k < n[2] - 1; k++) for (let j = from; j < n[1] - 1; j++) for (let h = from; h < n[0] - 1; h++) visit(h + stride[1] * j + stride[2] * k, [h, j, k]);
  };
  each(0, (i, at) => {
    let count = 0;
    sum.fill(0);
    for (let axis = 0; axis < 3; axis++) {
      const u = (axis + 1) % 3;
      const v = (axis + 2) % 3;
      for (let c = 0; c < 4; c++) {
        const a = i + (c & 1) * stride[u] + (c >> 1) * stride[v];
        const [va, vb] = [values[a], values[a + stride[axis]]];
        if (va < 0 === vb < 0) continue;
        count++;
        sum[axis] += va / (va - vb);
        sum[u] += c & 1;
        sum[v] += c >> 1;
      }
    }
    if (count === 0) return;
    vertex[i] = position.length / 3;
    for (let k = 0; k < 3; k++) position.push(low[k] + (at[k] + sum[k] / count) * cell);
  });
  each(1, (i) => {
    for (let axis = 0; axis < 3; axis++) {
      if (values[i] < 0 === values[i + stride[axis]] < 0) continue;
      const u = stride[(axis + 1) % 3];
      const v = stride[(axis + 2) % 3];
      const [a, b, c, d] = [vertex[i], vertex[i - u], vertex[i - u - v], vertex[i - v]];
      if (a >= 0 && b >= 0 && c >= 0 && d >= 0) index.push(a, b, c, a, c, d);
    }
  });
  const e = cell * 0.5;
  const normal = new Float32Array(position.length);
  const slope = new Vector3();
  for (let i = 0; i < position.length; i += 3) {
    const [x, y, z] = [position[i], position[i + 1], position[i + 2]];
    slope.set(field(x + e, y, z) - field(x - e, y, z), field(x, y + e, z) - field(x, y - e, z), field(x, y, z + e) - field(x, y, z - e)).normalize().toArray(normal, i);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(Float32Array.from(position), 3));
  geometry.setAttribute('normal', new BufferAttribute(normal, 3));
  geometry.setIndex(new BufferAttribute(position.length / 3 > 65535 ? Uint32Array.from(index) : Uint16Array.from(index), 1));
  return orient(geometry);
};

const NAVY = new Color(0x0f1a4a);
const BLUE = new Color(0x17255f);
const DARK = new Color(0x1b1d22);
const RED = new Color(0xb81226);
const GOLD = new Color(0xe0a80a);

/** Colours a piece vertex by vertex. */
const painted = (geometry: BufferGeometry, colourAt: (x: number, y: number, z: number) => Color, rough: number) => {
  const position = geometry.getAttribute('position');
  const colours = new Float32Array(position.count * 3);
  for (let i = 0; i < position.count; i++) colourAt(position.getX(i), position.getY(i), position.getZ(i)).toArray(colours, i * 3);
  geometry.setAttribute('color', new BufferAttribute(colours, 3));
  setConst(geometry, 'aSurface', [rough, 0]);
  return keep(toIndexed(geometry), ATTRIBUTES);
};

const tint = new Color();
/** The palm and the insides of the fingers are the tacky dark suede that holds the grip; the back is blue with a stripe. */
const gloveColour = (x: number, y: number, z: number) => {
  const away = Math.min(1, Math.max(0, (Math.hypot(x - GRIP.x, z - GRIP.z) - 0.02) / 0.006));
  tint.lerpColors(DARK, BLUE, z > 0.03 ? 1 : away);
  return tint.lerp(RED, 1 - Math.min(1, Math.max(0, (distance(STRIPE, x, y, z) - 0.0065) / 0.0025)));
};

const SLEEVE = { mouth: 0.016, cuff: 0.0325, elbow: 0.047, flat: 0.94 }; // mouth: how far it reaches over the wrist
// the sleeve's mouth in the team's colours, as shares of its length: rows stand on both sides of every edge, so the
// bands meet on a clean line
const BANDS: readonly (readonly [to: number, colour: Color])[] = [[0.05, RED], [0.075, GOLD], [1, NAVY]];
/** A sleeve one metre long from the wrist, stretched to the elbow: cloth gathered into folds behind the cuff. */
const sleeve = (detail: number) =>
  painted(
    surface(
      (t) => (v, out) => {
        const a = v * Math.PI * 2;
        const folds = 1 + 0.055 * Math.sin(t * 46 + 1.6 * Math.sin(a * 2 + 0.7)) * Math.exp(-t * 3.2) + 0.03 * Math.sin(t * 19 + a * 2);
        const r = lerp(SLEEVE.cuff, SLEEVE.elbow, Math.sqrt(t)) * folds;
        return out.set(Math.cos(a) * r, Math.sin(a) * r * SLEEVE.flat, t);
      },
      [0, ...BANDS.slice(0, -1).flatMap(([to]) => [to - 1e-4, to + 1e-4]), ...steps(Math.round(16 + 20 * detail), 0.1, 1)],
      Math.round(14 + 14 * detail),
      { flip: true },
    ),
    (_x, _y, z) => (BANDS.find(([to]) => z < to) ?? BANDS[BANDS.length - 1])[1],
    0.92,
  );

export interface IHands {
  readonly gloves: Group; // goes in the wheel, turns with it
  readonly arms: Group; // goes in the body
  /** The wrists give as the wheel turns and the sleeves follow them: wheel is the steering wheel's matrix in the body. */
  follow(wheel: Matrix4, angle: number): void;
  dispose(): void;
}

export const createHands = (material: MeshStandardMaterial, detail: number): IHands => {
  const gloveGeometry = painted(skin(glove, [0.1, -0.12, -0.066], [0.222, 0.068, 0.112], detail > 0.75 ? 0.0034 : 0.005), gloveColour, 0.78);
  const sleeveGeometry = sleeve(detail);
  const gloves = new Group();
  const arms = new Group();
  gloves.name = 'driver hands';
  arms.name = 'driver arms';
  const sides = ([1, -1] as const).map((side) => {
    const hand = new Mesh(gloveGeometry, material);
    const arm = new Mesh(sleeveGeometry, material);
    // the hand turns about the grip it holds
    const joint = new Group();
    joint.position.set(GRIP.x * side, 0, GRIP.z);
    hand.position.copy(joint.position).negate();
    hand.scale.x = side;
    joint.add(hand);
    gloves.add(joint);
    arms.add(arm);
    return { side, arm, joint, elbow: new Vector3(ELBOW[0] * side, ELBOW[1], ELBOW[2]), rest: new Vector3(Infinity, 0, 0) };
  });
  const along = new Vector3(0, 0, 1);
  const wrist = new Vector3();
  const reach = new Vector3();
  const turn = new Quaternion();
  return {
    gloves,
    arms,
    follow(wheel, angle) {
      for (const { side, arm, joint, elbow, rest } of sides) {
        joint.rotation.z = Math.max(-GIVE.most, Math.min(GIVE.most, -angle * GIVE.wrist));
        joint.updateMatrix();
        wrist.set((WRIST[0] - GRIP.x) * side, WRIST[1], WRIST[2] - GRIP.z).applyMatrix4(joint.matrix).applyMatrix4(wheel);
        if (rest.x === Infinity) rest.copy(wrist);
        reach.subVectors(wrist, rest);
        reach.set(reach.x * GIVE.elbow[0], reach.y * GIVE.elbow[1], reach.z * GIVE.elbow[2]).add(elbow).sub(wrist);
        const length = reach.length();
        reach.divideScalar(length);
        // the mouth turns with the forearm about the ball at the end of the glove, so no gap opens as the wrist bends
        arm.position.copy(wrist).addScaledVector(reach, -SLEEVE.mouth);
        arm.quaternion.copy(turn.setFromUnitVectors(along, reach));
        arm.scale.set(side, 1, length + SLEEVE.mouth);
      }
    },
    dispose() {
      gloveGeometry.dispose();
      sleeveGeometry.dispose();
    },
  };
};
