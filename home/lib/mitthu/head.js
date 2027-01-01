// The head: a big soft round form, two eyes, a small smiling beak and brows. Its own space has the
// centre of the head at the origin, +y up and +z where he looks. The head is about 2 units wide.
import { add, clamp, cross, distance, dot, linear, mix, normalize, scale, seeded, smoothstep, speckle, sub, tangent } from './math.js';
import { ellipsoid, limb, outlineForm, sculpt, smoothCut, smoothUnion } from './clay.js';
import { furryMesh } from './fur.js';
import { plumage, tufts } from './plumes.js';
import { HEAD_COAT, HEAD_COLOURS, coatUniforms } from './coat.js';
import { smoothMaterial } from './smooth.js';
import { breath } from '../breath.js';
import { makeEye } from './eyes.js';

import * as T from 'three';
const HEAD = 0;                     // index of the head's shadow stand-in
const vec = hex => ({ value: new T.Vector3(...linear(hex)) });

/** The bare skin under the coat: the measured outline, hollowed where it meets the eyeballs. */
function skullSurface(outline, eyes, rim, beak) {
  const skull = outlineForm(outline);
  /** How far out along `d` an eyeball reaches; 0 where it is not in the way. */
  const reach = (d, { centre, radius }) => {
    const along = dot(d, centre), h = along * along - dot(centre, centre) + radius * radius;
    return h > 0 && along > 0 ? along + Math.sqrt(h) : 0;
  };
  return d => {
    let p = skull(d);
    for (const eye of eyes) {
      const ball = reach(d, eye), away = Math.hypot(...tangent(sub(p, eye.centre), eye.axis));
      if (ball && p[2] > 0) p = scale(d, mix(ball, Math.hypot(...p), smoothstep(rim * 1.15, rim * 1.40, away)));
    }
    // A hollow behind the beak, so the mouth has room to open.
    const mouth = Math.hypot(p[0] / 0.29, (p[1] - beak.at[1] + 0.10) / 0.22) / beak.size;
    return p[2] > 0 ? scale(p, 1 - 0.16 * smoothstep(1.12, 0.78, mouth)) : p;
  };
}

/** The skin point straight behind (x, y) on the front of the head, as a direction. */
function straightBehind([x, y], surface) {
  let d = normalize([x, y, 0.6]);
  for (let i = 0; i < 12; i++) d = normalize([x, y, surface(d)[2]]);
  return d;
}

/** A point along his left brow: 0 by the beak, 1 at the far end. */
function alongBrow([a, b, c], t) { return [0, 1].map(i => (1 - t) ** 2 * a[i] + 2 * t * (1 - t) * b[i] + t * t * c[i]); }

