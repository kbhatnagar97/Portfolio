// The per metre tables of ITrackTables, built once at load from the committed centreline and the design data.
import { CatmullRomCurve3, Vector3 } from 'three';
import type { ICorner, ITrackTables } from '../contracts';
import centreline from './centreline.json';
import { CORNERS, ELEVATION, KERBS, roadWidth, RUN_OFFS, STRAIGHTS, WALL_GAP, type IRunOff } from './data';

const ARC_DIVISIONS = 8000; // three's default 200 drifts by metres on a 6 km loop
const G = 9.81;
const GRIP_MIN = 0.7;
const GRIP_MAX = 1.6;
const GRIP_BLEND_M = 30;
const APEX_SEARCH_M = 20; // around both the marker and the apex: the research apex is the speed minimum, not the tightest point
const FLAT_KMH = 330; // a flat out corner must stay flat at the game's top speed with the aero closed and boost on
const LINE_CURVATURE_HALF_M = 5;
const ADJACENT_SMOOTH_TAPS = 9; // softens the step where two corner zones touch
const RUN_OFF_EASE_M = 20;

export const LAP_LENGTH: number = centreline.length;
const COUNT = Math.ceil(LAP_LENGTH);

const wrapPi = (a: number) => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));
const wrapS = (s: number) => {
  const w = ((s % LAP_LENGTH) + LAP_LENGTH) % LAP_LENGTH;
  return w >= LAP_LENGTH ? 0 : w;
};
/** Metres from zone start to s, and the zone's span, both along the lap. */
const into = (s: number, from: number) => wrapS(s - from);

/** Monotone cubic (PCHIP) through [s, h] points, periodic over the lap, so heights never overshoot the table. */
const makeProfile = (points: readonly (readonly [number, number])[]) => {
  const xs = [...points.map((p) => p[0]), LAP_LENGTH];
  const ys = [...points.map((p) => p[1]), points[0][1]];
  const n = xs.length - 1;
  const h = Array.from({ length: n }, (_, k) => xs[k + 1] - xs[k]);
  const delta = h.map((hk, k) => (ys[k + 1] - ys[k]) / hk);
  const slope = Array.from({ length: n + 1 }, (_, k) => {
    const [km, kp] = [(k - 1 + n) % n, k % n];
    const [d0, d1, h0, h1] = [delta[km], delta[kp], h[km], h[kp]];
    if (d0 * d1 <= 0) return 0;
    return (3 * (h0 + h1)) / ((2 * h1 + h0) / d0 + (h1 + 2 * h0) / d1);
  });
  return (s: number) => {
    let k = 0;
    while (k < n - 1 && s >= xs[k + 1]) k++;
    const t = (s - xs[k]) / h[k];
    const [y0, y1, m0, m1] = [ys[k], ys[k + 1], slope[k] * h[k], slope[k + 1] * h[k]];
    const t2 = t * t;
    const t3 = t2 * t;
    const value = (2 * t3 - 3 * t2 + 1) * y0 + (t3 - 2 * t2 + t) * m0 + (-2 * t3 + 3 * t2) * y1 + (t3 - t2) * m1;
    const d = ((6 * t2 - 6 * t) * y0 + (3 * t2 - 4 * t + 1) * m0 + (-6 * t2 + 6 * t) * y1 + (3 * t2 - 2 * t) * m1) / h[k];
    return { value, grade: d };
  };
};

/** The committed racing line (centimetres at equal steps of about 2 m) at s, a uniform Catmull Rom between steps. */
const lineAt = (s: number) => {
  const steps = centreline.line.length;
  const k = (s / LAP_LENGTH) * steps;
  const i = Math.floor(k);
  const t = k - i;
  const at = (j: number) => centreline.line[(i + j + steps) % steps] / 100;
  const [p0, p1, p2, p3] = [at(-1), at(0), at(1), at(2)];
  return 0.5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (3 * p1 - p0 - 3 * p2 + p3) * t * t * t);
};

