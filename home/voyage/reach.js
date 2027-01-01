// How far the hand scrolls for one screen of the road. A stop with `slow: 1.3` in story.js takes 1.3 times the scroll, and nothing that happens in it has to change.
import { lerp } from './engine/clock.js';

export function createReach(plan) {
  const knots = [{ road: 0, scroll: 0 }], add = (screens, slow) => { const { road, scroll } = knots.at(-1); knots.push({ road: road + screens, scroll: scroll + screens * slow }); };
  for (const { len, travel, slow } of plan) { add(len, slow); add(travel, 1); }
  // before the first knot and after the last one, a screen is a screen
  const read = (from, to) => (v) => {
    const i = knots.findIndex((k) => k[from] > v);
    if (i <= 0) { const end = i ? knots.at(-1) : knots[0]; return end[to] + v - end[from]; }
    const a = knots[i - 1], b = knots[i];
    return lerp(a[to], b[to], (v - a[from]) / (b[from] - a[from]));
  };
  return { roadAt: read('scroll', 'road'), scrollAt: read('road', 'scroll') };
}
