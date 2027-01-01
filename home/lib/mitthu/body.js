// Everything below the chin: a small round body, collar, wings, tail and feet. Its space has the
// ground at y = 0 and the bird looking along +z.
import { add, cross, linear, mix, normalize, scale, seeded, smoothstep, tangent } from './math.js';
import { limb, outlineForm, sculpt, smoothUnion } from './clay.js';
import { furryMesh, skinNormal } from './fur.js';
import { plumage } from './plumes.js';
import { BODY_COAT, BODY_COLOURS, coatUniforms } from './coat.js';
import { facing, featherBunch } from './feathers.js';
import { smoothMaterial } from './smooth.js';

import * as T from 'three';
const BODY = 1, WING = 2;            // shadow stand-ins; the other wing is WING + 1
const vec = hex => ({ value: new T.Vector3(...linear(hex)) });

async function makeTorso(renderer, look, quality) {
  const { outline, coat, fur, plumes } = look.body, { uniforms, recolour } = coatUniforms(BODY_COLOURS, look.colours);
  const form = {
    surface: outlineForm(outline),
    length: d => coat * (0.45 + 0.40 * smoothstep(-0.45, -0.85, d[1])),
    // Down the sides, then in under him, so that he ends in a round fluffy bottom and not in a hem.
    comb(d) { const out = mix(0.25, -0.95, smoothstep(-0.12, -0.78, d[1])); return [d[0] * out, -1.12, d[2] * out]; },
    tufted: () => 0.10,
    // Little feathers on the chest that get finer and finer downwards, until the belly is plain soft down.
    plumed: d => d[1] > 0.74 ? 0 : (0.44 + 0.56 * smoothstep(-0.70, 0.40, d[1])) * (0.90 + 0.16 * smoothstep(-0.1, 0.5, d[2])) * (1 - 0.40 * smoothstep(0.50, 0.80, Math.abs(d[0])) * smoothstep(0.35, -0.05, d[1])),
  };
  const coatMesh = await furryMesh(renderer, form, { pattern: BODY_COAT, uniforms, blocker: BODY, layers: Math.round(quality.layers * 0.7), detail: 20, wisps: Math.round(quality.wisps * 0.5), wispWidth: 0.0065, rootShade: 0.72, ...fur });
  const feathers = await plumage(form, { pattern: BODY_COAT, uniforms, blocker: BODY, ...plumes });
  const object = new T.Group();
  object.add(coatMesh, feathers);
  return { object, coat: coatMesh, feathers, recolour };
}

/** One plain colour that deepens from `uHigh` to `uLow` down the form. */
const TWO_TONE = 'uniform vec3 uHigh, uLow; vec3 coatColour(vec3 d) { return mix(uLow, uHigh, smoothstep(-0.7, 0.6, d.y)); }';

/** The rose ring: a ruff of overlapping feathers that head and body both sink into. */
async function makeCollar(renderer, look, quality) {
  const { at, half, coat, fur, plumes } = look.collar, c = look.colours, uniforms = { uHigh: vec(c.ring), uLow: vec(c.ringLow) };
  const surface = d => scale(d, (Math.abs(d[0] / half[0]) ** 2.6 + Math.abs(d[1] / half[1]) ** 2.6 + Math.abs(d[2] / half[2]) ** 2.6) ** (-1 / 2.6));
  const under = { surface, length: d => coat * (0.45 + 0.55 * smoothstep(0.95, 0.4, Math.abs(d[1]))), comb: d => [d[0] * 0.55, -0.95, d[2] * 0.55], tufted: () => 0.35, plumed: d => Math.abs(d[1]) < 0.30 ? 1 : 0, lift: d => 1 + 1.2 * d[1] };
  const object = new T.Group(), feathers = await plumage(under, { pattern: TWO_TONE, uniforms, blocker: BODY, ...plumes });
  object.position.set(...at);
  object.add(await furryMesh(renderer, under, { pattern: TWO_TONE, uniforms, blocker: BODY, layers: Math.round(quality.layers * 0.5), detail: 16, rootShade: 0.42, ...fur }), feathers);
  return { object, feathers, recolour(palette) { uniforms.uHigh.value.set(...linear(palette.ring)); uniforms.uLow.value.set(...linear(palette.ringLow)); } };
}

