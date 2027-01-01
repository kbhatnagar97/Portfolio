// Time on this page is scroll. A chapter's clock counts screens since it began, and everything it does is read off that clock.
export const TAU = Math.PI * 2;
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const lerp = (a, b, t) => a + (b - a) * t;

export const linear = (t) => t;
export const smooth = (t) => t * t * (3 - 2 * t);
export const smoother = (t) => t * t * t * (t * (t * 6 - 15) + 10);
export const easeIn = (t) => t * t * t;
export const easeOut = (t) => 1 - (1 - t) ** 3;
export const easeOutLong = (t) => 1 - (1 - t) ** 5;
export const swing = (t) => 1 + 2.2 * (t - 1) ** 3 + 1.2 * (t - 1) ** 2; // goes a little too far, then settles

// where v stands between a and b, from 0 to 1, or between two other numbers
export const seg = (v, a, b) => clamp((v - a) / (b - a));
export const fit = (v, a, b, from, to, ease = smooth) => lerp(from, to, ease(seg(v, a, b)));
// 0, up to 1, holds, and back to 0
export const during = (v, inFrom, inTo, outFrom, outTo, ease = smooth) => ease(seg(v, inFrom, inTo)) * (1 - ease(seg(v, outFrom, outTo)));

// moves toward a goal, the same however many pictures a second are shown
export const damp = (v, to, rate, dt) => to + (v - to) * Math.exp(-rate * dt);

// the same pretend chance every time
export const rng = (seed) => () => {
  seed = (seed + 0x6d2b79f5) >>> 0;
  let t = seed;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

// slow, never repeating, between -1 and 1. For breathing cameras and floating things
export const drift = (t, seed = 0) => (Math.sin(t * 0.63 + seed * 12.9) + Math.sin(t * 0.41 + seed * 7.3 + 1.7) + Math.sin(t * 0.97 + seed * 3.1 + 4.2) * 0.5) / 2.5;

// Something with weight on a spring. hertz: how quick, damping: 1 stops dead and less swings, eager: how hard it starts
export function createSpring({ hertz = 1.35, damping = 0.5, eager = 1.25, size = 1 } = {}) {
  const k1 = damping / (Math.PI * hertz), k2 = 1 / (TAU * hertz) ** 2, k3 = (eager * damping) / (TAU * hertz);
  const at = new Float64Array(size), speed = new Float64Array(size), before = new Float64Array(size);
  return {
    at, speed,
    jump(to) { for (let i = 0; i < size; i++) { at[i] = before[i] = to[i]; speed[i] = 0; } },
    step(to, dt) {
      if (dt <= 0) return at;
      const safe = Math.max(k2, (dt * dt) / 2 + (dt * k1) / 2, dt * k1);
      for (let i = 0; i < size; i++) {
        const goalSpeed = (to[i] - before[i]) / dt;
        before[i] = to[i];
        at[i] += dt * speed[i];
        speed[i] += (dt * (to[i] + k3 * goalSpeed - at[i] - k1 * speed[i])) / safe;
      }
      return at;
    },
  };
}
