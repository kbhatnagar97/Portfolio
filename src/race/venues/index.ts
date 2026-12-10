// The venue registry: the light facts from info.ts, plus a venue's track, world and rivals, loaded only when getVenue
// asks for them.
import type { IRivalInfo, TCreateTrack, TCreateWorld, TVenueId } from '../contracts';
import { VENUES, type IVenueInfo } from './info';

export { FAN_MADE, PLAYER_CAR, VENUES, pageVenue, type IVenueInfo, type IVenuePage, type TVenueId, type TVenueMode } from './info';

/** A venue's heavy parts: the default export of venues/<id>/index.ts. */
export interface IVenueParts {
  readonly track: TCreateTrack;
  readonly buildWorld: TCreateWorld;
  readonly rivals: readonly IRivalInfo[]; // by index, pole side first; empty where the player drives alone
}

export interface IVenue extends IVenueInfo, IVenueParts {}

const LOADERS: Readonly<Record<TVenueId, () => Promise<{ readonly default: IVenueParts }>>> = {
  vegas: () => import('./vegas'),
  monaco: () => import('./monaco'),
};

/** The venue with its track, world and rivals, loaded on the first ask. */
export const getVenue = async (id: TVenueId): Promise<IVenue> => ({ ...VENUES[id], ...(await LOADERS[id]()).default });
