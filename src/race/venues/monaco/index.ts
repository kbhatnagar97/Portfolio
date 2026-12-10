// The Monaco game: the short lap round the harbour and up to Casino Square, driven alone to collect points, since
// Monaco leaves almost no room to overtake.
import { createMonacoTrack } from '../../track/monaco';
import { createMonacoWorld } from '../../world/monaco';
import type { IVenueParts } from '..';

const monaco: IVenueParts = { track: createMonacoTrack, buildWorld: createMonacoWorld, rivals: [] };

export default monaco;
