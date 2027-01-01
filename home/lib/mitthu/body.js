// Everything below the chin: a small round body, collar, wings, tail and feet. Its space has the
// ground at y = 0 and the bird looking along +z.
// Its shapes are grown by tools/bake-mitthu.mjs (tools/mitthu/body.js) and come in as `bird`, read by shapes.js.
import { cross, linear, mix, normalize, scale } from './math.js';
import { furryMesh } from './fur.js';
import { plumage } from './plumes.js';
import { BODY_COAT, BODY_COLOURS, coatUniforms } from './coat.js';
import { featherBunch } from './feathers.js';
import { sculpted, smoothMaterial } from './smooth.js';
import { breath } from '../breath.js';

import * as T from 'three';
const BODY = 1, WING = 2;            // shadow stand-ins; the other wing is WING + 1
const vec = hex => ({ value: new T.Vector3(...linear(hex)) });

function makeTorso(renderer, look, quality, bird) {
  const { fur, plumes } = look.body, { uniforms, recolour } = coatUniforms(BODY_COLOURS, look.colours), shape = { skin: bird.torsoCoat, wisps: bird.torsoWisps };
  const coatMesh = furryMesh(renderer, shape, { pattern: BODY_COAT, uniforms, blocker: BODY, fine: quality.fine?.body, layers: Math.round(quality.layers * 0.7), rootShade: 0.72, ...fur });
  const feathers = plumage(bird.torsoFeathers, { pattern: BODY_COAT, uniforms, blocker: BODY, ...plumes });
  const object = new T.Group();
  object.add(coatMesh, feathers);
  return { object, coat: coatMesh, feathers, recolour };
}

/** One plain colour that deepens from `uHigh` to `uLow` down the form. */
const TWO_TONE = 'uniform vec3 uHigh, uLow; vec3 coatColour(vec3 d) { return mix(uLow, uHigh, smoothstep(-0.7, 0.6, d.y)); }';

/** The rose ring: a ruff of overlapping feathers that head and body both sink into. */
function makeCollar(renderer, look, quality, bird) {
  const { at, fur, plumes } = look.collar, c = look.colours, uniforms = { uHigh: vec(c.ring), uLow: vec(c.ringLow) };
  const object = new T.Group(), feathers = plumage(bird.collarFeathers, { pattern: TWO_TONE, uniforms, blocker: BODY, ...plumes });
  object.position.set(...at);
  object.add(furryMesh(renderer, { skin: bird.collarCoat }, { pattern: TWO_TONE, uniforms, blocker: BODY, fine: quality.fine?.body, layers: Math.round(quality.layers * 0.5), rootShade: 0.42, ...fur }), feathers);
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
 * His left wing; the right one is its mirror image, drawn from the same lists. In the wing's own space it hangs folded: down is
 * towards the wing tip, back (-z) is the trailing edge and +x faces away from the body.
 */
function makeWing(renderer, look, quality, blocker, bird) {
  const c = look.colours, w = look.wing, { arm: bone, pad } = w;
  const wingPoint = (down, back, out) => [out, -down, -back], middle = wingPoint(pad.down, pad.back, 0);

  // A rounded pad covered in small feathers. Folded, it is the body of the wing; open, it draws in to a slim arm.
  const uniforms = { uShoulder: vec(c.shoulder), uWing: vec(c.wing), uWingLow: vec(c.wingLow), uFlight: vec(c.flightRoot), uOpen: { value: 0 } };
  const lining = plumage(bird.wingLining, { pattern: WING_TONES, uniforms, blocker, ...w.plumes });
  const arm = new T.Group(), hanging = new T.Vector3(...middle), reaching = new T.Vector3(...wingPoint(bone.wrist / 2, bone.back / 2, 0));
  arm.add(furryMesh(renderer, { skin: bird.wingCoat }, { pattern: WING_TONES, uniforms, blocker, fine: quality.fine?.body, layers: Math.round(quality.layers * 0.4), strands: 56, rootShade: 0.45, seed: 9 }), lining);
  // Folded, the long feathers hang in rows over the lower part of the pad. Open, they fan out along the arm.
  const feathers = featherBunch(bird.wingFeathers, { blocker, along: 14, gloss: 0.07 });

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
function makeTail(look, list) {
  const { at, petals } = look.tail, feathers = featherBunch(list, { blocker: BODY, along: 14, gloss: 0.08 });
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
function makeFoot(look, geometry) {
  const c = look.colours, uniforms = { uSkin: vec(c.feet), uSkinDark: vec(c.feetDark), uClaw: vec(c.claw) };
  return { object: new T.Mesh(geometry, smoothMaterial({ pattern: FOOT_PATTERN, blocker: -1, rough: 0.62, polish: 0.12, soft: 0.6, uniforms })), uniforms };
}

export async function makeBody(renderer, look, quality, bird) {
  const torso = makeTorso(renderer, look, quality, bird);
  await breath(); // each coat paints its own strand maps, and a picture may come between two of them
  const collar = makeCollar(renderer, look, quality, bird), tail = makeTail(look, bird.tail), wings = [];
  for (const side of [1, -1]) {
    await breath();
    const wing = makeWing(renderer, look, quality, WING + wings.length, bird), mirror = new T.Group();
    mirror.scale.x = side;
    wing.object.position.set(...look.wing.at);
    mirror.add(wing.object);
    wings.push({ ...wing, mirror });
  }
  const toes = sculpted(bird.foot), feet = [1, -1].map(() => { const foot = makeFoot(look, toes); foot.object.scale.setScalar(look.stance.footSize); return foot; });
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
