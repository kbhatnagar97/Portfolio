// Eight gears with band tops spaced geometrically from 110 to 350 km/h (gdd 5.8, raised for the v3 top speeds): each
// upshift drops the revs about 15 percent, and only boost on an open wing runs into the limiter.
const GEARS = 8;
const FIRST_TOP = 110 / 3.6;
const LAST_TOP = 350 / 3.6;
const RPM_MAX = 12000;
export const RPM_IDLE = 4000;
const UPSHIFT_AT = 0.97;
const DOWNSHIFT_AT = 0.78; // of the lower gear's top, and only while slowing
const SHIFT_GAP_S = 0.35;

const TOPS = Float64Array.from({ length: GEARS + 1 }, (_, g) => (g === 0 ? 0 : FIRST_TOP * (LAST_TOP / FIRST_TOP) ** ((g - 1) / (GEARS - 1))));

export interface IGearbox {
  gear: number; // 0 neutral on the grid
  rpm: number;
  sinceShift: number;
}

export const createGearbox = (): IGearbox => ({ gear: 0, rpm: RPM_IDLE, sinceShift: SHIFT_GAP_S });

/** The gear for a car placed at speed v (m/s): neutral at rest, else the lowest band that holds v. */
export const selectGear = (box: IGearbox, v: number) => {
  let gear = v > 0.5 ? 1 : 0;
  while (gear > 0 && gear < GEARS && v > UPSHIFT_AT * TOPS[gear]) gear++;
  box.gear = gear;
  box.sinceShift = SHIFT_GAP_S;
  box.rpm = gear === 0 ? RPM_IDLE : Math.min(RPM_MAX, Math.max(RPM_IDLE, (RPM_MAX * v) / TOPS[gear]));
};

/** One driven step of a car now at speed m/s: neutral engages first gear at once. True when the gear changed. */
export const shiftGears = (box: IGearbox, car: Readonly<{ speed: number }>, slowing: boolean, dt: number) => {
  // the car, not its speed, crosses the call: a double passed to a call V8 does not inline is boxed
  const v = car.speed;
  box.sinceShift += dt;
  let shifted = false;
  if (box.gear === 0) {
    box.gear = 1;
    shifted = true;
  } else if (box.sinceShift >= SHIFT_GAP_S) {
    if (box.gear < GEARS && v > UPSHIFT_AT * TOPS[box.gear]) {
      box.gear++;
      shifted = true;
    } else if (box.gear > 1 && slowing && v < DOWNSHIFT_AT * TOPS[box.gear - 1]) {
      box.gear--;
      shifted = true;
    }
  }
  if (shifted) box.sinceShift = 0;
  box.rpm = Math.min(RPM_MAX, Math.max(RPM_IDLE, (RPM_MAX * v) / TOPS[box.gear]));
  return shifted;
};
