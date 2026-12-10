// The journey lap's clock. The page's progress is race time at a steady rate, and the car covers the lap at a real pace
// for that time: flat out on the straights, braking toward every apex and pulling away after it. So an even scroll
// brakes for the corners and runs fast on the Strip, and every car the script places follows the same pace.
const STEP_S = 1 / 60;
/** m/s, 317 km/h on the Strip. */
export const TOP_MS = 88;
const BRAKE = 24; // m/s², softer than a real car so the braking zones read on screen
const EXIT = 8.5; // m/s² out of a corner
const LAUNCH = 10; // m/s² off the grid

/** What the pace reads of a lap: its length, its corners and how s wraps; the race track and its design data both fit. */
export interface IPaceLap {
  readonly length: number;
  readonly corners: readonly { readonly markerS: number; readonly apexS: number | null; readonly apexKmh: number | null }[];
  wrap(s: number): number;
}

export interface ITimeline {
  /** Metres from the player's grid slot to the line. */
  readonly finishM: number;
  /** Race seconds from the start to the line. */
  readonly finishT: number;
  /** Race seconds at drive progress p: the lap up to finishAt, the stop beyond the line after it. */
  time(p: number): number;
  /** Metres from the player's grid slot at race time t on the lap's pace; past the line the car slows to a stop. */
  metres(t: number): number;
  /** Race time at which the pace reaches m metres. */
  timeOf(m: number): number;
  /** The pace's speed at race time t, m/s. */
  speed(t: number): number;
  /** The lap point m metres past the player's grid slot. */
  s(m: number): number;
}

/** The fastest the lap allows at each metre of s: flat out, braking toward each apex and accelerating away from it. */
const speedLimits = (track: IPaceLap) => {
  const count = Math.ceil(track.length);
  const limits = new Float32Array(count).fill(TOP_MS);
  for (const corner of track.corners) {
    if (corner.apexKmh === null) continue;
    const apex = corner.apexS ?? corner.markerS;
    const v2 = (corner.apexKmh / 3.6) ** 2;
    for (let i = 0; i < count; i++) {
      const v = Math.sqrt(v2 + Math.min(2 * BRAKE * track.wrap(apex - i), 2 * EXIT * track.wrap(i - apex)));
      if (v < limits[i]) limits[i] = v;
    }
  }
  return limits;
};

/** Metres covered every STEP_S from a standing start at startS until untilM. */
const drive = (track: IPaceLap, limits: Float32Array, startS: number, untilM: number) => {
  const metres = [0];
  let m = 0;
  for (let t = STEP_S; m < untilM; t += STEP_S) {
    m += Math.min(limits[Math.floor(track.wrap(startS + m)) % limits.length], LAUNCH * t) * STEP_S;
    metres.push(m);
  }
  return Float32Array.from(metres);
};

/** finishAt: the progress at which the car crosses the line; the rest of the progress brings it to a stop. */
export const createTimeline = (track: IPaceLap, startS: number, finishAt: number): ITimeline => {
  const finishM = track.wrap(-startS) + track.length;
  const table = drive(track, speedLimits(track), startS, finishM);
  const last = table.length - 1;

  /** The first sample at or past m. */
  const search = (m: number) => {
    let lo = 0;
    let hi = last;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (table[mid] < m) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  };
  const sampled = (t: number) => {
    const k = Math.max(0, t / STEP_S);
    const i = Math.min(last - 1, Math.floor(k));
    return table[i] + (table[i + 1] - table[i]) * (k - i);
  };
  const timeOf = (m: number) => {
    const i = search(m);
    if (i === 0) return 0;
    return (i - 1 + (m - table[i - 1]) / (table[i] - table[i - 1] || 1)) * STEP_S;
  };

  const finishT = timeOf(finishM);
  const lineSpeed = (finishM - sampled(finishT - 0.1)) / 0.1;
  // the progress past the line is this much race time; braking evenly through it keeps the speed continuous at the line
  const stopT = (finishT * (1 - finishAt)) / finishAt;
  const decel = lineSpeed / stopT;

  const metres = (t: number) => {
    if (t <= finishT) return sampled(t);
    const after = Math.min(t - finishT, stopT);
    return finishM + lineSpeed * after - 0.5 * decel * after * after;
  };

  return {
    finishM,
    finishT,
    time: (p) => (Math.min(1, Math.max(0, p)) / finishAt) * finishT,
    metres,
    timeOf,
    speed: (t) => (metres(t + 0.05) - metres(t - 0.05)) / 0.1,
    s: (m) => track.wrap(startS + m),
  };
};
