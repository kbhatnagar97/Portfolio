// The overlay's words. The page around the race (start screen, footer, notices) is written at build time from
// page.json by render.ts; checkContent() holds both files to the content rules.
import copy from './copy.json';

export { fill } from './fill';

export const COPY = copy;
export type TCopy = typeof copy;
