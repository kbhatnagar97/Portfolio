// Grows what covers a rounded form: the layered coat, the loose wisps along its outline, and the little feathers on top.
// Everything here gives back plain lists of numbers. Only the bake runs this: the page reads the finished lists.
import * as T from 'three';
import { add, cross, dot, gridDirections, mix, normalize, scale, seeded, smoothstep, sub, tangent } from '../../lib/mitthu/math.js';

/** Which way the skin faces at the point in direction `d`. */
export function skinNormal(surface, d) {
  const side = normalize(cross(Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], d)), up = cross(d, side), e = 0.012;
  const slope = axis => sub(surface(normalize(add(d, scale(axis, e)))), surface(normalize(sub(d, scale(axis, e)))));
  return normalize(cross(slope(side), slope(up)));
}

/**
 * The skin a coat is layered over, at every corner of the grid that gridDirections lays over a ball.
 *   surface(dir)      the skin point in direction `dir`
 *   length(dir)       how long the coat is there
 *   comb(dir, normal) which way it lies, and how flat (0 stands up, 1 lies back)
 *   tufted(dir)       1 where it gathers into little feathers, 0 where it is fine as velvet
 */
export function coat({ surface, length, comb, tufted = () => 1 }, detail) {
  const position = [], normal = [], dirs = [], combs = [], lengths = [], tufting = [];
  for (const d of gridDirections(detail)) {
    const p = surface(d), n = skinNormal(surface, d);
    position.push(...p); normal.push(...n); dirs.push(...d);
    combs.push(...tangent(comb(d, n), n)); lengths.push(length(d)); tufting.push(tufted(d));
  }
  const list = data => new Float32Array(data);
  return { detail, position: list(position), normal: list(normal), aDir: list(dirs), aComb: list(combs), aLength: list(lengths), aTufted: list(tufting) };
}

/** Loose wisps that stand a little proud of the layers, rooted on an even spiral over the ball. */
export function wisps({ surface, length, comb, tufted = () => 1 }, count, width, seed) {
  const random = seeded(seed), roots = [], normals = [], combs = [], dirs = [], sizes = [];
  for (let i = 0; i < count; i++) {
    // An even spiral over the ball, jittered: no clumps, no rows.
    const y = 1 - 2 * (i + random()) / count, a = i * 2.399963 + random() * 0.6, r = Math.sqrt(1 - y * y);
    const d = [Math.cos(a) * r, y, Math.sin(a) * r], n = skinNormal(surface, d), long = length(d);
    if (long < 0.03) continue;
    roots.push(...surface(d)); normals.push(...n); dirs.push(...d);
    combs.push(...add(tangent(comb(d, n), n), [(random() - 0.5) * 0.28, (random() - 0.5) * 0.28, (random() - 0.5) * 0.28]));
    sizes.push(long * (0.90 + 0.22 * random() ** 2), width * (0.6 + 0.8 * random()), 0.88 + 0.26 * random(), tufted(d));
  }
  const list = data => new Float32Array(data);
  return { count: sizes.length / 4, aRoot: list(roots), aNormal: list(normals), aComb: list(combs), aDir: list(dirs), aWisp: list(sizes) };
}

/** The turn that points a feather along `along` with its face towards `face`. */
export function facing(along, face) {
  const y = new T.Vector3(...along).normalize();
  const x = new T.Vector3().crossVectors(y, new T.Vector3(...face)).normalize();
  const z = new T.Vector3().crossVectors(x, y);
  return new T.Quaternion().setFromRotationMatrix(new T.Matrix4().makeBasis(x, y, z));
}

/**
 * A list of tufts as the lists the page draws. Each tuft: { root, dir, normal, along, face, length, width, bend, sweep, tone, seed, blunt },
 * where `along` is the way it grows, `face` the way its upper side looks and `dir` picks its colour.
 */
export function tuftLists(list) {
  const flat = pick => new Float32Array(list.flatMap(pick));
  return {
    count: list.length, aRoot: flat(t => t.root), aDir: flat(t => t.dir), aNormal: flat(t => t.normal), aTurn: flat(t => facing(t.along, t.face).toArray()),
    aSize: flat(t => [t.length, t.width, t.bend || 0.01, t.sweep || 0.01]), aKind: flat(t => [t.tone, t.seed, t.blunt || 0]),
  };
}

