// The ten figures as one picture of distances: every dot says how far it is from the edge of the letter, inside or out.
// From that a shader can stand the figures up as solid bodies, let one flow into the next, and melt them.
import * as THREE from 'three';

export const CELL = { wide: 160, high: 224 }; // one figure's field, in dots of the finished picture
export const CELLS = 11; // ten figures and one empty field
const FINE = 3; // drawn this many times larger, so the edge is known to a third of a dot
const INF = 1e20;

// how far every dot of a row is from the nearest marked dot, squared (Felzenszwalb and Huttenlocher)
function along(f, n, d, v, z) {
  let k = 0;
  v[0] = 0; z[0] = -INF; z[1] = INF;
  for (let q = 1; q < n; q++) {
    let s;
    do { const p = v[k]; s = (f[q] + q * q - f[p] - p * p) / (2 * q - 2 * p); } while (s <= z[k] && --k > -1);
    k++;
    v[k] = q; z[k] = s; z[k + 1] = INF;
  }
  k = 0;
  for (let q = 0; q < n; q++) { while (z[k + 1] < q) k++; const p = v[k]; d[q] = (q - p) * (q - p) + f[p]; }
}
function distances(marked, w, h) {
  const out = new Float64Array(w * h), most = Math.max(w, h), f = new Float64Array(most), d = new Float64Array(most), v = new Int32Array(most), z = new Float64Array(most + 1);
  for (let i = 0; i < w * h; i++) out[i] = marked[i] ? 0 : INF;
  for (let x = 0; x < w; x++) { for (let y = 0; y < h; y++) f[y] = out[y * w + x]; along(f, h, d, v, z); for (let y = 0; y < h; y++) out[y * w + x] = d[y]; }
  for (let y = 0; y < h; y++) { for (let x = 0; x < w; x++) f[x] = out[y * w + x]; along(f, w, d, v, z); for (let x = 0; x < w; x++) out[y * w + x] = Math.sqrt(d[x]); }
  return out;
}

// the picture: distance in parts of a field's height, minus inside. The empty field is far from everything
export function createDigits() {
  const w = CELL.wide * FINE, h = CELL.high * FINE, canvas = Object.assign(document.createElement('canvas'), { width: w, height: h }), x = canvas.getContext('2d', { willReadFrequently: true });
  const data = new Uint16Array(CELL.wide * CELL.high * CELLS), ink = new Uint8Array(w * h), paper = new Uint8Array(w * h);
  x.font = `800 ${h * 0.9}px Archivo`;
  x.textAlign = 'center';
  x.textBaseline = 'alphabetic';
  for (let n = 0; n < CELLS; n++) {
    x.fillStyle = '#000';
    x.fillRect(0, 0, w, h);
    x.fillStyle = '#fff';
    if (n < 10) x.fillText(String(n), w / 2, h * 0.826);
    const px = x.getImageData(0, 0, w, h).data;
    for (let i = 0; i < w * h; i++) { ink[i] = px[i * 4] > 127 ? 1 : 0; paper[i] = 1 - ink[i]; }
    const out = distances(ink, w, h), into = distances(paper, w, h);
    for (let cy = 0; cy < CELL.high; cy++) for (let cx = 0; cx < CELL.wide; cx++) {
      let sum = 0;
      for (let j = 0; j < FINE; j++) for (let i = 0; i < FINE; i++) { const k = (cy * FINE + j) * w + cx * FINE + i; sum += out[k] - into[k]; }
      const far = n < 10 ? sum / (FINE * FINE) / h : 0.5;
      data[(CELL.high - 1 - cy) * CELL.wide * CELLS + n * CELL.wide + cx] = THREE.DataUtils.toHalfFloat(far);
    }
  }
  const map = new THREE.DataTexture(data, CELL.wide * CELLS, CELL.high, THREE.RedFormat, THREE.HalfFloatType);
  Object.assign(map, { magFilter: THREE.LinearFilter, minFilter: THREE.LinearFilter, needsUpdate: true });
  return map;
}
