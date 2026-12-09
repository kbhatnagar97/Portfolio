// The race's content seam: the 11 rival chapters, the player's profile and every string the race shows. checkContent()
// holds all of it to the rules of gdd v3 section 0 at build time.
import copy from './copy.json';

export { fill } from './fill';
export { DEBRIEF_ID, DEBRIEF_MOUNT_ID } from './ids';
export { OWNER_LAP } from './owner-lap';
export { CAREER, CHAPTERS, PLAYER, RIVALS } from './rivals';

export const COPY = copy;
export type TCopy = typeof copy;
