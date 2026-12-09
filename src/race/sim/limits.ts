// The car's limits (gdd 5.2): drive, drag, brakes and the grip that grows with downforce. Tiny pure functions, so the
// optimiser inlines them into the step and no double is boxed on the way in or out.
export const G = 9.81;
const DRIVE_CAP = 11; // m/s², traction at launch
const DRIVE_POWER = 600; // m²/s³: full throttle gives 600 / v
const DRAG = 0.00095; // per metre: drag deceleration is DRAG v²
const ROLLING = 0.6; // m/s²
const ENGINE_BRAKE = 1.0; // m/s² with the throttle shut
const BRAKE_G = 2;
const BRAKE_AERO_G = 0.0002; // g per (m/s)²
const BRAKE_CAP_G = 4;
const GRIP_G = 1.8;
const GRIP_AERO_G = 0.0005; // g per (m/s)²
const GRIP_CAP_G = 4;
const AERO_CAP_V2 = (GRIP_CAP_G - GRIP_G) / GRIP_AERO_G; // v² where grip reaches its cap
export const TOP_SPEED = 120; // m/s, faster than any corner allows

/** Longitudinal acceleration in m/s² at speed v; drive scales the engine's push alone (the launch of gdd 8.2). */
export const accel = (v: number, throttle: number, brake: number, drive: number) =>
  throttle * Math.min(DRIVE_CAP, DRIVE_POWER / Math.max(v, 1)) * drive -
  DRAG * v * v -
  ROLLING -
  ENGINE_BRAKE * (1 - throttle) -
  brake * brakeCapability(v);

/** Deceleration of the brakes alone at full pedal, m/s² at speed v. */
export const brakeCapability = (v: number) => Math.min(BRAKE_CAP_G, BRAKE_G + BRAKE_AERO_G * v * v) * G;

/** Lateral grip in m/s² at speed v under a corner's grip scale. */
export const gripLimit = (v: number, grip: number) => grip * G * Math.min(GRIP_CAP_G, GRIP_G + GRIP_AERO_G * v * v);

/** Highest speed at which a path of curvature k (1/m) holds under a grip scale: v² |k| = gripLimit(v). */
export const cornerSpeed = (k: number, grip: number) => {
  const a = Math.abs(k);
  if (a < 1e-6) return TOP_SPEED;
  const den = a - G * grip * GRIP_AERO_G;
  const v2 = den > 0 ? (G * grip * GRIP_G) / den : Infinity;
  const capped = v2 > AERO_CAP_V2 ? Math.max(AERO_CAP_V2, (GRIP_CAP_G * grip * G) / a) : v2;
  return Math.min(Math.sqrt(capped), TOP_SPEED);
};
