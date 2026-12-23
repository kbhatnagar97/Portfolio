// The race kept for the replay: every car ten times a second for the whole race, in one ring that is written once and
// played back through the field, the way a rewind is, so the views draw a replay exactly as they drew the race.
import type { ITrack } from '../contracts';
import { SNAPSHOT_PER_CAR, type IField } from '../sim/field';

const EVERY_S = 0.1;
const KEEP_S = 330; // five laps with room
const LEAD_IN_S = 0.4;
const HOLD_S = 1.6; // the last frame rests before the race starts over

export interface IReplay {
  readonly ready: boolean;
  readonly playing: boolean;
  readonly t01: number;
  record(raceS: number): void;
  start(): boolean;
  /** One step; loops at the end. */
  play(dt: number): void;
  /** The field back where the race left it. */
  stop(): void;
  clear(): void;
  /** Forgets everything recorded after a rewind's clock. */
  cut(raceS: number): void;
}

const S = 0;
const D = 1;
const SPEED = 2;
const DISTANCE = 5;
const ANGLE = 8;

export const createReplay = (track: ITrack, field: IField): IReplay => {
  const cars = field.cars.length;
  const size = cars * SNAPSHOT_PER_CAR + 1;
  const most = Math.ceil(KEEP_S / EVERY_S);
  let kept: Float32Array | null = null; // made at the first record: a visitor who never races never pays for it
  const blend = new Float64Array(size);
  const end = new Float64Array(size);
  const t = { count: 0, lastS: -Infinity, at: 0, playing: false };

  const show = () => {
    if (!kept) return;
    const x = Math.min(t.count - 1.001, Math.max(0, t.at / EVERY_S));
    const k = Math.floor(x);
    const f = x - k;
    const a = k * size;
    const b = a + size;
    for (let i = 0; i < size; i++) blend[i] = kept[b + i];
    for (let id = 0; id < cars; id++) {
      const i = id * SNAPSHOT_PER_CAR;
      const s = kept[a + i + S];
      blend[i + S] = track.wrap(s + track.delta(s, kept[b + i + S]) * f);
      for (const n of [D, SPEED, DISTANCE, ANGLE]) blend[i + n] = kept[a + i + n] + (kept[b + i + n] - kept[a + i + n]) * f;
    }
    field.restore(blend, 0, false);
    // the wheels roll and the wings and lights read these from the car itself
    for (let id = 0; id < cars; id++) {
      const car = field.cars[id];
      const i = id * SNAPSHOT_PER_CAR;
      const before = kept[a + i + SPEED];
      car.accelLong = (kept[b + i + SPEED] - before) / EVERY_S;
      car.brake = car.accelLong < -6 ? 1 : 0;
      car.throttle = car.accelLong > -1 ? 1 : 0;
      car.gear = kept[b + i + 7];
    }
  };

  return {
    get ready() {
      return t.count > 20;
    },
    get playing() {
      return t.playing;
    },
    get t01() {
      return t.count > 1 ? Math.min(1, t.at / ((t.count - 1) * EVERY_S)) : 0;
    },
    record(raceS) {
      if (raceS - t.lastS < EVERY_S || t.count >= most) return;
      kept ??= new Float32Array(most * size);
      t.lastS = raceS;
      field.capture(end, 0);
      kept.set(end, t.count * size);
      t.count++;
    },
    start() {
      if (t.count <= 20) return false;
      field.capture(end, 0);
      t.playing = true;
      t.at = LEAD_IN_S;
      show();
      return true;
    },
    play(dt) {
      if (!t.playing) return;
      t.at += dt;
      if (t.at > (t.count - 1) * EVERY_S + HOLD_S) t.at = LEAD_IN_S;
      show();
    },
    stop() {
      if (!t.playing) return;
      t.playing = false;
      field.restore(end, 0, false);
    },
    clear() {
      t.count = 0;
      t.lastS = -Infinity;
      t.playing = false;
    },
    cut(raceS) {
      if (!kept) return;
      while (t.count > 0 && kept[t.count * size - 1] > raceS) t.count--;
      t.lastS = t.count > 0 ? kept[t.count * size - 1] : -Infinity;
    },
  };
};
