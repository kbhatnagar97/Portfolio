// The head: a big soft round form, two eyes, a small smiling beak and brows. Its own space has the
// centre of the head at the origin, +y up and +z where he looks. The head is about 2 units wide.
// Its shapes are grown by tools/bake-mitthu.mjs (tools/mitthu/head.js) and come in as `bird`, read by shapes.js.
import { linear, normalize } from './math.js';
import { furryMesh } from './fur.js';
import { plumage, tufts } from './plumes.js';
import { HEAD_COAT, HEAD_COLOURS, coatUniforms } from './coat.js';
import { sculpted, smoothMaterial } from './smooth.js';
import { HOLLOW, JAW_HOLLOW, eyePlaces } from './looks.js';
import { makeEye } from './eyes.js';

import * as T from 'three';
const HEAD = 0;                     // index of the head's shadow stand-in
const vec = hex => ({ value: new T.Vector3(...linear(hex)) });

/** A point along his left brow: 0 by the beak, 1 at the far end. */
function alongBrow([a, b, c], t) { return [0, 1].map(i => (1 - t) ** 2 * a[i] + 2 * t * (1 - t) * b[i] + t * t * c[i]); }

const BEAK_PATTERN = /* glsl */`
uniform vec3 uTop, uMiddle, uTip, uNostril, uMouth;
float under(vec3 p) { return length((p - vec3(${HOLLOW.at.map(v => v.toFixed(3))})) / vec3(${HOLLOW.size.map(v => v.toFixed(3))})); }
vec3 surfaceColour(vec3 p) {
  float down = p.y + 0.10 * smoothstep(0.10, 0.34, p.z);
  vec3 c = mix(uMiddle, uTop, smoothstep(0.10, 0.30, down));
  c = mix(uTip, c, smoothstep(-0.16, 0.06, p.y));
  vec2 q = vec2(abs(p.x) - 0.097, p.y - 0.212) / vec2(0.020, 0.024);
  c = mix(c, uNostril, (1.0 - smoothstep(0.55, 1.15, length(q))) * step(0.0, p.z));
  return mix(uMouth, c, smoothstep(1.00, 1.07, under(p)));
}
float partShade(vec3 p) { return mix(0.35, 1.0, smoothstep(0.98, 1.10, under(p))); }`;

const LOWER_PATTERN = /* glsl */`
uniform vec3 uMiddle, uTip, uMouth;
float hollow(vec3 p) { return length((p - vec3(${JAW_HOLLOW.at.map(v => v.toFixed(3))})) / vec3(${JAW_HOLLOW.size.map(v => (v * 1.04).toFixed(3))})); }
vec3 surfaceColour(vec3 p) {
  vec3 c = mix(uMiddle, uTip, smoothstep(-0.30, -0.10, p.y));
  return mix(uMouth, c, smoothstep(0.99, 1.05, hollow(p)));
}
float partShade(vec3 p) { return mix(0.45, 1.0, smoothstep(0.95, 1.08, hollow(p))); }`;

const PLAIN_PATTERN = 'uniform vec3 uPlain; uniform float uDark; vec3 surfaceColour(vec3 p) { return uPlain; } float partShade(vec3 p) { return uDark; }';

/** Upper beak with its little hook, lower beak on a hinge, and the mouth between them. */
function makeBeak(look, bird) {
  const { at, size, wide: broad } = look.beak, c = look.colours;
  const horns = { uTop: vec(c.beakTop), uMiddle: vec(c.beak), uTip: vec(c.beakTip), uNostril: vec(c.nostril), uMouth: vec(c.mouth) };
  const horn = pattern => smoothMaterial({
    pattern, blocker: HEAD, rough: 0.42, polish: 0.20, soft: 0.6, side: T.DoubleSide,
    uniforms: horns,
  });
  const plain = (hex, dark, polish) => smoothMaterial({ pattern: PLAIN_PATTERN, blocker: HEAD, rough: 0.4, polish, soft: 0.6, uniforms: { uPlain: vec(hex), uDark: { value: dark } } });

  const object = new T.Group();
  object.position.set(...at);
  object.scale.set(size * broad, size, size * 1.05);
  const throat = new T.Mesh(new T.SphereGeometry(1, 32, 24), plain(c.mouth, 0.35, 0.2));
  object.add(new T.Mesh(sculpted(bird.beakUpper), horn(BEAK_PATTERN)), throat);
  const jaw = new T.Group();
  jaw.position.set(0, 0.0, -0.02);
  const tongueMesh = new T.Mesh(sculpted(bird.tongue), plain(c.tongue, 0.85, 0.15));
  jaw.add(new T.Mesh(sculpted(bird.beakLower), horn(LOWER_PATTERN)), tongueMesh);
  for (const part of jaw.children) part.position.z = 0.02;
  object.add(jaw);

  return {
    object,
    recolour(palette) { horns.uTop.value.set(...linear(palette.beakTop)); horns.uMiddle.value.set(...linear(palette.beak)); horns.uTip.value.set(...linear(palette.beakTip)); },
    /** 0 shut, 1 a wide open smile. */
    open(amount) {
      jaw.rotation.x = -0.60 * (1 - amount);
      throat.scale.set(0.215, 0.05 + 0.13 * amount, 0.07);
      throat.position.set(0, -0.005 - 0.095 * amount, 0.0);
      tongueMesh.scale.setScalar(0.72 + 0.28 * amount);
    },
  };
}

