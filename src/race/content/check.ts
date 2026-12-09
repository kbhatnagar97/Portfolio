// The content checks of gdd 9.2, run by the Vite config in buildStart: any message fails the build. Spacing is measured
// on the real simulation, never on a model. Node safe: JSON, the DOM free track and sim modules, and render.ts.
import type { IChip, ITrack } from '../contracts';
import blocklist from '../../../scripts/seo/race-blocklist.json';
import { ASSIST_FACTORS } from '../sim/driver';
import { driveLap } from '../sim/lap';
import { createLine, type ILine } from '../sim/line';
import { createTrack } from '../track';
import boards from './boards.json';
import chipsJson from './chips.json';
import copy from './copy.json';
import { renderDossier, renderFooter, renderIntro, renderTemplates } from './render';
import { checkSources } from './sources';
import trails from './trails.json';

const chips = chipsJson as readonly IChip[];
const COUNTS = { chips: 50, gold: 10, line: 36, slalom: 8, fork: 6, trails: 4, tools: 8 } as const;
const CRUISE_GAP_S = 1.2;
const SLALOM_GAP_S = 0.95;
const GOLD_MARGIN_S = 1;
const PRO_PACE = 1.03; // the quickest a visitor is likely to drive (gdd 9.2)
const RADIO_WORDS = 18;
const GOLD_WORDS = 12;
const DASHES = /[–—]|\s-\s/;
const EMOJI = /\p{Extended_Pictographic}/u;
const BANNED = [
  ...blocklist.caseSensitive.map((pattern) => new RegExp(pattern)),
  ...blocklist.caseInsensitive.map((pattern) => new RegExp(pattern, 'i')),
];

const words = (text: string) => text.split(/\s+/).filter(Boolean).length;

/** gdd 9.5: how long a gold chip's radio card stays up. */
export const cardSeconds = (radio: string) => Math.min(5, Math.max(3, words(radio) / 3 + 1));

/** Every string inside a JSON value. */
const strings = (value: unknown): string[] =>
  typeof value === 'string' ? [value] : Array.isArray(value) ? value.flatMap(strings) : typeof value === 'object' && value ? Object.values(value).flatMap(strings) : [];

const visibleText = (html: string) => html.replace(/<[^>]*>/g, ' ').replace(/&amp;/g, '&');

const textProblems = (where: string, text: string) => {
  const problems: string[] = [];
  if (DASHES.test(text)) problems.push(`${where}: a dash or a hyphen used as a separator in "${text}"`);
  if (EMOJI.test(text)) problems.push(`${where}: an emoji in "${text}"`);
  for (const pattern of BANNED) if (pattern.test(text)) problems.push(`${where}: the banned name ${pattern} in "${text}"`);
  for (const match of text.matchAll(/hashed\s*-?\s*in(?:\s+by\s+deloitte)?/gi))
    if (match[0] !== 'HashedIn by Deloitte') problems.push(`${where}: "${match[0]}" must read "HashedIn by Deloitte"`);
  for (const match of text.matchAll(/new\s+delhi/gi)) if (match[0] !== 'New Delhi') problems.push(`${where}: "${match[0]}" must read "New Delhi"`);
  return problems;
};

const atTime = (atMetre: Float64Array | Float32Array, s: number) => {
  const i = Math.min(atMetre.length - 2, Math.floor(s));
  return atMetre[i] + (atMetre[i + 1] - atMetre[i]) * (s - i);
};

/** gdd 9.2 spacing on the real simulation: report lines for ?tune, and the rules that fail. */
export const spacingReport = (track: ITrack, line: ILine) => {
  const cruise = driveLap(track, line, ASSIST_FACTORS.cruise?.[1] ?? 1, 1).atMetre;
  const pro = driveLap(track, line, PRO_PACE, 1).atMetre;
  const rows: string[] = [];
  const problems: string[] = [];
  // a fork pair is one stop: both chips share an s
  const stops = chips.filter((chip, i) => chip.fork === null || chips.findIndex((other) => other.fork === chip.fork) === i);
  let closest = Infinity;
  for (let k = 1; k < stops.length; k++) {
    // two tunnel chips in a row follow the slalom rule below (gdd 25, item 1)
    if (stops[k].placement === 'slalom' && stops[k - 1].placement === 'slalom') continue;
    const gap = atTime(cruise, stops[k].s) - atTime(cruise, stops[k - 1].s);
    closest = Math.min(closest, gap);
    if (gap < CRUISE_GAP_S) problems.push(`${stops[k - 1].id} to ${stops[k].id}: ${gap.toFixed(2)} s at Cruise Push pace, under ${CRUISE_GAP_S} s`);
  }
  rows.push(`closest chips at Cruise Push pace: ${closest.toFixed(2)} s (at least ${CRUISE_GAP_S})`);
  const slalom = chips.filter((chip) => chip.placement === 'slalom');
  let slalomClosest = Infinity;
  for (let k = 1; k < slalom.length; k++) {
    const gap = atTime(pro, slalom[k].s) - atTime(pro, slalom[k - 1].s);
    slalomClosest = Math.min(slalomClosest, gap);
    if (gap < SLALOM_GAP_S) problems.push(`${slalom[k - 1].id} to ${slalom[k].id}: ${gap.toFixed(2)} s at Pro pace, under ${SLALOM_GAP_S} s`);
  }
  rows.push(`closest slalom chips at Pro pace: ${slalomClosest.toFixed(2)} s (at least ${SLALOM_GAP_S})`);
  const golds = chips.filter((chip) => chip.gold);
  let goldSlack = Infinity;
  for (let k = 1; k < golds.length; k++) {
    const gap = atTime(pro, golds[k].s) - atTime(pro, golds[k - 1].s);
    const needed = cardSeconds(golds[k - 1].radio) + GOLD_MARGIN_S;
    goldSlack = Math.min(goldSlack, gap - needed);
    if (gap < needed) problems.push(`${golds[k - 1].id} to ${golds[k].id}: ${gap.toFixed(2)} s at Pro pace, under its card time plus 1 s (${needed.toFixed(2)} s)`);
  }
  rows.push(`gold chips at Pro pace: the tightest pair has ${goldSlack.toFixed(2)} s to spare after card time plus 1 s`);
  return { rows, problems };
};

