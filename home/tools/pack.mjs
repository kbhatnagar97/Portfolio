// Packs number lists into one module that lib/packed.js reads. head: anything small worth keeping beside them
import { writeFileSync } from 'node:fs';

export function pack(file, head, parts) {
  const list = [], chunks = [];
  let at = 0;
  for (const [name, a] of Object.entries(parts)) {
    const pad = (4 - (at % 4)) % 4;
    chunks.push(Buffer.alloc(pad), Buffer.from(a.buffer, a.byteOffset, a.byteLength));
    at += pad;
    list.push({ name, kind: a.constructor.name, at, count: a.length });
    at += a.byteLength;
  }
  // the numbers must start on a multiple of four
  const words = JSON.stringify({ ...head, parts: list }), padded = Buffer.from(words + ' '.repeat((4 - (Buffer.byteLength(words) % 4)) % 4)), size = Buffer.alloc(4);
  size.writeUInt32LE(padded.length);
  const text = Buffer.concat([size, padded, ...chunks]).toString('base64');
  writeFileSync(file, `// packed by tools/pack.mjs, read by lib/packed.js\nexport default '${text}';\n`);
  return Math.round(text.length / 1024);
}
