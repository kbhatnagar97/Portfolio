// Points with a combo (owner items 12 to 16, 38): every scoring event is multiplied by the combo, then heats the chain.
// Events less than 4 s apart build the combo up to x5; 4 s without one lets it go. Nothing ever costs points.
import type { IGameState } from '../contracts';
import { emitMoment } from './moments';
import { note, NOTE, type INotes } from './notes';

export type TScoreKind = 'overtake' | 'lead' | 'collect' | 'nearMiss' | 'slipstream';
type TScoreState = Pick<IGameState, 'points' | 'combo' | 'bestCombo'>;

export const CHAIN_S = 4;
const COMBO_MAX = 5;
// a row of five tokens heats the chain as much as one pass
const HEAT: Readonly<Record<TScoreKind, number>> = { collect: 0.2, nearMiss: 0.5, slipstream: 0.5, overtake: 1, lead: 1 };

export interface IChain {
  heat: number; // the combo is 1 plus its whole part, at most 5
  left: number; // seconds of the chain window left, 0 when no chain runs
}

export interface IScore {
  readonly chain: IChain;
  /** Points for one event at lap s with the combo applied; the moment is emitted and the points returned. */
  add(kind: TScoreKind, base: number, s: number, car: number): number;
  /** Flat points, outside any combo: the finish. */
  bank(points: number): void;
  step(dt: number): void;
  reset(): void;
}

export const createScore = (state: { -readonly [K in keyof TScoreState]: TScoreState[K] }, notes: INotes): IScore => {
  const chain: IChain = { heat: 0, left: 0 };
  return {
    chain,
    add(kind, base, s, car) {
      const points = base * state.combo;
      state.points += points;
      chain.heat += HEAT[kind];
      chain.left = CHAIN_S;
      emitMoment(kind, s, car, points);
      const combo = Math.min(COMBO_MAX, 1 + Math.floor(chain.heat));
      if (combo > state.combo) {
        state.combo = combo;
        state.bestCombo = Math.max(state.bestCombo, combo);
        emitMoment('combo', s, -1, 0);
        note(notes, NOTE.combo, combo, 0);
      }
      return points;
    },
    bank(points) {
      state.points += points;
    },
    step(dt) {
      if (chain.left <= 0) return;
      chain.left -= dt;
      if (chain.left > 0) return;
      chain.left = 0;
      chain.heat = 0;
      state.combo = 1;
    },
    reset() {
      chain.heat = 0;
      chain.left = 0;
      state.points = 0;
      state.combo = 1;
      state.bestCombo = 1;
    },
  };
};