/** Folded, a wing goes from green at the shoulder to blue at its tip. Open, only its arm shows, and that is green. */
const WING_TONES = /* glsl */`
uniform vec3 uShoulder, uWing, uWingLow, uFlight;
uniform float uOpen;
vec3 coatColour(vec3 d) {
  float y = d.y + 0.22 * d.z;
  vec3 folded = mix(uWing, uShoulder, smoothstep(0.15, 0.75, y));
  folded = mix(mix(uFlight, uWingLow, smoothstep(-0.50, -0.14, y)), folded, smoothstep(-0.12, 0.26, y));
  return mix(folded, mix(uWing, uShoulder, smoothstep(-0.7, 0.6, d.y)), uOpen);
}`;

/**
 * His left wing; the right one is its mirror image. In the wing's own space it hangs folded: down is
 * towards the wing tip, back (-z) is the trailing edge and +x faces away from the body.
 */
async function makeWing(renderer, look, quality, blocker) {
  const c = look.colours, w = look.wing, { arm: bone, pad } = w, random = seeded(41);
  const wingPoint = (down, back, out) => [out, -down, -back], middle = wingPoint(pad.down, pad.back, 0);

  // A rounded pad covered in small feathers. Folded, it is the body of the wing; open, it draws in to a slim arm.
  const uniforms = { uShoulder: vec(c.shoulder), uWing: vec(c.wing), uWingLow: vec(c.wingLow), uFlight: vec(c.flightRoot), uOpen: { value: 0 } }, [out, long, wide] = pad.folded;
  const uncovered = d => smoothstep(0.10, 0.26, d[1]);         // lower down, the long blue feathers lie on top
  const form = {
    // Fuller than an egg, leaning back and out towards the tip.
    surface(d) { const k = (Math.abs(d[0]) ** 2.4 + Math.abs(d[1]) ** 2.4 + Math.abs(d[2]) ** 2.4) ** (-1 / 2.4); const slim = 1 - 0.26 * smoothstep(0.1, -1, d[1] * k); return [d[0] * k * out * slim - pad.flare * d[1] * k, d[1] * k * long, d[2] * k * wide * slim + pad.slant * d[1] * k]; },
    comb: () => [0.15, -1, -0.60], length: () => 0.022, tufted: () => 0.35,
    plumed: d => mix(0.60, 0.82 + 0.42 * smoothstep(0.65, -0.15, d[1]), uncovered(d)),
    lift: d => mix(0.25, 1, uncovered(d)),
  };
  const lining = await plumage(form, { pattern: WING_TONES, uniforms, blocker, ...w.plumes });
  const arm = new T.Group(), hanging = new T.Vector3(...middle), reaching = new T.Vector3(...wingPoint(bone.wrist / 2, bone.back / 2, 0));
  arm.add(await furryMesh(renderer, form, { pattern: WING_TONES, uniforms, blocker, layers: Math.round(quality.layers * 0.4), detail: 14, strands: 56, rootShade: 0.45, seed: 9 }), lining);

  /** Folded, the long feathers hang in rows over the lower part of the pad. `across` is -1 at its front edge and 1 at its back. */
  const onPad = (across, height, lift) => {
    const a = across * 1.30, r = Math.sqrt(1 - height * height), d = [Math.cos(a) * r, height, -Math.sin(a) * r], n = skinNormal(form.surface, d);
    const hang = normalize(tangent([0.05, -1, -0.46 + 0.18 * across], n));
    return { place: add(add(middle, form.surface(d)), scale(n, lift)), turn: facing(add(hang, scale(n, 0.10)), n) };
  };
  /** Open, they fan out along the arm: the first runs on from the wrist, the last trails from near the shoulder. */
  const onArm = (t, side, layer) => {
    const a = mix(...bone.fan, t) * Math.PI / 180, way = wingPoint(Math.cos(a), Math.sin(a), 0);
    return { place: wingPoint(mix(bone.wrist, bone.elbow, t), mix(0.02, bone.back, t) - 0.02 * layer, side * (0.012 + 0.026 * layer)), turn: facing(add(way, [side * 0.07 * layer, 0, 0]), [1, 0, 0]) };
  };
  const feathers = featherBunch(w.rows.flatMap(({ count, fold, reach, width, base, tip, hairy = 0, light = 1 }, row) =>
    // Rows without a `fold` show only on the open wing, on both its faces. Folded, they wait inside the pad.
    (fold ? [0] : [1, -1]).flatMap(side => Array.from({ length: count }, (_, i) => {
      const t = i / (count - 1), across = t * 2 - 1, tone = 0.90 + 0.20 * random(), long = fold ? fold.length * (1 - 0.22 * across * across) * (0.95 + 0.10 * random()) : 0.05;
      const open = onArm(t, side, Math.max(0, row - 2)), rest = fold ? onPad(across + fold.shift, fold.height, 0.012 + 0.010 * (i % 2)) : { place: middle, turn: open.turn };
      return {
        root: rest.place, turn: rest.turn, rootOpen: open.place, turnOpen: open.turn, length: long, stretch: mix(...reach, t) * (fold ? 1 : 0.86 + 0.28 * random()) / long,
        width: width * (0.94 + 0.12 * random()), bend: -0.45, sweep: 0.10 * (0.5 - t), base: scale(linear(c[base]), tone), tip: scale(linear(c[tip]), tone * light), tone, fray: 0.03, blunt: 0.92, hairy,
      };
    }))), { blocker, along: 14, gloss: 0.07 });

  const object = new T.Group();
  object.add(arm, feathers);
  return {
    object, feathers,
    /** 0 folded, 1 spread like an open hand. */
    spread(amount) {
      feathers.material.uniforms.uOpen.value = uniforms.uOpen.value = amount;
      arm.position.lerpVectors(hanging, reaching, amount);
      arm.scale.set(...pad.folded.map((size, i) => mix(1, pad.open[i] / size, amount)));
      lining.material.uniforms.uWiden.value = mix(1, 1.9, amount);     // the slim arm keeps its feathers full size
    },
    recolour(palette) {
      for (const [name, part] of [['uShoulder', 'shoulder'], ['uWing', 'wing'], ['uWingLow', 'wingLow'], ['uFlight', 'flightRoot']]) uniforms[name].value.set(...linear(palette[part]));
      feathers.recolour(w.rows.flatMap(({ count, fold, base, tip, light = 1 }) => Array(count * (fold ? 1 : 2)).fill([linear(palette[base]), scale(linear(palette[tip]), light)])));
    },
  };
}

