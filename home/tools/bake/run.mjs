// Bakes one of NASA's models into a packed file the page can read (lib/packed.js).
// Put emu.glb and robonaut.glb (github.com/nasa/NASA-3D-Resources, free and without copyright) in this folder, link it as home/_bake,
// start tools/serve.mjs, open /?bench in Chrome, then: node home/tools/bake/run.mjs suit home/public/home/shapes/suit.pack
import { readFileSync } from 'node:fs';
import { pack, skin, SKIN_STEPS } from '../pack.mjs';

const [name, out] = process.argv.slice(2), port = process.env.ORBIT_PORT || 4173;
const order = `
  const frame = document.createElement('iframe');
  frame.src = './_bake/index.html?' + performance.now();
  document.body.append(frame);
  for (let i = 0; i < 200 && !frame.contentWindow.bake; i++) await lab.pause(100);
  const { file, ...said } = await frame.contentWindow.bake(${JSON.stringify(name)});
  const where = await (await fetch('/__shot?name=baked-${name}', { method: 'POST', headers: { 'x-lab': '1' }, body: file })).text();
  frame.remove();
  return { where, ...said };`;
const answer = await (await fetch(`http://127.0.0.1:${port}/__do`, { method: 'POST', headers: { 'x-lab': '1' }, body: order })).text();
if (!answer.startsWith('{')) throw new Error(answer);
const { where, ...said } = JSON.parse(answer), bytes = readFileSync(where), length = bytes.readUInt32LE(0), { head, list } = JSON.parse(bytes.subarray(4, 4 + length)), KINDS = { Uint8Array, Uint16Array, Int16Array, Uint32Array, Float32Array };
let at = 4 + length;
const parts = Object.fromEntries(list.map(({ name: part, kind, count }) => { const size = count * KINDS[kind].BYTES_PER_ELEMENT, own = Uint8Array.from(bytes.subarray(at, at + size)); at += size; return [part, new KINDS[kind](own.buffer)]; }));
console.log({ ...said, kilobytes: pack(out, head, skin(parts), SKIN_STEPS) });
