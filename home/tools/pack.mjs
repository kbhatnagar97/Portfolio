// Packs number lists into one file that lib/packed.js reads: a short list of what is inside, then the numbers, all of it gzipped.
// head: anything small worth keeping beside them.
// steps: for a list named here, how many numbers make one entry (3 for places, 0 for none). Such a list is kept as the difference
// to the entry before, with its bytes sorted by weight. Both make smooth lists zip far smaller, and the reader undoes both.
// 'newest' is for the corners of triangles: each is kept as how far it lies below the next corner never used before.
import { gzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { basename } from 'node:path';

// how many numbers make one entry in the lists every skinned model has
export const SKIN_STEPS = { position: 3, turn: 2, index: 'newest' };
// the way a corner faces is rounded to this many steps of its 32767. It moves it by at most an eighth of a degree, and zips far smaller
const COARSE = 32;
const STAMPS = new URL('../models/stamps.js', import.meta.url);

const bytesOf = (list) => Buffer.from(list.buffer, list.byteOffset, list.byteLength);

// the difference to the number `step` places before, in the list's own kind of number, so it wraps the way the reader's sum does
function differences(list, step) {
  const out = new list.constructor(list);
  for (let i = list.length - 1; i >= step; i--) out[i] -= out[i - step];
  return out;
}

function belowNewest(list) {
  let newest = 0;
  return list.map((corner) => { const below = newest - corner; if (corner === newest) newest++; return below; });
}

// The lists of a skinned model as they zip best: its corners in the order the triangles first use them
export function skin(parts) {
  const count = parts.position.length / 3, home = new Map(), out = { ...parts };
  for (const corner of parts.index) if (!home.has(corner)) home.set(corner, home.size);
  if (home.size !== count) throw new Error(`${count - home.size} corners belong to no triangle`);
  out.index = parts.index.map((corner) => home.get(corner));
  for (const name of ['position', 'turn', 'light', 'kind', 'bones2', 'share', 'held', 'shares', 'muscle', 'red']) {
    if (!parts[name]) continue;
    const wide = parts[name].length / count, list = out[name] = new parts[name].constructor(parts[name].length);
    for (const [corner, place] of home) for (let k = 0; k < wide; k++) list[place * wide + k] = parts[name][corner * wide + k];
  }
  out.turn = out.turn.map((v) => Math.max(-32767, Math.min(32767, Math.round(v / COARSE) * COARSE)));
  return out;
}

// first bytes together, then second bytes, and so on
function sorted(bytes, wide) {
  const count = bytes.length / wide, out = Buffer.alloc(bytes.length);
  for (let k = 0; k < wide; k++) for (let i = 0; i < count; i++) out[k * count + i] = bytes[i * wide + k];
  return out;
}

// the file before it is zipped: how long the list of contents is, that list as text, then every list of numbers
export function packedBytes(head, parts, steps = {}) {
  const list = [], chunks = [];
  let at = 0;
  for (const [name, a] of Object.entries(parts)) {
    const pad = (4 - (at % 4)) % 4, coded = name in steps, step = a instanceof Float32Array ? 0 : steps[name]; // fractions do not sum back exactly
    chunks.push(Buffer.alloc(pad), coded ? sorted(bytesOf(step === 'newest' ? belowNewest(a) : step ? differences(a, step) : a), a.BYTES_PER_ELEMENT) : bytesOf(a));
    at += pad;
    list.push({ name, kind: a.constructor.name, at, count: a.length, ...(coded ? { step } : {}) });
    at += a.byteLength;
  }
  // the numbers must start on a multiple of four
  const words = JSON.stringify({ ...head, parts: list }), padded = Buffer.from(words + ' '.repeat((4 - (Buffer.byteLength(words) % 4)) % 4)), size = Buffer.alloc(4);
  size.writeUInt32LE(padded.length);
  return Buffer.concat([size, padded, ...chunks]);
}

// The page asks for a packed file by its name and a few letters that change with what is in it, so nobody is served an old copy
function stamp(name, zipped) {
  const all = JSON.parse(/= (\{.*\});/.exec(readFileSync(STAMPS, 'utf8'))[1]);
  all[name] = createHash('sha256').update(zipped).digest('hex').slice(0, 8);
  const sorted = Object.fromEntries(Object.entries(all).sort(([a], [b]) => a.localeCompare(b)));
  writeFileSync(STAMPS, `// written by tools/pack.mjs, read by lib/packed.js\nexport const STAMPS = ${JSON.stringify(sorted)};\n`);
}

// writes home/public/home/shapes/<name>.pack, or wherever file says, and gives back how many kilobytes travel
export function pack(file, head, parts, steps = {}) {
  const zipped = gzipSync(packedBytes(head, parts, steps), { level: 9 });
  writeFileSync(file, zipped);
  stamp(basename(file, '.pack'), zipped);
  return Math.round(zipped.length / 1024);
}
