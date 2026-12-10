// Every finished race earns a medal in both games, by the share of the lap's tokens the car collected. Generous on
// purpose: the game is for joy, and a share (not a count) keeps every medal within reach however many tokens the lap lays.
export type TMedal = 'gold' | 'silver' | 'bronze';

const GOLD_SHARE = 0.7;
const SILVER_SHARE = 0.35;

export const medalFor = (collected: number, tokens: number): TMedal => {
  const share = tokens > 0 ? collected / tokens : 1;
  return share >= GOLD_SHARE ? 'gold' : share >= SILVER_SHARE ? 'silver' : 'bronze';
};
