// Four kinds of cloud in one tiling picture: soft, torn, threads, grains. Made once and shared
import * as THREE from 'three';
import { rng } from './kit.js';

function paintNoise(size = 512) {
  const random = rng(77), out = new Uint8Array(size * size * 4);
  const lattice = (n) => { const g = new Float32Array(n * n); for (let i = 0; i < g.length; i++) g[i] = random(); return g; };
  const value = (g, nx, ny, x, y) => {
    const X = x * nx, Y = y * ny, i = Math.floor(X), j = Math.floor(Y), a = X - i, b = Y - j, n = Math.sqrt(g.length);
    const p = a * a * (3 - 2 * a), q = b * b * (3 - 2 * b), at = (c, d) => g[(d % ny) * n + (c % nx)];
    return (at(i, j) * (1 - p) + at(i + 1, j) * p) * (1 - q) + (at(i, j + 1) * (1 - p) + at(i + 1, j + 1) * p) * q;
  };
  const layers = (nx, ny, count) => Array.from({ length: count }, (_, k) => { const m = 2 ** k; return [lattice(Math.max(nx, ny) * m), nx * m, ny * m, 0.5 ** k]; });
  const soft = layers(5, 5, 6), torn = layers(7, 7, 6), thread = layers(4, 24, 4), grain = layers(40, 40, 3);
  const sum = (set, x, y, shape = (v) => v) => { let s = 0, w = 0; for (const [g, nx, ny, a] of set) { s += shape(value(g, nx, ny, x, y)) * a; w += a; } return s / w; };
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const X = x / size, Y = y / size, k = (y * size + x) * 4;
    out[k] = 255 * sum(soft, X, Y);
    out[k + 1] = 255 * sum(torn, X, Y, (v) => 1 - Math.abs(v * 2 - 1));
    out[k + 2] = 255 * sum(thread, X, Y);
    out[k + 3] = 255 * sum(grain, X, Y);
  }
  const t = new THREE.DataTexture(out, size, size);
  Object.assign(t, { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, magFilter: THREE.LinearFilter, minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true, anisotropy: 8, needsUpdate: true });
  return t;
}

let shared = null;
export const noisePicture = () => (shared ??= paintNoise());
