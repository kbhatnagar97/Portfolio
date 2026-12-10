// The per metre tables of ITrackTables, built once at load from a venue's lap design.
import { CatmullRomCurve3, Vector3 } from 'three';
import type { ICorner, IStraight, ITrackTables } from '../contracts';
import type { ILapDesign, IRunOff } from './design';

const ARC_DIVISIONS = 8000; // three's default 200 drifts by metres on a long loop
const G = 9.81;
const GRIP_MIN = 0.7;
const GRIP_MAX = 1.6;
const GRIP_BLEND_M = 30;
const APEX_SEARCH_M = 20; // around both the marker and the apex: the research apex is the speed minimum, not the tightest point
const FLAT_KMH = 345; // a flat out corner must stay flat at the game's top speed with the aero closed and boost on
const LINE_CURVATURE_HALF_M = 5;
const ADJACENT_SMOOTH_TAPS = 9; // softens the step where two corner zones touch
const RUN_OFF_EASE_M = 20;
const STRAIGHT_K = 1 / 250; // road flatter than a 250 m radius counts as straight
const STRAIGHT_MIN_M = 150;
const AERO_OPEN_PAST_M = 30; // past the corner exit
const AERO_CLOSE_BEFORE_M = 10; // before the next braking zone

const wrapPi = (a: number) => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));

/** Lateral grip demand the sim allows at v under grip scale 1 (sim/limits.ts gripLimit). */
const gripAt = (v: number) => G * Math.min(4, 1.8 + 0.0005 * v * v);
/** The speed at which a path of curvature k reaches the grip limit at scale 1, km/h rounded to 5. */
const naturalKmh = (k: number) => {
  let v = 120;
  for (let i = 0; i < 40; i++) v = Math.sqrt(gripAt(v) / Math.max(Math.abs(k), 1e-6));
  return Math.round((Math.min(v, 120) * 3.6) / 5) * 5;
};

export interface IBuiltTables {
  readonly tables: ITrackTables;
  readonly gripScales: readonly number[]; // per corner, in corner order
  readonly apexKmh: readonly number[]; // per corner: the design's reference speed, or the line's own where it gives none
  readonly straights: readonly IStraight[];
}

