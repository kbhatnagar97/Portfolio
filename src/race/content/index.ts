// The portfolio on the track (gdd 9): chips, tool trails, pit boards and every string the lap shows. checkContent()
// proves the JSON against these types and the rules of 9.2 at build time, so the casts below are checked there.
import type { IBoard, IChip, ITrail } from '../contracts';
import boards from './boards.json';
import chips from './chips.json';
import copy from './copy.json';
import trails from './trails.json';

export { fill } from './fill';
export { OWNER_LAP } from './owner-lap';

/** In lap order: an index into this array is a chip's index everywhere (events, pips, the set). */
export const CHIPS = chips as readonly IChip[];
export const TRAILS = trails as readonly ITrail[];
// JSON arrays never infer as tuples; checkContent() holds every board to exactly two lines
export const BOARDS = boards as unknown as readonly IBoard[];
export const COPY = copy;
export type TCopy = typeof copy;
