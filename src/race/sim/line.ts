// The racing line as the car drives it (gdd 5.4): its own curvature, the grip limited speed of every metre, and the
// assist speed, the fastest speed from which every corner of the next 150 m stays inside a share of its limit. Both
// queries run every step, so they take and give their numbers in caller owned objects (see sim/vehicle.ts).
import { Vector3 } from 'three';
import type { ITrack } from '../contracts';
import { brakeCapability, cornerSpeed, G, TOP_SPEED } from './limits';

const LOOKAHEAD_M = 150;
const BRAKE_SHARE = 0.8;
const BRAKE_MIN = 1.6 * G;
const BRAKE_MAX = 3.2 * G;
const SMOOTH_SIGMA_M = 2; // as research/revision/pace.mjs, which set the tuning targets
const SMOOTH_TAPS = 6;

/** The line at one s; the caller owns it and sets s. */
export interface ILinePoint {
  s: number;
  d: number; // offset of the line, left positive
  slope: number; // dd/ds
  bend: number; // d²d/ds²
}

/** The assist speed asked at a car's s and speed; the caller owns it and sets all but the answer. */
export interface IAssistQuery {
  s: number;
  speed: number; // m/s: the brakes grow with it
  factor: number; // share of each corner's limit
  assist: number; // the answer, m/s
}

export interface ILine {
  readonly kLine: Float32Array; // curvature of the line's own path per metre of s, left positive
  readonly limit: Float32Array; // speed at the grip limit on the line per metre of s, m/s
  /** The line at point.s, into point. */
  sample(point: ILinePoint): ILinePoint;
  /** gdd 5.4: every corner ahead at factor times its limit, reached with 80 percent of the brakes; into query.assist. */
  assistSpeed(query: IAssistQuery): void;
  /** The road's grip changed (rain): every metre's limit again. */
  regrip(): void;
}

const smooth = (raw: Float64Array, sigma: number, taps: number) => {
  const n = raw.length;
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let sum = 0;
    let weight = 0;
    for (let k = -taps; k <= taps; k++) {
      const w = Math.exp(-0.5 * (k / sigma) ** 2);
      sum += w * raw[(i + k + n) % n];
      weight += w;
    }
    out[i] = sum / weight;
  }
  return out;
};

export const createLine = (track: ITrack): ILine => {
  const { tables, length } = track;
  const n = tables.count;
  const line = tables.line;
  const point = new Vector3();
  const px = new Float64Array(n + 1);
  const pz = new Float64Array(n + 1);
  for (let i = 0; i <= n; i++) {
    track.toWorld(Math.min(i, length) % length, line[i % n], point);
    px[i] = point.x;
    pz[i] = point.z;
  }
  const path = new Float64Array(n + 1); // metres of the line's path from s 0
  const direction = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const dx = px[i + 1] - px[i];
    const dz = pz[i + 1] - pz[i];
    path[i + 1] = path[i] + Math.hypot(dx, dz);
    // the track's own convention: heading turns -Z onto the tangent, so a left turn raises it
    direction[i] = Math.atan2(-dx, -dz);
  }
  const raw = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    let turn = direction[(i + 1) % n] - direction[i];
    turn -= 2 * Math.PI * Math.round(turn / (2 * Math.PI));
    raw[i] = turn / Math.max(path[i + 1] - path[i], 1e-3);
  }
  const kLine = smooth(raw, SMOOTH_SIGMA_M, SMOOTH_TAPS);
  const limit = new Float32Array(n);
  const slope = new Float32Array(n);
  const bendRaw = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    slope[i] = (line[(i + 1) % n] - line[(i - 1 + n) % n]) / 2;
    bendRaw[i] = line[(i + 1) % n] - 2 * line[i] + line[(i - 1 + n) % n];
  }
  const bend = smooth(bendRaw, 1, 3);
  const regrip = () => {
    for (let i = 0; i < n; i++) limit[i] = cornerSpeed(kLine[i], tables.grip[i]);
  };
  regrip();
  const lastCell = length - (n - 1); // the last table cell is shorter than a metre

  return {
    kLine,
    limit,
    regrip,
    sample(point) {
      const s = point.s;
      const i = Math.min(n - 1, Math.floor(s));
      const j = i + 1 < n ? i + 1 : 0;
      const t = (s - i) / (i + 1 < n ? 1 : lastCell);
      point.d = line[i] + (line[j] - line[i]) * t;
      point.slope = slope[i] + (slope[j] - slope[i]) * t;
      point.bend = bend[i] + (bend[j] - bend[i]) * t;
      return point;
    },
    assistSpeed(query) {
      const { s, factor } = query;
      const brake = BRAKE_SHARE * brakeCapability(query.speed);
      // min and max, not a ternary clamp: Chrome boxed the double once a call where it merged with the constants
      const twice = 2 * Math.min(BRAKE_MAX, Math.max(BRAKE_MIN, brake));
      const start = Math.min(n - 1, Math.floor(s));
      const from = path[start] + (path[start + 1] - path[start]) * (s - start);
      const lap = path[n];
      let best = TOP_SPEED * TOP_SPEED;
      for (let j = 0; j <= LOOKAHEAD_M; j++) {
        let i = start + j;
        let ahead = -from;
        if (i >= n) {
          i -= n;
          ahead += lap;
        }
        ahead += path[i];
        const corner = limit[i] * factor;
        const reach = corner * corner + twice * (ahead > 0 ? ahead : 0);
        if (reach < best) best = reach;
      }
      query.assist = Math.sqrt(best);
    },
  };
};
