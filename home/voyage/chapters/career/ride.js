// The drive as numbers: which stretch of road belongs to which part of the career, where the ring is at any moment of the scroll,
// and where the camera, the astronaut and the spark are while it rolls.
import { ROLES } from '../../../data.js';
import { WINS, LEAD, ROLE, RESULTS, EARLY } from '../../../content.js';
import { frameAt } from '../../../lib/circuit/ground.js';
import { clamp, lerp, seg, smooth, smoother } from '../../engine/clock.js';

export const LEN = 5.8;
const won = [WINS.Intern, WINS['Software Engineer I'], WINS['Software Engineer II'], { ...LEAD.win, line: 'engineers interviewed. I hire, onboard and mentor.' }, WINS['Software Engineer III']];
const LEVEL = [1, 2, 3, 3.6, 4.4], PAGE_AT = ['role-3', 'role-2', 'role-1', 'lead', 'role-0'];
const BEGAN = [[2016, null], [2020, 2], [2020, 10], [2022, 2], [2024, 2], [2026, 12], [2026, 12]]; // year and month every stretch begins, and where the road ends
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const more = (i, at) => {
  if (i === 0) return EARLY.map((job) => `${job.COMPANY}: ${job.FOCUS}`);
  if (at === 'lead') return RESULTS.slice(0, 2).map((r) => `${r.figure} ${r.line}`);
  return ROLE[Number(at.split('-')[1])].ACHIEVEMENTS.slice(0, 2);
};

// one stretch of track for each part of the career. Its length is how long it lasted, its height the level
export const STOPS = [
  { name: 'College and first jobs', when: '2016 to 2020', months: 43, road: 26, fig: 'VIT', line: 'Electronics, four builds and two summer jobs.', level: 0, at: 'early' },
  ...ROLES.map((r, i) => ({ ...r, when: `${r.when}, ${r.months} month${r.months > 1 ? 's' : ''}`, since: r.when, level: LEVEL[i], fig: won[i].figure, line: won[i].line, at: PAGE_AT[i] })),
].map((s, i) => ({ ...s, more: more(i, s.at) }));
const LENGTHS = STOPS.map((s) => s.road || Math.max(9, s.months)), WHOLE = LENGTHS.reduce((a, b) => a + b, 0);
STOPS.reduce((from, s, i) => { s.a = from / WHOLE; s.b = (from + LENGTHS[i]) / WHOLE; return from + LENGTHS[i]; }, 0);
export const LAST = STOPS.length - 1;
export const MONTHS_IN_ALL = STOPS.reduce((sum, s) => sum + s.months, 0);

export const FROM = 0.35, TO = 5.0; // the clock while the ring rolls. Before it we see the whole hill, after it we rise over it
const TODAY = 0.86; // the last role is not over, so the ring stops before the end of the road

// where the ring is: which stretch, how far through it, and how far along the whole road. It lingers in every stretch so it can be read
export function ride(c) {
  const u = clamp((c - FROM) / (TO - FROM)) * STOPS.length, i = Math.min(LAST, Math.floor(u)), f = u - i, s = STOPS[i];
  return { u, i, f, t: lerp(s.a, s.b, i === LAST ? smooth(f) * TODAY : lerp(f, smoother(f), 0.6)) };
}

// the month the ring is passing, read off the road
export function dateAt({ i, f }) {
  const [y0, m0] = BEGAN[i], [y1, m1] = BEGAN[i + 1], from = y0 * 12 + (m0 || 7) - 1, to = y1 * 12 + (m1 || 1) - 1, now = Math.round(lerp(from, to, i === LAST ? 0 : f));
  return m0 ? `${MONTHS[now % 12]} ${Math.floor(now / 12)}` : String(Math.floor(now / 12));
}
// how many months of the career lie behind the ring
export const monthsAt = ({ i, f }) => STOPS.slice(0, i).reduce((sum, s) => sum + s.months, 0) + STOPS[i].months * (i === LAST ? smooth(f) * TODAY : f);

