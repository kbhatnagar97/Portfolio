// Where every mark sits on the player's RB22 (replica spec a.3 and a.4, refs/rb22-*): the marks come from the brand
// registry through two decal atlases, the big one for the charging bull and the team lockup's edged wordmark, and the
// car number from the car's own number art (textures.ts). Places are in car space, a pair given on the right side.
import type { IDecalAtlas, IDecalRect, IDecalSpec } from '../brands/decal';
import type { ICarDecals, IDecal, IPlacement, TCrop } from './decals';
import { DEG } from './spec';
import type { INumberArt } from './textures';

const WHITE = '#FFFFFF';

/** The big atlas: the team lockup painted edge to edge, so crops of it are fractions of the image, and the bull. */
export const RB22_BIG_MARKS: readonly IDecalSpec[] = [
  { id: 'red-bull-racing', pad: 0 },
  { id: 'red-bull-bull', pad: 0.02 },
];

export const RB22_MARKS: readonly IDecalSpec[] = [
  { id: 'oracle', tint: WHITE },
  { id: 'rokt' },
  { id: 'carlyle', tint: WHITE },
  { id: '1password', tint: WHITE },
  { id: 'fia' },
  { id: 'mobil', tint: WHITE },
  { id: 'at-t', tint: WHITE },
  { id: 'mobil-1' },
  { id: 'heineken', tint: WHITE },
  { id: 'ford-racing' },
  { id: 'ford' },
  { id: 'tag-heuer' },
  { id: 'visa', tint: WHITE },
  { id: 'gate' },
  { id: 'avatrade' },
  { id: 'indeed', tint: WHITE },
  { id: 'clear' },
  { id: 'siemens', tint: WHITE },
  { id: 'hexagon', tint: WHITE },
];

// the lockup's "Red Bull" with its white keyline, whole and split at the gap between the words
const WORDMARK: TCrop = [0, 0.355, 0.545, 0.69];
const RED: TCrop = [0, 0.355, 0.2865, 0.69];
const BULL: TCrop = [0.2865, 0.355, 0.545, 0.69];

const SIDE = [1, 0, 0] as const;
const UP = [0, 1, 0] as const;
const FRONT_UP = [0, 0, 1] as const; // the top of a mark read from in front of the car points to the rear

interface IAtlases {
  readonly big: IDecalAtlas;
  readonly marks: IDecalAtlas;
  readonly art: INumberArt;
}

