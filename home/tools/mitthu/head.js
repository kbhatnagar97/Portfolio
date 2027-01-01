// His head as lists of numbers: the skin the coat lies on, every feather and hair, the beak, the brows and the lashes.
// Its own space has the centre of the head at the origin, +y up and +z where he looks. Only the bake runs this.
import { add, clamp, cross, distance, dot, linear, mix, normalize, scale, seeded, smoothstep, speckle, sub, tangent } from '../../lib/mitthu/math.js';
import { HOLLOW, JAW_HOLLOW, eyePlaces } from '../../lib/mitthu/looks.js';
import { ellipsoid, limb, outlineForm, sculpt, smoothCut, smoothUnion } from './clay.js';
import { bunchLists, coat, facing, plumage, tuftLists, wisps } from './grow.js';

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
  const eyes = eyePlaces(look);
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

/** Upper beak with its little hook, the lower beak and the tongue, each in the beak's own measure. */
function beakShapes() {
  const bothSides = shape => (x, y, z) => shape(Math.abs(x), y, z);
  const top = 0.335, tip = -0.185, back = -0.03;
  const halfWidth = y => {
    const flare = 0.036 * Math.exp(-(((y - 0.012) / 0.055) ** 2));
    return y > 0 ? 0.198 * Math.sqrt(Math.max(0, 1 - (Math.max(0, y - 0.06) / (top - 0.06)) ** 2)) + flare
      : 0.2342 * Math.max(0, (y - tip) / -tip) ** 1.12;
  };
  const front = y => y > 0.02 ? 0.352 * Math.sqrt(Math.max(0, 1 - ((y - 0.02) / (top - 0.02)) ** 2)) : 0.352 - 1.35 * (y - 0.02) ** 2;
  const upper = sculpt((x, y, z) => {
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
  const lower = sculpt((x, y, z) => {
    const bowl = ellipsoid(x, y, z, [0, -0.080, 0.01], [0.214, 0.206, 0.160]);
    return smoothUnion(smoothCut(bowl, ellipsoid(x, y, z, JAW_HOLLOW.at, JAW_HOLLOW.size), 0.02), band(x, y, z), 0.022);
  }, [-0.31, -0.35, -0.18], [0.31, 0.08, 0.22], 0.0125);
  const tongue = sculpt(bothSides((x, y, z) => ellipsoid(x, y, z, [0.044, -0.170, 0.055], [0.074, 0.064, 0.092])), [-0.15, -0.26, -0.07], [0.15, -0.08, 0.18], 0.011);
  return { beakUpper: upper, beakLower: lower, tongue };
}

/** The tuft on his crown: broad curling locks that spring from one spot, each a handful of pointed wisps. */
function crest(look, surface) {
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
  return tuftLists(list);
}

/** One brow: short dark hairs laid along a curve. */
function brow(look, surface, side) {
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
  return tuftLists(list);
}

/** Many fine short lashes along the upper lid, longest at the outer corner. */
function lashes({ radius, opening, lashes: count = 96 }, rim, side) {
  const dark = linear(rim), random = seeded(17);
  return bunchLists(Array.from({ length: count }, (_, i) => {
    const t = (i + 0.7 * (random() - 0.5)) / (count - 1), x = mix(-0.80, 0.95, Math.max(0, Math.min(1, t)) ** 0.8) * opening[0];
    const y = opening[1] * (1 - (Math.abs(x) / opening[0]) ** 2.3) ** (1 / 2.3);
    const out = normalize([x / opening[0] ** 2, y / opening[1] ** 2, 0]), place = add([x, y, 0], scale(out, 0.012 + 0.016 * t));
    const root = [place[0] * side, place[1], Math.sqrt(Math.max(0.01, radius * radius * 1.055 - place[0] ** 2 - place[1] ** 2))];
    const along = [(out[0] + 0.40 * t + 0.35 * (random() - 0.5)) * side, out[1], 0.42];
    return { root, turn: facing(along, [0, 0.9, -0.5]), length: radius * (0.09 + 0.11 * t) * (0.6 + 0.7 * random()), width: radius * 0.014, bend: 0.5, sweep: 0.7 * side, base: dark, tip: dark, fray: 0, blunt: 0.1, hairy: 1 };
  }));
}

/** Everything of the head the page draws from lists. wispCount: how many loose wisps soften the coat's outline. */
export function growHead(look, { wispCount }) {
  const form = headForm(look), growing = (where, options) => plumage({ ...form, plumed: d => where(d) ? form.plumed(d) : 0 }, options);
  return {
    crown: form.surface(normalize(look.crest.root)),
    shapes: {
      headCoat: coat(form, 56), headWisps: wisps(form, wispCount, 0.0060, look.head.fur.seed + 40),
      headHair: growing(form.haired, look.head.hair), headFeathers: growing(d => !form.haired(d), look.head.plumes),
      crest: crest(look, form.surface), browLeft: brow(look, form.surface, 1), browRight: brow(look, form.surface, -1),
      lashesLeft: lashes(look.eye, look.colours.rim, 1), lashesRight: lashes(look.eye, look.colours.rim, -1), ...beakShapes(),
    },
  };
}
