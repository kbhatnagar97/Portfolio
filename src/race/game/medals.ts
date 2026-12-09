// Medals from the simulated reference lap T_A (gdd 6.5): the same on every device, whether or not Kshitij's lap exists.
import type { TMedal } from '../contracts';

// gdd 5.10 tunes Bronze on the casual battery: a notch a second laps at T_A × 1.397 on the real simulation, not the
// pace model's 1.35, so Bronze sits at 1.40 for 7 of 10 casual laps; at the 1.36 of gdd 6.5 it is 6 of 10, and a held
// Cruise lap (T_A × 1.158) earns Bronze and misses Silver either way (GAME/notes/game.md, polish pass 2026-12-09)
export const MEDAL_RATIOS = [1.4, 1.12, 1.04] as const; // bronze, silver, gold; author is under T_A
export const MEDAL_ORDER: readonly TMedal[] = ['none', 'bronze', 'silver', 'gold', 'author'];

/** Bronze, silver and gold rounded up to the whole second, then T_A itself. */
export const medalThresholds = (lapMs: number): [number, number, number, number] => [
  Math.ceil((lapMs * MEDAL_RATIOS[0]) / 1000) * 1000,
  Math.ceil((lapMs * MEDAL_RATIOS[1]) / 1000) * 1000,
  Math.ceil((lapMs * MEDAL_RATIOS[2]) / 1000) * 1000,
  lapMs,
];

/** The best medal a lap time earns: at or under a threshold, and strictly under T_A for Author. */
export const medalFor = (ms: number, thresholds: readonly number[]): TMedal =>
  ms < thresholds[3] ? 'author' : ms <= thresholds[2] ? 'gold' : ms <= thresholds[1] ? 'silver' : ms <= thresholds[0] ? 'bronze' : 'none';

export const medalRank = (medal: TMedal) => MEDAL_ORDER.indexOf(medal);