const ONE_COLOUR = 'uniform vec3 uHair; vec3 coatColour(vec3 d) { return uHair; }';

/** The tuft on his crown: broad curling locks that spring from one spot, each a handful of pointed wisps. */
function makeCrest(look, list) {
  const uniforms = { uHair: vec(look.colours.crest) };
  const mesh = tufts(list, { pattern: ONE_COLOUR, uniforms, blocker: HEAD, hairs: 20, deep: 0.40, root: 0.55, tip: 1.16, strand: 0.14, neck: 0.72, ragged: 2.4, halo: 0.22, across: 5, along: 16 });
  mesh.recolour = palette => uniforms.uHair.value.set(...linear(palette.crest));
  return mesh;
}

/** One brow: short dark hairs laid along a curve. It slides over the skin, turning about the head's centre. */
function makeBrow(look, list, side) {
  const { curve } = look.brow, uniforms = { uHair: vec(look.colours.brow) };
  const mesh = tufts(list, { pattern: ONE_COLOUR, uniforms, blocker: HEAD, hairs: 5, deep: 0.85, root: 0.95, tip: 1.05, strand: 0.16, neck: 0.60 });
  mesh.userData.fine = true;
  const object = new T.Group(), middle = new T.Vector3(...normalize([alongBrow(curve, 0.5)[0] * side, alongBrow(curve, 0.5)[1], 0.55]));
  object.add(mesh);
  return {
    object, recolour: palette => uniforms.uHair.value.set(...linear(palette.brow)),
    move(lift, tilt) { object.quaternion.setFromAxisAngle(middle, tilt * 0.24 * side).premultiply(new T.Quaternion().setFromAxisAngle(new T.Vector3(1, 0, 0), -0.09 * lift)); },
  };
}

export function makeHead(renderer, look, quality, bird) {
  const c = look.colours, places = eyePlaces(look), { uniforms, recolour } = coatUniforms(HEAD_COLOURS, c);
  uniforms.uEye = { value: new T.Vector3(...normalize(places[0].opening)) };
  const coat = furryMesh(renderer, { skin: bird.headCoat, wisps: bird.headWisps }, { pattern: HEAD_COAT, uniforms, blocker: HEAD, fine: quality.fine?.head, layers: quality.layers, ...look.head.fur });
  const growing = (list, options) => plumage(list, { pattern: HEAD_COAT, uniforms, blocker: HEAD, ...options });
  const hair = growing(bird.headHair, look.head.hair), feathers = growing(bird.headFeathers, look.head.plumes), beak = makeBeak(look, bird);
  const eyes = [makeEye(look, 1, bird.lashesLeft), makeEye(look, -1, bird.lashesRight)], crest = makeCrest(look, bird.crest);
  const brows = [makeBrow(look, bird.browLeft, 1), makeBrow(look, bird.browRight, -1)];
  const object = new T.Group();
  object.add(coat, feathers, hair, crest, beak.object, ...eyes.map(e => e.object), ...brows.map(b => b.object));
  return {
    object, coat, feathers, hair, crest, eyes, beak, crown: bird.crown, eyeAxes: places.map(place => place.axis),
    recolour(palette) { recolour(palette); for (const part of [crest, beak, ...eyes, ...brows]) part.recolour(palette); },
    /** lift raises the brows; tilt above 0 looks kind or worried, below 0 looks determined. */
    brows(lift, tilt) { for (const brow of brows) brow.move(lift, tilt); },
  };
}
