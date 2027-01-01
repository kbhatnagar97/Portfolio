// The ten figures as one picture of distances: every dot says how far it is from the edge of the letter, inside or out.
// From that a shader can stand the figures up as solid bodies, let one flow into the next, and melt them.
// A dot the edge runs through is partly inked, and how much of it is inked says where in the dot the edge lies,
// so the edge is known to a small part of a dot while the distances are worked out at the picture's own size.
import * as THREE from 'three';
import { breath } from '../../../lib/breath.js';
import { empty } from '../../../lib/painted.js';

export const CELL = { wide: 160, high: 224 }; // one figure's field, in dots of the finished picture
export const CELLS = 11; // ten figures and one empty field
// drawn this many times larger and then counted together: letters this large are drawn from their outline, not from a thickened stamp
const FINE = 3;
const INF = 1e20;
const HARDLY = 0.002; // less ink than this is none, and as little paper is none
const W = CELL.wide, H = CELL.high, DOTS = W * H;

// for every dot of a row, which marked dot is nearest (Felzenszwalb and Huttenlocher). f: what each dot already has to pay, squared
function along(f, n, from, d, v, z) {
  let k = 0;
  v[0] = 0; z[0] = -INF; z[1] = INF;
  for (let q = 1; q < n; q++) {
    let s;
    do { const p = v[k]; s = (f[q] + q * q - f[p] - p * p) / (2 * q - 2 * p); } while (s <= z[k] && --k > -1);
    k++;
    v[k] = q; z[k] = s; z[k + 1] = INF;
  }
  k = 0;
  for (let q = 0; q < n; q++) { while (z[k + 1] < q) k++; const p = v[k]; from[q] = p; d[q] = (q - p) * (q - p) + f[p]; }
}

// how far the middle of a dot is from a straight edge that covers this share of it and rises along (gx, gy). Minus: the middle is inside
function offset(gx, gy, share) {
  const long = Math.hypot(gx, gy);
  if (!long) return 0.5 - share;
  const a = Math.abs(gx) / long, b = Math.abs(gy) / long, major = Math.max(a, b), minor = Math.min(a, b), corner = (0.5 * minor) / major;
  if (share < corner) return 0.5 * (major + minor) - Math.sqrt(2 * major * minor * share);
  if (share > 1 - corner) return -0.5 * (major + minor) + Math.sqrt(2 * major * minor * (1 - share));
  return (0.5 - share) * major;
}

// the dots the edge runs through, and for each the point of the edge nearest its middle
function edgeOf(share, edge) {
  const { on, x: ex, y: ey } = edge, at = (x, y) => (x < 0 || y < 0 || x >= W || y >= H ? 0 : share[y * W + x]);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x, a = share[i], l = at(x - 1, y), r = at(x + 1, y), u = at(x, y - 1), d = at(x, y + 1);
    const other = a < HARDLY ? 1 - HARDLY : a > 1 - HARDLY ? HARDLY : NaN;
    // partly inked, or a whole dot right beside its opposite: the edge runs between the two
    const between = other > 0.5 ? Math.max(l, r, u, d) > other : Math.min(l, r, u, d) < other;
    on[i] = Number.isNaN(other) || between ? 1 : 0;
    if (!on[i]) continue;
    const gx = r - l + 0.7071 * (at(x + 1, y - 1) + at(x + 1, y + 1) - at(x - 1, y - 1) - at(x - 1, y + 1));
    const gy = d - u + 0.7071 * (at(x - 1, y + 1) + at(x + 1, y + 1) - at(x - 1, y - 1) - at(x + 1, y - 1));
    const long = Math.hypot(gx, gy) || 1, far = offset(gx, gy, a);
    ex[i] = x + (gx / long) * far;
    ey[i] = y + (gy / long) * far;
  }
}

// for every dot, the dot of the edge that is nearest: first down every column, then along every row
function nearestEdge({ on }, { f, d, v, z, from, column, paid, nearest }) {
  for (let x = 0; x < W; x++) {
    for (let y = 0; y < H; y++) f[y] = on[y * W + x] ? 0 : INF;
    along(f, H, from, d, v, z);
    for (let y = 0; y < H; y++) { column[y * W + x] = from[y]; paid[y * W + x] = d[y]; }
  }
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) f[x] = paid[y * W + x];
    along(f, W, from, d, v, z);
    for (let x = 0; x < W; x++) nearest[y * W + x] = column[y * W + from[x]] * W + from[x];
  }
}

