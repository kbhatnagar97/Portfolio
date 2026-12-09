// Wheels, brakes and suspension (gdd 13.1 and 13.5, car-realism 9 to 11). Wheels never rotate: their textures
// scroll in materials.ts, and steering reaches wheels, brakes and the outer ends of the suspension through corner
// matrices.
import { CylinderGeometry } from 'three';
import type { BufferGeometry } from 'three';
import type { IBuildJob } from '../contracts';
import { around, blob, detailed, lathe, mirrorX, path3, setBy, setConst, smoothstep, steps, sweep } from './geometry';
import type { IProfilePoint } from './geometry';
import { BIN_ATTRIBUTES, carbonPart, keep } from './parts';
import type { IBins } from './parts';
import { CORNERS, RIM_FLANGE } from './spec';
import type { IAxle } from './spec';

/** Wheel surfaces read by the wheel shader from aTag. */
export const SURFACE = { rubber: 0, rim: 1, cover: 2, nut: 3, hub: 4 } as const;

/**
 * Wheel atlas coordinates within one blur band: the face is polar, v = 0.5 r / FACE_RADIUS, below the tread,
 * v = 0.5 + 0.5 t across the tread from the outer shoulder to the inner one.
 */
export const FACE_RADIUS = 0.355;
export const TREAD_FROM = 0.335; // radius where the face texture hands over to the tread
const faceV = (r: number) => 0.5 * Math.min(1, r / FACE_RADIUS);

// car-realism 9.2: half profile of the front tyre, radius and axial distance from the centre plane
const TYRE: readonly (readonly [number, number])[] = [
  [0.252, 0.133],
  [0.27, 0.138],
  [0.295, 0.14],
  [0.32, 0.137],
  [0.335, 0.131],
  [0.34, 0.128],
  [0.349, 0.115],
  [0.3525, 0.098],
  [0.3535, 0.05],
  [0.354, 0],
];

const wheelProfile = (axle: IAxle): IProfilePoint[] => {
  const k = axle.width / 0.28;
  const radial = (r: number) => RIM_FLANGE + ((r - RIM_FLANGE) * (axle.radius - RIM_FLANGE)) / (0.3525 - RIM_FLANGE);
  const rimFace = 0.137 * k;
  const face = (r: number, a: number, tag: number, sharp = false): IProfilePoint => ({ r, a, v: faceV(r), tag, sharp });
  // the 2026 face (research car-2026 4.2): one big centre nut (rule C10.9.1) in an open hub well, the annular cover
  // the rules require (C10.7.5), dished toward the centre, and a lip ring in body colour
  const profile: IProfilePoint[] = [
    face(0, rimFace + 0.04, SURFACE.nut),
    face(0.03, rimFace + 0.04, SURFACE.nut),
    face(0.045, rimFace + 0.032, SURFACE.nut),
    face(0.05, rimFace + 0.012, SURFACE.nut, true),
    face(0.05, rimFace - 0.02, SURFACE.hub, true),
    face(0.095, rimFace - 0.02, SURFACE.hub, true),
    face(0.095, rimFace - 0.006, SURFACE.cover),
    face(0.17, rimFace - 0.002, SURFACE.cover),
    face(0.235, rimFace, SURFACE.cover, true),
    face(0.238, rimFace + 0.003, SURFACE.rim),
    face(0.245, rimFace + 0.002, SURFACE.rim),
    face(RIM_FLANGE, rimFace - 0.003, SURFACE.rim, true),
  ];
  const outerTyre = TYRE.map(([r, a]) => [radial(r), a * k] as const);
  const sidewall = outerTyre.filter(([r]) => r <= radial(TREAD_FROM) + 1e-6);
  const tread = [...outerTyre.filter(([r]) => r > radial(TREAD_FROM) + 1e-6)];
  for (let i = tread.length - 2; i >= 0; i--) tread.push([tread[i][0], -tread[i][1]]);
  for (const [r, a] of sidewall) profile.push(face(r, a, SURFACE.rubber));
  // the tread band runs by arc length, so the rubber texture keeps its scale over the shoulders
  let length = 0;
  const along = tread.map(([r, a], i) => (length += i === 0 ? 0 : Math.hypot(r - tread[i - 1][0], a - tread[i - 1][1])));
  tread.forEach(([r, a], i) => profile.push({ r, a, v: 0.5 + (0.5 * along[i]) / length, tag: SURFACE.rubber }));
  for (let i = sidewall.length - 1; i >= 0; i--) {
    const [r, a] = sidewall[i];
    profile.push(face(r, -a, SURFACE.rubber, i === 0));
  }
  // inner flange, then the barrel and a disc behind the hub well close the wheel for views from inside the car
  profile.push(
    face(RIM_FLANGE, -rimFace + 0.003, SURFACE.rim),
    face(0.242, -rimFace - 0.002, SURFACE.rim, true),
    face(0.235, -rimFace + 0.004, SURFACE.rim),
    face(0.235, rimFace - 0.025, SURFACE.rim, true),
    face(0.04, rimFace - 0.025, SURFACE.rim),
  );
  return profile;
};

