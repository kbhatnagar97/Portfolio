// Las Vegas: the short lap under the lights, the Strip at night and the real grid.
import { createTrack } from '../../track';
import { createWorld } from '../../world';
import type { IVenueParts } from '..';
import { VEGAS_RIVALS } from './rivals';

const vegas: IVenueParts = { track: createTrack, buildWorld: createWorld, rivals: VEGAS_RIVALS };

export default vegas;