export const buildTables = (design: ILapDesign, corners: readonly ICorner[]): IBuiltTables => {
  const { length } = design;
  const count = Math.ceil(length);
  const wrapS = (s: number) => {
    const w = ((s % length) + length) % length;
    return w >= length ? 0 : w;
  };
  /** Metres from a zone's start to s along the lap. */
  const into = (s: number, from: number) => wrapS(s - from);

  /** Monotone cubic (PCHIP) through [s, h] points, periodic over the lap, so heights never overshoot the table. */
  const makeProfile = (points: readonly (readonly [number, number])[]) => {
    const xs = [...points.map((p) => p[0]), length];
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
  const gripTable = (kLine: Float32Array) => {
    const n = kLine.length;
    const tightest = (from: number, to: number) => {
      let k = 0;
      for (let d = 0; d <= into(to, from); d++) k = Math.max(k, Math.abs(kLine[Math.floor(wrapS(from + d)) % n]));
      return k;
    };
    const rows = new Map(design.corners.map((row) => [row.id, row]));
    const apexKmh: number[] = [];
    const scales = corners.map((c) => {
      const apex = c.apexS ?? c.markerS;
      const [first, last] = into(apex, c.markerS) < length / 2 ? [c.markerS, apex] : [apex, c.markerS];
      // the search runs from just before the earlier of marker and apex to just after the later, kept inside the zone
      const from = into(first - APEX_SEARCH_M, c.zoneFrom) < into(c.zoneTo, c.zoneFrom) ? first - APEX_SEARCH_M : c.zoneFrom;
      const to = into(last + APEX_SEARCH_M, c.zoneFrom) < into(c.zoneTo, c.zoneFrom) ? last + APEX_SEARCH_M : c.zoneTo;
      const k = tightest(from, to);
      if (c.apexKmh === null) {
        apexKmh.push(naturalKmh(k));
        return 1;
      }
      apexKmh.push(c.apexKmh);
      const flat = rows.get(c.id)?.phase === 'flat';
      const v = (flat ? Math.max(c.apexKmh, FLAT_KMH) : c.apexKmh) / 3.6;
      return Math.min(GRIP_MAX, Math.max(GRIP_MIN, (v * v * k) / gripAt(v)));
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
        const outside = at <= span ? 0 : Math.min(at - span, length - at);
        const w = Math.max(0, 1 - outside / GRIP_BLEND_M);
        weight += w;
        sum += w * (scales[ci] - 1);
      });
      raw[i] = inside >= 0 ? scales[inside] : 1 + sum / Math.max(1, weight);
    }
    return { grip: boxSmooth(raw, ADJACENT_SMOOTH_TAPS), scales, apexKmh };
  };

  /** Runs flatter than a 250 m radius and at least 150 m long; the aero opens 30 m in and closes at the next braking zone. */
  const findStraights = (curvature: Float32Array): IStraight[] => {
    const n = curvature.length;
    const flat = (i: number) => Math.abs(curvature[((i % n) + n) % n]) < STRAIGHT_K;
    let bent = 0;
    while (bent < n && flat(bent)) bent++;
    const runs: [number, number][] = [];
    let runFrom = -1;
    // from a bent cell round to it again, so no run wraps unseen
    for (let i = bent + 1; i <= bent + n; i++) {
      if (flat(i) && runFrom < 0) runFrom = i;
      if (!flat(i) && runFrom >= 0) {
        runs.push([runFrom, i]);
        runFrom = -1;
      }
    }
    return runs
      .filter(([from, to]) => to - from >= STRAIGHT_MIN_M)
      .map(([from, runTo]) => {
        let to = runTo;
        for (const c of corners) if (into(c.zoneFrom, from) < to - from) to = Math.min(to, from + into(c.zoneFrom, from));
        // unwrapped until the span is checked: a run the next braking zone cuts short must not wrap into a whole lap
        return { from: from + AERO_OPEN_PAST_M, to: to - AERO_CLOSE_BEFORE_M };
      })
      .filter(({ from, to }) => to - from >= STRAIGHT_MIN_M / 2)
      .map(({ from, to }): IStraight => {
        const mid = wrapS((from + to) / 2);
        const section = design.sections.find((sec) => into(mid, sec.from) < into(sec.to, sec.from));
        const id = section?.id ?? `straight-${Math.round(wrapS(from))}`;
        return { id, name: design.straightNames[id] ?? 'the straight', from: wrapS(from), to: wrapS(to), overtake: true };
      })
      .sort((a, b) => a.from - b.from);
  };

  const curve = new CatmullRomCurve3(
    design.points.map(([x, z]) => new Vector3(x, 0, z)),
    true,
    'centripetal',
  );
  curve.arcLengthDivisions = ARC_DIVISIONS;
  const point = new Vector3();
  const tangent = new Vector3();
  const headingAt = (s: number) => {
    curve.getTangentAt(wrapS(s) / length, tangent);
    return Math.atan2(-tangent.x, -tangent.z);
  };

  const x = new Float32Array(count);
  const y = new Float32Array(count);
  const z = new Float32Array(count);
  const heading = new Float32Array(count);
  const grade = new Float32Array(count);
  const edgeLeft = new Float32Array(count);
  const edgeRight = new Float32Array(count);
  const wallLeft = new Float32Array(count);
  const wallRight = new Float32Array(count);
  const kerbLeft = new Uint8Array(count);
  const kerbRight = new Uint8Array(count);
  const line = new Float32Array(count);
  const straight = new Uint8Array(count);
  const profile = makeProfile(design.elevation);
  const runOffsLeft = design.runOffs.filter((zone) => zone.side === 'left');
  const runOffsRight = design.runOffs.filter((zone) => zone.side === 'right');

  for (let i = 0; i < count; i++) {
    curve.getPointAt(i / length, point);
    x[i] = point.x;
    z[i] = point.z;
    heading[i] = headingAt(i);
    const h = profile(i);
    y[i] = h.value;
    grade[i] = h.grade;
    const half = design.roadWidth(i) / 2;
    edgeLeft[i] = half;
    edgeRight[i] = half;
    wallLeft[i] = half + design.wallGap + runOffAt(i, runOffsLeft);
    wallRight[i] = half + design.wallGap + runOffAt(i, runOffsRight);
    line[i] = design.lineAt(i);
  }

  // central difference over 2 m; the last cell is shorter than 1 m, so its neighbours come from the curve itself
  const raw = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const ahead = i + 1 < count ? heading[i + 1] : headingAt(i + 1);
    const behind = i > 0 ? heading[i - 1] : headingAt(-1);
    raw[i] = wrapPi(ahead - behind) / 2;
  }
  const curvature = boxSmooth(raw, 5);

  for (const zone of design.kerbs) {
    const flags = zone.side === 'left' ? kerbLeft : kerbRight;
    const span = into(zone.to, zone.from);
    for (let d = 0; d < span; d++) flags[Math.floor(wrapS(zone.from + d))] = 1;
  }
  const straights = findStraights(curvature);
  for (const zone of straights) {
    const span = into(zone.to, zone.from);
    // a cell is in when all of it is: the aero opens past from and closes before to
    for (let d = Math.ceil(zone.from) - zone.from; d + 1 <= span; d++) straight[Math.floor(wrapS(zone.from + d))] = 1;
  }

  const { grip, scales, apexKmh } = gripTable(lineCurvature(x, z, heading, line));
  return {
    tables: { count, x, y, z, heading, curvature, grade, edgeLeft, edgeRight, wallLeft, wallRight, kerbLeft, kerbRight, line, grip, straight },
    gripScales: scales,
    apexKmh,
    straights,
  };
};
