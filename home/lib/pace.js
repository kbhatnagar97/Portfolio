// Keeps it smooth: when pictures take too long, paint fewer pixels, and go back up when there is room.
const STEPS = [2, 1.75, 1.5, 1.25, 1, 0.82, 0.66];
const SETTLE = 45; // pictures to watch before deciding. The first few seconds, while things load, do not count
const LATE = 21, EASY = 17.6, HOPELESS = 34; // milliseconds a picture, on average. Past the last one it goes down two steps at once
const REST_MS = 20000; // how long to leave it alone after a change that did not help
const SLOWER = 1.15; // and after that it has to get this much slower still before we try again, or it would go down and up for ever

// start: the step to begin with. top: the sharpest one it may ever reach
export function createPace({ start = 2, top: sharpest = 0 } = {}) {
  let top = sharpest; // the sharpest step still worth trying
  let at = start, seen = -90, average = 16, before = null, usual = 0, quietUntil = 0, now = 0, good = 0;
  const go = (to) => { at = to; seen = 0; good = 0; return true; };

  // called with the time since the last picture. Gives back true when the size of the picture has to change
  const pace = (real) => {
    if (real > 200) return false; // the page was away, not slow
    now += real;
    if (++seen < 0) return false;
    average += (real - average) * 0.06;
    if (seen < SETTLE) return false;
    if (before !== null) {
      // a browser that saves power shows 30 pictures a second whatever we do. Then fewer pixels only cost sharpness
      const helped = average < before * 0.88;
      before = null;
      if (!helped) { quietUntil = now + REST_MS; usual = average; top = Math.max(sharpest, at - 1); return go(Math.max(sharpest, at - 1)); }
    }
    if (now < quietUntil) return false;
    if (average < LATE) usual = 0;
    if (average > Math.max(LATE, usual * SLOWER) && at < STEPS.length - 1) { before = average; top = at + 1; return go(Math.min(STEPS.length - 1, at + (average > HOPELESS ? 2 : 1))); }
    good = average < EASY ? good + 1 : 0;
    if (good > 240 && at > top) return go(at - 1);
    return false;
  };
  Object.defineProperty(pace, 'step', { get: () => STEPS[at] });
  return pace;
}
