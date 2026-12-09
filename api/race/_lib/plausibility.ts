import type { IRaceResult } from '../../../src/race/contracts.js';

// 105 m in one second is 378 km/h, above the car's top speed with boost and the tow.
const MAX_STEP_M = 105;
// A nose to tail hit pushes the car behind back along s; whole metre rounding adds one more.
const MAX_BACKSTEP_M = 3;
const MIN_RACE_MS = 70_000;
const MAX_RACE_MS = 600_000;
// track.length and the player's slot 12 distance behind the line in createTrack(): update both whenever the track changes.
export const LAP_M = 6219;
export const GRID_BACK_M = 94;
const FINISH_SLACK_M = 60;
// The trace samples whole seconds, so its last sample can fall up to two seconds of driving short of the line.
const FINISH_MIN_M = LAP_M - FINISH_SLACK_M - 2 * MAX_STEP_M;
const FINISH_MAX_M = LAP_M + GRID_BACK_M + FINISH_SLACK_M;
// Points the rules can give: the finish by place, at most 225 per first pass, then the lead, a clean race, purple sectors and a margin.
const FINISH_POINTS: readonly number[] = [500, 360, 300, 240, 200, 160, 120, 80, 40, 20, 0, 0];
const PASS_POINTS_MAX = 225;
const BONUS_POINTS_MAX = 550;
// Ten minutes of Uint16 samples in base64.
const MAX_TRACE_CHARS = 1700;
const BUILD_ID = /^[A-Za-z0-9._-]{1,64}$/;

export type TResultCheck =
  | { readonly ok: true; readonly result: IRaceResult }
  | { readonly ok: false; readonly status: 400 | 409 | 422; readonly error: 'invalid' | 'autodrive' | 'stale' | 'implausible' };

const isInt = (value: unknown, min: number, max: number): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max;
const isNumber = (value: unknown, min: number, max: number): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max;

/** A fresh IRaceResult holding only the contract's fields, or null when any has the wrong type. */
const parseResult = (body: Record<string, unknown>): IRaceResult | null => {
  const { v, raceMs, position, points, overtakes, clean, contacts, topKmh, reactionMs, assist, autodrive, trace, build } = body;
  if (v !== 1 || !isNumber(raceMs, 0, 3_600_000) || !isInt(position, 1, 12) || !isInt(points, 0, 1_000_000)) return null;
  if (!isInt(overtakes, 0, 11) || !isInt(clean, 0, 11) || !isInt(contacts, 0, 10_000) || !isNumber(topKmh, 0, 1000)) return null;
  if (reactionMs !== null && !isNumber(reactionMs, 0, 60_000)) return null;
  // The client leaves autodrive out of what it posts, so absent reads as false.
  if ((assist !== 'assisted' && assist !== 'pro') || (autodrive !== undefined && typeof autodrive !== 'boolean')) return null;
  if (typeof trace !== 'string' || typeof build !== 'string' || !BUILD_ID.test(build)) return null;
  return { v, raceMs, position, points, overtakes, clean, contacts, topKmh, reactionMs, assist, autodrive: autodrive === true, trace, build };
};

/** Little endian Uint16 samples, as a Uint16Array's bytes are on every browser's platform. */
export const decodeTrace = (trace: string): Uint16Array | null => {
  if (trace.length > MAX_TRACE_CHARS || !/^[A-Za-z0-9+/]*={0,2}$/.test(trace)) return null;
  let binary: string;
  try {
    binary = atob(trace);
  } catch {
    return null;
  }
  if (binary.length % 2 !== 0) return null;
  const samples = new Uint16Array(binary.length / 2);
  for (let i = 0; i < samples.length; i++) samples[i] = binary.charCodeAt(2 * i) | (binary.charCodeAt(2 * i + 1) << 8);
  return samples;
};

/** Race distance at every whole second must be drivable: no teleport, no reversing, one lap from the grid in the stated time. */
const plausibleTrace = (samples: Uint16Array, raceMs: number): boolean => {
  const seconds = raceMs / 1000;
  if (samples.length < Math.floor(seconds) - 1 || samples.length > Math.ceil(seconds) + 1) return false;
  let previous = 0;
  for (const metres of samples) {
    if (metres - previous > MAX_STEP_M || previous - metres > MAX_BACKSTEP_M) return false;
    previous = metres;
  }
  return previous >= FINISH_MIN_M && previous <= FINISH_MAX_M;
};

const plausible = (result: IRaceResult): boolean => {
  if (result.raceMs < MIN_RACE_MS || result.raceMs > MAX_RACE_MS || result.clean > result.overtakes) return false;
  if (result.points > (FINISH_POINTS[result.position - 1] ?? 0) + PASS_POINTS_MAX * result.overtakes + BONUS_POINTS_MAX) return false;
  const samples = decodeTrace(result.trace);
  return samples !== null && plausibleTrace(samples, result.raceMs);
};

/** Decides whether a posted race may enter the board. builds null accepts any build id. */
export const checkResult = (body: Record<string, unknown>, builds: readonly string[] | null): TResultCheck => {
  const result = parseResult(body);
  if (!result) return { ok: false, status: 400, error: 'invalid' };
  if (result.autodrive) return { ok: false, status: 422, error: 'autodrive' };
  if (builds && !builds.includes(result.build)) return { ok: false, status: 409, error: 'stale' };
  return plausible(result) ? { ok: true, result } : { ok: false, status: 422, error: 'implausible' };
};
