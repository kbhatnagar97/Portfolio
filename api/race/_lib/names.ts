import { BLOCKED_PARTS, BLOCKED_WORDS } from './blocklist.js';
import { sha256Hex } from './crypto.js';

// ASCII only: lookalike letters from other scripts would slip past the blocklist.
const NAME = /^[A-Za-z0-9 ]{3,20}$/;
const MIN_PART = 3;
const DIGIT_LETTERS: Readonly<Record<string, string>> = { '0': 'o', '3': 'e', '4': 'a', '5': 's', '7': 't', '8': 'b', '9': 'g' };

export const defaultName = (): string => `Driver ${String(crypto.getRandomValues(new Uint32Array(1))[0] % 10_000).padStart(4, '0')}`;

/** The name trimmed with single spaces, or null unless it is 3 to 20 letters, digits and spaces. */
export const cleanName = (raw: unknown): string | null => {
  if (typeof raw !== 'string') return null;
  const name = raw.trim().replace(/\s+/g, ' ');
  return NAME.test(name) ? name : null;
};

const blockHash = async (text: string): Promise<string> => (await sha256Hex(`race-name|${text}`)).slice(0, 16);

/** The ways a lowercase string may spell a word with digits for letters: 'sh1t' reads as 'shit' and 'shlt'. */
const spellings = (text: string): string[] => {
  const letters = text.replace(/[0345789]/g, (digit) => DIGIT_LETTERS[digit] ?? digit);
  return [...new Set([text, letters.replace(/1/g, 'i'), letters.replace(/1/g, 'l')])];
};

const anyBlocked = async (candidates: Iterable<string>, blocked: ReadonlySet<string>): Promise<boolean> =>
  (await Promise.all(Array.from(candidates, blockHash))).some((hash) => blocked.has(hash));

/** True when a word of the name, or any stretch of it without spaces, is on the private blocklist. */
export const isBlocked = async (name: string): Promise<boolean> => {
  const lower = name.toLowerCase();
  const words = lower.split(' ').flatMap(spellings);
  const parts = new Set<string>();
  for (const spelling of spellings(lower.replace(/ /g, '')))
    for (let start = 0; start + MIN_PART <= spelling.length; start++)
      for (let end = start + MIN_PART; end <= spelling.length; end++) parts.add(spelling.slice(start, end));
  return (await anyBlocked(words, BLOCKED_WORDS)) || (await anyBlocked(parts, BLOCKED_PARTS));
};
