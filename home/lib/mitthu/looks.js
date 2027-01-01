// The bird's measurements and colours, taken from the target drawing: 1 unit is 160 of its pixels
// and the ground is y = 0. Any colour here can be changed on a finished bird with rig.recolour().
import { add, normalize, scale } from './math.js';

/** His two eyeballs, left then right: the middle of each, the line it looks along, its size in the skull and the middle of its opening. */
export function eyePlaces(look) {
  return [1, -1].map(side => {
    const centre = [look.eye.centre[0] * side, look.eye.centre[1], look.eye.centre[2]];
    const axis = normalize([look.eye.axis[0] * side, look.eye.axis[1], look.eye.axis[2]]);
    return { centre, axis, radius: look.eye.radius * 0.955, opening: add(centre, scale(axis, look.eye.radius * 0.7)) };
  });
}

/** How many loose wisps soften the outline of the coat on his head and on his body. */
export const WISPS = { head: 6000, body: 3000 };

/** The space under the upper beak, where the lower one tucks in. */
export const HOLLOW = { at: [0, -0.150, 0.0], size: [0.222, 0.152, 0.292] };
/** The bowl of the lower beak. */
export const JAW_HOLLOW = { at: [0, -0.050, 0.055], size: [0.196, 0.206, 0.180] };

export const COLOURS = {
  crown: '#36A29C', back: '#2A8E89', mask: '#DCE6CC', bridge: '#BCD4B0', low: '#FFE6C0', blush: '#FFA0A2',
  crest: '#239C9E',
  belly: '#FFE1B4', bellyLow: '#F0C48A', ring: '#FF7570', ringLow: '#F2605C',
  shoulder: '#3C9E91', wing: '#1C8C8C', wingLow: '#2596AE', flightRoot: '#1C7AA6', flightTip: '#4A78BE', tailRoot: '#2BA0BC', tailTip: '#4C93CC',
  feet: '#FFB21E', feetDark: '#B8620C', claw: '#9C6644',
  lid: '#A9D2BC', rim: '#0B1216', eyeWhite: '#FFF6EE', water: '#9A4A3C',
  irisInner: '#2A140C', irisOuter: '#5E3018', irisGlow: '#D28C48', brow: '#1D4F5C',
  beakTop: '#F5745A', beak: '#F8A200', beakTip: '#F9A600', nostril: '#6E1F14',
  mouth: '#5E0E1A', tongue: '#E8505F',
};

/** Ready colour sets. Each names only what differs from COLOURS. */
export const COLOUR_SETS = {
  teal: { name: 'Teal and rose', colours: {} },
  ringneck: { name: 'Ringneck green', colours: {
    crown: '#7DB53C', back: '#5C9A34', mask: '#DDE8B0', bridge: '#C6DC8E', low: '#F4EFC0', blush: '#FFA08C', crest: '#5FA332', belly: '#E9EFB4', bellyLow: '#C9D888', ring: '#F0627E', ringLow: '#DE4A6C',
    lid: '#C0D49A', shoulder: '#6DAE3C', wing: '#4C9438', wingLow: '#3F8F58', flightRoot: '#2F7F5A', flightTip: '#3A8F86', tailRoot: '#4C9A4A', tailTip: '#3E8FA0', beakTop: '#D9304A', beak: '#EE5A4E', beakTip: '#F0705A', brow: '#2E4A1E' } },
  rani: { name: 'Rani pink', colours: {
    crown: '#E86AA6', back: '#CF4E90', mask: '#FBDDE6', bridge: '#F7C4D6', low: '#FFEBDD', blush: '#FF8FA8', crest: '#D94A92', belly: '#FFE9DC', bellyLow: '#F4C9B4', ring: '#FFC24A', ringLow: '#F0A62A',
    lid: '#F2C4D4', shoulder: '#E0609E', wing: '#C7468C', wingLow: '#A848A8', flightRoot: '#8A46B0', flightTip: '#6E56C4', tailRoot: '#B04AA4', tailTip: '#7A58C8', brow: '#6A1F48' } },
  marigold: { name: 'Marigold', colours: {
    crown: '#F5B02E', back: '#E08F1C', mask: '#FFF0C4', bridge: '#FFE29A', low: '#FFF4DC', blush: '#FF9C7E', crest: '#F08A1E', belly: '#FFF3D6', bellyLow: '#F7D9A0', ring: '#E8487E', ringLow: '#CF3068',
    lid: '#FBDFA0', shoulder: '#F2A62A', wing: '#E58A1E', wingLow: '#E06A2A', flightRoot: '#C8502E', flightTip: '#A83A4A', tailRoot: '#E07A22', tailTip: '#B8443C', beakTop: '#D94A30', beak: '#EF6A2C', beakTip: '#F27C34', brow: '#7A3A12' } },
  indigo: { name: 'Night blue', colours: {
    crown: '#4E7BD8', back: '#375FB8', mask: '#D5E2F4', bridge: '#BAD0F0', low: '#F6EFE6', blush: '#FF9AA8', crest: '#3A5FC4', belly: '#F7EFE2', bellyLow: '#E0CDB4', ring: '#F8B93E', ringLow: '#E89F22',
    lid: '#BCD0EE', shoulder: '#4A78D0', wing: '#3557B0', wingLow: '#4048A8', flightRoot: '#3A3A94', flightTip: '#5A4AB0', tailRoot: '#3A5AB8', tailTip: '#5A52BE', brow: '#1C2A5C' } },
  snow: { name: 'Snow and gold', colours: {
    crown: '#EFE7DA', back: '#DDD2C0', mask: '#FBF6EA', bridge: '#F7EEDA', low: '#FFF6E8', blush: '#FFB3B0', crest: '#FFCF52', belly: '#FBF4E6', bellyLow: '#EADCC4', ring: '#FF8C9A', ringLow: '#F07486',
    lid: '#F3EADA', shoulder: '#ECE2D2', wing: '#DACDBA', wingLow: '#CFC3D4', flightRoot: '#BCB1D2', flightTip: '#A69CCB', tailRoot: '#D8CCBC', tailTip: '#B4AAD4', beakTop: '#8A8592', beak: '#5E5A68', beakTip: '#6C6876', feet: '#8E8894', feetDark: '#4A4654', brow: '#8A7A66' } },
};

