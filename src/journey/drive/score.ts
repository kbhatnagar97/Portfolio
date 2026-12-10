// Points and the combo chain of the lap, after the Monaco game: every scoring moment is multiplied by the combo and
// heats the chain, and nothing ever costs points. The chain runs on lap progress, not on seconds, so a visitor who
// scrolls slowly or stops to read keeps the combo; a stretch of road with nothing scored cools it one step.

export const POINTS = { skill: 25, coin: 50, overtake: 100, lead: 150, nearMiss: 50 } as const;
/** How much a moment heats the chain; one whole unit is one combo step. */
export const HEAT = { catch: 0.5, overtake: 1, nearMiss: 0.5 } as const;
export const COMBO_MAX = 5;
// lap progress the chain lasts: longer than the gap inside a run of tokens, shorter than the gap between two runs, so
// the gold coins between the runs are what carries a combo from one run to the next
const CHAIN_P = 0.03;

export interface IScore {
  points: number;
  /** The multiplier, 1 to COMBO_MAX. */
  combo: number;
  /** The share of the chain left before the combo cools, 1 to 0. */
  chain: number;
  bestCombo: number;
}

export interface IScoreKeeper {
  /** Scores value at the current combo with the car at progress, then heats the chain; returns the points scored. */
  add(value: number, heat: number, progress: number): number;
  /** Runs the chain down to where the car is now. */
  step(progress: number): void;
  reset(): void;
}

/** Keeps the four score fields of out up to date. */
export const createScore = (out: IScore): IScoreKeeper => {
  let heat = 0;
  let chainEnd = 0;

  const show = (progress: number) => {
    out.combo = 1 + Math.floor(heat);
    out.chain = heat > 0 ? Math.min(1, Math.max(0, (chainEnd - progress) / CHAIN_P)) : 0;
    if (out.combo > out.bestCombo) out.bestCombo = out.combo;
  };

  return {
    add(value, by, progress) {
      const scored = value * out.combo;
      out.points += scored;
      heat = Math.min(COMBO_MAX - 1, heat + by);
      chainEnd = progress + CHAIN_P;
      show(progress);
      return scored;
    },
    step(progress) {
      if (heat > 0 && progress > chainEnd) {
        heat = Math.max(0, heat - 1);
        chainEnd = progress + CHAIN_P;
      }
      show(progress);
    },
    reset() {
      heat = 0;
      chainEnd = 0;
      Object.assign(out, { points: 0, combo: 1, chain: 0, bestCombo: 1 });
    },
  };
};
