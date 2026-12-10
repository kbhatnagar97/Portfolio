// Game time against real time. A slow motion moment, such as a crash, slows the simulation, the world's animations and
// the cameras together: the engine loop advances this clock once a frame with the real frame time and hands the scaled
// time on, so most readers never call timeScale() themselves.

const EASE_IN_S = 0.08; // into slow motion almost at once, so the hit itself plays slowly
const EASE_OUT_S = 0.35; // and back to full speed smoothly

// doubles on an object: a module variable holding a double is boxed again on every write
const clock = { scale: 1, slow: 1, left: 0, held: 0 };

/** The share of real time the game runs at now: 1 normally, down to the slow motion scale during a slow motion moment. */
export const timeScale = (): number => clock.scale;

/** Slow motion for seconds of real time at scale (0.25 is four times slower); a call during one extends and deepens it. */
export const setSlowMo = (seconds: number, scale: number): void => {
  if (clock.left <= 0) clock.held = 0;
  clock.left = Math.max(clock.left, seconds);
  clock.slow = Math.min(clock.slow, Math.min(1, Math.max(0.05, scale)));
};

/** Ends any slow motion at once: a restart, a rewind or a seek. */
export const resetTime = (): void => {
  clock.scale = 1;
  clock.slow = 1;
  clock.left = 0;
  clock.held = 0;
};

/** Once a frame, from the engine loop: advances the slow motion by realDt seconds and returns the game seconds it covers. */
export const advanceTime = (realDt: number): number => {
  if (clock.left <= 0) {
    clock.scale = 1;
    clock.slow = 1;
    return realDt;
  }
  clock.left = Math.max(0, clock.left - realDt);
  clock.held += realDt;
  const depth = Math.min(1, clock.held / EASE_IN_S, clock.left / EASE_OUT_S);
  const eased = depth * depth * (3 - 2 * depth);
  clock.scale = 1 + (clock.slow - 1) * eased;
  return realDt * clock.scale;
};
