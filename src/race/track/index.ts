// The Las Vegas track. Another venue builds its own with buildTrack (track.ts) from its own lap design (design.ts).
import type { TCreateTrack } from '../contracts';
import { VEGAS } from './data';
import { buildTrack } from './track';

export const createTrack: TCreateTrack = () => buildTrack(VEGAS);
// the design data along the lap rides along for the world and road: panels, kerbs, run offs, the pit lane, landmarks
export * as trackData from './data';
