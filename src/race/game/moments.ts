// The moments of a race that the world, the cameras, the sound and the HUD celebrate: a pass, a token collected, a
// combo, a near miss, the Sphere going by. One preallocated object per kind is filled and handed to every listener, so
// emitting never allocates; a listener reads it at once and never keeps it.
import type { TCarId } from '../contracts';

export type TMomentKind =
  | 'start' // lights out
  | 'overtake' // a clean pass completed on a rival
  | 'lead' // the player took P1
  | 'collect' // a token on the line was driven through
  | 'combo' // the combo multiplier went up
  | 'boost' // the boost started
  | 'nearMiss' // a rival passed or was passed within a hand's width, without contact
  | 'slipstream' // 1.5 s close behind a car: the tow filled the boost
  | 'crash' // a hard hit, car or wall: slow motion runs
  | 'rewind' // the race went back about 5 s
  | 'sphere' // the player's car passed the Sphere
  | 'finish'; // the flag

export interface IMoment {
  readonly kind: TMomentKind;
  s: number; // metres along the lap where it happened
  car: TCarId; // the other car involved (i + 1 is rival i), -1 when none
  points: number; // points it scored with the combo applied, 0 when none
}

type TMomentListener = (moment: Readonly<IMoment>) => void;

const KINDS: readonly TMomentKind[] = ['start', 'overtake', 'lead', 'collect', 'combo', 'boost', 'nearMiss', 'slipstream', 'crash', 'rewind', 'sphere', 'finish'];
const MOMENTS = Object.fromEntries(KINDS.map((kind): [TMomentKind, IMoment] => [kind, { kind, s: 0, car: -1, points: 0 }])) as Readonly<Record<TMomentKind, IMoment>>;
const listeners: TMomentListener[] = [];

/** Calls listener with every moment until the returned function is called. */
export const onMoment = (listener: TMomentListener): (() => void) => {
  listeners.push(listener);
  return () => {
    const at = listeners.indexOf(listener);
    if (at >= 0) listeners.splice(at, 1);
  };
};

/** Fills the kind's one object and hands it to every listener; newest listener first, so one may unsubscribe itself. */
export const emitMoment = (kind: TMomentKind, s: number, car: TCarId = -1, points = 0): void => {
  const moment = MOMENTS[kind];
  moment.s = s;
  moment.car = car;
  moment.points = points;
  for (let i = listeners.length - 1; i >= 0; i--) listeners[i](moment);
};