/** Sets the tyre on the road: the contact patch flattens and the sidewall bulges a little over it. */
const seat = (geometry: BufferGeometry, centreY: number, halfWidth: number) => {
  const p = geometry.getAttribute('position');
  const n = geometry.getAttribute('normal');
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i) + centreY;
    const low = smoothstep(0.06, 0, y);
    if (low <= 0) continue;
    const a = p.getX(i);
    if (Math.abs(a) > halfWidth * 0.75) p.setX(i, a + Math.sign(a) * 0.006 * low);
    if (y < 0.0005) {
      p.setY(i, 0.0005 - centreY);
      n.setXYZ(i, n.getX(i) * 0.2, -1, n.getZ(i) * 0.2);
    }
  }
  return geometry;
};

const atCorner = (geometry: BufferGeometry, corner: number, x: number, axle: IAxle) =>
  setConst(geometry.translate(x, axle.y, axle.z), 'aCorner', [corner]);

const buildWheels = (bins: IBins, detail: number) => {
  const segments = around(64, detail, 16);
  CORNERS.forEach(({ axle, side }, corner) => {
    const wheel = seat(lathe(wheelProfile(axle), segments, side), axle.y, axle.width / 2);
    bins.wheels.push(keep(atCorner(wheel, corner, side * axle.x, axle), BIN_ATTRIBUTES.wheels));
    // shadow stand in: a plain drum just inside the tyre, so casters never poke through the surfaces they shade
    const drum = new CylinderGeometry(axle.radius - 0.01, axle.radius - 0.01, axle.width - 0.02, 16).rotateZ(Math.PI / 2);
    bins.proxy.push(keep(drum.translate(side * axle.x, axle.y, axle.z), BIN_ATTRIBUTES.proxy));
  });
};

// Brakes: the carbon duct drum, the disc that glows, a caliper and, at the front, the duct scoop (car-realism 10).

const ring = (inner: number, outer: number, a0: number, a1: number): IProfilePoint[] => [
  { r: inner, a: a1, v: 0, sharp: true },
  { r: outer, a: a1, v: 0, sharp: true },
  { r: outer, a: a0, v: 0, sharp: true },
  { r: inner, a: a0, v: 0, sharp: true },
  { r: inner, a: a1, v: 0 },
];

const buildBrakes = (bins: IBins, detail: number) => {
  const segments = around(40, detail, 14);
  CORNERS.forEach(({ axle, side }, corner) => {
    const front = corner < 2;
    const drum = lathe(
      [
        { r: 0.06, a: -0.03, v: 0 },
        { r: 0.2, a: -0.03, v: 0, sharp: true },
        { r: 0.205, a: -0.08, v: 0 },
        { r: 0.2, a: -0.135, v: 0, sharp: true },
        { r: 0.175, a: -0.14, v: 0 },
      ],
      segments,
      side,
    );
    const disc = lathe(ring(0.08, front ? 0.164 : 0.14, -0.112, -0.08), segments, side);
    const rows = detailed(8, detail, 4);
    const turns = detailed(12, detail, 6);
    const caliper = blob(0.022, 0.05, 0.03, 3, 3, rows, turns).translate(side * -0.096, 0.07, 0.12);
    const parts: [BufferGeometry, number][] = [
      [drum, 0],
      [disc, 1],
      [caliper, 0],
    ];
    if (front) parts.push([blob(0.03, 0.07, 0.05, 3, 4, rows, turns).translate(side * -0.17, 0.03, -0.12), 0]);
    for (const [part, glow] of parts) {
      setConst(part, 'aGlow', [glow]);
      bins.brakes.push(keep(atCorner(part, corner, side * axle.x, axle), BIN_ATTRIBUTES.brakes));
    }
  });
};

