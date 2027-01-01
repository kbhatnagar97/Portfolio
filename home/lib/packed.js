// Reads a model packed by tools/pack.mjs: a short list of what is inside, then the numbers themselves.
// It arrives as text in a module, because a shared copy of this page only hands out files of the kinds it can check.
const KINDS = { Uint8Array, Uint16Array, Int16Array, Uint32Array, Float32Array };

export function unpack(text) {
  const bytes = Uint8Array.from(atob(text), (c) => c.charCodeAt(0)), size = new DataView(bytes.buffer).getUint32(0, true);
  const { parts, ...head } = JSON.parse(new TextDecoder().decode(bytes.subarray(4, 4 + size)));
  return { ...head, ...Object.fromEntries(parts.map(({ name, kind, at, count }) => [name, new KINDS[kind](bytes.buffer, 4 + size + at, count)])) };
}
