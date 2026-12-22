// Where everything sits on the wheel, measured off race weekend photographs of the real one (the RB18 to RB21 family).
// Positions are written as they were read, in pixels of a photo scaled so the wheel is 1732 px across the grips, and
// turned into millimetres from the wheel's centre, y up. Plain numbers only: the page reads this before three.js loads.

/** One millimetre in scene units: the scene unit is 100 mm. */
export const MM = 0.01;

const PHOTO = { cx: 896, cy: 640, mm: 0.1905 } as const;

export type TSpot = readonly [x: number, y: number];

/** A point of the photo in millimetres on the wheel. */
export const spot = (px: number, py: number): TSpot => [(px - PHOTO.cx) * PHOTO.mm, (PHOTO.cy - py) * PHOTO.mm];
/** A length of the photo in millimetres. */
export const span = (px: number) => px * PHOTO.mm;

/** The visible screen. */
export const DISPLAY = { x: 0, y: spot(0, 313)[1], w: span(603), h: span(322) } as const;

/** The shift lights across the top, green, red, then blue. */
export const SHIFT_LIGHTS = { count: 15, y: spot(0, 99)[1], pitch: span(38), r: span(14) } as const;

/** The three marshal lights each side of the screen, from the photo's left side. */
export const FLAG_LIGHTS = { x: span(896 - 541), ys: [158, 196, 234].map((y) => spot(0, y)[1]), r: span(13) } as const;

/** The dark insert plate's front, the plane every control stands on, mm in front of the carbon frame's own zero. */
export const PLATE_Z = 1.4;

/** Height of a cap's top above the wheel's zero plane, where picking aims. */
export const CAP_TOP = 7.6;

/** A pointer within this many millimetres of a cap's centre lights it; the nearest cap wins. */
export const PICK_RADIUS = 13;

export type TKnobId = 'TYRE' | 'STRAT' | 'ENGINE' | 'DISP' | 'MODE';

export interface IRotary {
  readonly label: TKnobId;
  readonly x: number;
  readonly y: number;
  /** Radii of the black base, the coloured ring on it and the knob, mm. */
  readonly base: number;
  readonly ring: number;
  readonly knob: number;
  readonly colour: string;
  /** Which of the 12 positions it points at, and what its window reads. */
  readonly pos: number;
}

const rotary = (label: TKnobId, px: number, py: number, base: number, colour: string, pos: number): IRotary => {
  const [x, y] = spot(px, py);
  return { label, x, y, base: span(base), ring: span(base * 0.78), knob: span(44), colour, pos };
};

export const ROTARIES: readonly IRotary[] = [
  rotary('TYRE', 742, 736, 92, '#0748b4', 8),
  rotary('STRAT', 1070, 738, 89, '#b50710', 8),
  rotary('ENGINE', 658, 963, 89, '#b9bdc6', 8),
  rotary('DISP', 910, 924, 89, '#dca600', 9),
  rotary('MODE', 1163, 958, 86, '#b50d66', 6),
];

/** Angle of a rotary's position i of 12: 12 at the top, clockwise. */
export const rotaryAngle = (i: number) => Math.PI / 2 - (i / 12) * Math.PI * 2;

export interface IThumbwheel {
  readonly label: string;
  readonly x: number;
  readonly y: number;
  /** Which side of the drum its label stands on. */
  readonly labelX: number;
  /** The digit in its window. */
  readonly pos: number;
}

const thumbwheel = (label: string, px: number, py: number, labelPx: number, pos: number): IThumbwheel => {
  const [x, y] = spot(px, py);
  return { label, x, y, labelX: spot(labelPx, 0)[0], pos };
};

/** The four ribbed drums: two in the grip caps, two on the spokes. */
export const THUMBWHEELS: readonly IThumbwheel[] = [
  thumbwheel('DIFF', 124, 210, 79, 8),
  thumbwheel('TORQ', 1652, 210, 1701, 7),
  thumbwheel('BBAL', 396, 583, 345, 7),
  thumbwheel('MID', 1407, 583, 1464, 7),
];

/** The small red buttons under the grip caps' drums: burnout on the left, pit confirm on the right. */
export const GRIP_BUTTONS: readonly TSpot[] = [spot(142, 320), spot(1650, 320)];

/** Clear warning lamps. */
export const LAMPS: readonly TSpot[] = [spot(437, 164), spot(495, 340), spot(1340, 164), spot(1293, 340)];

/** Hex screws holding the insert to the frame. */
export const SCREWS: readonly TSpot[] = [spot(512, 107), spot(1262, 107), spot(530, 523), spot(1270, 523)];

/** The printed insert's area, the size of the ink texture, centred on (0, y). */
export const PRINT = { w: 236, h: 224, y: 0 } as const;
