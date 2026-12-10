// Rewind (owner item 11): a ring of snapshots every 0.1 s over the last 5 s, and a short reverse playback through them
// before the race picks up again from the oldest. Playback blends neighbouring snapshots, so the field glides back
// instead of jumping. The ring and the blend buffer are allocated once; recording and playback allocate nothing.
import type { ITrack } from '../contracts';
import { SNAPSHOT_PER_CAR, type IField } from '../sim/field';
import type { IClock } from '../sim/rival';

const EVERY_S = 0.1;
const KEEP_S = 5;
const FRAMES = Math.round(KEEP_S / EVERY_S) + 1;
const PLAY_S = 0.7; // game seconds the reverse playback takes
const MIN_S = 1; // less history than this: nothing to go back to
// a snapshot's numbers per car that blend; the rest come from the newer snapshot
const S = 0;
const D = 1;
const SPEED = 2;
const DISTANCE = 5;

/** The game's own numbers beside the field's: written into each snapshot and read back at the end of a rewind. */
export interface IRewindPart {
  readonly size: number;
  save(out: Float64Array, at: number): void;
  load(from: Float64Array, at: number): void;
}

export interface IRewind {
  readonly playing: boolean;
  /** Enough history to go back. */
  ready(): boolean;
  /** Every running step: takes a snapshot once 0.1 s of race time has passed since the last. */
  record(clock: Readonly<IClock>): void;
  /** Starts the playback; false when there is nothing to go back to. */
  start(): boolean;
  /** One step of playback; true once the race is back at the oldest snapshot and may run again. */
  play(dt: number): boolean;
  /** A new race or a seek: the history is gone. */
  clear(): void;
}

export const createRewind = (track: ITrack, field: IField, part: IRewindPart): IRewind => {
  const cars = field.cars.length;
  const fieldSize = cars * SNAPSHOT_PER_CAR + 1;
  const size = fieldSize + part.size;
  const ring = new Float64Array(FRAMES * size);
  const blend = new Float64Array(fieldSize);
  // doubles on an object: a closure variable holding a double is boxed again on every write
  const t = { head: 0, count: 0, lastS: -Infinity, at: 0, playing: false };

  /** Where snapshot k starts in the ring, 0 the oldest. */
  const offset = (k: number) => ((t.head - t.count + k + FRAMES) % FRAMES) * size;

  /** The field between snapshots k and k + 1, f of the way to k + 1, into blend. */
  const between = (k: number, f: number) => {
    const a = offset(k);
    const b = offset(Math.min(t.count - 1, k + 1));
    for (let i = 0; i < fieldSize; i++) blend[i] = ring[b + i];
    for (let id = 0; id < cars; id++) {
      const i = id * SNAPSHOT_PER_CAR;
      const s = ring[a + i + S];
      blend[i + S] = track.wrap(s + track.delta(s, ring[b + i + S]) * f);
      blend[i + D] = ring[a + i + D] + (ring[b + i + D] - ring[a + i + D]) * f;
      blend[i + SPEED] = ring[a + i + SPEED] + (ring[b + i + SPEED] - ring[a + i + SPEED]) * f;
      blend[i + DISTANCE] = ring[a + i + DISTANCE] + (ring[b + i + DISTANCE] - ring[a + i + DISTANCE]) * f;
    }
  };

  return {
    get playing() {
      return t.playing;
    },
    ready() {
      return !t.playing && (t.count - 1) * EVERY_S >= MIN_S;
    },
    record(clock) {
      if (clock.raceS - t.lastS < EVERY_S) return;
      t.lastS = clock.raceS;
      const at = t.head * size;
      field.capture(ring, at);
      part.save(ring, at + fieldSize);
      t.head = (t.head + 1) % FRAMES;
      t.count = Math.min(FRAMES, t.count + 1);
    },
    start() {
      if (t.playing || (t.count - 1) * EVERY_S < MIN_S) return false;
      t.playing = true;
      t.at = t.count - 1;
      return true;
    },
    play(dt) {
      t.at -= ((t.count - 1) * dt) / PLAY_S;
      if (t.at > 0) {
        const k = Math.floor(t.at);
        between(k, t.at - k);
        field.restore(blend, 0, false);
        return false;
      }
      const oldest = offset(0);
      field.restore(ring, oldest, true);
      part.load(ring, oldest + fieldSize);
      // the race goes on from the oldest snapshot, which starts the history again
      t.lastS = ring[oldest + fieldSize - 1];
      t.head = (oldest / size + 1) % FRAMES;
      t.count = 1;
      t.playing = false;
      return true;
    },
    clear() {
      t.head = 0;
      t.count = 0;
      t.lastS = -Infinity;
      t.playing = false;
    },
  };
};
