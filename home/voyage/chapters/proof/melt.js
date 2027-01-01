// The slow business of melting, counted out in time: where every drool hangs, when its drop lets go, how it falls, and the ring it leaves in the pool.
// The scroll says how far the melting has come. Time alone keeps the drops falling.
import { clamp, lerp, rng, seg, smooth } from '../../engine/clock.js';
import { ADVANCE, BASE, DRIPS, SIZE } from './gold.js';

export const SINK = 1.3; // how far the figures settle into the pool while they melt
const GRAVITY = 5.5, HANG = 0.56; // how fast a drop falls, and the part of its time it spends growing on the tip
const RING_LIFE = 5; // seconds a ring is seen

// where the drools hang under 9, 8 and 3: [which figure, how far off its middle]
const UNDER = [[-1, -0.05], [0, 0.02], [1, -0.02], [-1, 0.13], [1, 0.14], [0, -0.14], [1, -0.16]];

export function createMelt() {
  const random = rng(11), drips = UNDER.slice(0, DRIPS).map(([slot, off], i) => ({ x: (slot * ADVANCE + off) * SIZE, long: 1.5 + random() * 2.3, thick: 0.2 + random() * 0.12, rate: 0.16 + random() * 0.12, shift: random(), starts: 0.03 + i * 0.035, fallen: 0 }));
  let fallen = 0;
  return {
    drips,
    get fallen() { return fallen; },
    // melt: 0 to 1. pool: how high the pool stands, measured from the middle of the figures. Writes into the gold's own lists
    set(u, melt, time, pool) {
      drips.forEach((d, i) => {
        const on = smooth(seg(melt, d.starts, d.starts + 0.12)), long = d.long * smooth(seg(melt, d.starts, 0.75)) * (0.9 + 0.1 * Math.sin(time * 0.3 + i)), top = BASE + 0.55, tip = Math.max(pool + 0.1, BASE - long), r = d.thick * (0.55 + 0.45 * on) * on;
        u.tips.value[i].set(d.x, top, tip, r);
        const turns = time * d.rate + d.shift, phase = turns % 1, room = Math.max(0, tip - pool), lands = Math.sqrt((2 * room) / GRAVITY) * d.rate, drop = u.drops.value[i], ring = u.rings.value[i];
        if (phase < HANG) { // it swells on the tip and stretches away from it
          const k = phase / HANG;
          drop.set(d.x, tip - r * (0.25 + 1.5 * smooth(seg(k, 0.45, 1))), r * 1.3 * smooth(seg(k, 0, 0.7)), 1 + 0.25 * smooth(seg(k, 0.6, 1)));
        } else {
          const t = (phase - HANG) / d.rate, y = tip - r * 1.75 - 0.5 * GRAVITY * t * t;
          drop.set(d.x, y, y > pool - r ? r * 1.2 : 0, 1.25 + Math.min(0.5, GRAVITY * t * 0.1));
        }
        // the ring of the drop that landed last
        const since = ((phase - HANG - lands + 1) % 1) / d.rate, whole = Math.floor(turns - HANG - lands);
        ring.set(d.x, 0, since, on * clamp(1 - since / RING_LIFE) * 0.16);
        if (on > 0.5 && whole > d.fallen) { fallen += d.fallen ? whole - d.fallen : 1; d.fallen = whole; }
      });
    },
  };
}
export const poolAt = (melt) => lerp(BASE - 4.2, BASE + 1.5, smooth(melt));
