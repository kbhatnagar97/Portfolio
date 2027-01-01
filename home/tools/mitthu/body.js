// Everything below the chin as lists of numbers: the coats of body, collar and wing, their feathers, the tail and a foot.
// Its space has the ground at y = 0 and the bird looking along +z. Only the bake runs this.
import { add, linear, mix, normalize, scale, seeded, smoothstep, tangent } from '../../lib/mitthu/math.js';
import { limb, outlineForm, sculpt, smoothUnion } from './clay.js';
import { bunchLists, coat, facing, plumage, skinNormal, wisps } from './grow.js';

function torso(look, wispCount) {
  const { outline, coat: long, fur, plumes } = look.body;
  const form = {
    surface: outlineForm(outline),
    length: d => long * (0.45 + 0.40 * smoothstep(-0.45, -0.85, d[1])),
    // Down the sides, then in under him, so that he ends in a round fluffy bottom and not in a hem.
    comb(d) { const out = mix(0.25, -0.95, smoothstep(-0.12, -0.78, d[1])); return [d[0] * out, -1.12, d[2] * out]; },
    tufted: () => 0.10,
    // Little feathers on the chest that get finer and finer downwards, until the belly is plain soft down.
    plumed: d => d[1] > 0.74 ? 0 : (0.44 + 0.56 * smoothstep(-0.70, 0.40, d[1])) * (0.90 + 0.16 * smoothstep(-0.1, 0.5, d[2])) * (1 - 0.40 * smoothstep(0.50, 0.80, Math.abs(d[0])) * smoothstep(0.35, -0.05, d[1])),
  };
  return { torsoCoat: coat(form, 20), torsoWisps: wisps(form, wispCount, 0.0065, fur.seed + 40), torsoFeathers: plumage(form, plumes) };
}

/** The rose ring: a ruff of overlapping feathers that head and body both sink into. */
function collar(look) {
  const { half, coat: long, plumes } = look.collar;
  const surface = d => scale(d, (Math.abs(d[0] / half[0]) ** 2.6 + Math.abs(d[1] / half[1]) ** 2.6 + Math.abs(d[2] / half[2]) ** 2.6) ** (-1 / 2.6));
  const under = { surface, length: d => long * (0.45 + 0.55 * smoothstep(0.95, 0.4, Math.abs(d[1]))), comb: d => [d[0] * 0.55, -0.95, d[2] * 0.55], tufted: () => 0.35, plumed: d => Math.abs(d[1]) < 0.30 ? 1 : 0, lift: d => 1 + 1.2 * d[1] };
  return { collarCoat: coat(under, 16), collarFeathers: plumage(under, plumes) };
}

/**
 * His left wing; the right one is drawn from the same lists, mirrored. In the wing's own space it hangs folded: down is
 * towards the wing tip, back (-z) is the trailing edge and +x faces away from the body.
 */
