// The throttle and brake reservoirs of gdd 4.2 and 4.3, free of the DOM so the casual battery (gdd 5.10) runs them in Node.

const CHARGE_FULL_PX = 300;
const CHARGE_MIN_CREDIT = 0.2; // the first event of a gesture: a 4 px macOS notch still counts
const BRAKE_FULL_PX = 200;
const BRAKE_MIN_CREDIT = 0.3;
const MOMENTUM_SHARE = 0.5; // inertia after the finger lifts is not the visitor asking for more
const CHARGE_HOLD_S = 0.25;
const CHARGE_TAU_S = 1.2;
const BRAKE_HOLD_S = 0.1;
const BRAKE_DROP_TAU_S = 0.04;
const BRAKE_TAU_S = 0.35;
const EMPTY = 0.01;
const PUSH_LEVEL = 0.95;
const PUSH_AFTER_S = 1;

export interface IReservoirs {
  readonly charge: number;
  readonly brake: number;
  /** Charge at 0.95 or more for the last second, from any source. */
  readonly push: boolean;
  /** One normalised wheel event, forward positive; fresh when it starts a gesture. */
  wheel(px: number, fresh: boolean, momentum: boolean): void;
  /** A touch tap's charge. */
  credit(amount: number): void;
  /**
   * One fixed step. A held throttle pulls the charge toward its level with its τ, else the charge decays after the
   * hold; the brake likewise. Levels are 0 when nothing holds.
   */
  step(dt: number, throttle: number, throttleTau: number, brake: number, brakeTau: number): void;
  clear(): void;
}

export const createReservoirs = (): IReservoirs => {
  // doubles live on an object: a closure variable holding a double is boxed again on every write
  const state = { clock: 0, charge: 0, brake: 0, lastForward: -1e9, lastBack: -1e9, fullSince: -1 };
  return {
    get charge() {
      return state.charge;
    },
    get brake() {
      return state.brake;
    },
    get push() {
      return state.fullSince >= 0 && state.clock - state.fullSince >= PUSH_AFTER_S;
    },
    wheel(px, fresh, momentum) {
      if (px > 0) {
        let credit = px / CHARGE_FULL_PX;
        if (fresh) credit = Math.max(credit, CHARGE_MIN_CREDIT);
        if (momentum) credit *= MOMENTUM_SHARE;
        else state.lastForward = state.clock;
        state.charge = Math.min(1, state.charge + credit);
        state.brake = 0;
      } else if (px < 0) {
        let credit = -px / BRAKE_FULL_PX;
        if (fresh) credit = Math.max(credit, BRAKE_MIN_CREDIT);
        if (momentum) credit *= MOMENTUM_SHARE;
        else state.lastBack = state.clock;
        state.brake = Math.min(1, state.brake + credit);
        state.charge = 0;
      }
    },
    credit(amount) {
      state.charge = Math.min(1, state.charge + amount);
      state.lastForward = state.clock;
    },
    step(dt, throttle, throttleTau, brake, brakeTau) {
      state.clock += dt;
      const now = state.clock;
      if (throttle > 0) {
        state.charge += (throttle - state.charge) * (1 - Math.exp(-dt / throttleTau));
        state.lastForward = now;
      } else if (now - state.lastForward > CHARGE_HOLD_S) state.charge *= Math.exp(-dt / CHARGE_TAU_S);
      if (state.charge < EMPTY) state.charge = 0;

      if (brake > 0) {
        state.brake += (brake - state.brake) * (1 - Math.exp(-dt / brakeTau));
        state.lastBack = now;
      } else if (throttle > 0) state.brake *= Math.exp(-dt / BRAKE_DROP_TAU_S); // power asked for: the foot is off the brake
      else if (now - state.lastBack > BRAKE_HOLD_S) state.brake *= Math.exp(-dt / BRAKE_TAU_S);
      if (state.brake < EMPTY) state.brake = 0;

      if (state.charge < PUSH_LEVEL) state.fullSince = -1;
      else if (state.fullSince < 0) state.fullSince = now;
    },
    clear() {
      state.charge = 0;
      state.brake = 0;
      state.fullSince = -1;
    },
  };
};