/** Extra metres between the edge line and the wall where a run off widens the verge, eased in and out. */
const runOffAt = (s: number, zones: readonly IRunOff[]) => {
  let extra = 0;
  for (const zone of zones) {
    const span = into(zone.to, zone.from);
    const at = into(s, zone.from);
    if (at > span) continue;
    const ease = Math.min(1, at / RUN_OFF_EASE_M, (span - at) / RUN_OFF_EASE_M);
    extra = Math.max(extra, zone.depth * ease * ease * (3 - 2 * ease));
  }
  return extra;
};

const boxSmooth = (src: Float32Array, taps: number) => {
  const out = new Float32Array(src.length);
  const r = (taps - 1) / 2;
  for (let i = 0; i < src.length; i++) {
    let sum = 0;
    for (let j = -r; j <= r; j++) sum += src[(i + j + src.length) % src.length];
    out[i] = sum / taps;
  }
  return out;
};

/** Signed curvature of the racing line at each metre, over 10 m: about what the car's lateral spring can follow. */
const lineCurvature = (x: Float32Array, z: Float32Array, heading: Float32Array, line: Float32Array) => {
  const n = x.length;
  const half = LINE_CURVATURE_HALF_M;
  const rx = new Float64Array(n);
  const rz = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    rx[i] = x[i] - line[i] * Math.cos(heading[i]);
    rz[i] = z[i] + line[i] * Math.sin(heading[i]);
  }
  const at = (i: number) => (i + n) % n;
  const dir = new Float64Array(n);
  for (let i = 0; i < n; i++) dir[i] = Math.atan2(-(rx[at(i + 1)] - rx[at(i - 1)]), -(rz[at(i + 1)] - rz[at(i - 1)]));
  const k = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let arc = 0;
    for (let j = -half; j < half; j++) arc += Math.hypot(rx[at(i + j + 1)] - rx[at(i + j)], rz[at(i + j + 1)] - rz[at(i + j)]);
    k[i] = wrapPi(dir[at(i + half)] - dir[at(i - half)]) / arc;
  }
  return k;
};

/** A scale per corner so its reference apex speed is the grip limit on the line there, blended to 1 over 30 m outside the zone. */
const gripTable = (corners: readonly ICorner[], kLine: Float32Array) => {
  const n = kLine.length;
  const tightest = (from: number, to: number) => {
    let k = 0;
    for (let d = 0; d <= into(to, from); d++) k = Math.max(k, Math.abs(kLine[Math.floor(wrapS(from + d)) % n]));
    return k;
  };
  const scales = corners.map((c) => {
    const flat = CORNERS.find((row) => row.id === c.id)?.phase === 'flat';
    const v = (flat ? Math.max(c.apexKmh ?? 0, FLAT_KMH) : (c.apexKmh ?? 0)) / 3.6;
    const apex = c.apexS ?? c.markerS;
    const [first, last] = into(apex, c.markerS) < LAP_LENGTH / 2 ? [c.markerS, apex] : [apex, c.markerS];
    // the search runs from just before the earlier of marker and apex to just after the later, kept inside the zone
    const from = into(first - APEX_SEARCH_M, c.zoneFrom) < into(c.zoneTo, c.zoneFrom) ? first - APEX_SEARCH_M : c.zoneFrom;
    const to = into(last + APEX_SEARCH_M, c.zoneFrom) < into(c.zoneTo, c.zoneFrom) ? last + APEX_SEARCH_M : c.zoneTo;
    const scale = (v * v * tightest(from, to)) / (G * Math.min(4, 1.8 + 0.0005 * v * v));
    return Math.min(GRIP_MAX, Math.max(GRIP_MIN, scale));
  });
  const raw = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let inside = -1;
    let weight = 0;
    let sum = 0;
    corners.forEach((c, ci) => {
      const span = into(c.zoneTo, c.zoneFrom);
      const at = into(i, c.zoneFrom);
      if (at <= span) inside = ci;
      const outside = at <= span ? 0 : Math.min(at - span, LAP_LENGTH - at);
      const w = Math.max(0, 1 - outside / GRIP_BLEND_M);
      weight += w;
      sum += w * (scales[ci] - 1);
    });
    raw[i] = inside >= 0 ? scales[inside] : 1 + sum / Math.max(1, weight);
  }
  return { grip: boxSmooth(raw, ADJACENT_SMOOTH_TAPS), scales };
};

