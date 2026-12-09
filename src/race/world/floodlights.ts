// The floodlight masts along the whole lap and the light pools they throw: the key light of the night race. Masts
// stand behind the barriers, closer together through corners. sunAt is what the road bakes into its ground and what
// structures bake per vertex; lightAt reads a smoothed per metre table, so the car never flashes from pool to pool.
import type { IBuildJob, ILightProbe } from '../contracts';
import { slicedJobs } from './jobs';
import type { IPlace, TSide } from './place';

export interface IMast {
  readonly s: number;
  readonly side: TSide;
  readonly d: number; // base, metres from the centreline
  readonly height: number; // the lamp head
  readonly yaw: number; // local +Z toward the track
}

export interface IFloodlights {
  readonly masts: readonly IMast[];
  jobs(): IBuildJob[]; // the probe tables; run after the place jobs
  /** Pool visibility 0..1 at a point height metres above the road at (s, d). */
  sunAt(s: number, d: number, height: number): number;
  lightAt(s: number, d: number, out: ILightProbe): ILightProbe;
}

const STRAIGHT_STEP = 46;
const CORNER_STEP = 30;
const CORNER_CURVATURE = 0.004;
const BEHIND_BARRIER = 2.6; // the mast stands behind the barrier and its fence
const HEAD = 17;
const POOL_ALONG = 12; // pool radius along the track, one standard deviation
const POOL_ACROSS = 13;
const AIM = 2; // the pool centre sits this far toward the mast's own side
const FLOOR = 0.45; // spill between pools on the track, from the masts further off
const GAIN = 0.62;
const SPILL_FROM = 5; // metres beyond the barrier where the floor starts to fall away
const SPILL_TO = 45;
const LIT_BELOW = 14; // heights under the heads see them; above, the light falls away
const DARK_ABOVE = 24;
const GANTRY_CLEAR = 10;
const BIN = 16;
const PROBE_SIDE = 8;
const PROBE_STEP = 2;
const PROBE_HEIGHT = 0.6; // a car's body
const SMOOTH = 12; // metres either side, two passes: pool to pool changes stay soft at speed (WCAG 2.3.1)
const AMBIENT = { open: 0.82, strip: 1, ease: 80 }; // sky visibility: the city's glow, brightest on the boulevard

const smoothstep = (a: number, b: number, t: number) => {
  const u = Math.min(1, Math.max(0, (t - a) / (b - a)));
  return u * u * (3 - 2 * u);
};

