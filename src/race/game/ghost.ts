// Ghost laps in the stored form of ISavedLap: 10 Hz samples, a Uint16 s code (s / length * 65535) then an Int16 d in
// centimetres, little endian, as base64. Recording and playback run every step and frame, so both take their numbers
// in objects and work on preallocated arrays: a double passed to a call that is not inlined would be boxed.
import type { ITrack } from '../contracts';

export const GHOST_HZ = 10;
const SAMPLE_MS = 1000 / GHOST_HZ;
const BYTES = 4;
const S_CODES = 65535;
export const GHOST_MAX_MS = 300_000; // gdd 8.6: a lap over 300 s keeps no ghost
const CAPACITY = GHOST_MAX_MS / SAMPLE_MS + 2;
const MAX_CHARS = Math.ceil((CAPACITY * BYTES) / 3) * 4;

/** One lap as s and d per 0.1 s; count samples are valid. */
export interface IGhostLap {
  readonly s: Float32Array;
  readonly d: Float32Array;
  count: number;
}

/** Where a car is: the snapshots and the ghost pose both fit. */
export interface IGhostPoint {
  s: number;
  d: number;
}

export const createGhostLap = (): IGhostLap => ({ s: new Float32Array(CAPACITY), d: new Float32Array(CAPACITY), count: 0 });

export const copyGhostLap = (from: Readonly<IGhostLap>, to: IGhostLap) => {
  to.s.set(from.s.subarray(0, from.count));
  to.d.set(from.d.subarray(0, from.count));
  to.count = from.count;
};

export const encodeGhost = (lap: Readonly<IGhostLap>, length: number): string => {
  const view = new DataView(new ArrayBuffer(lap.count * BYTES));
  for (let i = 0; i < lap.count; i++) {
    const code = Math.round(((((lap.s[i] % length) + length) % length) / length) * S_CODES);
    view.setUint16(i * BYTES, Math.min(S_CODES, code), true);
    view.setInt16(i * BYTES + 2, Math.max(-32768, Math.min(32767, Math.round(lap.d[i] * 100))), true);
  }
  let text = '';
  const bytes = new Uint8Array(view.buffer);
  for (let i = 0; i < bytes.length; i++) text += String.fromCharCode(bytes[i]);
  return btoa(text);
};

/** Strict: stored laps are untrusted input, so anything malformed gives null rather than a wrong ghost. */
export const decodeGhost = (text: string, length: number, into: IGhostLap): IGhostLap | null => {
  if (typeof text !== 'string' || text.length === 0 || text.length > MAX_CHARS) return null;
  let binary: string;
  try {
    binary = atob(text);
  } catch {
    return null;
  }
  if (binary.length % BYTES !== 0 || binary.length / BYTES < 2) return null;
  const count = binary.length / BYTES;
  for (let i = 0; i < count; i++) {
    const at = i * BYTES;
    const code = binary.charCodeAt(at) | (binary.charCodeAt(at + 1) << 8);
    const cm = ((binary.charCodeAt(at + 2) | (binary.charCodeAt(at + 3) << 8)) << 16) >> 16;
    into.s[i] = (code / S_CODES) * length;
    into.d[i] = cm / 100;
  }
  into.count = count;
  return into;
};

/** Times of one step, in ms of lap time. */
export interface IStepClock {
  fromMs: number;
  toMs: number;
}

/** Writes the samples whose time falls in (fromMs, toMs], interpolated between the step's two positions; false when full. */
export const recordGhost = (lap: IGhostLap, track: ITrack, clock: Readonly<IStepClock>, from: Readonly<IGhostPoint>, to: Readonly<IGhostPoint>) => {
  const { length } = track;
  let k = lap.count;
  const span = clock.toMs - clock.fromMs;
  // track.delta and track.wrap written out: a sample is due one step in twelve, too rarely for V8 to inline them
  let ds = to.s - from.s;
  if (ds < -length / 2) ds += length;
  else if (ds > length / 2) ds -= length;
  while (k < CAPACITY && k * SAMPLE_MS <= clock.toMs) {
    const f = span > 0 ? Math.max(0, (k * SAMPLE_MS - clock.fromMs) / span) : 1;
    const s = from.s + ds * f;
    lap.s[k] = s >= length ? s - length : s < 0 ? s + length : s;
    lap.d[k] = from.d + (to.d - from.d) * f;
    k++;
  }
  lap.count = k;
  return k < CAPACITY;
};

/** The ghost at lap time clock.toMs into out; false once the lap has no sample there. */
export const ghostAt = (lap: Readonly<IGhostLap>, track: ITrack, clock: Readonly<IStepClock>, out: IGhostPoint) => {
  if (lap.count < 2 || clock.toMs < 0) return false;
  const k = clock.toMs / SAMPLE_MS;
  const i = Math.floor(k);
  if (i >= lap.count - 1) return false;
  const f = k - i;
  out.s = track.wrap(lap.s[i] + track.delta(lap.s[i], lap.s[i + 1]) * f);
  out.d = lap.d[i] + (lap.d[i + 1] - lap.d[i]) * f;
  return true;
};

/** Lap time in ms at which the ghost first reached distance metres of s from the line, NaN when it never did. */
export const ghostTimeAt = (lap: Readonly<IGhostLap>, distance: Readonly<{ distance: number }>) => {
  // the lap starts at s 0, so s grows through the lap until the line; a binary search finds the crossing
  const target = distance.distance;
  let lo = 0;
  let hi = lap.count - 1;
  if (hi > 0 && lap.s[hi] < lap.s[hi - 1]) hi--; // the last sample may sit just past the line
  if (hi < 1 || target < lap.s[0] || target > lap.s[hi]) return NaN;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (lap.s[mid] < target) lo = mid;
    else hi = mid;
  }
  const span = lap.s[hi] - lap.s[lo];
  return (lo + (span > 0 ? (target - lap.s[lo]) / span : 0)) * SAMPLE_MS;
};
