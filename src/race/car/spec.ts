// Car frame and numbers from gdd 13, research/car-realism.md 2 to 4 and the 2026 rules (vegas research car-2026 4.1).
// Metres; origin on the ground at mid wheelbase; +Y up, forward is -Z, +X is the driver's right.

export const DEG = Math.PI / 180;

export const WHEELBASE = 3.4; // rule C2.3.3 maximum
export const FRONT_TRACK = 1.559; // the tyres' outer faces at the 1.9 m car width
export const MAX_ROAD_WHEEL = 22 * DEG;
export const STEERING_RATIO = 9.5;
export const MAX_STEERING_WHEEL = Math.PI;
export const RIM_FLANGE = 0.248; // rule C10.7.2: lip diameter 496 mm
export const FLOOR_TOP = 0.047;
export const PLANK_UNDERSIDE = 0.025; // the 10 mm plank under the floor (car-realism 3)
export const SKIDS = [-1.2, 0.3, 1.1] as const; // titanium skid blocks along the plank, z (car-realism 9.8)

export interface IAxle {
  readonly radius: number;
  readonly width: number;
  readonly x: number; // wheel centre, absolute
  readonly y: number; // wheel centre height, the radius less static deflection
  readonly z: number;
}

// 705 and 710 mm tyres on rims 334 and 420.3 mm wide overall (rule C10.7.2)
export const FRONT_AXLE: IAxle = { radius: 0.3525, width: 0.341, x: 0.7795, y: 0.345, z: -1.7 };
export const REAR_AXLE: IAxle = { radius: 0.355, width: 0.43, x: 0.735, y: 0.348, z: 1.7 };

/** Corner order everywhere: front left, front right, rear left, rear right (ICarPose.wheelSpin). */
export const CORNERS = [
  { axle: FRONT_AXLE, side: -1 },
  { axle: FRONT_AXLE, side: 1 },
  { axle: REAR_AXLE, side: -1 },
  { axle: REAR_AXLE, side: 1 },
] as const;

/** Livery values, sRGB: the RB22 by eye from the reference photos (replica spec a.2), the rest from gdd 13.4. */
export const COLOURS = {
  blue: 0x1b2a6e, // the body: deep royal blue under a gloss coat
  fleck: 0x10173f, // the jacquard's dark speckle
  ink: 0x070a12, // the black lower body and the rear wing
  gold: 0xffc906, // the nose cone and the airbox
  scarlet: 0xdb0a40, // the bull, the wordmark, the numbers' edges and the endplate bands
  maroon: 0x9e1219, // the rear endplates below their blue band
  lip: 0x1e3fc8, // the wheel covers' lip ring
  navy: 0x141c3a, // the driver's suit
  red: 0xe0233a,
  yellow: 0xffc21a,
  carbon: 0x141518,
  text: 0xeef2fa,
  tcam: 0xc8f000, // the fluorescent wheel nuts
  interior: 0x1b1c21,
  amber: 0xffa200,
  lamp: 0xff1a1a,
} as const;

/** Pirelli compound colours (replica spec b), sRGB. */
export const COMPOUNDS = { soft: 0xe10600, medium: 0xffd12e, hard: 0xf2f2f2 } as const;

export const CAR_NUMBER = 33; // the owner's choice; the real RB22 raced as 3 (replica spec a.1)

export const ANCHOR_TCAM = [0, 1.02, 0.15] as const;
export const ANCHOR_COCKPIT = [0, 0.75, -0.06] as const;
export const ANCHOR_EXHAUST = [0, 0.453, 2.095] as const;

/** Steering wheel hub and tilt of gdd 13.2; the top leans away from the driver. */
export const STEERING_WHEEL_CENTRE = [0, 0.64, -0.42] as const;
export const STEERING_WHEEL_TILT = -25 * DEG;
/**
 * The cockpit view alone, metres: a real driver looks at the road through a slot, so for this camera the wheel sits lower
 * and the halo's hoop higher, and the eye a little up; from anywhere else the car keeps its true shape. An upright phone
 * also steps back until the wheel fits across.
 */
export const SEAT = { wheel: 0.05, hoop: 0.05, up: 0.008, portrait: { up: 0.03, back: 0.1 } } as const;

// far enough forward that the roof camera sees the crown at its bottom edge, with the steering wheel top just above it
export const HELMET_CENTRE = [0, 0.742, -0.065] as const;
