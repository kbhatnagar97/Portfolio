// A finished race earns a medal in both games, by the share of the lap's tokens the car collected. A car left to ride the
// line meets a bit over a third of them, which is bronze; going for the rings is silver or gold. Generous beyond that: the
// game is for joy, and a share (not a count) keeps every medal within reach however many tokens the lap lays. One
// token is enough for bronze; none is no medal. The names are plain words, shown as they are beside the token count.
export type TMedal = 'gold' | 'silver' | 'bronze';

const GOLD_SHARE = 0.65;
const SILVER_SHARE = 0.5;

export const medalFor = (collected: number, tokens: number): TMedal | null => {
  if (collected <= 0) return null;
  const share = collected / tokens;
  return share >= GOLD_SHARE ? 'gold' : share >= SILVER_SHARE ? 'silver' : 'bronze';
};
