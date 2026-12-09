// The content rules of gdd v3 section 0, run by the Vite config in buildStart: any message fails the build. Node safe:
// JSON, the chapters and render.ts only.
import blocklist from '../../../scripts/seo/race-blocklist.json';
import buskers from '../../content/cases/buskers.json';
import drawingTransmittal from '../../content/cases/drawing-transmittal.json';
import flippTripp from '../../content/cases/flipp-tripp.json';
import postAura from '../../content/cases/post-aura.json';
import therapyPractice from '../../content/cases/therapy-practice.json';
import projects from '../../content/projects.json';
import type { IChapter } from '../contracts';
import chips from './chips.json';
import copy from './copy.json';
import { renderDebrief, renderDossier, renderFooter, renderIntro, renderTemplates } from './render';
import { CHAPTERS, PLAYER, RIVALS } from './rivals';
import { checkSources, numbersIn } from './sources';

const RIVAL_COUNT = 11;
const ITEMS = { min: 1, max: 12 };
const SHORT_CHARS = 14;
const LINE_WORDS = 18;
// one line on the HUD: the message slot, the hint, a next goal, the start card's controls
const LIMITS: readonly (readonly [path: string, words: number])[] = [
  ['intro.title', 6],
  ['intro.lede', 24],
  ['start.desktop', 14],
  ['start.touch', 14],
  ['game.overtake', 4],
  ['game.lead', 4],
  ['game.retake', 4],
  ['game.lost', 4],
  ['game.duelLost', 4],
  ['game.duelWon', 4],
  ['game.contact', 4],
  ['game.spin', 4],
  ['game.wall', 4],
  ['game.purple', 4],
  ['game.boost', 4],
  ['game.overtakeReady', 4],
  ['game.tow', 4],
  ['game.perfectLaunch', 4],
  ['game.hintDesktop', 10],
  ['game.hintTouch', 10],
  ['game.hintKeys', 10],
  ['game.goals.pass', 10],
  ['game.goals.win', 10],
];
const DASHES = /[–—]|\s-\s/;
const EMOJI = /\p{Extended_Pictographic}/u;
const BANNED = [
  ...blocklist.caseSensitive.map((pattern) => new RegExp(pattern)),
  ...blocklist.caseInsensitive.map((pattern) => new RegExp(pattern, 'i')),
];
// ids the site build writes on these pages (vite.config.ts and src/site/sections); a link to another id lands at the top
const ANCHORS: Readonly<Record<string, readonly string[]>> = {
  '/': ['top', 'work', 'journey', 'skills', 'process', 'case-studies', 'automations', 'contact'],
  '/about/': ['profile', 'builds', 'how', 'skills', 'experience', 'education', 'leadership', 'awards', 'before-software'],
};

// the same rule as slugOf in site/data.ts, which Node cannot import
const slugOf = (name: string) =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

const PAGES: ReadonlySet<string> = new Set([
  '/',
  '/about/',
  '/privacy/',
  '/case-studies/',
  ...projects.map((project) => `/projects/${slugOf(project.name)}/`),
  ...[buskers, drawingTransmittal, flippTripp, postAura, therapyPractice].filter((study) => !study.draft).map((study) => `/case-studies/${study.slug}/`),
]);

const words = (text: string) => text.split(/\s+/).filter((word) => word && word !== '·').length;

/** Every string inside a JSON value. */
const strings = (value: unknown): string[] =>
  typeof value === 'string'
    ? [value]
    : Array.isArray(value)
      ? value.flatMap(strings)
      : typeof value === 'object' && value
        ? Object.values(value).flatMap(strings)
        : [];

const at = (root: unknown, path: string): unknown =>
  path.split('.').reduce<unknown>((value, key) => (typeof value === 'object' && value !== null ? (value as Record<string, unknown>)[key] : undefined), root);

const visibleText = (html: string) =>
  html
    .replace(/<template[^>]*>|<\/template>/g, ' ')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"');

const textProblems = (where: string, text: string) => {
  const problems: string[] = [];
  if (DASHES.test(text)) problems.push(`${where}: a dash used as punctuation in "${text}"`);
  if (EMOJI.test(text)) problems.push(`${where}: an emoji in "${text}"`);
  for (const pattern of BANNED) if (pattern.test(text)) problems.push(`${where}: the banned name ${pattern} in "${text}"`);
  for (const match of text.matchAll(/hashed\s*-?\s*in(?:\s+by\s+deloitte)?/gi))
    if (match[0] !== 'HashedIn by Deloitte') problems.push(`${where}: "${match[0]}" must read "HashedIn by Deloitte"`);
  for (const match of text.matchAll(/new\s+delhi/gi)) if (match[0] !== 'New Delhi') problems.push(`${where}: "${match[0]}" must read "New Delhi"`);
  return problems;
};