// ---- the camera: one take. Each shot says where it sits beside the ring: back or ahead along the road, out from the hill, up ----
const SHOTS = [
  { c: 0.45, eye: [-2.5, 0.5, 0.8], look: [1.2, -0.2, 0.42], fov: 42, roll: 0 }, // low chase
  { c: 0.95, eye: [-2.3, 0.62, 0.62], look: [1.2, -0.2, 0.4], fov: 42, roll: -2 },
  { c: 1.42, eye: [0.5, 3.3, 0.62], look: [0.25, 0, 0.36], fov: 34, roll: 2 }, // tracking from the side
  { c: 1.9, eye: [0.25, 2.5, 0.5], look: [0.1, 0, 0.36], fov: 32, roll: 0 },
  { c: 2.2, eye: [1.0, 0.34, 0.52], look: [0.3, 0, 0.44], fov: 25, roll: -4 }, // the ring's engraved tread rolls through the lens
  { c: 2.58, eye: [0.92, 0.42, 0.6], look: [0.28, 0, 0.47], fov: 25, roll: -2 },
  { c: 2.95, eye: [-1.3, 0.5, 0.075], look: [1.4, 0.3, 0.2], fov: 46, roll: 5 }, // the edge of the road, close
  { c: 3.42, eye: [-5.5, 8.5, 8.2], look: [0.6, -1.4, 0], fov: 30, roll: 0 }, // from a helicopter
  { c: 3.85, eye: [-3.5, 10, 7], look: [0.4, -1.2, 0], fov: 30, roll: -3 },
  { c: 4.3, eye: [3.1, 0.75, 0.5], look: [0, 0, 0.4], fov: 36, roll: 3 }, // it comes toward you
  { c: 4.48, eye: [0.9, 1.7, 0.6], look: [0.1, 0, 0.38], fov: 38, roll: 2 }, // round its outside, so it never leaves the picture
  { c: 4.66, eye: [-1.5, 0.5, 0.8], look: [1, -0.2, 0.36], fov: 44, roll: 0 }, // chase again, higher
  { c: 5.0, eye: [-0.6, 2.3, 0.85], look: [0, 0, 0.35], fov: 34, roll: 0 },
];
const WHOLE_HILL = { at: [11.5, 8.6, 27.5], look: [0, -0.7, 0], fov: 33 }, ABOVE = { at: [0.5, 31, 10], look: [0, 0, 0], fov: 34 };
const mix3 = (a, b, k) => a.map((v, i) => lerp(v, b[i], k));

function shotAt(c) {
  let i = SHOTS.findIndex((s) => s.c > c);
  if (i < 0) i = SHOTS.length;
  const a = SHOTS[Math.max(0, i - 1)], b = SHOTS[Math.min(SHOTS.length - 1, i)], k = a === b ? 0 : smooth((c - a.c) / (b.c - a.c));
  return { eye: mix3(a.eye, b.eye, k), look: mix3(a.look, b.look, k), fov: lerp(a.fov, b.fov, k), roll: lerp(a.roll, b.roll, k) };
}
// a point given as [along the road, out from the hill, up] beside the ring at t
const besideRing = (t, [along, out, up]) => { const f = frameAt(t); return f.at.addScaledVector(f.ahead, along).addScaledVector(f.out, out).setY(f.at.y + up).toArray(); };
const round = (list) => list.map((v) => Number(v.toFixed(3)));

const STEP = 0.1, moments = Array.from({ length: Math.round((TO - 0.1) / STEP) + 1 }, (_, i) => Number((0.1 + i * STEP).toFixed(2)));
const RIDING = { shift: [0.15, 0], tallShift: [0, 0.2], tallFov: 1.25 }, CENTRED = { shift: [0, 0], tallShift: [0, 0.06], tallFov: 1.5 };
const ASIDE = { shift: [0.16, 0.06], tallShift: [0, 0.06], tallFov: 1.5 }; // the hill stands to the right, and the words have plain ground on the left

export const CAMERA = [
  { t: -0.8, at: [5, 31, 122], look: [0, 2, 0], fov: 37, roll: 0, ...CENTRED, tallFov: 1 },
  { t: -0.45, at: [12, 19, 70], look: [0, 0, 0], fov: 35, roll: 4 },
  { t: -0.18, at: [12.5, 11, 40], look: [0, -0.4, 0], fov: 34, roll: 2 },
  { t: 0, ...WHOLE_HILL, roll: 0, ...ASIDE },
  ...moments.map((c) => {
    const { t } = ride(c), shot = shotAt(c), near = smoother(seg(c, 0.04, 0.62));
    return { t: c, at: round(mix3(WHOLE_HILL.at, besideRing(t, shot.eye), near)), look: round(mix3(WHOLE_HILL.look, besideRing(t, shot.look), near)), fov: lerp(WHOLE_HILL.fov, shot.fov, near), roll: shot.roll * near, ...(c > 0.55 && c < 4.95 && RIDING) };
  }),
  { t: 5.42, ...ABOVE, roll: -4, ...ASIDE, shift: [0.16, 0] },
  // leaving, the road is still in the picture
  { t: LEN, at: [-9, 27, 17], look: [-13, 0, 3], fov: 38, roll: 3, ...CENTRED, tallFov: 1 },
];

