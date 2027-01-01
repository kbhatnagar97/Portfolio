// Where the eleven prints hang in the dark, when the camera stays with each of them, and the way the camera, the astronaut and the spark take past them
// to the gold figures at the far end.
import { CREDS } from '../../../content.js';
import { clamp, lerp, seg, smooth } from '../../engine/clock.js';
import { ADVANCE, SAG, SIZE } from './gold.js';
import { SINK, poolAt } from './melt.js';

export const LEN = 5;
export const MOUNT = 0.2, FRAME = 0.13; // round the paper of every print: the cream mount and the bronze frame
export const FIGURES = [1.5, 1.6, -45]; // the middle of the gold figures
export const MELT = [3.26, 4.86]; // the clock while the scroll melts them
const FIRST = 0.1, EVERY = 0.275; // when the first print is before us, and how long to the next
export const HOLD = 0.07; // the camera stays with a print this long before and after its moment, so each is seen sharp and still
const FOV = 30, FILLS = 0.53; // a print takes this much of the screen's height
const PUSH = [1.05, 0.97]; // while it stays, the camera comes a little closer

// [x, y, z, turned to the side, tilted: up is plus, in degrees]. One winding row that climbs: to the right, up, back to the left, up, to the right again,
// each a little deeper in the dark. Whatever we have passed is below or behind the lens, so nothing ever hangs in front of the print we look at.
// The top row is seen a little from above, which keeps the far gold behind the print and not under the words
const PLACES = [[-7.2, 0, 9, 10, 0], [-2.4, 0.3, 7.6, -6, -3], [2.4, -0.2, 6.2, 8, 3], [7.2, 0.2, 4.8, -10, 0], [9.6, 6.1, 3.4, -8, 3], [4.8, 6.3, 2, 6, 5], [0, 5.9, 0.6, -8, 3], [-4.8, 6.2, -0.8, 10, 5], [-7.2, 12.2, -2.2, 8, 9], [-2.4, 12, -3.6, -6, 11], [2.4, 12.1, -5, 0, 10]];
const SHAPES = { 'six-sigma': 693 / 1000, 'deep-learning': 800 / 617, 'applause-2022': 774 / 858, 'spot-2023-02': 772 / 845, 'loyalty-2023': 800 / 541, 'spot-2023-11': 800 / 908, 'spot-2024-04': 800 / 880, 'spot-2026-04': 800 / 899, 'service-honors': 800 / 566, 'cca-foundations': 800 / 618, 'cca-professional': 800 / 618 }; // wide by high, as the pictures are

const rad = (deg) => (deg * Math.PI) / 180, add = (a, b, k = 1) => a.map((v, i) => v + b[i] * k), round = (list) => list.map((v) => Number(v.toFixed(3)));
export const PRINTS = CREDS.map((cred, i) => {
  const [x, y, z, yaw, tilt] = PLACES[i], ratio = SHAPES[cred.id], high = ratio < 1 ? 2.7 : 2.25, facing = [Math.sin(rad(yaw)) * Math.cos(rad(tilt)), Math.sin(rad(tilt)), Math.cos(rad(yaw)) * Math.cos(rad(tilt))];
  return { cred, i, at: [x, y, z], yaw: rad(yaw), tilt: rad(tilt), facing, right: [Math.cos(rad(yaw)), 0, -Math.sin(rad(yaw))], high, wide: high * ratio, t: FIRST + i * EVERY, away: high / FILLS / (2 * Math.tan(rad(FOV / 2))) };
});
export const LAST_PRINT = PRINTS.at(-1).t;
// which print is before us, and how far the clock is from the moment the next one takes over
export const printAt = (c) => clamp(Math.round((c - FIRST) / EVERY), 0, PRINTS.length - 1);
export const toTheTurn = (c) => { const i = printAt(c), t = PRINTS[i].t; return Math.min(i ? c - t + EVERY / 2 : 1, i < PRINTS.length - 1 ? t + EVERY / 2 - c : 1); };

