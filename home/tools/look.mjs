// Pictures and timings of the draft from the command line. Start serve.mjs, open /?bench in Chrome, then:
//   node home/tools/look.mjs sheet hero --at hole:0,hole:1.8,3.4 --only hole
//   node home/tools/look.mjs sheet detail --at robots:2.4 --only robots --box 400,100,700,600 --sharp 2 --cols 1
//   node home/tools/look.mjs sheet phone --at robots:0.5,robots:2.4 --only robots --size 390x844 --cols 4
//   node home/tools/look.mjs pace --from hole:0 --to hole:3 --only hole
//   node home/tools/look.mjs run order.js      any code, with `lab` at hand
// A place is a number of screens from the top, or section:clock. --port picks the server, ORBIT_PORT does too.
import { readFile } from 'node:fs/promises';

const [what, name, ...rest] = process.argv.slice(2), given = what === 'pace' ? [name, ...rest] : rest, options = {};
for (let i = 0; i < given.length; i += 2) options[given[i].replace(/^--/, '')] = given[i + 1];
const port = options.port || process.env.ORBIT_PORT || 4173, list = (text) => text.split(',').map((v) => (isNaN(v) ? v : Number(v)));
const [w, h] = (options.size || '1440x900').split('x').map(Number), address = [options.only && 'only=' + options.only, options.still && 'still'].filter(Boolean).join('&');
const common = { w, h, address, ...(options.sharp && { sharp: Number(options.sharp) }) };

const orders = {
  sheet: () => `return lab.sheet(${JSON.stringify(name)}, ${JSON.stringify({ ...common, at: list(options.at || '0'), cols: Number(options.cols || 3), ...(options.box && { box: list(options.box) }), ...(options.pointer && { pointer: list(options.pointer) }), ...(options.run && { run: Number(options.run) }), ...(options.every && { every: Number(options.every) }), ...(options.words && { words: options.words !== 'no' }) })})`,
  pace: () => `return lab.pace(${JSON.stringify({ ...common, from: options.from, to: options.to, ...(options.frames && { frames: Number(options.frames) }) })})`,
  run: () => readFile(name, 'utf8'),
};
if (!orders[what]) throw new Error('say sheet, pace or run');
const answer = await fetch(`http://127.0.0.1:${port}/__do`, { method: 'POST', headers: { 'x-lab': '1' }, body: await orders[what]() });
console.log((await answer.text()).trim());
