// Build time only: the pages of the race build, which every race plugin reads.
import { A } from '../../html/facts';
import { JOURNEY_PAGE } from '../../journey/meta';
import type { TVenueId } from '../contracts';
import { RACE_DESCRIPTION, RACE_IMAGE, RACE_IMAGE_ALT, RACE_NAME, RACE_PATH, RACE_TITLE } from '../meta';
import { MONACO_PAGE } from '../venues/monaco/meta';

export interface IPageHead {
  readonly path: string;
  readonly name: string;
  readonly title: string;
  readonly description: string;
  readonly image: string;
  readonly imageAlt: string;
}

interface IGamePage {
  readonly kind: 'game';
  readonly html: string; // from the project root
  readonly venue: TVenueId;
  readonly head: IPageHead;
}

interface IJourneyPage {
  readonly kind: 'journey';
  readonly html: string;
  readonly venue: TVenueId; // the world its drive borrows, so the budget leaves the other venue's parts out
  readonly head: IPageHead;
  readonly app: string; // the module whose default export is prerendered into #root
}

export type TPage = IGamePage | IJourneyPage;

const VEGAS_HEAD: IPageHead = {
  path: RACE_PATH,
  name: RACE_NAME,
  title: RACE_TITLE,
  description: RACE_DESCRIPTION,
  image: RACE_IMAGE,
  imageAlt: RACE_IMAGE_ALT,
};

// shares the home's share image until the journey has its own
const JOURNEY_HEAD: IPageHead = { ...JOURNEY_PAGE, image: '/og.jpg', imageAlt: A.imageAlt };

/** The pages by Rollup input name: the journey, then one page per game; both games run src/race/main.ts, which reads
 * the page's data-venue. */
const PAGES_BY_INPUT: Readonly<Record<string, TPage>> = {
  race: { kind: 'journey', html: 'race/index.html', venue: 'vegas', head: JOURNEY_HEAD, app: '/src/journey/App.tsx' },
  'race-vegas': { kind: 'game', html: 'race/vegas/index.html', venue: 'vegas', head: VEGAS_HEAD },
  'race-monaco': { kind: 'game', html: 'race/monaco/index.html', venue: 'monaco', head: MONACO_PAGE },
};

export const PAGES: readonly TPage[] = Object.values(PAGES_BY_INPUT);

/** Rollup's input option: each page's HTML file by input name. */
export const PAGE_INPUTS = Object.fromEntries(Object.entries(PAGES_BY_INPUT).map(([name, { html }]) => [name, html]));

export const pageAt = (filename: string) => {
  const page = PAGES.find(({ html }) => filename.endsWith(`/${html}`));
  if (!page) throw new Error(`${filename} is not a race page`);
  return page;
};

export const textOf = (source: string | Uint8Array) => (typeof source === 'string' ? source : new TextDecoder().decode(source));