function headForm(look) {
  const { coat } = look.head;
  const eyes = [1, -1].map(side => {
    const centre = [look.eye.centre[0] * side, look.eye.centre[1], look.eye.centre[2]];
    const axis = normalize([look.eye.axis[0] * side, look.eye.axis[1], look.eye.axis[2]]);
    return { centre, axis, radius: look.eye.radius * 0.955, opening: add(centre, scale(axis, look.eye.radius * 0.7)) };
  });
  const rim = Math.max(...look.eye.opening), skin = skullSurface(look.head.outline, eyes, rim, look.beak), known = new WeakMap();
  // everything that grows here asks for the same point several times over
  const surface = d => known.get(d) ?? (known.set(d, skin(d)), known.get(d));
  /** Distance from the line an eye looks along, how far above it a point lies, and the direction away from it. */
  const fromEye = p => eyes.map(e => {
    const away = tangent(sub(p, e.centre), e.axis);
    return { distance: p[2] > -0.1 ? Math.hypot(...away) : 9, up: away[1] / (Math.hypot(...away) || 1), away: normalize(away) };
  }).sort((a, b) => a.distance - b.distance)[0];
  const beak = add(look.beak.at, [0, 0.10, 0]), crown = [0, 0.95, -0.05];
  const browLine = Array.from({ length: 9 }, (_, i) => alongBrow(look.brow.curve, i / 8));
  /** 1 under the brows, where the coat is cut short so that they lie clear of it. */
  const onBrow = p => p[2] < 0 ? 0 : smoothstep(0.085, 0.045, Math.min(...browLine.map(([x, y]) => Math.hypot(Math.abs(p[0]) - x, p[1] - y))));
  /** 1 on the velvety face, 0 where feathers grow: crown, sides and back. */
  const onFace = p => {
    const eye = fromEye(p);
    return Math.max(
      smoothstep(0.55, 0.46, eye.distance * (1 - 0.16 * Math.max(0, eye.up))),
      smoothstep(0.12, -0.12, p[1]) * smoothstep(-0.24, 0.06, p[2]),
      smoothstep(-0.66, -0.78, p[1]),
      smoothstep(0.42, 0.24, Math.abs(p[0])) * smoothstep(0.50, 0.36, p[1]) * smoothstep(0.2, 0.5, p[2]));
  };

  return {
    surface, eyes,
    tufted: d => 0.35 * (1 - onFace(surface(d))),
    /** How big a feather is here: tiny and flat beside the face, full size behind, so that no edge shows between down and feathers. */
    plumed(d) { const p = surface(d), k = (1 - onFace(p)) * (1 - onBrow(p)); return k < 0.08 ? 0 : 0.30 + 0.70 * k; },
    lift(d) { return 0.25 + 0.75 * (1 - onFace(surface(d))); },
    /** Fine hair grows over the forehead and crown, round feathers behind; they mingle where they meet. */
    haired: d => smoothstep(-0.30, 0.46, surface(d)[2]) > speckle(d),
    length(d) {
      const p = surface(d), face = onFace(p), eye = fromEye(p), up = Math.max(0, eye.up);
      const clear = rim * (1.06 + 0.16 * up), nearEye = smoothstep(rim * 1.10, rim * 1.9, eye.distance);
      const nearBeak = smoothstep(0.26, 0.70, distance(p, beak));
      const horn = Math.hypot(p[0] / 0.31, (p[1] - look.beak.at[1] - 0.02) / 0.36) / look.beak.size;
      if (p[2] > 0 && horn < 0.92) return 0;
      const jaw = 0.22 * smoothstep(-0.42, -0.66, p[1]);           // the soft fringe over the collar
      return coat * smoothstep(clear, clear + rim * 0.34, eye.distance) * (0.17 + 0.83 * nearEye * (0.30 + 0.70 * nearBeak)) * (0.26 + 0.46 * face + jaw) * (1 - 0.72 * onBrow(p));
    },
    comb(d, n) {
      const p = surface(d), eye = fromEye(p);
      // Feathers run back from the beak over the face and cheeks. Only right behind do they fall straight from the crown.
      const front = smoothstep(-0.80, 0.05, p[2]);
      const back = normalize(add(scale(normalize(tangent(sub(p, beak), n)), front), scale(normalize(tangent(sub(p, crown), n)), 1 - front)));
      const pull = smoothstep(0.37, 0.28, eye.distance) * 0.85;
      const flow = normalize(add(scale(back, 1 - pull), scale(eye.away, pull)));
      return add(scale(flow, 1.18 - 0.30 * smoothstep(0.35, 0.95, d[1])), [0, -0.20 - 0.45 * smoothstep(0.35, -0.10, p[2]), 0]);
    },
  };
}