export const LOOKS = {
  a: {
    name: 'Mitthu',
    colours: COLOURS,
    head: {
      outline: {
        height: 0.81, power: 2.4,
        width: [0.930, 1.000, 0.970, 0.895, 0.855, 0.850, 0.86],
        front: [0.90, 0.89, 0.815, 0.795, 0.785, 0.765, 0.82],
        back: [0.79, 0.880, 0.850, 0.820, 0.790, 0.700, 0.65],
      },
      coat: 0.165, fur: { tufts: 12, strands: 108, gather: 0.80, seed: 1 },
      plumes: { count: 4200, length: 0.262, width: 0.048, lift: 0.34, bend: 0.62, wild: 0.20, blunt: 0.55, varied: 0.30, hairs: 11, deep: 0.46, root: 0.74, tip: 1.10, strand: 0.09, ragged: 1.2, seed: 2 },
      hair: { count: 10500, length: 0.290, width: 0.032, lift: 0.17, bend: 0.34, wild: 0.16, blunt: 0.22, varied: 0.44, across: 2, along: 6, hairs: 8, deep: 0.58, root: 0.80, tip: 1.14, strand: 0.12, ragged: 1.6, seed: 3, locks: { count: 900, pull: 0.50, shade: 0.24 } },
    },
    eye: { centre: [0.370, -0.02, 0.360], radius: 0.40, axis: [0.555, 0.02, 0.832], opening: [0.266, 0.244], iris: 0.226, converge: 0.62 },
    beak: { at: [0, -0.272, 0.705], size: 0.97, wide: 1.02 },
    brow: { curve: [[0.335, 0.455], [0.505, 0.625], [0.700, 0.310]], thick: 0.044, hairs: 180 },
    crest: {
      root: [0, 1, 0.26],
      // Each lock leans to his left and forwards, curls over to its own right, and may be twisted to face sideways.
      locks: [
        // Seen from the front: a tall one in the middle, long curls to his right, short ones to his left.
        { lean: [0.06, -0.18], length: 0.64, curl: 0.50, width: 0.170, twist: 0.35, ends: 9 }, { lean: [-0.17, 0.08], length: 0.46, curl: -0.60, width: 0.040, ends: 3 },
        { lean: [-0.34, -0.10], length: 0.62, curl: -1.50, width: 0.130, twist: -0.45, ends: 7 }, { lean: [-0.78, -0.08], length: 0.60, curl: -1.30, width: 0.115, twist: -0.35 },
        { lean: [-1.30, 0.05], length: 0.46, curl: -0.90, width: 0.085, twist: -0.20, ends: 5 }, { lean: [0.42, -0.12], length: 0.53, curl: 0.60, width: 0.070, twist: 0.30, ends: 4 },
        { lean: [0.95, -0.10], length: 0.53, curl: 0.45, width: 0.080, twist: 0.30, ends: 5 }, { lean: [1.50, 0.05], length: 0.42, curl: 0.55, width: 0.070, ends: 5 },
        // Seen from the side: a fan that sweeps backwards.
        { lean: [-0.10, -0.42], length: 0.64, curl: 0.80, width: 0.140, twist: 1.25, ends: 8 }, { lean: [0.14, -0.90], length: 0.62, curl: 0.70, width: 0.130, twist: 1.40, ends: 7 },
        { lean: [-0.22, -1.45], length: 0.58, curl: 0.45, width: 0.110, twist: 1.30 }, { lean: [0.10, -2.30], length: 0.46, curl: 0.30, width: 0.090, twist: 1.35, ends: 5 },
      ],
    },
    body: {
      at: [0, 0.775, 0], coat: 0.080, fur: { tufts: 9, strands: 84, gather: 0.8, seed: 4 },
      plumes: { count: 4200, length: 0.250, width: 0.036, lift: 0.24, bend: 0.44, wild: 0.16, blunt: 0.20, varied: 0.34, hairs: 10, deep: 0.60, root: 0.86, tip: 1.08, strand: 0.10, ragged: 1.8, halo: 0.6, seed: 5, locks: { count: 520, pull: 0.50, shade: 0.16 } },
      outline: {
        height: 0.57, power: 2.2, ends: 2.8,
        width: [0.72, 0.75, 0.73, 0.670, 0.60, 0.55, 0.53],
        front: [0.46, 0.52, 0.60, 0.655, 0.635, 0.650, 0.72],
        back: [0.50, 0.56, 0.60, 0.63, 0.61, 0.60, 0.60],
      },
    },
    collar: {
      at: [0, 1.360, 0.085], half: [0.555, 0.125, 0.485], coat: 0.030, fur: { tufts: 8.5, strands: 70, gather: 0.82, seed: 12 },
      plumes: { count: 1250, length: 0.200, width: 0.050, lift: 0.36, bend: 0.50, wild: 0.14, blunt: 0.50, varied: 0.30, hairs: 13, deep: 0.44, root: 0.72, tip: 1.22, strand: 0.11, ragged: 1.2, seed: 13 },
    },
    wing: {
      at: [0.55, 1.15, 0.12],
      // The bones when it is stretched out: how far down the wrist and elbow are, how far back the feathers start and the angles they span.
      arm: { wrist: 0.42, elbow: 0.06, back: 0.10, fan: [-4, 88] },
      // Half its thickness, length and breadth, hanging at his side and stretched out.
      pad: { down: 0.27, back: 0.17, slant: 0.10, flare: 0.17, folded: [0.31, 0.46, 0.38], open: [0.130, 0.330, 0.175] },
      plumes: { count: 900, length: 0.170, width: 0.050, lift: 0.32, bend: 0.5, blunt: 0.70, varied: 0.30, hairs: 11, deep: 0.40, root: 0.70, tip: 1.12, strand: 0.13, halo: 0.7, seed: 9 },
      // `reach` is how long the first and the last feather of a row are on the open wing, `light` how much paler its tips are.
      rows: [
        { count: 8, fold: { height: -0.42, length: 0.36, shift: 0.05 }, reach: [0.78, 0.50], width: 0.082, base: 'flightRoot', tip: 'flightTip' },
        { count: 9, fold: { height: -0.14, length: 0.30, shift: -0.04 }, reach: [0.47, 0.33], width: 0.080, base: 'flightRoot', tip: 'flightTip' },
        { count: 9, fold: { height: 0.12, length: 0.25, shift: 0.04 }, reach: [0.40, 0.30], width: 0.080, base: 'wing', tip: 'wingLow' },
        { count: 9, reach: [0.47, 0.34], width: 0.072, base: 'wing', tip: 'shoulder', light: 1.18, hairy: 0.05 },
        { count: 10, reach: [0.36, 0.28], width: 0.062, base: 'wing', tip: 'shoulder', light: 1.10, hairy: 0.08 },
        { count: 11, reach: [0.25, 0.21], width: 0.052, base: 'wing', tip: 'shoulder', hairy: 0.10 },
      ],
    },
    tail: {
      at: [0, 0.50, -0.52],
      petals: [
        { angle: 0, open: 0.42, length: 0.64, width: 0.112 }, { angle: 45, open: 0.46, length: 0.72, width: 0.112 }, { angle: -45, open: 0.46, length: 0.72, width: 0.112 },
        { angle: 88, open: 0.40, length: 0.84, width: 0.114 }, { angle: -88, open: 0.40, length: 0.84, width: 0.114 }, { angle: 180, open: 0.36, length: 0.62, width: 0.112 },
        { angle: 66, open: 0.52, length: 0.44, width: 0.080, green: true }, { angle: -66, open: 0.52, length: 0.44, width: 0.080, green: true },
      ],
    },
    stance: { height: 0.36, headAt: [0, 2.26, 0], neckAt: [0, 1.46, 0], feet: 0.385, feetForward: 0.07, footSize: 1.06 },
  },
};