/** A little rosette of round paddles, open towards the back. Each is turned a little to the side, so he has a tail from any angle. */
function makeTail(look) {
  const { at, petals } = look.tail, random = seeded(5), c = look.colours;
  const feathers = featherBunch(petals.map(({ angle, open, length: long, width, green }) => {
    const a = angle * Math.PI / 180, tone = 0.92 + 0.16 * random(), out = [Math.sin(a) * open, Math.cos(a) * open, -1], base = linear(c.tailRoot);
    return {
      root: [Math.sin(a) * 0.05, Math.cos(a) * 0.05, 0.04 * Math.cos(a)], turn: facing(out, [Math.sin(a) + (Math.sin(a) < -0.01 ? -0.45 : 0.45), Math.cos(a), open]),
      length: long, width, bend: 0.30, sweep: 0, base: scale(base, tone), tip: scale(green ? base : linear(c.tailTip), tone), tone, fray: 0.03, blunt: 0.95,
    };
  }), { blocker: BODY, along: 14, gloss: 0.08 });
  const object = new T.Group();
  object.position.set(...at);
  object.add(feathers);
  return { object, feathers, recolour: palette => feathers.recolour(petals.map(({ green }) => [linear(palette.tailRoot), linear(green ? palette.tailRoot : palette.tailTip)])) };
}

