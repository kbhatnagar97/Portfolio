import type { IBuildJob } from '../contracts';

/**
 * Splits a loop over items 0 to total into n load jobs, so no job stalls a frame (GDD 18: each about 4 ms on a mid
 * phone). total may be a function, read when each job runs, for items an earlier job creates; reverse runs the slices
 * from the last back, for backward sweeps.
 */
export const slicedJobs = (label: string, n: number, total: number | (() => number), work: (from: number, to: number) => void, reverse = false): IBuildJob[] =>
  Array.from({ length: n }, (_, k) => {
    const slice = reverse ? n - 1 - k : k;
    return {
      label,
      weight: 1,
      run: () => {
        const count = typeof total === 'number' ? total : total();
        work(Math.floor((slice * count) / n), Math.floor(((slice + 1) * count) / n));
      },
    };
  });
