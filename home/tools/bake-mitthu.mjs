// Grows Mitthu once, here, so that no visitor's phone has to: every coat, wisp, feather, hair and sculpted part of him,
// as the lists of numbers the page draws. It is all seeded, so every run gives the same bird.
//   node home/tools/bake-mitthu.mjs          writes home/public/home/shapes/mitthu.pack and says how far it is from the grown bird
// tools/mitthu/ holds the growing, lib/mitthu/ what the page needs to draw him. lib/mitthu/shapes.js reads the file, and its
// first lines say how each list is kept. How finely: see KEPT below.
import { gzipSync } from 'node:zlib';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { LOOKS, WISPS } from '../lib/mitthu/looks.js';
import { growHead } from './mitthu/head.js';
import { growBody } from './mitthu/body.js';
import { pack, packedBytes } from './pack.mjs';

const OUT = fileURLToPath(new URL('../public/home/shapes/mitthu.pack', import.meta.url));
const spread = (wide, steps = 65535) => ({ how: 'spread', wide, steps }), unit = (steps = 32767) => ({ how: 'unit', steps });
const EXACT = { how: 'exact' }, GONE = { how: 'gone' };
// How each list of each kind of shape is kept. Places get 16 bits inside the box they lie in, which is a thirtieth of a pixel
// on the largest bird the page paints. Whatever only leans, sizes or shades gets as many steps as keep its mark on the picture
// below that too. The one number a tuft's shader makes its random numbers from (column 1 of aKind) is kept exactly.
const KEPT = {
  coat: { position: spread(3), normal: unit(), aDir: GONE, aComb: spread(3, 4095), aLength: spread(1), aTufted: spread(1, 4095) },
  wisps: { aRoot: spread(3), aNormal: unit(), aComb: spread(3, 4095), aDir: unit(), aWisp: spread(4, 4095) },
  tufts: { aRoot: spread(3), aDir: unit(), aNormal: unit(1023), aTurn: spread(4, 16383), aSize: spread(4, 4095), aKind: { ...spread(3, 1023), seed: 1 } },
  bunch: { aRoot: EXACT, aRootOpen: EXACT, aTurn: EXACT, aTurnOpen: EXACT, aSize: EXACT, aBase: EXACT, aTip: EXACT, aKind: EXACT, tones: EXACT },
  solid: { position: spread(3), normal: unit(2047), index: { how: 'index' } },
};
const SHAPES = {
  coat: ['headCoat', 'torsoCoat', 'collarCoat', 'wingCoat'], wisps: ['headWisps', 'torsoWisps'],
  tufts: ['headHair', 'headFeathers', 'torsoFeathers', 'collarFeathers', 'wingLining', 'crest', 'browLeft', 'browRight'],
  bunch: ['lashesLeft', 'lashesRight', 'wingFeathers', 'tail'], solid: ['beakUpper', 'beakLower', 'tongue', 'foot'],
};
const NEAR = 1e-6; // closer than this, two numbers of the grown bird are one

// a direction as two whole numbers, the way tools/bake/kit.js folds the models' corners
function folded(list, steps) {
  const out = new Int16Array((list.length / 3) * 2), flip = (a, b) => (1 - Math.abs(b)) * (a >= 0 ? 1 : -1);
  for (let i = 0; i < list.length / 3; i++) {
    const x = list[i * 3], y = list[i * 3 + 1], z = list[i * 3 + 2], sum = Math.abs(x) + Math.abs(y) + Math.abs(z);
    let a = x / sum, b = y / sum;
    if (z < 0) [a, b] = [flip(a, b), flip(b, a)];
    out[i * 2] = Math.round(a * steps); out[i * 2 + 1] = Math.round(b * steps);
  }
  return out;
}

// every column of a list as whole steps between its lowest and its highest number
function stepped(list, wide, steps) {
  const low = Array(wide).fill(Infinity), high = Array(wide).fill(-Infinity), out = new Uint16Array(list.length);
  list.forEach((v, i) => { low[i % wide] = Math.min(low[i % wide], v); high[i % wide] = Math.max(high[i % wide], v); });
  const size = high.map((top, k) => top - low[k]);
  list.forEach((v, i) => { out[i] = size[i % wide] ? Math.round(((v - low[i % wide]) / size[i % wide]) * steps) : 0; });
  return { list: out, note: { low, size, steps } };
}

// one column taken out of a list, and the list without it
function split(list, wide, column) {
  const one = new Float32Array(list.length / wide), rest = new Float32Array(one.length * (wide - 1));
  let at = 0;
  list.forEach((v, i) => { if (i % wide === column) one[(i - column) / wide] = v; else rest[at++] = v; });
  return { one, rest };
}

// true where every root lies straight out from the middle along its direction, so the direction need not travel
function straightOut(places, ways) {
  for (let i = 0; i < places.length; i += 3) {
    const far = Math.hypot(places[i], places[i + 1], places[i + 2]);
    for (let k = 0; k < 3; k++) if (Math.abs(places[i + k] / far - ways[i + k]) > NEAR) return false;
  }
  return true;
}
const farOut = (places) => Float32Array.from({ length: places.length / 3 }, (_, i) => Math.hypot(places[i * 3], places[i * 3 + 1], places[i * 3 + 2]));

