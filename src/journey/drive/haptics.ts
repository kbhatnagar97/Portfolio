// A short buzz on the moments of the lap, where the device can vibrate. Never under reduced motion.
import type { IDriveStage, TMoment } from '../drive-stage';
import { reducedMotion } from '../scroll';

const BUZZ: Partial<Record<TMoment, number | number[]>> = {
  catch: 8,
  nearMiss: 24,
  pass: [16, 40, 16],
  lap: [20, 50, 20, 50, 40],
};

/** Buzzes on the stage's moments; returns the detach. */
export const attachHaptics = (stage: IDriveStage) =>
  stage.onMoment((m) => {
    const buzz = BUZZ[m.kind];
    // browsers refuse, and log, a vibration before the visitor has touched the page
    if (buzz === undefined || !('vibrate' in navigator) || !navigator.userActivation?.hasBeenActive || reducedMotion()) return;
    navigator.vibrate(buzz);
  });
