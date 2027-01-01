// Four kinds of cloud in one tiling picture: soft, torn, threads, grains. Made once and shared
import * as THREE from 'three';
import { rng } from './kit.js';

function paintNoise(size = 512) {
  const random = rng(77), out = new Uint8Array(size * size * 4);
  const lattice = (n) => { const g = new Float32Array(n * n); for (let i = 0; i < g.length; i++) g[i] = random(); return g; };
  const layers = (nx, ny, count) => Array.from({ length: count }, (_, k) => { const m = 2 ** k; return { spots: lattice(Math.max(nx, ny) * m), nx: nx * m, ny: ny * m, share: 0.5 ** k }; });
  const kinds = [layers(5, 5, 6), layers(7, 7, 6), layers(4, 24, 4), layers(40, 40, 3)], ease = (v) => v * v * (3 - 2 * v);
  // Between two rows of spots every dot is a mix of the same two lines, so each line is drawn once and kept until it is passed
  const drawLine = ({ spots, nx, ny }, j, line) => { const n = Math.sqrt(spots.length), row = (j % ny) * n; for (let x = 0; x < size; x++) { const X = (x / size) * nx, i = Math.floor(X), p = ease(X - i); line[x] = spots[row + i] * (1 - p) + spots[row + ((i + 1) % nx)] * p; } };
  const sum = new Float32Array(size);
  kinds.forEach((set, kind) => {
    const whole = set.reduce((s, { share }) => s + share, 0), torn = kind === 1;
    for (const layer of set) Object.assign(layer, { above: new Float32Array(size), below: new Float32Array(size), at: -1 });
    for (let y = 0; y < size; y++) {
      sum.fill(0);
      for (const layer of set) {
        const Y = (y / size) * layer.ny, j = Math.floor(Y), q = ease(Y - j);
        if (layer.at !== j) { drawLine(layer, j, layer.above); drawLine(layer, j + 1, layer.below); layer.at = j; }
        const { above, below, share } = layer;
        for (let x = 0; x < size; x++) { const v = above[x] * (1 - q) + below[x] * q; sum[x] += (torn ? 1 - Math.abs(v * 2 - 1) : v) * share; }
      }
      for (let x = 0; x < size; x++) out[(y * size + x) * 4 + kind] = (255 * sum[x]) / whole;
    }
  });
  const t = new THREE.DataTexture(out, size, size);
  Object.assign(t, { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, magFilter: THREE.LinearFilter, minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true, anisotropy: 8, needsUpdate: true });
  return t;
}

let shared = null;
export const noisePicture = () => (shared ??= paintNoise());
