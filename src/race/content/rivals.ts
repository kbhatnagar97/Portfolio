// The 11 rivals of the race, one chapter of Kshitij's career each (gdd v3 section 3). Items come word for word from
// chips.json; titles, years and lines restate only what those chips say. Codes, numbers and colour families follow the
// starting grid of the 2026 race in Las Vegas, second to twelfth (section 3a): the player drives the pole car, number 3.
import type { IChapter, IChapterItem, IRivalInfo } from '../contracts';
import chips from './chips.json';

type TChip = (typeof chips)[number];
type TLivery = IRivalInfo['livery'];

interface IChapterRow {
  readonly id: string;
  readonly code: string;
  readonly number: number;
  readonly short: string;
  readonly title: string;
  readonly years: string;
  readonly line: string;
  readonly chips: readonly string[];
  readonly livery: TLivery;
}

// Colour families only: no team's marks, names or logos anywhere. Two cars of one family differ by number and code.
const BLACK = 0x101214;
const WHITE = 0xf5f5f5;
const SILVER: TLivery = { base: 0xc4c9cf, accent: 0x00a19b, text: BLACK };
const PAPAYA: TLivery = { base: 0xff8000, accent: 0x15171a, text: BLACK };
// white marks only: yellow or red on navy would read as the player's car
const NAVY: TLivery = { base: 0x1b2340, accent: 0xf2f3f5, text: 0xf2f3f5 };
const WHITE_BLUE: TLivery = { base: 0xf3f4f6, accent: 0x1f3fd1, text: 0x1f3fd1 };
const BLUE_PINK: TLivery = { base: 0x1658d6, accent: 0xff5fb4, text: WHITE };
const RED: TLivery = { base: 0xd00a0a, accent: WHITE, text: WHITE };
const TITANIUM: TLivery = { base: 0x9ba0a6, accent: 0xc8102e, text: BLACK };