/** Decals for the paint shader (body, wings, halo) and for the carbon shader (floor edge and wake boards). */
export const rb22Decals = ({ big, marks, art }: IAtlases): ICarDecals => {
  const mark = (key: string, p: IPlacement): IDecal => ({ ...p, sampler: 'uMarks', cell: marks.rect(key) });
  const large = (key: string, p: IPlacement, crop?: TCrop): IDecal => ({ ...p, sampler: 'uBig', cell: big.rect(key), crop });
  const own = (cell: IDecalRect, p: IPlacement): IDecal => ({ ...p, sampler: 'uArt', cell });

  const paint: IDecal[] = [
    // nose: yellow tip with the Ford oval, the bull on each side with AT&T ahead of it, the marks ahead of the plate
    // read from the front
    mark('ford', { at: [0, 0.212, -2.72], facing: [0, 0.94, -0.34], up: FRONT_UP, width: 0.085 }),
    large('red-bull-bull', { at: [0.106, 0.245, -2.4], facing: SIDE, up: UP, width: 0.3, tilt: -12 * DEG, depth: 0.08, pair: 'shape', mirror: true }),
    mark('at-t', { at: [0.1, 0.19, -2.64], facing: [1, 0, -0.06], up: UP, width: 0.11, tilt: -12 * DEG, depth: 0.03, pair: 'text' }),
    mark('avatrade', { at: [0, 0.392, -2.19], facing: [0, 0.95, -0.32], up: FRONT_UP, width: 0.12 }),
    mark('gate', { at: [0, 0.413, -2.125], facing: [0, 0.95, -0.32], up: FRONT_UP, width: 0.13 }),
    mark('visa', { at: [0, 0.433, -2.06], facing: [0, 0.95, -0.32], up: FRONT_UP, width: 0.12 }),
    own(art.plate, { at: [0, 0.474, -1.95], facing: [0, 0.95, -0.32], up: SIDE, width: 0.26, height: 0.16 }),
    mark('tag-heuer', { at: [0, 0.548, -1.74], facing: [0, 0.94, -0.35], up: FRONT_UP, width: 0.11 }),
    // chassis flank ahead of the sidepod
    mark('fia', { at: [0.212, 0.3, -1.46], facing: [1, 0, -0.1], up: UP, width: 0.1, pair: 'text' }),
    mark('carlyle', { at: [0.238, 0.47, -1.18], facing: [1, 0, -0.1], up: UP, width: 0.34, pair: 'text' }),
    mark('1password', { at: [0.238, 0.39, -1.18], facing: [1, 0, -0.1], up: UP, width: 0.3, pair: 'text' }),
    // sidepod: ROKT on top by the inlet, ORACLE large down the side
    mark('rokt', { at: [0.44, 0.585, -0.45], facing: [0.16, 1, 0], up: [-1, 0, 0], width: 0.3, pair: 'text' }),
    mark('oracle', { at: [0.6, 0.42, 0.1], facing: [1, 0, 0.09], up: UP, width: 1.02, tilt: 5 * DEG, depth: 0.1, pair: 'text' }),
    // engine cover: the charging bull from the airbox back, the edged wordmark under it, Ford Racing over the wheel
    large('red-bull-bull', { at: [0.17, 0.78, 0.62], facing: [0.97, 0.22, 0], up: UP, width: 0.9, height: 0.45, depth: 0.1, pair: 'shape', mirror: true }),
    large('red-bull-racing', { at: [0.215, 0.53, 0.86], facing: [0.95, 0.3, 0], up: UP, width: 0.58, depth: 0.1, pair: 'text' }, WORDMARK),
    mark('ford-racing', { at: [0.15, 0.52, 1.32], facing: [0.95, 0.3, 0], up: UP, width: 0.2, depth: 0.1, pair: 'text' }),
    own(art.fin, { at: [0.004, 0.83, 1.1], facing: SIDE, up: UP, width: 0.4, height: 0.2, depth: 0.02, pair: 'text' }),
    // front wing: the edged "Red" and "Bull" across the elements, read from in front; Mobil on the endplates
    large('red-bull-racing', { at: [0.4, 0.17, -2.66], facing: [0, 0.92, -0.38], up: FRONT_UP, height: 0.24, depth: 0.16 }, RED),
    large('red-bull-racing', { at: [-0.4, 0.17, -2.66], facing: [0, 0.92, -0.38], up: FRONT_UP, height: 0.24, depth: 0.16 }, BULL),
    mark('mobil', { at: [0.686, 0.235, -2.42], facing: SIDE, up: UP, width: 0.2, depth: 0.02, pair: 'text' }),
    // headrest: Heineken 0.0 on top of each side pad, read from behind
    mark('heineken', { at: [0.18, 0.703, -0.02], facing: [0.25, 1, 0], up: [0, 0, -1], width: 0.15, depth: 0.03, pair: 'text' }),
    // rear wing: Mobil 1 and Heineken on the endplates, ORACLE along the main plane's top, read from behind
    mark('mobil-1', { at: [0.561, 0.835, 2.17], facing: SIDE, up: UP, width: 0.36, depth: 0.02, pair: 'text' }),
    mark('heineken', { at: [0.561, 0.745, 2.2], facing: SIDE, up: UP, width: 0.3, depth: 0.02, pair: 'text' }),
    mark('oracle', { at: [0, 0.795, 1.965], facing: [0, 0.996, -0.087], up: [0, 0, -1], width: 0.76, depth: 0.04 }),
  ];

  const carbon: IDecal[] = [
    mark('indeed', { at: [0.605, 0.25, -0.76], facing: SIDE, up: UP, width: 0.3, depth: 0.02, pair: 'text' }),
    mark('clear', { at: [0.752, 0.068, 0.12], facing: SIDE, up: UP, width: 0.1, depth: 0.03, pair: 'text' }),
    mark('siemens', { at: [0.752, 0.068, 0.4], facing: SIDE, up: UP, width: 0.18, depth: 0.03, pair: 'text' }),
    mark('hexagon', { at: [0.752, 0.068, 0.66], facing: SIDE, up: UP, width: 0.11, depth: 0.03, pair: 'text' }),
  ];
  return { textures: { uBig: big.texture, uMarks: marks.texture, uArt: art.texture }, paint, carbon };
};
