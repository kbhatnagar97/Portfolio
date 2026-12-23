// The pace director: a race that hands the visitor a pass every few seconds, from Turn 1 to the leader on the final
// straight. Each race place has a catch point, a race distance of the player's spaced evenly in time on a casual lap;
// the rival in that place keeps a lead that shrinks toward it, and from it, with the player close behind, pulls off the
// line, slowing, to let the player by. Places, not cars, carry the points, so no rival waits behind another. A rival
// far ahead of its plan holds under the player's speed, and a passed rival never comes back past a car on the move.
// Nothing here allocates per step.
import type { ICarState, ITrack } from '../contracts';
import type { IAssistQuery, ILine } from './line';
import type { IRivalDriver } from './rival';

const CASUAL = { factor: 0.88, accel: 7 }; // a visitor's lap on Assisted: corner share, m/s² out of a corner
const FIRST_CATCH_S = 5.5; // the car in last but one place, caught on the run to Turn 1
const LEADER_LEFT_S = 6; // the leader is caught with this long to go, on the final straight
const CATCH_SLOPE = 0.2; // metres of lead a rival keeps per metre of the player's run still to its catch point
const LEAD_CAP_M = 160;
const GAIN = { close: 1 / 15, far: 1 / 45 }; // pace per metre of lead under the plan, so the player is never held up, and over it
const PACE_MIN = 0.72;
const PACE_MAX = 1.3;
const PACE_EASE = 1.2; // per second
const FACTOR_MAX = 0.95;
const GIVE_EARLY_M = 150; // a rival this close to its catch point gives way
const GIVE_LOOK_M = 80; // to a player this close behind: aside before the player arrives, so the line stays clear
const HOLD_OVER_M = 30; // a rival this far ahead of its plan holds under the player's speed, too far off to hold it up
const HOLD_SHARE = 0.85;
const BEHIND_M = 30; // a passed rival stays this far back
const BEHIND_PACE = 0.85;
const ADRIFT_M = 260; // over several laps a passed car this far back picks up, or the player would lap it
const ADRIFT_PACE = 1.24;
const MOVING_MS = 20; // a player slower than this, spun or crawling, is passed again
const CAP_MIN_MS = 15;

export interface IPaceDirector {
  /** By race place, 0 the leader: the player's race distance at which the car in that place is caught. */
  readonly catchAt: Float64Array;
  /** A new race: the catch point of every place from where the player starts. */
  reset(startAt: Float64Array, laps: number): void;
  /** One step: every running rival's corner share, engine share and give way, from its place and lead on the player. */
  step(order: Uint8Array, progress: Float64Array, finishS: Float64Array, dt: number): void;
}

/** Race time of a casual lap at each metre of race distance from the grid, by metre from `from`. */
const casualTimes = (track: ITrack, line: ILine, from: number, laps: number) => {
  const metres = Math.ceil(track.length * laps - from) + 1;
  const times = new Float64Array(metres);
  const ask: IAssistQuery = { s: 0, speed: 0, factor: CASUAL.factor, assist: 0 };
  let speed = 0;
  for (let m = 1; m < metres; m++) {
    ask.s = track.wrap(from + m);
    ask.speed = speed;
    line.assistSpeed(ask);
    const next = Math.min(ask.assist, Math.sqrt(speed * speed + 2 * CASUAL.accel));
    times[m] = times[m - 1] + 2 / Math.max(1, speed + next);
    speed = next;
  }
  return times;
};

export const createPaceDirector = (
  track: ITrack,
  line: ILine,
  cars: readonly ICarState[],
  drivers: readonly IRivalDriver[],
  baseFactor: Float64Array,
  player: number,
): IPaceDirector => {
  const count = drivers.length;
  const rivals = count - 1;
  // by race place, 0 the leader: the player's race distance at which the car in that place is caught, the leader last
  const catchAt = new Float64Array(count);
  const pace = new Float64Array(count).fill(1);

  return {
    catchAt,
    reset(startAt, laps) {
      pace.fill(1);
      if (rivals === 0) return;
      const from = startAt[player];
      const times = casualTimes(track, line, from, laps);
      const lastS = times[times.length - 1] - LEADER_LEFT_S;
      for (let place = 0; place < rivals; place++) {
        const atS = FIRST_CATCH_S + ((lastS - FIRST_CATCH_S) * (rivals - 1 - place)) / Math.max(1, rivals - 1);
        let m = 0;
        while (m < times.length - 1 && times[m] < atS) m++;
        catchAt[place] = from + m;
      }
    },
    step(order, progress, finishS, dt) {
      const run = progress[player];
      const speed = cars[player].speed;
      const ease = Math.min(1, PACE_EASE * dt);
      for (let place = 0; place < count; place++) {
        const id = order[place];
        if (id === player || !Number.isNaN(finishS[id])) continue;
        const driver = drivers[id];
        const lead = progress[id] - run;
        let want = 1;
        driver.giveWay = false;
        driver.cap = Infinity;
        if (lead > 0) {
          const plan = Math.min(LEAD_CAP_M, CATCH_SLOPE * Math.max(0, catchAt[place] - run));
          want = 1 + (plan > lead ? GAIN.close : GAIN.far) * (plan - lead);
          driver.giveWay = run >= catchAt[place] - GIVE_EARLY_M && lead < GIVE_LOOK_M;
          if (lead > plan + HOLD_OVER_M) driver.cap = Math.max(CAP_MIN_MS, speed * HOLD_SHARE);
        } else if (lead > -BEHIND_M) {
          want = BEHIND_PACE;
          if (speed > MOVING_MS) driver.cap = speed - 1;
        } else if (lead < -ADRIFT_M) want = ADRIFT_PACE;
        pace[id] += (Math.min(PACE_MAX, Math.max(PACE_MIN, want)) - pace[id]) * ease;
        driver.factor = Math.min(FACTOR_MAX, baseFactor[id] * pace[id]);
        driver.push = Math.min(1, pace[id]);
      }
    },
  };
};
