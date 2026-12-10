// The Monaco venue's track: the short lap the game drives, built from data.ts.
import type { TCreateTrack } from '../../contracts';
import { buildTrack } from '../track';
import { MONACO } from './data';

export const createMonacoTrack: TCreateTrack = () => buildTrack(MONACO);