/**
 * A bunch of feathers as the lists the page draws. Each one: { root, turn, rootOpen?, turnOpen?, length, width, bend, sweep,
 * base, tip, fray, blunt, hairy, tone? } with colours as linear [r, g, b]. tones: each feather's own small difference in tone.
 */
export function bunchLists(feathers) {
  const flat = pick => new Float32Array(feathers.flatMap(pick));
  return {
    count: feathers.length, aRoot: flat(f => f.root), aRootOpen: flat(f => f.rootOpen ?? f.root),
    aTurn: flat(f => f.turn.toArray()), aTurnOpen: flat(f => (f.turnOpen ?? f.turn).toArray()),
    aSize: flat(f => [f.length, f.width, f.bend ?? 0, f.sweep ?? 0]), aBase: flat(f => [...f.base, f.stretch ?? 1]), aTip: flat(f => f.tip),
    aKind: flat((f, i) => [f.fray ?? 0.3, f.blunt ?? 0.5, (i * 0.618034) % 1, f.hairy ?? 0]), tones: flat(f => [f.tone ?? 1]),
  };
}

/** Directions spread evenly over a ball along a spiral, jittered: no clumps, no rows. */
function spiral(count, random, jitter) {
  return Array.from({ length: count }, (_, i) => {
    const y = 1 - 2 * (i + random()) / count, a = i * 2.399963 + (random() - 0.5) * jitter, r = Math.sqrt(Math.max(0, 1 - y * y));
    return [Math.cos(a) * r, y, Math.sin(a) * r];
  });
}

function shuffled(list, random) {
  for (let i = list.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [list[i], list[j]] = [list[j], list[i]]; }
  return list;
}

/**
 * Tufts all over a rounded form, in the order they are drawn.
 *   form      { surface, comb, plumed, lift } where plumed(dir) is their size there, 0 for none, and lift(dir), if given, scales the lift
 *   lift      how far they stand away from the skin at the root, in radians
 *   bend      how much they curl back towards the skin along their length
 *   wild      how much they stray from the comb direction
 *   varied    how much lighter or darker one tuft is than the next
 *   locks     { count, pull, shade }: neighbours lean together into this many locks all round, with shade between them
 */
export function plumage(form, { count, length: long, width, lift = 0.5, bend = 0.55, wild = 0.22, blunt = 0, varied = 0.24, locks, seed = 1 }) {
  const random = seeded(seed), list = [], flowAt = (d, n) => normalize(tangent(form.comb(d, n), n));
  const centres = locks ? spiral(locks.count, seeded(seed + 70), 1.6).map(d => {
    const n = skinNormal(form.surface, d);
    return { d, tip: add(form.surface(d), scale(flowAt(d, n), long * 1.15)), tone: random() };
  }) : [];
  for (const d of spiral(count, random, 0.5)) {
    const size = form.plumed(d);
    if (size < 0.12) continue;
    const root = form.surface(d), n = skinNormal(form.surface, d), flow = flowAt(d, n), side = cross(n, flow);
    const stray = (random() - 0.5) * 2 * wild, up = lift * (form.lift?.(d) ?? 1) * (0.75 + 0.5 * random());
    let lie = add(scale(flow, Math.cos(stray)), scale(side, Math.sin(stray))), tone = random(), shade = 1;
    if (locks) {
      const lock = centres.reduce((best, c) => dot(c.d, d) > dot(best.d, d) ? c : best), away = Math.acos(Math.min(1, dot(lock.d, d))) * Math.sqrt(locks.count) / 2;
      lie = normalize(add(scale(lie, 1 - locks.pull), scale(normalize(tangent(sub(lock.tip, root), n)), locks.pull)));
      tone = mix(tone, lock.tone, 0.6); shade = 1 - locks.shade * smoothstep(0.35, 1.0, away);
    }
    list.push({
      root, dir: d, normal: n,
      along: add(scale(lie, Math.cos(up)), scale(n, Math.sin(up))), face: add(scale(n, Math.cos(up)), scale(lie, -Math.sin(up))),
      length: long * size * (0.82 + 0.36 * random()), width: width * (0.4 + 0.6 * size) * (0.8 + 0.4 * random()),
      bend: -bend * (0.7 + 0.6 * random()), sweep: (random() - 0.5) * 0.5, tone: (1 + varied * (tone - 0.5)) * shade, seed: random(), blunt: Math.min(1, blunt * (0.7 + 0.6 * random())),
    });
  }
  return tuftLists(shuffled(list, seeded(seed + 9)));
}
