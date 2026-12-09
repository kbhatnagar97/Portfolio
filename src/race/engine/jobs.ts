import type { IBuildJob } from '../contracts';

const nextFrame = () => new Promise<number>((resolve) => requestAnimationFrame(resolve));

// Builds in slices of sliceMs per frame, so the page and its dossier stay responsive while the lap loads.
export const runJobs = async (jobs: readonly IBuildJob[], sliceMs: number, onProgress: (share: number) => void) => {
  const total = jobs.reduce((sum, job) => sum + job.weight, 0) || 1;
  let done = 0;
  let i = 0;
  while (i < jobs.length) {
    const start = performance.now();
    while (i < jobs.length && performance.now() - start < sliceMs) {
      const job = jobs[i++];
      await job.run();
      done += job.weight;
    }
    onProgress(done / total);
    await nextFrame();
  }
};
