// The content rules for every word the games show, run by vite.race.config.ts in buildStart: any message fails the
// build. Node safe: JSON and render.ts only.
import blocklist from '../../../scripts/seo/race-blocklist.json';
import { FAN_MADE } from '../venues/info';
import copy from './copy.json';
import page from './page.json';
import { renderFooter, renderIntro, renderTemplates } from './render';

const DASHES = /[–—]|\s-\s/;
const EMOJI = /\p{Extended_Pictographic}/u;
const BANNED = [...blocklist.caseSensitive.map((pattern) => new RegExp(pattern)), ...blocklist.caseInsensitive.map((pattern) => new RegExp(pattern, 'i'))];
// the HUD is glanced at mid race: its labels stay a few words, a notice one short sentence
const WORD_LIMITS: readonly (readonly [where: string, strings: unknown, words: number])[] = [
  ['copy.json hud', copy.hud, 4],
  ['copy.json finish', copy.finish, 3],
  ['copy.json notice', copy.notice, 14],
  ['page.json notices', page.notices, 16],
  ['page.json touch', page.touch, 14],
];

const words = (text: string) => text.split(/\s+/).filter(Boolean).length;

/** Every string inside a JSON value. */
const strings = (value: unknown): string[] =>
  typeof value === 'string'
    ? [value]
    : Array.isArray(value)
      ? value.flatMap(strings)
      : typeof value === 'object' && value
        ? Object.values(value).flatMap(strings)
        : [];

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
  for (const pattern of BANNED) if (pattern.test(text)) problems.push(`${where}: the banned word ${pattern} in "${text}"`);
  return problems;
};

const copyProblems = () => [
  ...strings(copy).flatMap((text) => textProblems('copy.json', text)),
  ...strings(page).flatMap((text) => textProblems('page.json', text)),
  ...WORD_LIMITS.flatMap(([where, value, limit]) =>
    strings(value)
      .filter((text) => words(text) > limit)
      .map((text) => `${where}: "${text}" has ${words(text)} words, more than ${limit}`),
  ),
];

const renderProblems = () => {
  try {
    const parts = { intro: renderIntro(), footer: renderFooter(), templates: renderTemplates() };
    const problems = Object.entries(parts).flatMap(([name, html]) => textProblems(`render ${name}`, visibleText(html)));
    if (!visibleText(parts.footer).includes(FAN_MADE)) problems.push('render footer: the fan made line is missing');
    return problems;
  } catch (error) {
    return [`render: ${error instanceof Error ? error.message : String(error)}`];
  }
};

/** Every rule; empty when all hold. */
export const checkContent = (): string[] => [...copyProblems(), ...renderProblems()];