// By rival index, pole first.
const ROWS: readonly IChapterRow[] = [
  {
    id: 'engineer-2',
    code: 'RUS',
    number: 63,
    short: 'Engineer II',
    title: 'Software Engineer II',
    years: '2022 to now',
    line: 'Leads enterprise React work, mentors 5+ juniors, and directs AI coding agents.',
    chips: ['role-se2', 'skill-interfaces', 'how-i-work'],
    livery: SILVER,
  },
  {
    id: 'case-studies',
    code: 'NOR',
    number: 1,
    short: 'Case studies',
    title: 'Case studies',
    years: 'Live and pre launch',
    line: 'Sites and tools for a dance school, a psychologist, a studio and a startup.',
    chips: ['case-drawing-ledger', 'case-post-aura', 'case-flipp-tripp', 'case-buskers', 'case-therapy-practice', 'skill-shipping'],
    livery: PAPAYA,
  },
  {
    id: 'automations',
    code: 'HAD',
    number: 6,
    short: 'Automations',
    title: 'Automations',
    years: 'Every minute to daily',
    line: 'Five automations that draft posts, watch career pages, label email, flag chats and paper trade.',
    chips: ['auto-linkedin-newsroom', 'auto-first-to-apply', 'auto-inbox-triage', 'auto-claude-watchdog', 'auto-trading-lab'],
    livery: NAVY,
  },
  {
    id: 'ai-tools',
    code: 'LIN',
    number: 41,
    short: 'AI tools',
    title: 'AI tools',
    years: 'Assistants, agents and pipelines',
    line: 'A self hosted assistant, a reply drafter, a zoning checker, and pipelines that publish.',
    chips: [
      'build-jarvis',
      'build-voice-copilot',
      'build-farsight',
      'build-devto-growth',
      'build-hackerman',
      'build-dev-automations-kit',
      'build-two-cents-daily',
      'skill-ai',
      'skill-3d-data',
    ],
    livery: WHITE_BLUE,
  },
  {
    id: 'products',
    code: 'ANT',
    number: 12,
    short: 'Products',
    title: 'Products',
    years: '10 live, 2 private',
    line: 'Globes, a kundli, paper trading, events, habits and video notes, most of them live.',
    chips: [
      'build-jetstream',
      'build-orbitalspace',
      'build-astrolenz',
      'build-moneymap',
      'build-hapnin',
      'build-habit-tracker',
      'build-contextbridge',
      'build-videonote',
      'build-off-the-bench',
      'build-gaussian-visualizer',
      'build-my-life',
      'build-event-check-in',
    ],
    livery: SILVER,
  },
  {
    id: 'recognition',
    code: 'LAW',
    number: 30,
    short: 'Recognition',
    title: 'Awards and certificates',
    years: 'Honors and certifications',
    line: 'Four Spot Awards, an Excellence Award, service honors, and certificates in Six Sigma and deep learning.',
    chips: ['award-spot', 'award-excellence', 'award-service', 'award-loyalty', 'cert-six-sigma', 'cert-neural-networks'],
    livery: WHITE_BLUE,
  },
  {
    id: 'engineer-1',
    code: 'GAS',
    number: 10,
    short: 'Engineer I',
    title: 'Software Engineer I',
    years: '2020 to 2022',
    line: 'Multi factor authentication with OKTA, secure PDF export and DraftJS editors.',
    chips: ['role-se1'],
    livery: BLUE_PINK,
  },
  {
    id: 'intern',
    code: 'COL',
    number: 43,
    short: 'Intern',
    title: 'Intern, HashedIn by Deloitte',
    years: 'Feb 2020 to Oct 2020',
    line: 'An intern moving from HTML and CSS to ReactJS.',
    chips: ['role-intern'],
    livery: BLUE_PINK,
  },
  {
    id: 'first-roles',
    code: 'LEC',
    number: 16,
    short: 'First roles',
    title: 'First roles',
    years: '2018 to 2019',
    line: 'Summer internships on power plant efficiency and on 5G wireless research.',
    chips: ['early-gov-india', 'early-ericsson'],
    livery: RED,
  },
  {
    id: 'university',
    code: 'HAM',
    number: 44,
    short: 'University',
    title: 'VIT University',
    years: '2016 to 2020',
    line: 'B.Tech in Electronics and Communication with a Minor in Computer Science, CGPA 8.8.',
    chips: ['edu-vit', 'before-software', 'campus-roles'],
    livery: RED,
  },
  {
    id: 'school',
    code: 'HUL',
    number: 27,
    short: 'School',
    title: 'The Shri Ram School',
    years: '2002 to 2016',
    line: 'Where it started: Higher Secondary in Science.',
    chips: ['edu-shri-ram'],
    livery: TITANIUM,
  },
];

const CHIPS_BY_ID: ReadonlyMap<string, TChip> = new Map(chips.map((chip) => [chip.id, chip]));

const chip = (id: string): TChip => {
  const found = CHIPS_BY_ID.get(id);
  if (!found) throw new Error(`content: no chip "${id}" in chips.json`);
  return found;
};

const item = (id: string): IChapterItem => {
  const { title, tag, radio, label, link } = chip(id);
  return { id, title, tag, line: radio, label, href: link };
};

/** By rival index: CHAPTERS[0] rides on pole, CHAPTERS[10] starts just ahead of the player. */
export const CHAPTERS: readonly IChapter[] = ROWS.map(({ id, short, title, years, line, chips: ids }) => ({
  id,
  title,
  short,
  years,
  line,
  items: ids.map(item),
  anchor: `chapter-${id}`,
}));

export const RIVALS: readonly IRivalInfo[] = ROWS.map(({ code, number, livery }, index) => ({ index, number, code, chapter: CHAPTERS[index], livery }));

/** The player's own car carries the profile chip. */
export const PLAYER = (() => {
  const { title, tag, radio, link } = chip('profile');
  return { title, tag, line: radio, href: link } as const;
})();

/** Career order, the order the player meets them: from the back of the grid to the front. */
export const CAREER: readonly IChapter[] = [...CHAPTERS].reverse();
