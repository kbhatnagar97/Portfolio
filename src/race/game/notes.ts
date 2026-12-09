// What the fixed step tells the presenter: a ring of small integer notes, written without allocating and drained at
// 10 Hz, where the strings are built.
export const NOTE = {
  overtake: 1, // a: rival, b: points times 16 plus the position taken
  lead: 12, // as overtake: the pass took the lead
  retake: 2, // a: rival, b: position
  lost: 3, // a: rival, b: position
  contact: 4, // a: rival, b: points lost
  spin: 5, // a: rival, b: points lost
  wall: 6, // b: points lost
  purple: 7, // a: sector
  ready: 8, // overtake mode armed
  tow: 9,
  light: 10, // a: lamps lit
  go: 11,
  duelWon: 13, // the player took the flag ahead of the duel car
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