const yawOf = (t) => { const { ahead } = frameAt(t); return (Math.atan2(ahead.x, ahead.z) * 180) / Math.PI; };
// the yaw keeps counting up the hill, so he never spins back round
const unwound = (list) => { let before = null; return list.map((k) => { let yaw = k.turn[0]; if (before !== null) while (yaw - before > 180) yaw -= 360; if (before !== null) while (yaw - before < -180) yaw += 360; before = yaw; return { ...k, turn: [yaw, k.turn[1], k.turn[2]] }; }); };
const SMALL = 0.24; // his size beside a ring that is 0.74 across

// while the lens is close on the ring he flies on ahead, out of its way
const ahead = (c) => 0.55 + 2.3 * smooth(seg(c, 1.9, 2.15)) * (1 - smooth(seg(c, 2.75, 3.0)));
// he comes down on the right of the picture, seen from the side, then flies on the hill side of the ring, a little before it, so the lens on the far side sees both
export const SUIT = [
  { t: -0.8, at: [8.9, 27.2, 112.4], turn: [-128, 50, 6], size: 0.62, pose: 'dive', lamps: 8 },
  { t: -0.45, at: [13.1, 15, 60.4], turn: [-124, 52, -6], size: 0.62, pose: 'dive' },
  { t: -0.18, at: [12.1, 6.9, 30.4], turn: [-120, 48, 4], size: 0.6, pose: 'dive' },
  { t: 0, at: [9.8, 4.2, 19.3], turn: [-118, 44, 0], size: 0.5, pose: 'fly' },
  ...unwound(moments.filter((c) => c >= 0.4).map((c) => ({ t: c, at: round(besideRing(ride(c).t, [ahead(c), -0.36, 0.56 + 0.05 * Math.sin(c * 5)])), turn: [yawOf(ride(c).t), 66, 0], size: SMALL, pose: c < 2 ? 'fly' : c < 3.9 ? 'chase' : 'fly' }))),
  { t: 5.42, at: [-1.5, 6, 3], turn: [-90, 30, 0], size: 0.5, pose: 'float' },
  { t: LEN, at: [-22, 8, 6], turn: [-90, 62, 10], size: 0.62, pose: 'chase' },
];
export const SPARK = [
  { t: -0.8, at: [8.6, 24.6, 104], power: 1.2, big: 0.07 },
  { t: -0.45, at: [14, 12.6, 52], power: 1.2, big: 0.07 },
  { t: -0.18, at: [12.6, 4.6, 23.5], power: 1.1, big: 0.06 },
  { t: 0, at: [10.2, 1.2, 13], power: 1.1, big: 0.05 },
  ...moments.filter((c) => c >= 0.4).map((c) => ({ t: c, at: round(besideRing(Math.min(1, ride(c).t + 0.016), [0, -0.1, 0.62])), power: 1, big: 0.035 })),
  { t: 5.42, at: [-4, 7, 3], power: 1.2, big: 0.06 },
  { t: LEN, at: [-30, 8, 5], power: 1.3, big: 0.08 },
];
export const FOCUS = [
  { t: -0.8, focus: 'suit', opening: 0.012, blur: 0.02 },
  { t: -0.3, focus: 'suit', opening: 0.008, blur: 0.02 },
  { t: -0.05, focus: [0, 0, 0], opening: 0.006, blur: 0.02 },
  ...moments.filter((c) => c >= 0.5).map((c) => { const close = seg(c, 1.95, 2.2) * (1 - seg(c, 2.6, 3.0)), wide = seg(c, 3.0, 3.4) * (1 - seg(c, 3.9, 4.2)); return { t: c, focus: round(besideRing(ride(c).t, [0.3 * close, 0, 0.37 + 0.08 * close])), opening: 0.02 + 0.012 * close - 0.014 * wide, blur: 0.026 }; }),
  { t: 5.42, focus: [0, 0, 0], opening: 0.006, blur: 0.02 },
];
