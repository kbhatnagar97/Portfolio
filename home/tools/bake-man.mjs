// Packs the muscle man of Habit Tracker, doing one move, into a small file the page can play without any of his app's code.
// node home/tools/bake-man.mjs <habit-tracker/packages/motion> <move>      writes home/public/home/shapes/man.pack
import { gunzipSync } from 'node:zlib';
import { readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { join, resolve } from 'node:path';
import { pack, skin, SKIN_STEPS } from './pack.mjs';

const [from, move = 'squat'] = process.argv.slice(2), OUT = fileURLToPath(new URL('../public/home/shapes/man.pack', import.meta.url));
const load = (path) => import(pathToFileURL(resolve(from, path)));
const json = (path) => JSON.parse(readFileSync(join(from, path), 'utf8'));

const [{ bind, rig }, { Reel }, { qmul, qinv, qrot, sub }] = await Promise.all([load('build/bind.mjs'), load('player/reel.js'), load('kin/m3.js')]);
const file = json('player/figure.json'), FRAMES = 40, KINDS = { Uint8Array, Uint16Array, Int16Array, Uint32Array };
for (const k of [0, 1]) rig.fingers(bind, k, {});

// ---- his skin, as his app stores it: wide numbers with their first bytes together ----
const packed = gunzipSync(Buffer.from(file.zip, 'base64')), S = {};
let at = 0;
for (const { name, kind, count } of file.streams) {
  const Kind = KINDS[kind], wide = Kind.BYTES_PER_ELEMENT, bytes = new Uint8Array(count * wide);
  for (let k = 0; k < wide; k++) for (let i = 0; i < count; i++) bytes[i * wide + k] = packed[at + k * count + i];
  S[name] = new Kind(bytes.buffer);
  at += count * wide;
}

// Where his two halves meet, corners stay on the middle line, or a gap would open there.
// ---- thinned: corners that share a small cell become the one nearest to the cell's middle. Face and hands keep more ----
const place = (i) => [0, 1, 2].map((k) => (S.pos[i * 3 + k] / 65535) * file.size + file.lo[k]);
const fineBone = file.bones.map((b) => /^(head|hand|thumb|index|middle|ring|little|toes)/.test(b));
const cells = new Map(), home = new Int32Array(file.corners);
for (let i = 0; i < file.corners; i++) {
  const size = fineBone[S.bone[i * 6]] ? 0.0032 : 0.0075, p = place(i), seam = Math.abs(p[0]) < 0.0012, key = [seam, size, ...p.map((v) => Math.floor(v / size))].join();
  if (!cells.has(key)) cells.set(key, { list: [], sum: [0, 0, 0] });
  const cell = cells.get(key);
  cell.list.push(i);
  p.forEach((v, k) => (cell.sum[k] += v));
}
const kept = [];
for (const { list, sum } of cells.values()) {
  const middle = sum.map((v) => v / list.length), away = (i) => Math.hypot(...sub(place(i), middle));
  const best = list.reduce((a, b) => (away(b) < away(a) ? b : a));
  for (const i of list) home[i] = kept.length;
  kept.push(best);
}
const faces = [], seen = new Set();
for (let f = 0; f < S.index.length; f += 3) {
  const [a, b, c] = [0, 1, 2].map((k) => home[S.index[f + k]]);
  if (a === b || b === c || a === c) continue;
  const key = [a, b, c].sort((x, y) => x - y).join();
  if (!seen.has(key)) { seen.add(key); faces.push(a, b, c); }
}

const n = kept.length, position = new Uint16Array(n * 3), turn = new Int16Array(n * 2), light = new Uint8Array(n), bones = new Uint8Array(n * 4), shares = new Uint8Array(n * 4), muscle = new Uint8Array(n), red = new Uint8Array(n);
kept.forEach((i, j) => {
  position.set(S.pos.subarray(i * 3, i * 3 + 3), j * 3);
  if (Math.abs(place(i)[0]) < 0.0012) position[j * 3] = Math.max(0, Math.round((-file.lo[0] / file.size) * 65535));
  turn.set(S.nor.subarray(i * 2, i * 2 + 2), j * 2);
  light[j] = S.light[i];
  muscle[j] = S.id[i];
  red[j] = S.red[i];
  // six bones hold a corner in his app, four are enough here
  const held = Array.from({ length: 6 }, (_, k) => [S.bone[i * 6 + k], S.share[i * 6 + k]]).sort((a, b) => b[1] - a[1]).slice(0, 4), all = held.reduce((sum, [, w]) => sum + w, 0);
  held.forEach(([b, w], k) => { bones[j * 4 + k] = b; shares[j * 4 + k] = Math.round((w / all) * 255); });
});

// ---- the move: how every bone turns, where the hands hold the bar, and how hard each muscle works ----
const reel = new Reel(json('player/reels.json')[move], rig), B = file.bones.length, M = file.muscles.length;
const turns = new Float32Array(FRAMES * B * 7), grips = new Float32Array(FRAMES * 6), efforts = new Uint8Array(FRAMES * M);
for (let f = 0; f < FRAMES; f++) {
  const t = f / FRAMES, frame = reel.frame(t), effort = reel.effortAt(t);
  file.bones.forEach((name, b) => {
    let q = qmul(frame.q[name], qinv(bind.q[name]));
    const before = (f - 1) * B * 7 + b * 7;
    // the same turn can be written with two signs, and neighbours must agree
    if (f && q.reduce((sum, v, k) => sum + v * turns[before + k], 0) < 0) q = q.map((v) => -v);
    turns.set([...q, ...sub(frame.p[name], qrot(q, bind.p[name]))], (f * B + b) * 7);
  });
  grips.set([...frame.at('grip', 0), ...frame.at('grip', 1)], f * 6);
  file.muscles.forEach((m, i) => (efforts[f * M + i] = m.pale ? 0 : Math.round(effort(m.name, 0)[0] * 255)));
}

const parts = { position, turn, light, held: bones, shares, muscle, red, index: new Uint16Array(faces), turns, grips, efforts };
if (n > 65535) throw new Error('too many corners');
const head = { corners: n, frames: FRAMES, seconds: reel.seconds, bones: file.bones, muscles: M, lo: file.lo, size: file.size };
// the moves are fractions, so they are only kept with their bytes sorted
const kilobytes = pack(OUT, head, skin(parts), { ...SKIN_STEPS, turns: 0, grips: 0 });
console.log({ corners: n, of: file.corners, triangles: faces.length / 3, kilobytes });
