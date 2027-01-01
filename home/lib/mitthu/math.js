// Small vector and shaping helpers shared by the sculpting code. Vectors are plain [x, y, z] arrays.

export const clamp = (x, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, x));
export const mix = (a, b, t) => a + (b - a) * t;
export const smoothstep = (lo, hi, x) => { const t = clamp((x - lo) / (hi - lo)); return t * t * (3 - 2 * t); };

export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const scale = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const length = a => Math.hypot(a[0], a[1], a[2]);
export const normalize = a => { const l = length(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const lerp = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
export const distance = (a, b) => length(sub(a, b));

/** The part of `v` that lies flat against a surface with normal `n`. */
export const tangent = (v, n) => sub(v, scale(n, dot(v, n)));

const FACES = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
/** The directions to the corners of an even grid on each of the six faces of a ball, row by row: the skin a coat is layered over. */
export function gridDirections(detail) {
  const list = [];
  for (const face of FACES) {
    const u = Math.abs(face[1]) > 0.5 ? [1, 0, 0] : normalize(cross([0, 1, 0], face)), v = cross(face, u);
    for (let j = 0; j <= detail; j++) for (let i = 0; i <= detail; i++) {
      const a = Math.tan((i / detail * 2 - 1) * Math.PI / 4), b = Math.tan((j / detail * 2 - 1) * Math.PI / 4);
      list.push(normalize(add(face, add(scale(u, a), scale(v, b)))));
    }
  }
  return list;
}

/** A repeatable number between 0 and 1 for a direction. */
export const speckle = d => { const s = Math.sin(d[0] * 127.1 + d[1] * 311.7 + d[2] * 74.7) * 43758.5453; return s - Math.floor(s); };

/** A repeatable random number source, so every visit draws the same bird. */
export function seeded(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** '#RRGGBB' as linear light, which is what the shaders work in. */
export function linear(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [n >> 16 & 255, n >> 8 & 255, n & 255].map(v => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
}

/** A damped spring that settles on `target`. Drives every soft follow-through in the rig. */
export class Spring {
  constructor(value = 0, stiffness = 120, damping = 14) {
    this.value = value; this.target = value; this.velocity = 0;
    this.stiffness = stiffness; this.damping = damping;
  }
  step(dt) {
    // Short fixed steps keep stiff springs stable when a frame arrives late.
    for (let left = Math.min(dt, 0.1); left > 0; left -= 1 / 240) {
      const h = Math.min(left, 1 / 240);
      this.velocity += ((this.target - this.value) * this.stiffness - this.velocity * this.damping) * h;
      this.value += this.velocity * h;
    }
    return this.value;
  }
}
