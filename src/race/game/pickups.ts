// The catch test of gdd 7.1 and 7.2: when the car's s passes a pickup's s, it is caught if |d_car − d_item| is within
// the radius. Cursors walk each kind in lap order, so a step looks at a handful of items and allocates nothing.
import type { ICarSnapshot } from '../contracts';
import { SPARK_RADIUS, type ILayout } from './layout';

const MAX_PER_STEP = 8;

export interface IPickupScan {
  readonly chips: Int16Array;
  chipCount: number;
  readonly sparks: Int16Array;
  sparkCount: number;
  readonly tools: Int16Array;
  toolCount: number;
}

export interface IPickups {
  readonly scan: IPickupScan;
  /** Points every cursor at the first item after the car: on the grid and after a seek. */
  rewind(car: Readonly<ICarSnapshot>): void;
  /** Fills scan with what the car caught between the two snapshots. */
  pass(from: Readonly<ICarSnapshot>, to: Readonly<ICarSnapshot>): void;
}

interface IKind {
  readonly s: Float32Array; // sorted
  readonly d: Float32Array;
  readonly radius: Float32Array | null; // null: SPARK_RADIUS for all
  readonly index: Int16Array; // item index for each sorted slot
  cursor: number;
}

const kind = (s: Float32Array, d: Float32Array, radius: Float32Array | null): IKind => {
  const index = Int16Array.from(s, (_, i) => i).sort((a, b) => s[a] - s[b]);
  return {
    s: Float32Array.from(index, (i) => s[i]),
    d: Float32Array.from(index, (i) => d[i]),
    radius: radius && Float32Array.from(index, (i) => radius[i]),
    index,
    cursor: 0,
  };
};

const first = (k: IKind, s: number) => {
  let i = 0;
  while (i < k.s.length && k.s[i] <= s) i++;
  return i;
};

/** The stretch of s one step covered, and the car's d at its end. */
interface IWindow {
  fromS: number;
  toS: number;
  d: number;
}

/** Catches in (fromS, toS] of one kind; returns how many are in out. Numbers travel in objects: see ghost.ts. */
const walk = (k: IKind, w: Readonly<IWindow>, out: Int16Array, count: number) => {
  while (k.cursor < k.s.length && k.s[k.cursor] <= w.toS) {
    const slot = k.cursor++;
    if (k.s[slot] <= w.fromS) continue;
    const radius = k.radius ? k.radius[slot] : SPARK_RADIUS;
    if (Math.abs(w.d - k.d[slot]) <= radius && count < MAX_PER_STEP) out[count++] = k.index[slot];
  }
  return count;
};

export const createPickups = (layout: ILayout, chipS: Float32Array, length: number): IPickups => {
  const chips = kind(chipS, layout.chipD, layout.chipRadius);
  const sparks = kind(layout.sparkS, layout.sparkD, null);
  const tools = kind(layout.toolS, layout.toolD, null);
  const kinds = [chips, sparks, tools];
  const scan: IPickupScan = {
    chips: new Int16Array(MAX_PER_STEP),
    chipCount: 0,
    sparks: new Int16Array(MAX_PER_STEP),
    sparkCount: 0,
    tools: new Int16Array(MAX_PER_STEP),
    toolCount: 0,
  };

  const w: IWindow = { fromS: 0, toS: 0, d: 0 };
  const range = () => {
    scan.chipCount = walk(chips, w, scan.chips, scan.chipCount);
    scan.sparkCount = walk(sparks, w, scan.sparks, scan.sparkCount);
    scan.toolCount = walk(tools, w, scan.tools, scan.toolCount);
  };

  return {
    scan,
    rewind(car) {
      for (const k of kinds) k.cursor = first(k, car.s);
    },
    pass(from, to) {
      scan.chipCount = 0;
      scan.sparkCount = 0;
      scan.toolCount = 0;
      w.fromS = from.s;
      w.d = to.d;
      if (to.s >= from.s) {
        w.toS = to.s;
        range();
        return;
      }
      // across the line: the rest of this lap, then the start of the next
      w.toS = length;
      range();
      for (let i = 0; i < kinds.length; i++) kinds[i].cursor = 0;
      w.fromS = -1;
      w.toS = to.s;
      range();
    },
  };
};
