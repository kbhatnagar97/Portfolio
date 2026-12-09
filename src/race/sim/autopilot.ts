// The racing line at a share of its limit with a steady throttle (gdd 5.10): the reference race, and the player's car
// slowing to a stop beside the road after the flag. The caller sets the numbers on the object, so none is boxed.
import type { ITrack } from '../contracts';
import type { IAssistQuery, ILine, ILinePoint } from './line';
import { REACH_MARGIN, type IPedals, type IVehicle } from './vehicle';

const ASSIST_BRAKE_SPAN = 3; // m/s over the allowed speed that asks for full brakes

export interface IAutopilot {
  readonly pedals: IPedals;
  factor: number; // share of each corner's limit
  throttle: number;
  cap: number; // m/s, never faster
  offset: number; // target minus the line, m; clamped to the road
  drive(): IPedals;
}

export const createAutopilot = (track: ITrack, line: ILine, vehicle: IVehicle): IAutopilot => {
  const { car, motion } = vehicle;
  const { wallLeft, wallRight, count } = track.tables;
  const pedals: IPedals = { throttle: 0, brake: 0, drive: 1, target: 0, targetRate: 0, targetAccel: 0, boost: false, offLine: false };
  const lp: ILinePoint = { s: 0, d: 0, slope: 0, bend: 0 };
  const ask: IAssistQuery = { s: 0, speed: 0, factor: 1, assist: 0 };
  const pilot: IAutopilot = {
    pedals,
    factor: 1,
    throttle: 1,
    cap: Infinity,
    offset: 0,
    drive() {
      lp.s = car.s;
      line.sample(lp);
      const cell = Math.min(count - 1, Math.floor(car.s));
      const target = lp.d + pilot.offset;
      pedals.target = Math.min(wallLeft[cell] - REACH_MARGIN, Math.max(REACH_MARGIN - wallRight[cell], target));
      const ride = pilot.offset === 0 ? 1 : 0;
      pedals.targetRate = ride * lp.slope * motion.sRate;
      pedals.targetAccel = ride * (lp.bend * motion.sRate * motion.sRate + lp.slope * motion.sAccel);
      pedals.drive = 1;
      pedals.brake = 0;
      pedals.boost = false;
      pedals.offLine = pilot.offset !== 0;
      pedals.throttle = pilot.throttle;
      ask.factor = pilot.factor;
      ask.s = car.s;
      ask.speed = car.speed;
      line.assistSpeed(ask);
      const limit = Math.min(pilot.cap, ask.assist);
      if (car.speed > limit) {
        pedals.throttle = 0;
        pedals.brake = Math.min(1, (car.speed - limit) / ASSIST_BRAKE_SPAN);
      }
      return pedals;
    },
  };
  return pilot;
};
