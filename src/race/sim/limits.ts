// The car's limits (gdd 5.2, v3 section 5): drive, drag, brakes and the grip that grows with downforce. Tiny pure
// functions, so the optimiser inlines them into the step and no double is boxed on the way in or out.
export const G = 9.81;
const DRIVE_CAP = 14; // m/s², traction at launch
export const DRIVE_POWER = 1050; // m²/s³, a little over a real car's power to weight for short laps: full throttle gives 1050 / v
export const DRAG = 0.001148; // per metre with the aero closed: 350 km/h at full power
export const AERO_DRAG = 0.836; // drag share with the straight line mode fully open: 370 km/h
export const TOW_DRAG = 0.25; // drag share a full tow removes
export const BOOST_POWER = 100; // m²/s³ on top of the drive term while boosting: 380 km/h with the aero open
const BOOST_FULL = 30; // m/s: slower than this the boost pushes no harder
const ROLLING = 0.6; // m/s²
const ENGINE_BRAKE = 1.0; // m/s² with the throttle shut
const BRAKE_G = 2.2;
const BRAKE_AERO_G = 0.00035; // g per (m/s)²: about 5 g from 330 km/h, as the real cars
const BRAKE_CAP_G = 5;
const GRIP_G = 2.4; // a touch over the real cars: short, quick laps
const GRIP_AERO_G = 0.0005; // g per (m/s)²
const GRIP_CAP_G = 4;
const AERO_CAP_V2 = (GRIP_CAP_G - GRIP_G) / GRIP_AERO_G; // v² where grip reaches its cap
/** What the road leaves of the tyres' grip: 1 dry, less in the rain. An array, so reading it boxes nothing. */
const surface = Float64Array.of(1);
export const setSurfaceGrip = (share: number) => {
  surface[0] = share;
};
export const TOP_SPEED = 120; // m/s, faster than any corner allows

/**
 * Longitudinal acceleration in m/s² at speed v. power is the car's drive term and boost the battery's, drag its v²
 * coefficient with aero and tow applied; drive scales the engine's push alone (the launch of gdd 8.2). power is in
 * m²/s³; the boost comes on top of what the tyres take from the engine, so it is felt at every speed.
 */
export const accel = (v: number, throttle: number, brake: number, drive: number, power: number, boost: number, drag: number) =>
  throttle * driveAt(v, power, boost) * drive -
  drag * v * v -
  ROLLING -
  ENGINE_BRAKE * (1 - throttle) -
  brake * brakeCapability(v);

/** What the engine alone can push at speed v, and what the air and the drivetrain hold back, m/s². */
export const driveAt = (v: number, power: number, boost: number) => Math.min(DRIVE_CAP, power / Math.max(v, 1)) + boost / Math.max(v, BOOST_FULL);
export const dragAt = (v: number, throttle: number, drag: number) => drag * v * v + ROLLING * Math.min(1, v) + ENGINE_BRAKE * (1 - throttle) * Math.min(1, v);

/** Deceleration of the brakes alone at full pedal, m/s² at speed v. */
export const brakeCapability = (v: number) => surface[0] * Math.min(BRAKE_CAP_G, BRAKE_G + BRAKE_AERO_G * v * v) * G;

/** Lateral grip in m/s² at speed v under a corner's grip scale. */
export const gripLimit = (v: number, grip: number) => surface[0] * grip * G * Math.min(GRIP_CAP_G, GRIP_G + GRIP_AERO_G * v * v);

/** Highest speed at which a path of curvature k (1/m) holds under a grip scale: v² |k| = gripLimit(v). */
export const cornerSpeed = (k: number, dryGrip: number) => {
  const grip = dryGrip * surface[0];
  const a = Math.abs(k);
  if (a < 1e-6) return TOP_SPEED;
  const den = a - G * grip * GRIP_AERO_G;
  const v2 = den > 0 ? (G * grip * GRIP_G) / den : Infinity;
  const capped = v2 > AERO_CAP_V2 ? Math.max(AERO_CAP_V2, (GRIP_CAP_G * grip * G) / a) : v2;
  return Math.min(Math.sqrt(capped), TOP_SPEED);
};
