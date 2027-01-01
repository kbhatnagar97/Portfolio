// Reads a model packed by tools/pack.mjs from home/shapes/<name>.pack: a short list of what is inside, then the numbers themselves.
// The file is gzipped and the browser unzips it away from the page's own thread. Nothing is kept here once it is handed over.
import { STAMPS } from '../models/stamps.js';
import { breath } from './breath.js';

const KINDS = { Uint8Array, Uint16Array, Int16Array, Uint32Array, Float32Array };
const underway = new Map(); // name to the reading that has not ended yet, so two askers share one

async function unzipped(name) {
  const answer = await fetch(`home/shapes/${name}.pack?${STAMPS[name] || ''}`).catch((fault) => { throw new Error(`The shapes of ${name} did not arrive: ${fault.message}`); });
  if (!answer.ok) throw new Error(`The shapes of ${name} did not arrive: the server said ${answer.status}`);
  return new Response(answer.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
}

// A list the packer kept as differences, with its bytes sorted by weight, comes back as it was
function restored(sorted, { kind, count, step }) {
  const list = new KINDS[kind](count), wide = list.BYTES_PER_ELEMENT, bytes = new Uint8Array(list.buffer);
  for (let k = 0; k < wide; k++) {
    const plane = sorted.subarray(k * count, (k + 1) * count);
    for (let i = 0; i < count; i++) bytes[i * wide + k] = plane[i];
  }
  if (step === 'newest') { // the corners of triangles, each as how far it lies below the next corner never used before
    for (let i = 0, newest = 0; i < count; i++) { list[i] = newest - list[i]; if (list[i] === newest) newest++; }
  } else for (let i = step || count; i < count; i++) list[i] += list[i - step];
  return list;
}

async function read(name) {
  const buffer = await unzipped(name), size = new DataView(buffer).getUint32(0, true), start = 4 + size;
  const { parts, ...head } = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 4, size))), lists = {};
  for (const part of parts) {
    // a plain list is read where it lies. The others are a few milliseconds of work each, so a picture may come between two
    if (!('step' in part)) { lists[part.name] = new KINDS[part.kind](buffer, start + part.at, part.count); continue; }
    lists[part.name] = restored(new Uint8Array(buffer, start + part.at, part.count * KINDS[part.kind].BYTES_PER_ELEMENT), part);
    await breath();
  }
  return { ...head, ...lists };
}

// name: 'suit', 'robot', 'man' or 'mitthu'. Gives what the packer was given: the head's entries and every list under its name.
// A file that did not arrive makes this fail, and the next call asks for it again
export function shapes(name) {
  if (!underway.has(name)) underway.set(name, read(name).finally(() => underway.delete(name)));
  return underway.get(name);
}

// Two numbers back into the way a corner faces, as tools/bake/kit.js folded them. out: three numbers for each corner.
// steps: the number that stands for 1 in the file
export function unfold(turn, out, steps = 32767) {
  for (let i = 0; i < turn.length / 2; i++) {
    let x = turn[i * 2] / steps, y = turn[i * 2 + 1] / steps;
    const wide = Math.abs(x), high = Math.abs(y), z = 1 - wide - high;
    if (z < 0) { x = (1 - high) * Math.sign(x || 1); y = (1 - wide) * Math.sign(y || 1); }
    const short = 1 / (Math.sqrt(x * x + y * y + z * z) || 1);
    out[i * 3] = x * short; out[i * 3 + 1] = y * short; out[i * 3 + 2] = z * short;
  }
  return out;
}