export interface IBuiltTables {
  readonly tables: ITrackTables;
  readonly gripScales: readonly number[]; // per corner, in corner order
}

export const buildTables = (corners: readonly ICorner[]): IBuiltTables => {
  const curve = new CatmullRomCurve3(
    centreline.points.map(([x, z]) => new Vector3(x, 0, z)),
    true,
    'centripetal',
  );
  curve.arcLengthDivisions = ARC_DIVISIONS;
  const point = new Vector3();
  const tangent = new Vector3();
  const headingAt = (s: number) => {
    curve.getTangentAt(wrapS(s) / LAP_LENGTH, tangent);
    return Math.atan2(-tangent.x, -tangent.z);
  };

  const x = new Float32Array(COUNT);
  const y = new Float32Array(COUNT);
  const z = new Float32Array(COUNT);
  const heading = new Float32Array(COUNT);
  const grade = new Float32Array(COUNT);
  const edgeLeft = new Float32Array(COUNT);
  const edgeRight = new Float32Array(COUNT);
  const wallLeft = new Float32Array(COUNT);
  const wallRight = new Float32Array(COUNT);
  const kerbLeft = new Uint8Array(COUNT);
  const kerbRight = new Uint8Array(COUNT);
  const line = new Float32Array(COUNT);
  const straight = new Uint8Array(COUNT);
  const profile = makeProfile(ELEVATION);
  const runOffsLeft = RUN_OFFS.filter((zone) => zone.side === 'left');
  const runOffsRight = RUN_OFFS.filter((zone) => zone.side === 'right');

  for (let i = 0; i < COUNT; i++) {
    curve.getPointAt(i / LAP_LENGTH, point);
    x[i] = point.x;
    z[i] = point.z;
    heading[i] = headingAt(i);
    const h = profile(i);
    y[i] = h.value;
    grade[i] = h.grade;
    const half = roadWidth(i, LAP_LENGTH) / 2;
    edgeLeft[i] = half;
    edgeRight[i] = half;
    wallLeft[i] = half + WALL_GAP + runOffAt(i, runOffsLeft);
    wallRight[i] = half + WALL_GAP + runOffAt(i, runOffsRight);
    line[i] = lineAt(i);
  }

  // central difference over 2 m; the last cell is shorter than 1 m, so its neighbours come from the curve itself
  const raw = new Float32Array(COUNT);
  for (let i = 0; i < COUNT; i++) {
    const ahead = i + 1 < COUNT ? heading[i + 1] : headingAt(i + 1);
    const behind = i > 0 ? heading[i - 1] : headingAt(-1);
    raw[i] = wrapPi(ahead - behind) / 2;
  }
  const curvature = boxSmooth(raw, 5);

  for (const zone of KERBS) {
    const flags = zone.side === 'left' ? kerbLeft : kerbRight;
    const span = into(zone.to, zone.from);
    for (let d = 0; d < span; d++) flags[Math.floor(wrapS(zone.from + d))] = 1;
  }
  for (const zone of STRAIGHTS) {
    const span = into(zone.to, zone.from);
    // a cell is in when all of it is: the aero opens past from and closes before to
    for (let d = Math.ceil(zone.from) - zone.from; d + 1 <= span; d++) straight[Math.floor(wrapS(zone.from + d))] = 1;
  }

  const { grip, scales } = gripTable(corners, lineCurvature(x, z, heading, line));
  return {
    tables: { count: COUNT, x, y, z, heading, curvature, grade, edgeLeft, edgeRight, wallLeft, wallRight, kerbLeft, kerbRight, line, grip, straight },
    gripScales: scales,
  };
};
