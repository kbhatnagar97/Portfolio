// React's view of the lap. Components subscribe to a derived primitive, so they render only when it changes: a value
// that moves with discrete moments (lights, catches, the lap, a reset) or one derived from the frame (progress based).
import { useSyncExternalStore } from 'react';
import { drive, type IDriveState } from '../drive-stage';

const onMoments = (listener: () => void) => drive.onMoment(listener);

/** A value that changes only on moments. Return a primitive; server is what the prerendered page shows. */
export const useDriveMoment = <T>(select: (s: Readonly<IDriveState>) => T, server: T) => useSyncExternalStore(onMoments, () => select(drive.state), () => server);

/** A value derived every frame, such as a milestone index. Return a primitive that changes rarely. */
export const useDriveFrame = <T>(select: (s: Readonly<IDriveState>) => T, server: T) => useSyncExternalStore(drive.subscribe, () => select(drive.state), () => server);