// the nearest point of the edge that the dots around one dot of the edge know of
function pointNear(x, y, near, { on, x: ex, y: ey }) {
  const nx = near % W, ny = (near - nx) / W;
  let best = INF, found = near;
  for (let j = Math.max(0, ny - 1); j <= Math.min(H - 1, ny + 1); j++) for (let i = Math.max(0, nx - 1); i <= Math.min(W - 1, nx + 1); i++) {
    const k = j * W + i, far = on[k] ? (ex[k] - x) ** 2 + (ey[k] - y) ** 2 : INF;
    if (far < best) { best = far; found = k; }
  }
  return found;
}

// how far a dot is from the edge, in dots. Halfway between two edges a dot may have found the farther one, and a dot beside it the nearer, so it asks around
function farFrom(x, y, chosen, { x: ex, y: ey }) {
  let best = INF;
  for (let j = Math.max(0, y - 1); j <= Math.min(H - 1, y + 1); j++) for (let i = Math.max(0, x - 1); i <= Math.min(W - 1, x + 1); i++) {
    const k = chosen[j * W + i];
    best = Math.min(best, (ex[k] - x) ** 2 + (ey[k] - y) ** 2);
  }
  return Math.sqrt(best);
}

// how much of every dot a figure inks, 0 to 1
function inked(x, n, share) {
  const w = W * FINE, h = H * FINE, each = 1 / (255 * FINE * FINE);
  x.fillStyle = '#000';
  x.fillRect(0, 0, w, h);
  x.fillStyle = '#fff';
  x.fillText(String(n), w / 2, h * 0.826);
  const px = x.getImageData(0, 0, w, h).data;
  share.fill(0);
  for (let y = 0; y < h; y++) {
    const row = Math.floor(y / FINE) * W;
    for (let i = 0; i < w; i++) share[row + Math.floor(i / FINE)] += px[(y * w + i) * 4] * each;
  }
  return share;
}

// what the work needs to hold, made once for all figures
function workspace() {
  const most = Math.max(W, H), reals = (n) => new Float64Array(n), ints = (n) => new Int32Array(n);
  return {
    edge: { on: new Uint8Array(DOTS), x: new Float32Array(DOTS), y: new Float32Array(DOTS) },
    work: { f: reals(most), d: reals(most), z: reals(most + 1), v: ints(most), from: ints(most),
      column: ints(DOTS), paid: reals(DOTS), nearest: ints(DOTS), chosen: ints(DOTS) },
  };
}

// one figure's distances, in dots, minus inside. share: how much of every dot is inked
function distancesOf(share, { edge, work }, out) {
  const { nearest, chosen } = work;
  edgeOf(share, edge);
  nearestEdge(edge, work);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) chosen[y * W + x] = pointNear(x, y, nearest[y * W + x], edge);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * W + x; out[i] = farFrom(x, y, chosen, edge) * (share[i] >= 0.5 ? -1 : 1); }
  return out;
}

// the picture: distance in parts of a field's height, minus inside. The empty field is far from everything
export async function createDigits() {
  const canvas = Object.assign(document.createElement('canvas'), { width: W * FINE, height: H * FINE });
  const x = canvas.getContext('2d', { willReadFrequently: true });
  const data = new Uint16Array(DOTS * CELLS), space = workspace(), share = new Float32Array(DOTS), far = new Float32Array(DOTS);
  const nothing = THREE.DataUtils.toHalfFloat(0.5);
  x.font = `800 ${H * FINE * 0.9}px Archivo`;
  x.textAlign = 'center';
  x.textBaseline = 'alphabetic';
  for (let n = 0; n < CELLS; n++) {
    if (n < 10) distancesOf(inked(x, n, share), space, far);
    for (let cy = 0; cy < H; cy++) {
      const row = (H - 1 - cy) * W * CELLS + n * W;
      for (let cx = 0; cx < W; cx++) data[row + cx] = n < 10 ? THREE.DataUtils.toHalfFloat(far[cy * W + cx] / H) : nothing;
    }
    await breath();
  }
  empty(canvas);
  const map = new THREE.DataTexture(data, W * CELLS, H, THREE.RedFormat, THREE.HalfFloatType);
  Object.assign(map, { magFilter: THREE.LinearFilter, minFilter: THREE.LinearFilter, needsUpdate: true });
  return map;
}