function wing(look) {
  const c = look.colours, w = look.wing, { arm: bone, pad } = w, random = seeded(41);
  const wingPoint = (down, back, out) => [out, -down, -back], middle = wingPoint(pad.down, pad.back, 0);

  // A rounded pad covered in small feathers. Folded, it is the body of the wing; open, it draws in to a slim arm.
  const [out, long, wide] = pad.folded;
  const uncovered = d => smoothstep(0.10, 0.26, d[1]);         // lower down, the long blue feathers lie on top
  const form = {
    // Fuller than an egg, leaning back and out towards the tip.
    surface(d) { const k = (Math.abs(d[0]) ** 2.4 + Math.abs(d[1]) ** 2.4 + Math.abs(d[2]) ** 2.4) ** (-1 / 2.4); const slim = 1 - 0.26 * smoothstep(0.1, -1, d[1] * k); return [d[0] * k * out * slim - pad.flare * d[1] * k, d[1] * k * long, d[2] * k * wide * slim + pad.slant * d[1] * k]; },
    comb: () => [0.15, -1, -0.60], length: () => 0.022, tufted: () => 0.35,
    plumed: d => mix(0.60, 0.82 + 0.42 * smoothstep(0.65, -0.15, d[1]), uncovered(d)),
    lift: d => mix(0.25, 1, uncovered(d)),
  };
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
  const feathers = bunchLists(w.rows.flatMap(({ count, fold, reach, width, base, tip, hairy = 0, light = 1 }, row) =>
    // Rows without a `fold` show only on the open wing, on both its faces. Folded, they wait inside the pad.
    (fold ? [0] : [1, -1]).flatMap(side => Array.from({ length: count }, (_, i) => {
      const t = i / (count - 1), across = t * 2 - 1, tone = 0.90 + 0.20 * random(), long = fold ? fold.length * (1 - 0.22 * across * across) * (0.95 + 0.10 * random()) : 0.05;
      const open = onArm(t, side, Math.max(0, row - 2)), rest = fold ? onPad(across + fold.shift, fold.height, 0.012 + 0.010 * (i % 2)) : { place: middle, turn: open.turn };
      return {
        root: rest.place, turn: rest.turn, rootOpen: open.place, turnOpen: open.turn, length: long, stretch: mix(...reach, t) * (fold ? 1 : 0.86 + 0.28 * random()) / long,
        width: width * (0.94 + 0.12 * random()), bend: -0.45, sweep: 0.10 * (0.5 - t), base: scale(linear(c[base]), tone), tip: scale(linear(c[tip]), tone * light), tone, fray: 0.03, blunt: 0.92, hairy,
      };
    }))));
  return { wingCoat: coat(form, 14), wingLining: plumage(form, w.plumes), wingFeathers: feathers };
}

/** A little rosette of round paddles, open towards the back. Each is turned a little to the side, so he has a tail from any angle. */
function tail(look) {
  const { petals } = look.tail, random = seeded(5), c = look.colours;
  return bunchLists(petals.map(({ angle, open, length: long, width, green }) => {
    const a = angle * Math.PI / 180, tone = 0.92 + 0.16 * random(), out = [Math.sin(a) * open, Math.cos(a) * open, -1], base = linear(c.tailRoot);
    return {
      root: [Math.sin(a) * 0.05, Math.cos(a) * 0.05, 0.04 * Math.cos(a)], turn: facing(out, [Math.sin(a) + (Math.sin(a) < -0.01 ? -0.45 : 0.45), Math.cos(a), open]),
      length: long, width, bend: 0.30, sweep: 0, base: scale(base, tone), tip: scale(green ? base : linear(c.tailTip), tone), tone, fray: 0.03, blunt: 0.95,
    };
  }));
}

/** Chunky little feet: three toes in front, one behind, each with a small blunt claw. */
function foot() {
  const toe = (degrees, long) => {
    const a = degrees * Math.PI / 180, at = (r, y, size) => [Math.sin(a) * r, y, Math.cos(a) * r, size];
    const flesh = limb([at(0.0, 0.105, 0.056), at(0.10 * long, 0.080, 0.048), at(0.19 * long, 0.066, 0.052), at(0.285 * long, 0.056, 0.050)], 0.03);
    const claw = limb([at(0.325 * long, 0.060, 0.024), at(0.350 * long, 0.048, 0.021), at(0.370 * long, 0.028, 0.012)], 0.01);
    return (x, y, z) => smoothUnion(flesh(x, y, z), claw(x, y, z), 0.012);
  };
  const parts = [toe(-34, 1), toe(0, 1.04), toe(34, 1), toe(180, 0.78), limb([[0, 0.10, 0, 0.066], [0, 0.22, -0.02, 0.052], [0, 0.42, -0.03, 0.060]], 0.03)];
  return sculpt((x, y, z) => parts.reduce((d, part) => smoothUnion(d, part(x, y, z), 0.035), 1e3), [-0.32, -0.02, -0.38], [0.32, 0.46, 0.47], 0.0135);
}

/** Everything below the chin the page draws from lists. wispCount: how many loose wisps soften the body coat's outline. */
export const growBody = (look, { wispCount }) => ({ ...torso(look, wispCount), ...collar(look), ...wing(look), tail: tail(look), foot: foot() });