/** The space under the upper beak, where the lower one tucks in. */
const HOLLOW = { at: [0, -0.150, 0.0], size: [0.222, 0.152, 0.292] };
/** The bowl of the lower beak. */
const JAW_HOLLOW = { at: [0, -0.050, 0.055], size: [0.196, 0.206, 0.180] };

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
async function makeBeak(look) {
  const { at, size, wide: broad } = look.beak, c = look.colours;
  const bothSides = shape => (x, y, z) => shape(Math.abs(x), y, z);
  const top = 0.335, tip = -0.185, back = -0.03;
  const halfWidth = y => {
    const flare = 0.036 * Math.exp(-(((y - 0.012) / 0.055) ** 2));
    return y > 0 ? 0.198 * Math.sqrt(Math.max(0, 1 - (Math.max(0, y - 0.06) / (top - 0.06)) ** 2)) + flare
      : 0.2342 * Math.max(0, (y - tip) / -tip) ** 1.12;
  };
  const front = y => y > 0.02 ? 0.352 * Math.sqrt(Math.max(0, 1 - ((y - 0.02) / (top - 0.02)) ** 2)) : 0.352 - 1.35 * (y - 0.02) ** 2;
  const upper = await sculpt((x, y, z) => {
    const level = clamp(y, tip + 0.004, top - 0.004), wide = Math.max(0.012, halfWidth(level)), deep = Math.max(0.03, front(level) - back);
    const slice = (Math.hypot(x / wide, (z - back) / deep) - 1) * Math.min(wide, deep);
    let d = Math.hypot(Math.max(slice, 0), y - level) + Math.min(slice, 0);
    d = smoothCut(d, ellipsoid(x, y, z, HOLLOW.at, HOLLOW.size), 0.016);
    return smoothCut(d, ellipsoid(Math.abs(x), y, z, [0.098, 0.212, 0.250], [0.016, 0.020, 0.05]), 0.014);
  }, [-0.29, -0.22, -0.18], [0.29, 0.37, 0.40], 0.0115);

  // A smile is one even curve from corner to corner, so it is sampled finely rather than bent at joints.
  const band = bothSides(limb(Array.from({ length: 21 }, (_, i) => {
    const a = i / 20 * Math.PI / 2;
    return [0.256 * Math.cos(a) ** 1.45, 0.036 - 0.304 * Math.sin(a) ** 1.20, 0.135 * Math.sin(a) ** 0.9 - 0.02 * Math.cos(a), 0.017 + 0.012 * Math.sin(a) ** 0.7];
  }), 0));
  const lower = await sculpt((x, y, z) => {
    const bowl = ellipsoid(x, y, z, [0, -0.080, 0.01], [0.214, 0.206, 0.160]);
    return smoothUnion(smoothCut(bowl, ellipsoid(x, y, z, JAW_HOLLOW.at, JAW_HOLLOW.size), 0.02), band(x, y, z), 0.022);
  }, [-0.31, -0.35, -0.18], [0.31, 0.08, 0.22], 0.0125);
  const tongue = await sculpt(bothSides((x, y, z) => ellipsoid(x, y, z, [0.044, -0.170, 0.055], [0.074, 0.064, 0.092])), [-0.15, -0.26, -0.07], [0.15, -0.08, 0.18], 0.011);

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
  object.add(new T.Mesh(upper, horn(BEAK_PATTERN)), throat);
  const jaw = new T.Group();
  jaw.position.set(0, 0.0, -0.02);
  const tongueMesh = new T.Mesh(tongue, plain(c.tongue, 0.85, 0.15));
  jaw.add(new T.Mesh(lower, horn(LOWER_PATTERN)), tongueMesh);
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
function makeCrest(look, surface) {
  const { locks, root } = look.crest, random = seeded(11), top = surface(normalize(root)), up = [0, 1, 0], list = [];
  for (const { lean: [side, front], length: long, curl, width, twist = 0, ends = 6 } of locks) {
    for (let i = 0; i < ends; i++) {
      const off = i / (ends - 1) * 2 - 1, middle = 1 - Math.abs(off), lean = normalize([side, 1, front]), face = [Math.sin(twist), 0.15, Math.cos(twist)];
      const across = normalize(cross(lean, face));               // its wisps lie side by side, whichever way the lock faces
      const start = add([side * 0.09, -0.09 - 0.04 * Math.hypot(side, front), front * 0.14], scale(across, off * width * 0.55));
      list.push({
        root: add(top, add(start, scale(normalize(face), 0.016 * (i % 3)))), dir: up, normal: up, along: add(lean, scale(across, off * 0.09)), face,
        length: long * (0.72 + 0.26 * middle + 0.12 * random()), width: width * (0.50 + 0.18 * middle), bend: -0.35 - 0.35 * Math.abs(front) - 0.25 * random(),
        sweep: curl * (0.90 + 0.25 * random()) + off * 0.14, tone: 0.86 + 0.24 * random(), seed: random(), blunt: 0.12 + 0.35 * middle * random(),
      });
    }
  }
  const uniforms = { uHair: vec(look.colours.crest) };
  const mesh = tufts(list, { pattern: ONE_COLOUR, uniforms, blocker: HEAD, hairs: 20, deep: 0.40, root: 0.55, tip: 1.16, strand: 0.14, neck: 0.72, ragged: 2.4, halo: 0.22, across: 5, along: 16 });
  mesh.recolour = palette => uniforms.uHair.value.set(...linear(palette.crest));
  return mesh;
}

/** One brow: short dark hairs laid along a curve. It slides over the skin, turning about the head's centre. */
function makeBrow(look, surface, side) {
  const { curve, thick, hairs } = look.brow, random = seeded(23), list = [];
  for (let i = 0; i < hairs; i++) {
    const t = 0.90 * i / hairs, half = thick * Math.min(1, (t + 0.015) / 0.22) ** 0.6 * (1 - 0.86 * t ** 1.6), off = ((i % 5) / 2 - 1) * half * 0.72;
    const [x, y] = alongBrow(curve, t), [x2, y2] = alongBrow(curve, t + 0.04), way = normalize([x2 - x, y2 - y, 0]);
    const at = p => surface(straightBehind(p, surface)), here = [x - way[1] * off, y + way[0] * off], p = at(here), ahead = at([here[0] + way[0] * 0.03, here[1] + way[1] * 0.03]);
    const flip = v => [v[0] * side, v[1], v[2]], n = normalize(p);
    list.push({
      root: flip(add(p, scale(n, 0.030 + 0.006 * (i % 2)))), dir: flip(n), normal: flip(n), along: flip(normalize(sub(ahead, p))), face: flip(n),
      length: 0.115 * (0.8 + 0.4 * random()) * (1 - 0.35 * t), width: Math.max(0.008, half * 0.36), bend: -0.55, sweep: 0.5 * (random() - 0.5), tone: 0.88 + 0.24 * random(), seed: random(), blunt: 0,
    });
  }
  const uniforms = { uHair: vec(look.colours.brow) }, mesh = tufts(list, { pattern: ONE_COLOUR, uniforms, blocker: HEAD, hairs: 5, deep: 0.85, root: 0.95, tip: 1.05, strand: 0.16, neck: 0.60 });
  mesh.userData.fine = true;
  const object = new T.Group(), middle = new T.Vector3(...normalize([alongBrow(curve, 0.5)[0] * side, alongBrow(curve, 0.5)[1], 0.55]));
  object.add(mesh);
  return {
    object, recolour: palette => uniforms.uHair.value.set(...linear(palette.brow)),
    move(lift, tilt) { object.quaternion.setFromAxisAngle(middle, tilt * 0.24 * side).premultiply(new T.Quaternion().setFromAxisAngle(new T.Vector3(1, 0, 0), -0.09 * lift)); },
  };
}

export async function makeHead(renderer, look, quality) {
  const c = look.colours, form = headForm(look), { uniforms, recolour } = coatUniforms(HEAD_COLOURS, c);
  uniforms.uEye = { value: new T.Vector3(...normalize(form.eyes[0].opening)) };
  const coat = await furryMesh(renderer, form, {
    pattern: HEAD_COAT, uniforms, blocker: HEAD, layers: quality.layers, detail: 56, wisps: quality.wisps, wispWidth: 0.0060, ...look.head.fur,
  });
  const growing = (where, options) => plumage({ ...form, plumed: d => where(d) ? form.plumed(d) : 0 }, { pattern: HEAD_COAT, uniforms, blocker: HEAD, ...options });
  const hair = await growing(form.haired, look.head.hair), feathers = await growing(d => !form.haired(d), look.head.plumes), beak = await makeBeak(look);
  await breath();
  const eyes = [makeEye(look, 1), makeEye(look, -1)], crest = makeCrest(look, form.surface), brows = [1, -1].map(side => makeBrow(look, form.surface, side));
  const object = new T.Group();
  object.add(coat, feathers, hair, crest, beak.object, ...eyes.map(e => e.object), ...brows.map(b => b.object));
  return {
    object, coat, feathers, hair, crest, form, eyes, beak,
    recolour(palette) { recolour(palette); for (const part of [crest, beak, ...eyes, ...brows]) part.recolour(palette); },
    /** lift raises the brows; tilt above 0 looks kind or worried, below 0 looks determined. */
    brows(lift, tilt) { for (const brow of brows) brow.move(lift, tilt); },
  };
}
