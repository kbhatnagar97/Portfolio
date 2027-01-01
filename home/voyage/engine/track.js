// A track is a value written down at a few moments and read at any moment in between.
// It passes through every key, never overshoots, and never jerks: the same curve runs across the whole page.
//   keys: [{ t: 0, fov: 28 }, { t: 1.2, fov: 40, rest: true }]     rest: come to a stop there
// A key may leave a channel out, then the curve runs straight past it.
import * as THREE from 'three';

const flat = (value) => (typeof value === 'string' ? new THREE.Color(value).toArray() : typeof value === 'number' ? [value] : [...value]);

export function createTrack(keys, channel, fallback) {
  const known = keys.filter((k) => k[channel] !== undefined).sort((a, b) => a.t - b.t);
  if (!known.length) known.push({ t: 0, [channel]: fallback });
  const T = known.map((k) => k.t), P = known.map((k) => flat(k[channel])), wide = P[0].length, n = T.length, out = new Array(wide).fill(0);
  // how steep the curve is at every key
  const M = P.map((p, i) => p.map((v, c) => {
    if (known[i].rest || i === 0 || i === n - 1) return 0;
    const h0 = Math.max(1e-6, T[i] - T[i - 1]), h1 = Math.max(1e-6, T[i + 1] - T[i]), d0 = (v - P[i - 1][c]) / h0, d1 = (P[i + 1][c] - v) / h1;
    if (d0 * d1 <= 0) return 0;
    const steep = (d0 * h1 + d1 * h0) / (h0 + h1), most = 3 * Math.min(Math.abs(d0), Math.abs(d1));
    return Math.sign(steep) * Math.min(Math.abs(steep), most);
  }));
  let last = 0;

  // gives back the same list every time, so copy it if you keep it
  return (t) => {
    if (t <= T[0]) return P[0];
    if (t >= T[n - 1]) return P[n - 1];
    if (t < T[last] || t >= T[last + 1]) { last = 0; while (t >= T[last + 1]) last++; }
    const h = T[last + 1] - T[last], u = (t - T[last]) / h, u2 = u * u, u3 = u2 * u, a = 2 * u3 - 3 * u2 + 1, b = u3 - 2 * u2 + u, c = 3 * u2 - 2 * u3, d = u3 - u2;
    for (let i = 0; i < wide; i++) out[i] = a * P[last][i] + b * h * M[last][i] + c * P[last + 1][i] + d * h * M[last + 1][i];
    return out;
  };
}
