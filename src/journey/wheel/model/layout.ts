// Where things sit on the faceplate, in millimetres from its centre, y up. The buttons live in ../buttons.ts.

/** One millimetre in scene units: the scene unit is 100 mm. */
export const MM = 0.01;

/** The visible screen, about a 4.8 inch diagonal. */
export const DISPLAY = { x: 0, y: 16, w: 106, h: 61 } as const;

/** Shift lights across the top, green, red, then blue. */
export const SHIFT_LIGHTS = { count: 15, y: 56, pitch: 7 } as const;

export interface IRotary {
  readonly label: string;
  readonly x: number;
  readonly y: number;
  readonly r: number;
  readonly pointer: string;
  /** Which of the 12 positions the knob points at. */
  readonly pos: number;
}

export const ROTARIES: readonly IRotary[] = [
  { label: 'ENERGY', x: -62, y: -58, r: 10.5, pointer: '#ffc21a', pos: 4 },
  { label: 'DIFF', x: 62, y: -58, r: 10.5, pointer: '#2f7dff', pos: 8 },
];

/** Angle of a rotary's position i of 12, sweeping 306 degrees clockwise from lower left. */
export const rotaryAngle = (i: number) => Math.PI / 2 + Math.PI * 0.85 - (i / 11) * Math.PI * 1.7;

/** The faceplate's printed area, the size of the ink texture. */
export const PRINT = { w: 200, h: 160 } as const;

/** Height of a cap's top above the faceplate, where picking aims. */
export const CAP_TOP = 4.2;

/** A pointer within this many millimetres of a cap's centre lights it: generous, but neighbours never overlap. */
export const PICK_RADIUS = 13;
