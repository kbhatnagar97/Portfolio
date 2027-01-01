// Where every card of the board stands and what it says. One plan for wide screens, one for phones.
import { WORK } from '../../../content.js';
import { LAMP, glyphOf } from './flaps.js';

export const KINDS = [...new Set(WORK.map((w) => w.category))];
export const LISTS = { all: WORK, ...Object.fromEntries(KINDS.map((kind) => [kind, WORK.filter((w) => w.category === kind)])) };
export const liveOf = (list, upTo = list.length) => { let n = 0; for (let i = 0; i < upTo; i++) if (list[i].live) n++; return n; };
export const ROWS = WORK.length;

const NAME = Math.max(...WORK.map((w) => w.name.length)), KIND = Math.max(...KINDS.map((k) => k.length)), STATUS = Math.max(...WORK.map((w) => w.status.length));
const glyphs = (text, wide) => [...text.padEnd(wide).slice(0, wide)].map(glyphOf);
const GAP = 2; // empty cards between two columns, so a long name never runs into the kind beside it
// the card each column of a wide line starts at
export const COLUMNS = { project: 0, kind: NAME + GAP, live: NAME + KIND + GAP * 2, status: NAME + KIND + GAP * 2 + 2, year: NAME + KIND + STATUS + GAP * 3 + 2 };
const blank = (n) => new Array(n).fill(0);
const lineOf = (w, small) => (small ? [...glyphs(w.name, NAME), 0, w.live ? LAMP : 0] : [...glyphs(w.name, NAME), ...blank(GAP), ...glyphs(w.category, KIND), ...blank(GAP), w.live ? LAMP : 0, 0, ...glyphs(w.status, STATUS), ...blank(GAP), ...glyphs(w.year || '', 4)]);

const CAR = 6.2; // how wide the carriage is on a wide screen: its picture is the one thing on the board that is not letters, so it is large

export function planOf(small) {
  const across = small ? NAME + 2 : COLUMNS.year + 4, card = small ? 0.42 : 0.45, stepX = 0.3, stepY = small ? 0.45 : 0.54;
  const right = -2, left = right - across * stepX, top = stepY / 2, bottom = -(ROWS - 0.5) * stepY; // the list itself
  const cells = [];
  for (let r = 0; r < ROWS; r++) for (let k = 0; k < across; k++) cells.push({ x: left + (k + 0.5) * stepX, y: -r * stepY, high: card, row: r });
  const listCells = cells.length;

  // the two counts. On wide screens they ride on the carriage beside the list, on phones they stand above it
  const count = small ? { digit: 0.84, label: 0.36 } : { digit: 1.9, label: 0.5 }, digitStep = count.digit * 0.667, labelStep = count.label * 0.667;
  const car = small ? { wide: 5.4, high: 6.4, x: left + 0.45, z: 0.5, pad: 0.2 } : { wide: CAR, high: 0.22 * 3 + 1.9 * 2 + 0.26 + (CAR - 0.44) * 1.2, x: left - 0.35 - CAR, z: 0.34, pad: 0.22 };
  const words = ['BUILT', 'LIVE'], numbers = [];
  words.forEach((word, n) => {
    const x0 = small ? left + 0.25 + n * 3.45 : car.pad, y0 = small ? top + 0.2 + count.digit / 2 : -car.pad - count.digit / 2 - n * (count.digit + 0.16), row = small ? -2 : -1, first = cells.length;
    for (let d = 0; d < 2; d++) cells.push({ x: x0 + (d + 0.5) * digitStep, y: y0, high: count.digit, row, digit: true });
    [...word].forEach((ch, i) => cells.push({ x: x0 + 2 * digitStep + 0.16 + (i + 0.5) * labelStep, y: y0 - count.digit / 2 + count.label / 2 + 0.02, high: count.label, row, fixed: glyphOf(ch) }));
    numbers.push({ first, word });
  });
  const head = small ? count.digit + 0.5 : 1.0, foot = small ? 2.65 : 1.7, edge = 0.4;
  const outer = { left: (small ? left : car.x) - edge, right: right + edge, top: top + head + edge * 0.6, bottom: bottom - foot - edge * 0.6 };
  // four keys at the foot: one row on wide screens, two on phones
  const keyRows = small ? 2 : 1, perRow = KINDS.length / keyRows, gap = 0.3, keyWide = (right - left - gap * (perRow - 1)) / perRow, keyHigh = small ? 1.02 : 0.95;
  const keys = KINDS.map((kind, i) => ({ kind, x: left + (i % perRow) * (keyWide + gap) + keyWide / 2, y: bottom - 0.35 - keyHigh / 2 - Math.floor(i / perRow) * (keyHigh + 0.2), wide: keyWide, high: keyHigh, count: LISTS[kind].length }));
  const picture = small ? { x: (car.wide - 4.4) / 2, y: -car.pad, size: 4.4 } : { x: car.pad, y: -car.pad * 2 - count.digit * 2 - 0.16 - 0.1, size: car.wide - car.pad * 2 };
  return {
    small, across, card, stepX, stepY, left, right, top, bottom, cells, listCells, numbers, car, keys, outer, picture, head, foot,
    middle: [(outer.left + outer.right) / 2, (outer.top + outer.bottom) / 2], size: [outer.right - outer.left, outer.top - outer.bottom],
    // what the rows say when one kind, or everything, is shown: the list from the top, then empty lines
    lines: Object.fromEntries(Object.entries(LISTS).map(([name, list]) => [name, Array.from({ length: ROWS }, (_, r) => (list[r] ? lineOf(list[r], small) : null))])),
    rowY: (r) => -r * stepY,
    rowAt: (x, y) => { const r = Math.round(-y / stepY); return x > left - 0.1 && x < right + 0.1 && r >= 0 && r < ROWS && Math.abs(-y / stepY - r) < 0.46 ? r : -1; },
    keyAt: (x, y) => keys.findIndex((k) => Math.abs(x - k.x) < k.wide / 2 && Math.abs(y - k.y) < k.high / 2),
  };
}