// the number the gold figures show. It is 928 with the first Claude exam before us and 983 with the second
const [SCORE_ONE, SCORE_TWO] = [928, 983], [ONE, TWO] = [PRINTS.at(-2).t, LAST_PRINT];
export const countAt = (c) => (c < ONE ? SCORE_ONE * seg(c, -0.5, ONE - 0.06) ** 1.4 : lerp(SCORE_ONE, SCORE_TWO, smooth(seg(c, ONE + 0.07, TWO - 0.06))));

const [gx, gy, gz] = FIGURES, POOL_END = gy - SINK + poolAt(1); // where the pool stands when all is melted
const meltAt = (c) => smooth(seg(c, MELT[0], MELT[1]));
// how high the top of the figures stands at x, measured from their middle, while they run down. gold.js bends them the same way
export const topAt = (melt, x) => gy - SINK * melt * melt + 0.31 * SIZE - melt * SAG * (0.62 + 0.38 * Math.sin(x * 0.83 + 1.3)) - melt * 0.3;
// the top of the last figure, where he sits while it runs away under him
const seat = (c) => { const x = ADVANCE * SIZE; return [gx + x + 0.3, topAt(meltAt(c), x) + 0.42, gz + 0.5]; };
const SHOWN = { shift: [0.13, 0], tallShift: [0, 0.08], tallFov: 1.22 }, PLAIN = { shift: [0, 0], tallShift: [0, 0.04], tallFov: 1.6 };
const LAST = PRINTS.at(-1), OVER = LAST.t + HOLD + 0.16, ARRIVED = 3.42, stays = (p) => [p.t - HOLD, p.t + HOLD];
// the middle of the frame with its plate lies a little under the middle of the paper
const lookAt = (p) => add(p.at, [0, -0.2, 0]);
export const CAMERA = [
  { t: -0.78, at: [112, 15, 44], look: [30, 0, 0], fov: 38, roll: 0, ...PLAIN, tallFov: 1 },
  { t: -0.42, at: [58, 8, 36], look: [0, 0, 2], fov: 36, roll: -5 },
  { t: -0.16, at: [22, 3.4, 29], look: [-2, 1, 6], fov: 34, roll: -2 },
  ...PRINTS.flatMap((p) => stays(p).map((t, n) => ({ t, at: round(add(lookAt(p), p.facing, p.away * PUSH[n])), look: lookAt(p), fov: FOV, roll: (p.i % 2 ? 1 : -1) * (n ? 0.6 : 1.2), ...SHOWN }))),
  // over the top of the last print, and there is the number it stands for
  { t: OVER, at: [LAST.at[0] - 0.4, LAST.at[1] + 3.4, LAST.at[2] - 1.5], look: [gx, gy, gz], fov: 30, roll: 0, ...PLAIN, tallFov: 1.9 },
  { t: ARRIVED, at: [gx - 0.6, gy + 0.1, gz + 24], look: [gx, gy + 0.9, gz], fov: 30, roll: 0, ...PLAIN, tallFov: 1.9, rest: true },
  { t: 3.9, at: [gx - 8.5, gy - 2.1, gz + 17], look: [gx - 1.5, gy + 0.4, gz], fov: 32, roll: -3, tallFov: 1.5 },
  { t: 4.38, at: [gx + 6.5, gy - 3.2, gz + 14.5], look: [gx + 1.2, gy - 0.8, gz], fov: 34, roll: 3, tallFov: 1.4 },
  { t: 4.74, at: [gx + 1.5, POOL_END + 1.5, gz + 8.5], look: [gx, POOL_END + 0.6, gz], fov: 36, roll: 0, tallFov: 1.3 },
  { t: LEN, at: [gx + 0.4, POOL_END + 0.62, gz + 5.2], look: [gx + 0.2, POOL_END - 0.5, gz + 2.6], fov: 40, roll: -2, ...PLAIN, tallFov: 1 },
];

