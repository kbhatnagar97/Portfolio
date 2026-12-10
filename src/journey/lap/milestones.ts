// What the lap shows off, in order: one card per achievement, each shown once the car passes its point. The career's
// roles and dates live in the stints podium and on the About page, so the lap never tells them again. Titles and
// dates come from the content files; the one line on each card is written here, 12 words at most.
import credentials from '../../content/credentials.json';
import { AUTOMATIONS, PROJECTS } from '../../site/data';

export type TCardVisual =
  | { readonly kind: 'grid' }
  | { readonly kind: 'shots'; readonly images: readonly { readonly src: string; readonly alt: string }[] }
  | { readonly kind: 'flow' }
  | { readonly kind: 'certs'; readonly images: readonly { readonly src: string; readonly alt: string }[] };

export interface IMilestone {
  readonly id: string;
  /** Progress along the lap where the card comes in. */
  readonly at: number;
  readonly title: string;
  readonly date: string;
  readonly line: string;
  readonly link?: { readonly href: string; readonly label: string };
  readonly visual: TCardVisual;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const monthOf = (yyyyMm: string) => `${MONTHS[Number(yyyyMm.slice(5, 7)) - 1]} ${yyyyMm.slice(0, 4)}`;

const architect = credentials.filter((c) => c.id.startsWith('cca-'));
const shipped = PROJECTS.filter((p) => p.live && p.poster && !p.poster.startsWith('/case-studies/'));
const years = shipped.map((p) => Number(p.year));

export const MILESTONES: readonly IMilestone[] = [
  { id: 'library', at: 0.08, title: 'Component library', date: '2022 to 2026', line: 'Cut dev time 40%, then architected a microfrontend POC.', visual: { kind: 'grid' } },
  {
    id: 'products',
    at: 0.3,
    title: 'Side products, shipped',
    date: `${Math.min(...years)} to ${Math.max(...years)}`,
    line: 'Designed, built and run by me, live on the web.',
    link: { href: '#work', label: 'See the work' },
    visual: { kind: 'shots', images: shipped.slice(0, 5).map((p) => ({ src: p.poster ?? '', alt: p.name })) },
  },
  {
    id: 'automations',
    at: 0.52,
    title: 'Automations on duty',
    date: '2026',
    line: `${AUTOMATIONS.length} flows run on their own. Nothing posts without my approval.`,
    link: { href: '/automations/', label: 'Watch them run' },
    visual: { kind: 'flow' },
  },
  {
    id: 'architect',
    at: 0.74,
    title: 'Claude Certified Architect',
    date: monthOf(architect[architect.length - 1]?.date ?? '2026-10'),
    line: 'Foundations scored 928, Professional 983, eight days apart.',
    link: { href: '/about/#credentials', label: 'Credentials' },
    visual: { kind: 'certs', images: architect.map((c) => ({ src: c.thumb, alt: c.title })) },
  },
];

/** How many milestones the car has passed at progress p. */
export const passedAt = (p: number) => {
  let n = 0;
  while (n < MILESTONES.length && MILESTONES[n].at <= p) n++;
  return n;
};
