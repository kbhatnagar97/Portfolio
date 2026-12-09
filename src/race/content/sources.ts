// chip-sources.json maps a chip id to { content file, from the repo root: [field paths such as "education[1].grade"] }; a path to a list or an object covers every text and number under it.
// Number provenance (gdd 9.2): every number a chip shows must be held by those fields. Node safe, so a script can run it.
import chipSources from '../../../scripts/race/chip-sources.json';
import about from '../../content/about.json';
import achievements from '../../content/achievements.json';
import automations from '../../content/automations.json';
import buskers from '../../content/cases/buskers.json';
import drawingTransmittal from '../../content/cases/drawing-transmittal.json';
import flippTripp from '../../content/cases/flipp-tripp.json';
import postAura from '../../content/cases/post-aura.json';
import therapyPractice from '../../content/cases/therapy-practice.json';
import professional from '../../content/professional.json';
import profile from '../../content/profile.json';
import projects from '../../content/projects.json';
import chips from './chips.json';

type TChip = (typeof chips)[number];
type TFields = Readonly<Record<string, readonly string[]>>;

interface INumber {
  readonly value: number;
  readonly written: string;
}

interface ISource {
  readonly numbers: ReadonlySet<number>;
  /** The files and fields read, for the messages. */
  readonly where: string;
  readonly problems: readonly string[];
}

interface IDerived {
  /** The words of the radio line that state the number. */
  readonly phrase: RegExp;
  readonly value: number;
  readonly from: string;
}

const SOURCES: Readonly<Partial<Record<string, TFields>>> = chipSources;

// static imports keyed by the path chip-sources.json uses, so the check runs in Node and in a bundle alike
const FILES: Readonly<Record<string, unknown>> = {
  'src/content/about.json': about,
  'src/content/achievements.json': achievements,
  'src/content/automations.json': automations,
  'src/content/cases/buskers.json': buskers,
  'src/content/cases/drawing-transmittal.json': drawingTransmittal,
  'src/content/cases/flipp-tripp.json': flippTripp,
  'src/content/cases/post-aura.json': postAura,
  'src/content/cases/therapy-practice.json': therapyPractice,
  'src/content/professional.json': professional,
  'src/content/profile.json': profile,
  'src/content/projects.json': projects,
};

// the campus roles line names this many roles and counts the rest
const NAMED_CAMPUS_ROLES = 3;
const DERIVED: Readonly<Partial<Record<string, IDerived>>> = {
  'campus-roles': {
    phrase: /\b\w+ more\b/,
    value: profile.leadership.length - NAMED_CAMPUS_ROLES,
    from: `leadership.length − ${NAMED_CAMPUS_ROLES} in src/content/profile.json`,
  },
};

const CHIP_TEXTS = ['title', 'tag', 'radio'] as const;
const NUMBER_WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
const DIGITS = /\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?/g;
// "three.js" is a name, not a count, so a word inside a dotted name is left out
const WORDS = new RegExp(`(?<![\\w.])(?:${NUMBER_WORDS.join('|')})(?!\\w|\\.\\w)`, 'gi');

/** Every number in a text: digits in any format ("1,000", "5+", "40%", "$12", "3D") and counts written as words. */
export const numbersIn = (text: string): INumber[] => [
  ...(text.match(DIGITS) ?? []).map((written) => ({ written, value: Number(written.replaceAll(',', '')) })),
  ...(text.match(WORDS) ?? []).map((written) => ({ written, value: NUMBER_WORDS.indexOf(written.toLowerCase()) })),
];

const fieldAt = (root: unknown, path: string): unknown =>
  (path.match(/[^.[\]]+/g) ?? []).reduce<unknown>(
    (value, key) => (typeof value === 'object' && value !== null && Object.hasOwn(value, key) ? (value as Readonly<Record<string, unknown>>)[key] : undefined),
    root,
  );

const leaves = (value: unknown): (string | number)[] => {
  if (typeof value === 'string' || typeof value === 'number') return [value];
  if (typeof value === 'object' && value !== null) return Object.values(value).flatMap(leaves);
  return [];
};

const readSource = (id: string, fields: TFields): ISource => {
  const problems: string[] = [];
  const held = Object.entries(fields).flatMap(([file, paths]) => {
    if (!Object.hasOwn(FILES, file)) {
      problems.push(`chip-sources.json lists the file "${file}" for the chip "${id}", but sources.ts imports no such content file`);
      return [];
    }
    return paths.flatMap((path) => {
      const value = fieldAt(FILES[file], path);
      if (value === undefined) problems.push(`chip-sources.json lists the field "${path}" of ${file} for the chip "${id}", but that field does not exist`);
      return leaves(value);
    });
  });
  const numbers = held.flatMap((leaf) => (typeof leaf === 'number' ? [leaf] : numbersIn(leaf).map(({ value }) => value)));
  const where = Object.entries(fields)
    .map(([file, paths]) => `${file} (${paths.join(', ')})`)
    .join(' and ');
  return { numbers: new Set(numbers), where, problems };
};

/** The derived number is checked against its rule alone, so the rest of the line is checked without it. */
const derivedMessages = (chip: TChip, rule: IDerived): string[] => {
  const stated = rule.phrase.exec(chip.radio)?.[0] ?? '';
  const [count, ...others] = numbersIn(stated);
  if (count?.value === rule.value && !others.length) return [];
  return [`chip "${chip.id}": the radio line must count ${rule.value} (${rule.from}), but it says "${stated || 'no count'}"`];
};

const chipMessages = (chip: TChip): string[] => {
  const fields = SOURCES[chip.id];
  if (!fields) return [`chip "${chip.id}" is missing from scripts/race/chip-sources.json`];
  const source = readSource(chip.id, fields);
  const rule = DERIVED[chip.id];
  const unsourced = CHIP_TEXTS.flatMap((name) => {
    const text = rule && name === 'radio' ? chip[name].replace(rule.phrase, '') : chip[name];
    return numbersIn(text)
      .filter(({ value }) => !source.numbers.has(value))
      .map(({ written }) => `chip "${chip.id}": the number "${written}" in its ${name} is not in ${source.where}`);
  });
  return [...source.problems, ...unsourced, ...(rule ? derivedMessages(chip, rule) : [])];
};

/** One message per number a chip shows that its listed sources do not hold, and per broken entry in chip-sources.json. */
export const checkSources = (): string[] => {
  const unknown = Object.keys(SOURCES)
    .filter((id) => !chips.some((chip) => chip.id === id))
    .map((id) => `scripts/race/chip-sources.json names "${id}", which is not a chip in chips.json`);
  return [...chips.flatMap(chipMessages), ...unknown];
};