const SITS = 0.38; // his size while he sits on a frame
// he sits on the top of each frame, at its left end, and flies on to the next while the camera does
const perch = (p) => round(add(add(add(p.at, [0, p.high / 2 + MOUNT + FRAME + 0.15, 0]), p.right, -p.wide / 2 + 0.2), p.facing, 0.06));
const deg = (r) => (r * 180) / Math.PI;
const hops = PRINTS.slice(1).map((p, n) => {
  const a = perch(PRINTS[n]), b = perch(p), across = b[0] - a[0];
  return { t: (PRINTS[n].t + p.t) / 2, at: round([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2 + 0.7, (a[2] + b[2]) / 2 + 0.3]), turn: Math.abs(across) > 2 ? [Math.sign(across) * 78, 58, 0] : [deg(p.yaw), -12, 0], size: SITS, pose: Math.abs(across) > 2 ? 'fly' : 'float' };
});
export const SUIT = [
  { t: -0.78, at: [92, 9, 36], turn: [-90, 62, 10], size: 0.62, pose: 'chase', lamps: 8 },
  { t: -0.5, at: [60.5, 8.6, 34.2], turn: [-104, 58, -6], size: 0.62, pose: 'fly' },
  { t: -0.2, at: [20, 3.4, 22], turn: [-120, 40, -6], size: 0.56, pose: 'fly' },
  ...PRINTS.flatMap((p) => stays(p).map((t) => ({ t, at: perch(p), turn: [deg(p.yaw) + 14, 0, 0], size: SITS, pose: 'sit' }))),
  ...hops,
  { t: OVER + 0.08, at: [gx + 13, gy + 8, -24], turn: [-140, 56, 0], size: 0.6, pose: 'dive' },
  ...[ARRIVED, 3.5, 3.7, 3.9, 4.1, 4.3, 4.5].map((c) => ({ t: c, at: round(seat(c)), turn: [-8, 0, 0], size: 0.62, pose: 'sit' })),
  { t: 4.74, at: [gx + 6.4, gy + 0.2, gz + 2.6], turn: [-30, 0, 4], size: 0.62, pose: 'float' },
  { t: LEN, at: [gx + 3.4, gy + 2.6, gz + 3], turn: [-160, -40, 0], size: 0.62, pose: 'fly' },
].sort((a, b) => a.t - b.t);
// the spark waits at the far top corner of each print
export const SPARK = [
  { t: -0.78, at: [84, 8, 33], power: 1.2, big: 0.07 },
  { t: -0.5, at: [56, 8, 32], power: 1.2, big: 0.07 },
  { t: -0.2, at: [15, 3, 19], power: 1.1, big: 0.05 },
  ...PRINTS.map((p) => ({ t: p.t, at: round(add(add(add(p.at, p.facing, 0.5), p.right, p.wide / 2 + MOUNT + FRAME + 0.22), [0, p.high / 2 + 0.3, 0])), power: 0.9, big: 0.035 })),
  { t: ARRIVED, at: [gx + 6, gy + 3.6, gz + 3], power: 1.1, big: 0.06 },
  { t: 4.36, at: [gx + 8.5, gy - 1.6, gz + 5], power: 1.1, big: 0.06 },
  { t: 4.8, at: [gx, gy + 3, gz + 3], power: 1.2, big: 0.07 },
  { t: LEN, at: [gx, gy + 16, gz + 4], power: 1.3, big: 0.09 },
];
export const FOCUS = [
  { t: -0.78, focus: 'suit', opening: 0.012, blur: 0.02 },
  { t: -0.16, focus: PRINTS[0].at, opening: 0.014, blur: 0.022 },
  ...PRINTS.flatMap((p) => stays(p).map((t) => ({ t, focus: p.at, opening: 0.03, blur: 0.026 }))),
  { t: OVER, focus: FIGURES, opening: 0.02, blur: 0.02 },
  { t: 4.74, focus: FIGURES, opening: 0.012, blur: 0.02 },
  { t: LEN, focus: [gx, POOL_END, gz + 3], opening: 0.02, blur: 0.024 },
];
