// Digital clay. Beak, feet and accessories are described as distance fields, which blend like soft
// clay, and turned into smooth meshes with surface nets.
import { clamp, mix, smoothstep } from './math.js';
import { breath } from '../breath.js';

import * as T from 'three';

export const smoothUnion = (a, b, k) => { const h = clamp(0.5 + 0.5 * (b - a) / k); return mix(b, a, h) - k * h * (1 - h); };
export const smoothCut = (a, cutter, k) => -smoothUnion(-a, cutter, k);

export const ellipsoid = (x, y, z, c, r) => {
  const px = (x - c[0]) / r[0], py = (y - c[1]) / r[1], pz = (z - c[2]) / r[2];
  const k0 = Math.hypot(px, py, pz);
  const k1 = Math.hypot(px / r[0], py / r[1], pz / r[2]);
  return k1 < 1e-6 ? -Math.min(...r) : k0 * (k0 - 1) / k1;
};

/** A limb: spheres of changing size swept along a list of [x, y, z, radius] points. Use k = 0 for finely sampled curves. */
export function limb(points, k = 0.03) {
  return (x, y, z) => {
    let d = 1e9;
    for (let i = 0; i + 1 < points.length; i++) {
      const [ax, ay, az, ra] = points[i], [bx, by, bz, rb] = points[i + 1];
      const dx = bx - ax, dy = by - ay, dz = bz - az;
      const h = clamp(((x - ax) * dx + (y - ay) * dy + (z - az) * dz) / (dx * dx + dy * dy + dz * dz || 1));
      const e = smoothstep(0, 1, h);
      const seg = Math.hypot(x - ax - dx * h, y - ay - dy * h, z - az - dz * h) - mix(ra, rb, e);
      d = !i ? seg : k ? smoothUnion(d, seg, k) : Math.min(d, seg);
    }
    return d;
  };
}

