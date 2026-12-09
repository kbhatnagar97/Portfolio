// What the rules write and the presenter reads: this lap's tallies, the progress kept across laps (race:v1), and a ring
// of notes the fixed step leaves for the 10 Hz presenter, so text and objects are built outside the step.
import type { ISavedLap, TGhostChoice, TMedal, TSectorState } from '../contracts';
import { createGhostLap, type IGhostLap } from './ghost';

export const NOTE = {
  chip: 1, // a: chip index; b: 1 when new to the set
  trail: 2, // a: trail index
  fullSet: 3,
  kiss: 4,
  corner: 5, // a: corner index; b: 1 perfect, 2 good
  contact: 6,
  chain: 7, // a: multiplier
  recovered: 8,
  century: 9,
  sector: 10, // a: sector index
  setDone: 11, // a: sector index whose set completed across laps
  light: 12, // a: lamps lit
  go: 13,
} as const;

const NOTES = 64;

export interface ISession {
  // across laps, saved in race:v1
  readonly trailsDone: Uint8Array; // per trail: completed on any lap
  laps: number;
  best: ISavedLap | null;
  readonly bestGhost: IGhostLap; // decoded from best, count 0 when there is none
  readonly bestSectorsMs: Float64Array; // NaN when none
  bestReactionMs: number; // NaN when none
  medal: TMedal; // highest earned
  finaleSeen: boolean;
  ghost: TGhostChoice;
  ghostPicked: boolean; // the visitor chose, so the per lap defaults stop (gdd 8.6)
  calm: boolean | null; // the visitor's override; null follows the device
  dirty: boolean; // progress changed since the last write

  // this lap
  readonly lapBySector: Int16Array;
  readonly splitStates: TSectorState[];
  readonly toolsByTrail: Int8Array;
  readonly trailLap: Uint8Array; // trails completed this lap
  readonly order: Int16Array; // chips in the order this lap collected them
  readonly freshLap: Uint8Array; // per chip: this lap's catch put it in the set
  orderCount: number;
  newThisLap: number;
  perfect: number;
  good: number;
  century: boolean;
  autodriveLap: boolean; // Autodrive was on at some point: no medal, no best
  fullSetLap: boolean; // the 50th distinct chip arrived on this lap
  readonly lapGhost: IGhostLap;

  // notes for the presenter
  readonly noteKind: Int8Array;
  readonly noteA: Int16Array;
  readonly noteB: Int8Array;
  noteHead: number;
  noteTail: number;
}

export const createSession = (chips: number, trails: number): ISession => ({
  trailsDone: new Uint8Array(trails),
  laps: 0,
  best: null,
  bestGhost: createGhostLap(),
  bestSectorsMs: new Float64Array([NaN, NaN, NaN]),
  bestReactionMs: NaN,
  medal: 'none',
  finaleSeen: false,
  ghost: 'off',
  ghostPicked: false,
  calm: null,
  dirty: false,
  lapBySector: new Int16Array(3),
  splitStates: ['live', 'none', 'none'],
  toolsByTrail: new Int8Array(trails),
  trailLap: new Uint8Array(trails),
  order: new Int16Array(chips),
  freshLap: new Uint8Array(chips),
  orderCount: 0,
  newThisLap: 0,
  perfect: 0,
  good: 0,
  century: false,
  autodriveLap: false,
  fullSetLap: false,
  lapGhost: createGhostLap(),
  noteKind: new Int8Array(NOTES),
  noteA: new Int16Array(NOTES),
  noteB: new Int8Array(NOTES),
  noteHead: 0,
  noteTail: 0,
});

export const resetLap = (session: ISession) => {
  session.lapBySector.fill(0);
  session.splitStates[0] = 'live';
  session.splitStates[1] = 'none';
  session.splitStates[2] = 'none';
  session.toolsByTrail.fill(0);
  session.trailLap.fill(0);
  session.orderCount = 0;
  session.freshLap.fill(0);
  session.newThisLap = 0;
  session.perfect = 0;
  session.good = 0;
  session.century = false;
  session.fullSetLap = false;
  session.lapGhost.count = 0;
};

/** Leaves a note for the presenter; a full ring drops the oldest, which only ever loses a toast. */
export const note = (session: ISession, kind: number, a: number, b: number) => {
  const at = session.noteTail % NOTES;
  session.noteKind[at] = kind;
  session.noteA[at] = a;
  session.noteB[at] = b;
  session.noteTail++;
  if (session.noteTail - session.noteHead > NOTES) session.noteHead = session.noteTail - NOTES;
};