const FOOT_PATTERN = /* glsl */`
uniform vec3 uSkin, uSkinDark, uClaw;
vec3 surfaceColour(vec3 p) {
  float reach = length(p.xz), wrinkle = pow(0.5 + 0.5 * sin(reach * 105.0 + p.y * 60.0), 4.0);
  vec3 c = mix(uSkin, uSkinDark, smoothstep(0.09, 0.0, p.y) * 0.5 + 0.42 * wrinkle * smoothstep(0.31, 0.24, reach));
  return mix(c, uClaw, smoothstep(0.338, 0.346, reach) * step(p.y, 0.2));
}`;

/** Chunky little feet: three toes in front, one behind, each with a small blunt claw. */
async function footShape() {
  const toe = (degrees, long) => {
    const a = degrees * Math.PI / 180, at = (r, y, size) => [Math.sin(a) * r, y, Math.cos(a) * r, size];
    const flesh = limb([at(0.0, 0.105, 0.056), at(0.10 * long, 0.080, 0.048), at(0.19 * long, 0.066, 0.052), at(0.285 * long, 0.056, 0.050)], 0.03);
    const claw = limb([at(0.325 * long, 0.060, 0.024), at(0.350 * long, 0.048, 0.021), at(0.370 * long, 0.028, 0.012)], 0.01);
    return (x, y, z) => smoothUnion(flesh(x, y, z), claw(x, y, z), 0.012);
  };
  const parts = [toe(-34, 1), toe(0, 1.04), toe(34, 1), toe(180, 0.78), limb([[0, 0.10, 0, 0.066], [0, 0.22, -0.02, 0.052], [0, 0.42, -0.03, 0.060]], 0.03)];
  return sculpt((x, y, z) => parts.reduce((d, part) => smoothUnion(d, part(x, y, z), 0.035), 1e3), [-0.32, -0.02, -0.38], [0.32, 0.46, 0.47], 0.0135);
}
function makeFoot(look, geometry) {
  const c = look.colours, uniforms = { uSkin: vec(c.feet), uSkinDark: vec(c.feetDark), uClaw: vec(c.claw) };
  return { object: new T.Mesh(geometry, smoothMaterial({ pattern: FOOT_PATTERN, blocker: -1, rough: 0.62, polish: 0.12, soft: 0.6, uniforms })), uniforms };
}

export async function makeBody(renderer, look, quality) {
  const torso = await makeTorso(renderer, look, quality), collar = await makeCollar(renderer, look, quality), tail = makeTail(look);
  const wings = [];
  for (const side of [1, -1]) {
    const wing = await makeWing(renderer, look, quality, WING + wings.length), mirror = new T.Group();
    mirror.scale.x = side;
    wing.object.position.set(...look.wing.at);
    mirror.add(wing.object);
    wings.push({ ...wing, mirror });
  }
  const toes = await footShape(), feet = [1, -1].map(() => { const foot = makeFoot(look, toes); foot.object.scale.setScalar(look.stance.footSize); return foot; });
  return {
    torso, collar, tail, wings, feet,
    recolour(palette) {
      for (const part of [torso, collar, tail, ...wings]) part.recolour(palette);
      for (const { uniforms } of feet) { uniforms.uSkin.value.set(...linear(palette.feet)); uniforms.uSkinDark.value.set(...linear(palette.feetDark)); }
    },
  };
}

/**
 * How a wing sits. Folded, it hangs at his side. Raised, the arm points out and up with the trailing
 * feathers below it, the way a bird lifts a wing.
 */
export function wingTurn(raise, height, forward = 0) {
  const basis = (down, back) => {
    const a = normalize(down), n = normalize(cross(a, back)), b = cross(n, a);
    // The wing's own axes are x = outward face, -y = along the arm, -z = trailing edge.
    return new T.Quaternion().setFromRotationMatrix(new T.Matrix4().makeBasis(new T.Vector3(...n), new T.Vector3(...scale(a, -1)), new T.Vector3(...scale(b, -1))));
  };
  const folded = basis([0, -1, 0], [0, 0, -1]);
  const raised = basis([Math.cos(height), Math.sin(height), forward], [Math.sin(height), -Math.cos(height), -0.12]);
  return folded.slerp(raised, raise);
}