// Suspension of the right side; the left is its mirror image. Pickups follow car-realism 11.

type TPoint = readonly [number, number, number];
interface IMember {
  readonly from: TPoint; // chassis end
  readonly to: TPoint; // upright end
  readonly round?: boolean; // push and pull rods are round, wishbones are faired
  readonly steers?: boolean; // the track rod's outer end turns with the wheel
}

const wishbone = (front: TPoint, rear: TPoint, outer: TPoint): IMember[] => [
  { from: front, to: outer },
  { from: rear, to: outer },
];

const FRONT_MEMBERS: IMember[] = [
  ...wishbone([0.17, 0.2, -1.95], [0.17, 0.2, -1.4], [0.7, 0.16, -1.7]),
  ...wishbone([0.2, 0.47, -1.9], [0.2, 0.47, -1.5], [0.68, 0.5, -1.68]),
  { from: [0.14, 0.6, -1.55], to: [0.66, 0.19, -1.7], round: true },
  { from: [0.2, 0.33, -1.75], to: [0.7, 0.31, -1.8], steers: true },
];
const REAR_MEMBERS: IMember[] = [
  ...wishbone([0.1, 0.27, 1.45], [0.1, 0.27, 1.95], [0.66, 0.2, 1.7]),
  ...wishbone([0.1, 0.42, 1.5], [0.1, 0.42, 1.9], [0.64, 0.5, 1.72]),
  { from: [0.1, 0.46, 1.55], to: [0.62, 0.2, 1.7], round: true },
  { from: [0.1, 0.33, 1.95], to: [0.66, 0.31, 1.92] },
];

/** Suspension matrices: corners 0 to 3 follow the wheel without steering, 4 to 7 with it. */
export const STEERED = 4;

const member = (m: IMember, detail: number) => {
  const { from, to } = m;
  // a slight droop keeps long members from reading as ruler straight
  const mid: TPoint = [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2 - 0.004, (from[2] + to[2]) / 2];
  const half = m.round ? [0.014, 0.014] : [0.0275, 0.011];
  return sweep(
    (t, out) => path3([from, mid, to], t, out),
    (_t, v, out) => out.set(half[0] * Math.cos(2 * Math.PI * v), half[1] * Math.sin(2 * Math.PI * v)),
    steps(detailed(8, detail, 4)),
    detailed(12, detail, 6),
    undefined,
    { flip: true },
  );
};

const buildSuspension = (bins: IBins, detail: number) => {
  for (const [members, right] of [
    [FRONT_MEMBERS, 1],
    [REAR_MEMBERS, 3],
  ] as const) {
    for (const m of members) {
      const geometry = member(m, detail);
      const uv = geometry.getAttribute('uv');
      const weight = (i: number) => uv.getY(i);
      const corner = right + (m.steers ? STEERED : 0);
      const mirror = mirrorX(geometry);
      bins.carbon.push(carbonPart(geometry, 0.8, corner, weight), carbonPart(mirror, 0.8, corner - 1, weight));
    }
  }
};

/** The rivals' far mesh wheels: plain drums with a tread and a cover face, which still steer and turn. */
export const farWheels = (): BufferGeometry[] =>
  CORNERS.map(({ axle, side }, corner) => {
    const drum = new CylinderGeometry(axle.radius, axle.radius, axle.width, 10).rotateZ(Math.PI / 2);
    const face = (x: number) => Math.abs(x) > 0.9;
    setBy(drum, 'aTag', 1, (_p, n, _i, out) => {
      out[0] = face(n.x) ? SURFACE.cover : SURFACE.rubber;
    });
    setBy(drum, 'uv', 2, (_p, n, _i, out) => {
      out[0] = 0;
      out[1] = face(n.x) ? faceV(0.15) : 0.75;
    });
    return keep(atCorner(drum, corner, side * axle.x, axle), BIN_ATTRIBUTES.wheels);
  });

/** Build jobs for the unsprung parts. */
export const wheelJobs = (bins: IBins, detail: number): IBuildJob[] => [
  { label: 'wheels', weight: 3, run: () => buildWheels(bins, detail) },
  { label: 'brakes', weight: 1, run: () => buildBrakes(bins, detail) },
  { label: 'suspension', weight: 1, run: () => buildSuspension(bins, detail) },
];
