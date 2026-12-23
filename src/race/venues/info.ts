// The light facts of the two games, safe to import anywhere: the journey at /race/, the content check and every game
// page. Las Vegas: start last of 12, take the rings and overtake. Monaco: one car against the clock and a ghost, since
// the streets of Monaco leave almost no room to overtake. A page names its venue in <html data-venue>.
import type { ICarInfo, TVenueId, TVenueMode } from '../contracts';

export type { TVenueId, TVenueMode } from '../contracts';

/** What a page and the side by side choice of games show of a venue. */
export interface IVenuePage {
  readonly path: string; // the game's page, '/race/vegas/'
  readonly line: string; // one line under the title on the choice
  readonly short: string; // the same in a few words, for the other game's folded card on a phone
}

export interface IVenueInfo {
  readonly id: TVenueId;
  readonly title: string;
  readonly mode: TVenueMode;
  readonly page: IVenuePage;
}

export const VENUES: Readonly<Record<TVenueId, IVenueInfo>> = {
  vegas: {
    id: 'vegas',
    title: 'Las Vegas',
    mode: 'compete',
    page: { path: '/race/vegas/', line: 'Start last of 12, take the rings for boost and pass your way to the front.', short: 'Start last of 12, take the rings and overtake.' },
  },
  monaco: {
    id: 'monaco',
    title: 'Monaco',
    mode: 'collect',
    page: {
      path: '/race/monaco/',
      line: 'Monaco has almost no room to overtake, so here you race the clock and a ghost car.',
      short: 'No room to pass here, so race the clock and a ghost car.',
    },
  },
};

/** The one small line every game page carries. */
export const FAN_MADE = 'Fan made. Not affiliated with Formula 1, the FIA, any team, driver or sponsor. Trademarks belong to their owners.';

/** The player's car in both games: car 33 (the owner's choice; the real 2026 car raced as 3). */
export const PLAYER_CAR: ICarInfo = {
  code: 'VER',
  number: 33,
  driver: 'Max Verstappen',
  team: 'red-bull-racing',
  livery: { base: 0x1b2a6e, accent: 0xffc906, text: 0xdb0a40 },
};

/** The page's venue from <html data-venue>; Las Vegas when the page names none. */
export const pageVenue = (): TVenueId => (document.documentElement.dataset.venue === 'monaco' ? 'monaco' : 'vegas');
