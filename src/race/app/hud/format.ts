import { COPY } from '../../content';
import type { TMedal } from '../../game/medal';

/** Grouped thousands for points: 1,250. */
export const points = (n: number): string => Math.round(n).toLocaleString('en-US');

/** The tokens' label in a field, where the place is the headline: the medal sits with the count that earned it. */
export const tokensLabel = (medal: TMedal | null): string => (medal ? COPY.finish.collectedMedals[medal] : COPY.finish.collected);
