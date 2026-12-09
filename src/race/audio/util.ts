// Copied from src/site/audio/core.ts (db line 4, reap lines 137 to 148, seeded lines 218 to 223, guarded lines 241 to 258).
// Importing that module would pull the site's themes, its debug global and, through sfx.ts, gsap and Lenis into the race.

export const db = (v: number) => 10 ** (v / 20);

// WebKit keeps finished nodes alive while they are connected
export const reap = (srcs: AudioScheduledSourceNode[], nodes: AudioNode[], done?: () => void) => {
  let left = srcs.length;
  srcs.forEach(
    (s) =>
      (s.onended = () => {
        if (--left > 0) return;
        nodes.forEach((n) => n.disconnect());
        done?.();
      }),
  );
};

export const seeded = (a: number) => () => {
  a = (a + 0x6d2b79f5) | 0;
  let t = Math.imul(a ^ (a >>> 15), 1 | a);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

// Sound must never break the lap: a throwing audio call becomes a no op that returns its fallback
export function guarded<T extends object>(o: T, fallback: Partial<Record<keyof T, () => unknown>> = {}): T {
  (Object.keys(o) as (keyof T)[]).forEach((k) => {
    const d = Object.getOwnPropertyDescriptor(o, k);
    if (!d || typeof d.value !== 'function') return;
    const f = d.value as (...a: unknown[]) => unknown;
    d.value = (...a: unknown[]) => {
      try {
        return f.apply(o, a);
      } catch (e) {
        if (import.meta.env.DEV) console.warn('[race audio]', e);
        return fallback[k]?.();
      }
    };
    Object.defineProperty(o, k, d);
  });
  return o;
}