/** Masts behind the barriers all round the lap, none on the pit lane's side along the garages, none at the gantry. */
export const createFloodlights = (place: IPlace): IFloodlights => {
  const { track, pit, gantryS } = place;
  const { tables } = track;
  const masts: IMast[] = [];

  let s = 0;
  let side: TSide = 1;
  while (s < track.length - 0.5 * CORNER_STEP) {
    const row = Math.min(tables.count - 1, Math.floor(s));
    const bend = Math.abs(tables.curvature[row]) > CORNER_CURVATURE;
    const blocked = (one: TSide) => (pit !== null && one === pit.side && place.inside(s, pit.span)) || (gantryS !== null && Math.abs(track.delta(gantryS, s)) < GANTRY_CLEAR);
    const chosen: TSide | null = !blocked(side) ? side : !blocked(-side as TSide) ? (-side as TSide) : null;
    if (chosen !== null) {
      masts.push({ s, side: chosen, d: chosen * (place.wall(s, chosen) + BEHIND_BARRIER), height: HEAD, yaw: place.faceTrack(s, chosen) });
      side = -chosen as TSide;
    }
    s += bend ? CORNER_STEP : STRAIGHT_STEP;
  }

  // masts by bins of s, so a query visits only those within four radii along the lap
  const binCount = Math.ceil(track.length / BIN);
  const bins: number[][] = Array.from({ length: binCount }, () => []);
  masts.forEach((mast, k) => bins[Math.min(binCount - 1, Math.floor(mast.s / BIN))].push(k));
  const reachBins = Math.ceil((4 * POOL_ALONG) / BIN);

  const pool = (at: number, d: number) => {
    let sum = 0;
    const centre = Math.floor(track.wrap(at) / BIN);
    for (let b = -reachBins; b <= reachBins; b++) {
      const list = bins[(centre + b + binCount) % binCount];
      for (let n = 0; n < list.length; n++) {
        const mast = masts[list[n]];
        const along = track.delta(mast.s, at);
        const across = d - mast.side * AIM;
        sum += Math.exp(-0.5 * ((along / POOL_ALONG) ** 2 + (across / POOL_ACROSS) ** 2));
      }
    }
    return sum;
  };

  const sunAt = (at: number, d: number, height: number) => {
    const side: TSide = d >= 0 ? 1 : -1;
    const beyond = Math.abs(d) - place.wall(at, side);
    const floor = FLOOR * (1 - smoothstep(SPILL_FROM, SPILL_TO, beyond));
    return Math.min(1, floor + GAIN * pool(at, d)) * (1 - smoothstep(LIT_BELOW, DARK_ABOVE, height));
  };

  const columns = (2 * PROBE_SIDE) / PROBE_STEP + 1;
  const count = tables.count;
  const table = new Float32Array(count * columns);
  const ambient = new Float32Array(count);
  const strip = place.section('boulevard');
  const fill = (from: number, to: number) => {
    for (let i = from; i < to; i++) {
      for (let c = 0; c < columns; c++) table[i * columns + c] = sunAt(i, -PROBE_SIDE + c * PROBE_STEP, PROBE_HEIGHT);
      const into = strip ? Math.min(track.wrap(i - strip.from), track.wrap(strip.to - i)) : -1;
      const inStrip = strip !== null && place.inside(i, strip);
      ambient[i] = AMBIENT.open + (AMBIENT.strip - AMBIENT.open) * (inStrip ? smoothstep(0, AMBIENT.ease, into) : 0);
    }
  };
  // a moving average twice over, around the lap
  const smooth = (column: (i: number) => number, write: (i: number, value: number) => void) => {
    const sums = new Float64Array(count + 1);
    const ring = (k: number) => (k < 0 ? sums[k + count] - sums[count] : k >= count ? sums[count] + sums[k - count] : sums[k]);
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i < count; i++) sums[i + 1] = sums[i] + column(i);
      for (let i = 0; i < count; i++) write(i, (ring(i + SMOOTH + 1) - ring(i - SMOOTH)) / (2 * SMOOTH + 1));
    }
  };
  const smoothColumns = (from: number, to: number) => {
    for (let c = from; c < to; c++) {
      smooth(
        (i) => table[i * columns + c],
        (i, value) => (table[i * columns + c] = value),
      );
    }
  };

  return {
    masts,
    jobs: () => [...slicedJobs('floodlights', 24, count, fill), ...slicedJobs('floodlights', 8, columns, smoothColumns)],
    sunAt,
    lightAt(at, d, out) {
      const w = track.wrap(at);
      const i = Math.min(count - 2, Math.floor(w));
      const f = Math.min(1, w - i);
      const u = (Math.min(PROBE_SIDE, Math.max(-PROBE_SIDE, d)) + PROBE_SIDE) / PROBE_STEP;
      const c = Math.min(columns - 2, Math.floor(u));
      const g = u - c;
      const cell = (r: number, k: number) => table[r * columns + k];
      const near = cell(i, c) + (cell(i, c + 1) - cell(i, c)) * g;
      const far = cell(i + 1, c) + (cell(i + 1, c + 1) - cell(i + 1, c)) * g;
      out.sun = near + (far - near) * f;
      out.sky = ambient[i] + (ambient[i + 1] - ambient[i]) * f;
      out.tunnel = 0;
      return out;
    },
  };
};