// What one shape becomes in the file: its lists under "<shape>.<list>", how many numbers make one entry of each, and the notes the reader needs
function written(name, kind, shape) {
  const parts = {}, wides = {}, lists = {}, notes = { kind };
  const put = (key, stored, note, wide) => { parts[`${name}.${key}`] = stored; wides[`${name}.${key}`] = wide; if (note) lists[key] = note; };
  const round = kind !== 'solid' && kind !== 'bunch' && straightOut(shape.aRoot || shape.position, shape.aDir);
  for (const [key, list] of Object.entries(shape)) {
    const plan = KEPT[kind][key];
    if (typeof list === 'number') notes[key] = list;
    else if (plan.how === 'gone') continue;
    else if (plan.how === 'index') put(key, shape.position.length / 3 > 65535 ? new Uint32Array(list) : new Uint16Array(list), 'index', 1);
    else if (plan.how === 'exact') put(key, list, 'exact', 0);
    else if (round && key === 'aDir') lists[key] = 'outward';
    else if (round && key === 'position') { const kept = stepped(farOut(list), 1, plan.steps); put('reach', kept.list, kept.note, 1); }
    else if (plan.how === 'unit') put(key, folded(list, plan.steps), { unit: plan.steps }, 2);
    else if ('seed' in plan) {
      const { one, rest } = split(list, plan.wide, plan.seed), kept = stepped(rest, plan.wide - 1, plan.steps);
      put(key, kept.list, { ...kept.note, seed: plan.seed }, plan.wide - 1);
      put(`${key}.seed`, one, null, 0);
    } else { const kept = stepped(list, plan.wide, plan.steps); put(key, kept.list, kept.note, plan.wide); }
  }
  return { parts, wides, notes: { ...notes, lists } };
}

// A smooth list zips smaller as differences, a rough one as it is. Each is kept the way that comes out smallest
function smallest(parts, wides) {
  const size = (name, steps) => gzipSync(packedBytes({}, { [name]: parts[name] }, steps), { level: 9 }).length, steps = {};
  for (const name in parts) {
    const tries = [[size(name, {}), null], [size(name, { [name]: 0 }), 0], ...(wides[name] ? [[size(name, { [name]: wides[name] }), wides[name]]] : [])];
    const [, step] = tries.reduce((best, one) => (one[0] < best[0] ? one : best));
    if (step !== null) steps[name] = step;
  }
  return steps;
}

// the bird as tools/mitthu grows him: every shape by its name, as lists of fractions
export function grow(look = LOOKS.a) {
  const head = growHead(look, { wispCount: WISPS.head });
  return { crown: head.crown, grown: { ...head.shapes, ...growBody(look, { wispCount: WISPS.body }) } };
}

// the same bird as the file holds him: { head, parts, steps } for tools/pack.mjs
export function bake({ crown, grown }) {
  const parts = {}, wides = {}, shapes = {};
  for (const [kind, names] of Object.entries(SHAPES)) for (const name of names) {
    const one = written(name, kind, grown[name]);
    Object.assign(parts, one.parts);
    Object.assign(wides, one.wides);
    shapes[name] = one.notes;
  }
  return { head: { crown, shapes }, parts, steps: smallest(parts, wides) };
}

// Reads the file back the way the page does and says, for each kind of list, the furthest any number lies from the grown one
async function farthest(grown) {
  globalThis.document = { hidden: true }; // the reader waits for a picture now and then, and there are none here
  globalThis.fetch = async () => new Response(readFileSync(OUT));
  const { readBird } = await import('../lib/mitthu/shapes.js'), read = await readBird(), off = {};
  for (const [kind, names] of Object.entries(SHAPES)) for (const name of names) for (const [key, list] of Object.entries(grown[name])) {
    if (typeof list === 'number') { if (read[name][key] !== list) throw new Error(`${name}.${key} is not what was grown`); continue; }
    const got = read[name][key], wide = KEPT[kind][key].wide || 1;
    if (got?.length !== list.length) throw new Error(`${name}.${key} has ${got?.length} numbers, grown ${list.length}`);
    const column = (i) => (wide > 1 && wide !== 3 ? `[${i % wide}]` : '');
    list.forEach((v, i) => { const id = `${kind} ${key}${column(i)}`; off[id] = Math.max(off[id] || 0, Math.abs(v - got[i])); });
    // a tuft's shader divides by its bend and its sweep
    const flat = kind === 'tufts' && key === 'aSize' && got.some((v, i) => i % 4 > 1 && v === 0);
    if (flat) throw new Error(`${name} has a tuft that bends or sweeps by exactly nothing`);
  }
  return off;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const bird = grow(), { head, parts, steps } = bake(bird);
  console.log({ lists: Object.keys(parts).length, kilobytes: pack(OUT, head, parts, steps) });
  const far = Object.entries(await farthest(bird.grown)).map(([id, by]) => [id, +by.toPrecision(2)]);
  console.log('furthest from the grown bird, in his own units:', Object.fromEntries(far));
}
