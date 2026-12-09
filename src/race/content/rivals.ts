// The 11 rivals of the race, one chapter of Kshitij's career each (gdd v3 section 3). Items come word for word from
// chips.json; titles, years and lines restate only what those chips say.
import type { IChapter, IChapterItem, IRivalInfo } from '../contracts';
import chips from './chips.json';

type TChip = (typeof chips)[number];

interface IChapterRow {
  readonly id: string;
  readonly number: number;
  readonly short: string;
  readonly title: string;
  readonly years: string;
  readonly line: string;
  readonly chips: readonly string[];
  readonly livery: IRivalInfo['livery'];
}

const INK = 0x15121d;
const WHITE = 0xffffff;

// By rival index, pole first; no scheme copies a real team's colours (gdd v3 section 3).
const ROWS: readonly IChapterRow[] = [
  {
    id: 'engineer-2',
    number: 22,
    short: 'Engineer II',
    title: 'Software Engineer II',
    years: '2022 to now',
    line: 'Leads enterprise React work, mentors 5+ juniors, and directs AI coding agents.',
    chips: ['role-se2', 'skill-interfaces', 'how-i-work'],
    livery: { base: 0xf1efe8, accent: 0x5c2079, text: INK },
  },
  {
    id: 'case-studies',
    number: 26,
    short: 'Case studies',
    title: 'Case studies',
    years: 'Live and pre launch',
    line: 'Sites and tools for a dance school, a psychologist, a studio and a startup.',
    chips: ['case-drawing-ledger', 'case-post-aura', 'case-flipp-tripp', 'case-buskers', 'case-therapy-practice', 'skill-shipping'],
    livery: { base: 0x6fdb63, accent: 0x2c2378, text: INK },
  },
  {
    id: 'automations',
    number: 24,
    short: 'Automations',
    title: 'Automations',
    years: 'Every minute to daily',
    line: 'Five automations that draft posts, watch career pages, label email, flag chats and paper trade.',
    chips: ['auto-linkedin-newsroom', 'auto-first-to-apply', 'auto-inbox-triage', 'auto-claude-watchdog', 'auto-trading-lab'],
    livery: { base: 0x4fe3d8, accent: 0x5c2079, text: INK },
  },
  {
    id: 'ai-tools',
    number: 11,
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
    livery: { base: 0xbba8ff, accent: INK, text: INK },
  },
  {
    id: 'products',
    number: 9,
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
    livery: { base: 0xc2ef3c, accent: 0x2c2378, text: INK },
  },
  {
    id: 'recognition',
    number: 7,
    short: 'Recognition',
    title: 'Awards and certificates',
    years: 'Honors and certifications',
    line: 'Four Spot Awards, an Excellence Award, service honors, and certificates in Six Sigma and deep learning.',
    chips: ['award-spot', 'award-excellence', 'award-service', 'award-loyalty', 'cert-six-sigma', 'cert-neural-networks'],
    livery: { base: 0xc3cad3, accent: 0x6a3cf5, text: INK },
  },
  {
    id: 'engineer-1',
    number: 21,
    short: 'Engineer I',
    title: 'Software Engineer I',
    years: '2020 to 2022',
    line: 'Multi factor authentication with OKTA, secure PDF export and DraftJS editors.',
    chips: ['role-se1'],
    livery: { base: 0xd77bff, accent: INK, text: INK },
  },
  {
    id: 'intern',
    number: 20,
    short: 'Intern',
    title: 'Intern, HashedIn by Deloitte',
    years: 'Feb 2020 to Oct 2020',
    line: 'An intern moving from HTML and CSS to ReactJS.',
    chips: ['role-intern'],
    livery: { base: 0x7df2c5, accent: 0x5c2079, text: INK },
  },
  {
    id: 'first-roles',
    number: 18,
    short: 'First roles',
    title: 'First roles',
    years: '2018 to 2019',
    line: 'Summer internships on power plant efficiency and on 5G wireless research.',
    chips: ['early-gov-india', 'early-ericsson'],
    livery: { base: 0xe5cf9c, accent: 0x7b2141, text: INK },
  },
  {
    id: 'university',
    number: 16,
    short: 'University',
    title: 'VIT University',
    years: '2016 to 2020',
    line: 'B.Tech in Electronics and Communication with a Minor in Computer Science, CGPA 8.8.',
    chips: ['edu-vit', 'before-software', 'campus-roles'],
    livery: { base: 0x6a3cf5, accent: 0x7df2c5, text: WHITE },
  },
  {
    id: 'school',
    number: 2,
    short: 'School',
    title: 'The Shri Ram School',
    years: '2002 to 2016',
    line: 'Where it started: Higher Secondary in Science.',
    chips: ['edu-shri-ram'],
    livery: { base: 0xffe25a, accent: 0x2f5dff, text: INK },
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

export const RIVALS: readonly IRivalInfo[] = ROWS.map(({ number, livery }, index) => ({ index, number, chapter: CHAPTERS[index], livery }));

/** The player's own car carries the profile chip. */
export const PLAYER = (() => {
  const { title, tag, radio, link } = chip('profile');
  return { title, tag, line: radio, href: link } as const;
})();

/** Career order, the order the player meets them: from the back of the grid to the front. */
export const CAREER: readonly IChapter[] = [...CHAPTERS].reverse();