const countProblems = () => {
  const problems: string[] = [];
  const count = (test: (chip: IChip) => boolean) => chips.filter(test).length;
  const expect = (what: string, got: number, want: number) => got !== want && problems.push(`${what}: ${got}, expected ${want}`);
  expect('chips', chips.length, COUNTS.chips);
  expect('unique chip ids', new Set(chips.map((chip) => chip.id)).size, COUNTS.chips);
  expect('gold chips', count((chip) => chip.gold), COUNTS.gold);
  expect('line chips', count((chip) => chip.placement === 'line'), COUNTS.line);
  expect('slalom chips', count((chip) => chip.placement === 'slalom'), COUNTS.slalom);
  expect('fork chips', count((chip) => chip.placement === 'fork'), COUNTS.fork);
  const forks = new Map<string, number>();
  for (const chip of chips) if (chip.fork) forks.set(chip.fork, (forks.get(chip.fork) ?? 0) + 1);
  for (const [fork, n] of forks) expect(`chips in fork ${fork}`, n, 2);
  expect('fork pairs', forks.size, COUNTS.fork / 2);
  expect('trails', trails.length, COUNTS.trails);
  return problems;
};

const placementProblems = (track: ITrack) => {
  const problems: string[] = [];
  for (const chip of chips) {
    const sector = track.sectors[chip.sector];
    if (chip.s < sector.from || chip.s >= sector.to) problems.push(`${chip.id}: s ${chip.s} lies outside ${sector.name} (${sector.from} to ${sector.to})`);
    if (chip.gold && chip.placement !== 'line') problems.push(`${chip.id}: a gold chip must sit on the line`);
    const limit = chip.gold ? GOLD_WORDS : RADIO_WORDS;
    if (words(chip.radio) > limit) problems.push(`${chip.id}: the radio line has ${words(chip.radio)} words, more than ${limit}`);
  }
  for (const trail of trails) {
    const end = chips.find((chip) => chip.id === trail.endsAt);
    if (!end || end.kind !== 'skill') problems.push(`trail ${trail.id}: ends at ${trail.endsAt}, which is not a skill chip`);
    if (trail.tools.length !== COUNTS.tools) problems.push(`trail ${trail.id}: ${trail.tools.length} tools, expected ${COUNTS.tools}`);
  }
  for (const board of boards) {
    if (board.lines.length !== 2) problems.push(`board ${board.id}: ${board.lines.length} lines, expected 2`);
    if (board.fork && !chips.some((chip) => chip.fork === board.fork)) problems.push(`board ${board.id}: no fork named ${board.fork}`);
  }
  return problems;
};

const renderProblems = () => {
  const problems: string[] = [];
  try {
    const dossier = renderDossier();
    const rows = [...dossier.matchAll(/data-chip="([^"]+)"/g)].map((match) => match[1]);
    if (rows.length !== chips.length || new Set(rows).size !== chips.length) problems.push(`dossier: ${rows.length} chip rows, expected one per chip (${chips.length})`);
    const pages = { intro: renderIntro(), dossier, footer: renderFooter(), templates: renderTemplates() };
    for (const [name, html] of Object.entries(pages)) problems.push(...textProblems(`render ${name}`, visibleText(html)));
  } catch (error) {
    problems.push(`render: ${error instanceof Error ? error.message : String(error)}`);
  }
  return problems;
};

/** Every rule of gdd 9.2; empty when all hold. */
export const checkContent = (): string[] => {
  const track = createTrack();
  const line = createLine(track);
  const content = { chips: chipsJson, trails, boards, copy };
  return [
    ...countProblems(),
    ...placementProblems(track),
    ...Object.entries(content).flatMap(([file, value]) => strings(value).flatMap((text) => textProblems(`${file}.json`, text))),
    ...spacingReport(track, line).problems,
    ...checkSources(),
    ...renderProblems(),
  ];
};
