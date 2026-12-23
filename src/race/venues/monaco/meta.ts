// The Monaco page's address, name and description for its head and JSON-LD (src/race/meta.ts holds the Las Vegas page).
import { RACE_IMAGE, RACE_IMAGE_ALT } from '../../meta';
import { VENUES } from '../info';

export const MONACO_PAGE = {
  path: VENUES.monaco.page.path,
  name: 'Monaco race',
  title: 'Monaco race · Kshitij Bhatnagar',
  description: 'One lap of Monaco against the clock and a ghost car, through rings of light. A fan made race on the streets of the principality.',
  image: RACE_IMAGE,
  imageAlt: RACE_IMAGE_ALT,
} as const;
