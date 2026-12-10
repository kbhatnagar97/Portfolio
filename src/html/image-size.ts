// Build time only: the pixel size of an image in public/, read from its header, so every <img> a page writes carries
// width and height without the content files having to repeat them.

type TNodeFs = { readFileSync: (path: URL) => Uint8Array };
const fs = (await import('node:fs' as string)) as TNodeFs;
const PUBLIC = new URL('../../public/', import.meta.url);

const u16le = (b: Uint8Array, i: number) => b[i] | (b[i + 1] << 8);
const u24le = (b: Uint8Array, i: number) => b[i] | (b[i + 1] << 8) | (b[i + 2] << 16);
const u16be = (b: Uint8Array, i: number) => (b[i] << 8) | b[i + 1];
const u32be = (b: Uint8Array, i: number) => ((b[i] << 24) >>> 0) + (b[i + 1] << 16) + (b[i + 2] << 8) + b[i + 3];
const ascii = (b: Uint8Array, i: number, n: number) => String.fromCharCode(...b.subarray(i, i + n));

const webp = (b: Uint8Array) => {
  const chunk = ascii(b, 12, 4);
  if (chunk === 'VP8X') return { w: 1 + u24le(b, 24), h: 1 + u24le(b, 27) };
  if (chunk === 'VP8 ') return { w: u16le(b, 26) & 0x3fff, h: u16le(b, 28) & 0x3fff };
  if (chunk === 'VP8L') {
    const bits = b[21] | (b[22] << 8) | (b[23] << 16) | (b[24] << 24);
    return { w: 1 + (bits & 0x3fff), h: 1 + ((bits >> 14) & 0x3fff) };
  }
  return undefined;
};

// walks the markers to the first start of frame, which holds the size
const jpeg = (b: Uint8Array) => {
  for (let i = 2; i + 9 < b.length; ) {
    if (b[i] !== 0xff) return undefined;
    const marker = b[i + 1];
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) return { w: u16be(b, i + 7), h: u16be(b, i + 5) };
    i += 2 + u16be(b, i + 2);
  }
  return undefined;
};

const png = (b: Uint8Array) => (ascii(b, 12, 4) === 'IHDR' ? { w: u32be(b, 16), h: u32be(b, 20) } : undefined);

const cache = new Map<string, { w: number; h: number }>();

/** The size of `/images/x.webp` (a path as the page links it), for WebP, JPEG and PNG files. Throws on anything else. */
export const imageSize = (path: string) => {
  const known = cache.get(path);
  if (known) return known;
  const b = fs.readFileSync(new URL(path.replace(/^\//, ''), PUBLIC));
  const size = ascii(b, 8, 4) === 'WEBP' ? webp(b) : b[0] === 0xff && b[1] === 0xd8 ? jpeg(b) : ascii(b, 1, 3) === 'PNG' ? png(b) : undefined;
  if (!size?.w || !size.h) throw new Error(`site-pages: cannot read the size of public${path}`);
  cache.set(path, size);
  return size;
};
