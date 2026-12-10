// The one place the games learn a brand: its name, file, colours and where it is painted. Code asks by id or by usage,
// never by file name, so the owner can swap any mark for his own by replacing its file (README.md).
import { BRANDS, type IBrandRow, type TBrandKind, type TBrandUsage } from './registry';

export type { TBrandKind, TBrandUsage };
export type TBrandId = (typeof BRANDS)[number]['id'];

export interface IBrand extends IBrandRow {
  readonly id: TBrandId;
  readonly url: string; // where the page loads the file
}

const DIR = '/race/brands/';
const BY_ID = new Map<string, IBrand>(BRANDS.map((row) => [row.id, { ...row, url: DIR + row.file }]));
const ALL_RIVALS: TBrandUsage = 'rival:all';

export const brand = (id: TBrandId): IBrand => {
  const found = BY_ID.get(id);
  if (!found) throw new Error(`no brand ${id}`);
  return found;
};

/** Every mark painted at one place, in registry order; a rival code also gets the marks every rival carries. */
export const brandsFor = (usage: TBrandUsage): IBrand[] => {
  const rival = usage.startsWith('rival:');
  return [...BY_ID.values()].filter((b) => b.usedOn.includes(usage) || (rival && b.usedOn.includes(ALL_RIVALS)));
};
