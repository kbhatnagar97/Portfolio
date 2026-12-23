// What the fixed step tells the presenter: a ring of small integer notes, written without allocating and drained at
// 10 Hz, where the strings are built.
export const NOTE = {
  overtake: 1, // a: rival, b: points
  lead: 2, // as overtake: the pass took the lead
  retake: 3, // a: rival, b: position
  lost: 4, // a: rival, b: position
  collect: 5, // a: token, b: points
  combo: 6, // a: the multiplier
  nearMiss: 7, // a: rival, b: points
  slipstream: 8, // b: points
  rewind: 9, // a: rewinds left
  crash: 10,
  light: 11, // a: lamps lit
  go: 12,
  lap: 13, // a: the lap completed, b: its time in ms
  lastLap: 14, // as lap: one more to go
} as const;

const SIZE = 64;

export interface INotes {
  readonly kind: Uint8Array;
  readonly a: Int32Array;
  readonly b: Int32Array;
  head: number;
  tail: number;
}

export const createNotes = (): INotes => ({ kind: new Uint8Array(SIZE), a: new Int32Array(SIZE), b: new Int32Array(SIZE), head: 0, tail: 0 });

/** Integers only: a small integer crosses a call without being boxed. */
export const note = (notes: INotes, kind: number, a: number, b: number) => {
  const at = notes.tail++ % SIZE;
  notes.kind[at] = kind;
  notes.a[at] = a;
  notes.b[at] = b;
  if (notes.tail - notes.head > SIZE) notes.head = notes.tail - SIZE;
};

export const clearNotes = (notes: INotes) => {
  notes.head = notes.tail;
};