const hrefProblem = (where: string, href: string): string | null => {
  if (!href.startsWith('/') || href.startsWith('//')) return `${where}: "${href}" is not a site path`;
  const [path, hash] = href.split('#');
  if (!PAGES.has(path)) return `${where}: "${href}" leads to no page the site builds`;
  const ids = ANCHORS[path];
  if (hash !== undefined && ids && !ids.includes(hash)) return `${where}: "${href}" names an id that ${path} does not have`;
  return null;
};

/** A chapter's own numbers must be in its chips, or be a count of its items or of one of their tags. */
const numberProblems = (chapter: IChapter) => {
  const held = new Set<number>([chapter.items.length]);
  const tags = new Map<string, number>();
  for (const { title, tag, line } of chapter.items) {
    for (const { value } of numbersIn(`${title} ${tag} ${line}`)) held.add(value);
    tags.set(tag, (tags.get(tag) ?? 0) + 1);
  }
  for (const count of tags.values()) held.add(count);
  return numbersIn(`${chapter.title} ${chapter.years} ${chapter.line}`)
    .filter(({ value }) => !held.has(value))
    .map(({ written }) => `chapter ${chapter.id}: the number "${written}" is in none of its chips`);
};

const chapterProblems = () => {
  const problems: string[] = [];
  if (RIVALS.length !== RIVAL_COUNT) problems.push(`rivals: ${RIVALS.length}, expected ${RIVAL_COUNT}`);
  if (new Set(RIVALS.map((rival) => rival.number)).size !== RIVALS.length) problems.push('rivals: two cars share a number');
  if (new Set(RIVALS.map((rival) => rival.code)).size !== RIVALS.length) problems.push('rivals: two cars share a code');
  for (const rival of RIVALS) if (!/^[A-Z]{3}$/.test(rival.code)) problems.push(`rivals: the code "${rival.code}" is not three capital letters`);
  if (new Set(CHAPTERS.map((chapter) => chapter.anchor)).size !== CHAPTERS.length) problems.push('chapters: two share an anchor');
  const placed = new Map<string, string>();
  for (const chapter of CHAPTERS) {
    const where = `chapter ${chapter.id}`;
    if (chapter.items.length < ITEMS.min || chapter.items.length > ITEMS.max)
      problems.push(`${where}: ${chapter.items.length} items, expected ${ITEMS.min} to ${ITEMS.max}`);
    if (chapter.short.length > SHORT_CHARS) problems.push(`${where}: the short name "${chapter.short}" is over ${SHORT_CHARS} characters`);
    if (words(chapter.line) > LINE_WORDS) problems.push(`${where}: the line has ${words(chapter.line)} words, more than ${LINE_WORDS}`);
    for (const text of [chapter.title, chapter.short, chapter.years, chapter.line]) problems.push(...textProblems(where, text));
    problems.push(...numberProblems(chapter));
    for (const item of chapter.items) {
      const owner = placed.get(item.id);
      if (owner) problems.push(`chip ${item.id}: in both ${owner} and ${chapter.id}`);
      placed.set(item.id, chapter.id);
      if (words(item.line) > LINE_WORDS) problems.push(`chip ${item.id}: the line has ${words(item.line)} words, more than ${LINE_WORDS}`);
      const bad = hrefProblem(`chip ${item.id}`, item.href);
      if (bad) problems.push(bad);
    }
  }
  for (const chip of chips) if (chip.id !== 'profile' && !placed.has(chip.id)) problems.push(`chip ${chip.id}: in no chapter`);
  const bad = hrefProblem('the profile', PLAYER.href);
  if (bad) problems.push(bad);
  return problems;
};

const copyProblems = () => [
  ...strings(copy).flatMap((text) => textProblems('copy.json', text)),
  ...strings(chips).flatMap((text) => textProblems('chips.json', text)),
  ...LIMITS.flatMap(([path, limit]) => {
    const text = at(copy, path);
    if (typeof text !== 'string') return [`copy.json: no string at ${path}`];
    return words(text) > limit ? [`copy.json ${path}: ${words(text)} words, more than ${limit}`] : [];
  }),
];

const renderProblems = () => {
  try {
    const pages = { intro: renderIntro(), debrief: renderDebrief(), dossier: renderDossier(), footer: renderFooter(), templates: renderTemplates() };
    return Object.entries(pages).flatMap(([name, html]) => textProblems(`render ${name}`, visibleText(html)));
  } catch (error) {
    return [`render: ${error instanceof Error ? error.message : String(error)}`];
  }
};

/** Every rule; empty when all hold. */
export const checkContent = (): string[] => [...chapterProblems(), ...copyProblems(), ...checkSources(), ...renderProblems()];
