// Load work cut into small units and run against the clock, so no load job holds the main thread past about 3.5 ms
// on any device: a slow phone simply uses more of the slots.
import type { IBuildJob } from '../../contracts';

const SLICE_MS = 3.5;

export interface ITask {
  readonly units: number;
  unit(k: number): void;
  finish?(): void;
}

/** Jobs that work through the tasks, in order, about 3.5 ms at a time; the last job finishes whatever is left. */
export const timedJobs = (label: string, slots: number, weight: number, tasks: () => readonly ITask[]): IBuildJob[] => {
  let list: readonly ITask[] | null = null;
  let task = 0;
  let k = 0;
  const step = () => {
    list ??= tasks();
    while (task < list.length && k >= list[task].units) {
      list[task].finish?.();
      task++;
      k = 0;
    }
    if (task >= list.length) return false;
    list[task].unit(k++);
    return true;
  };
  return Array.from({ length: slots }, (_, n) => ({
    label,
    weight,
    run: () => {
      const until = performance.now() + SLICE_MS;
      let last = performance.now();
      let longest = 0;
      while (step()) {
        const now = performance.now();
        longest = Math.max(longest, now - last);
        last = now;
        // stop unless one more unit as long as the longest so far still fits
        if (n < slots - 1 && now + longest > until) return;
      }
    },
  }));
};