/** The surface where `field` is zero, as a smooth indexed mesh inside the box lo to hi. */
export async function sculpt(field, lo, hi, cell) {
  const n = [0, 1, 2].map(i => Math.ceil((hi[i] - lo[i]) / cell) + 1);
  const at = (i, j, k) => i + n[0] * (j + n[1] * k);
  const value = new Float32Array(n[0] * n[1] * n[2]);
  for (let k = 0; k < n[2]; k++) {
    for (let j = 0; j < n[1]; j++) for (let i = 0; i < n[0]; i++) value[at(i, j, k)] = field(lo[0] + i * cell, lo[1] + j * cell, lo[2] + k * cell);
    await breath();
  }

  const vertexOf = new Int32Array(value.length).fill(-1);
  const position = [], index = [];
  const edges = [[0, 1], [0, 2], [0, 4], [1, 3], [1, 5], [2, 3], [2, 6], [3, 7], [4, 5], [4, 6], [5, 7], [6, 7]];
  for (let k = 0; k < n[2] - 1; k++) for (let j = 0; j < n[1] - 1; j++) for (let i = 0; i < n[0] - 1; i++) {
    const corner = c => value[at(i + (c & 1), j + (c >> 1 & 1), k + (c >> 2 & 1))];
    let crossings = 0, sx = 0, sy = 0, sz = 0;
    for (const [a, b] of edges) {
      const va = corner(a), vb = corner(b);
      if (va < 0 === vb < 0) continue;
      const t = va / (va - vb);
      sx += mix(a & 1, b & 1, t); sy += mix(a >> 1 & 1, b >> 1 & 1, t); sz += mix(a >> 2 & 1, b >> 2 & 1, t);
      crossings++;
    }
    if (!crossings) continue;
    vertexOf[at(i, j, k)] = position.length / 3;
    position.push(lo[0] + (i + sx / crossings) * cell, lo[1] + (j + sy / crossings) * cell, lo[2] + (k + sz / crossings) * cell);
  }

  const quad = (a, b, c, d, flip) => {
    if (a < 0 || b < 0 || c < 0 || d < 0) return;
    if (flip) index.push(a, c, b, a, d, c); else index.push(a, b, c, a, c, d);
  };
  for (let k = 1; k < n[2] - 1; k++) for (let j = 1; j < n[1] - 1; j++) for (let i = 1; i < n[0] - 1; i++) {
    const inside = value[at(i, j, k)] < 0;
    if (inside !== value[at(i + 1, j, k)] < 0) quad(vertexOf[at(i, j - 1, k - 1)], vertexOf[at(i, j, k - 1)], vertexOf[at(i, j, k)], vertexOf[at(i, j - 1, k)], !inside);
    if (inside !== value[at(i, j + 1, k)] < 0) quad(vertexOf[at(i - 1, j, k - 1)], vertexOf[at(i - 1, j, k)], vertexOf[at(i, j, k)], vertexOf[at(i, j, k - 1)], !inside);
    if (inside !== value[at(i, j, k + 1)] < 0) quad(vertexOf[at(i - 1, j - 1, k)], vertexOf[at(i, j - 1, k)], vertexOf[at(i, j, k)], vertexOf[at(i - 1, j, k)], !inside);
  }

  const normal = new Float32Array(position.length);
  const e = cell * 0.25;
  for (let v = 0; v < position.length; v += 3) {
    if (v % 192 === 0) await breath();
    // Slide each vertex onto the true surface, then take the normal there: no facets, no wobble.
    for (let pass = 0; pass < 3; pass++) {
      const [x, y, z] = [position[v], position[v + 1], position[v + 2]];
      const g = [field(x + e, y, z) - field(x - e, y, z), field(x, y + e, z) - field(x, y - e, z), field(x, y, z + e) - field(x, y, z - e)];
      const l = Math.hypot(...g) || 1;
      if (pass < 2) {
        const step = clamp(field(x, y, z) / (l / (2 * e)), -cell, cell);
        for (let a = 0; a < 3; a++) position[v + a] -= g[a] / l * step;
      } else for (let a = 0; a < 3; a++) normal[v + a] = g[a] / l;
    }
  }

  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.BufferAttribute(new Float32Array(position), 3));
  geometry.setAttribute('normal', new T.BufferAttribute(normal, 3));
  geometry.setIndex(index);
  return geometry;
}

/** A smooth curve through evenly spaced values, read at t from -0.9 to 0.9 and level beyond. */
function through(values) {
  const last = values.length - 1, at = i => values[clamp(i, 0, last)];
  return t => {
    const s = clamp((t + 0.9) / 1.8) * last, i = Math.min(Math.floor(s), last - 1), f = s - i;
    const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    return b + 0.5 * f * (c - a + f * (2 * a - 5 * b + 4 * c - d + f * (3 * (b - c) + d - a)));
  };
}

/**
 * A rounded form given by the outline measured from a drawing: half width, front and back at seven
 * heights from bottom to top. Returns the surface point in any direction from its middle.
 */
export function outlineForm({ height, width, front, back, power = 2.3, ends = 2.5 }) {
  const w = through(width), f = through(front), b = through(back), mean = 2 / (power + ends);
  // 1 on the outline, less inside, and very nearly in step with the way out from the middle, so dividing by it lands close to 1 at once
  const reach = (x, y, z) => {
    const t = y / height;
    return (Math.abs(x / w(t)) ** power + Math.abs(z / (z > 0 ? f(t) : b(t))) ** power + Math.abs(t) ** ends) ** mean;
  };
  return d => {
    let near = 0, far = 2, r = 1;
    for (let i = 0; i < 40; i++) {
      const k = reach(d[0] * r, d[1] * r, d[2] * r);
      if (Math.abs(k - 1) < 1e-7) break;
      if (k < 1) near = r; else far = r;
      r /= k;
      if (r <= near || r >= far) r = (near + far) / 2;
    }
    return [d[0] * r, d[1] * r, d[2] * r];
  };
}
