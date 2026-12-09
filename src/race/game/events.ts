// Typed game events (contracts TGameEvent): one preallocated object per type, filled in place and handed to every
// listener at once, so emitting inside a fixed step allocates nothing.
import type { TGameEventOf, TGameEventType } from '../contracts';

type TEventObjects = { readonly [K in TGameEventType]: TGameEventOf<K> };
type TListener<K extends TGameEventType> = (event: Readonly<TGameEventOf<K>>) => void;

export interface IEvents {
  /** The one object per type: set its fields, then emit its type. */
  readonly of: TEventObjects;
  on<K extends TGameEventType>(type: K, listener: TListener<K>): () => void;
  emit(type: TGameEventType): void;
}

export const createEvents = (): IEvents => {
  const of: TEventObjects = {
    light: { type: 'light', lit: 0 },
    go: { type: 'go', reactionMs: NaN },
    launch: { type: 'launch', perfect: false },
    overtake: { type: 'overtake', rival: 0, position: 0, clean: false, late: false, tow: false, points: 0, fresh: false },
    lost: { type: 'lost', rival: 0, position: 0 },
    bump: { type: 'bump', rival: 0, impact: 0, fault: false },
    boost: { type: 'boost', on: false, overtake: false },
    tow: { type: 'tow', on: false },
    contact: { type: 'contact', impact: 0 },
    scrape: { type: 'scrape' },
    sector: { type: 'sector', index: 0, timeMs: 0, state: 'green' },
    finish: { type: 'finish', timeMs: 0, position: 0, points: 0, best: false, autodrive: false },
    shift: { type: 'shift', gear: 0 },
    kerb: { type: 'kerb' },
  };
  // listeners are added and removed rarely, so each change copies its list and emit can loop without guards
  const lists = new Map<TGameEventType, readonly ((event: never) => void)[]>();
  return {
    of,
    on(type, listener) {
      lists.set(type, [...(lists.get(type) ?? []), listener]);
      return () => lists.set(type, (lists.get(type) ?? []).filter((other) => other !== listener));
    },
    emit(type) {
      const list = lists.get(type);
      if (!list) return;
      const event = of[type] as never;
      for (let i = 0; i < list.length; i++) list[i](event);
    },
  };
};
