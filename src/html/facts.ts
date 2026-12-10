import aboutJson from '../content/about.json';
import automationsJson from '../content/automations.json';
import credentialsJson from '../content/credentials.json';
import postsJson from '../content/posts.json';
import professionalJson from '../content/professional.json';
import profileJson from '../content/profile.json';
import projectsJson from '../content/projects.json';
import { ABOUT, HOME, PERSON_ID, PORTRAIT, SITE } from './core';

// Build time only: the facts the static pages, the JSON-LD and the llms files compose from src/content, derived once.

export interface IProjectSeo {
  id: string;
  name: string;
  tagline: string;
  summary: string;
  spark: string;
  build: string;
  architecture: string[];
  highlights: string[];
  category: string;
  status: string;
  live: boolean;
  url: string;
  repo: string;
  writeup?: string;
  year: string;
  accent: string;
  stack: string[];
  poster?: string;
  // meta description for projects whose first summary sentence runs past 160 chars
  description?: string;
}

export type TCredential = (typeof credentialsJson)[number];
export type TAutomation = (typeof automationsJson)[number];

export const P = profileJson;
export const A = aboutJson;
export const ROLES = professionalJson.ROLES;
export const EARLY = professionalJson.EARLY_EXPERIENCE;
export const POSTS = postsJson;
export const AUTOMATIONS = automationsJson;
// the first commit; git history is shallow on Vercel, so it cannot be read at build time
export const SITE_CREATED = '2025-08-10';

// #region Projects
export const PROJECTS: IProjectSeo[] = projectsJson;
const AUTO_IDS = new Set(AUTOMATIONS.map((a) => a.id));
export const isAutomation = (id: string) => AUTO_IDS.has(id);
export const LIVE = PROJECTS.filter((p) => p.live);
export const BUILDS = PROJECTS.filter((p) => !p.live && !isAutomation(p.id));
export const projectOf = (id: string) => PROJECTS.find((p) => p.id === id);

export const slugOf = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
export const pagePath = (p: IProjectSeo) => `/projects/${slugOf(p.name)}/`;
export const TYPE_LABEL = (t: string) => t.replace(/ & /g, ' and ');
// #endregion

// #region Words and dates
export const listText = (xs: string[]) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);
export const NUMBER_WORDS = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten'];

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
// "Feb 2022", "February 2024" or "2026-10" as months since January of year 0, so spans subtract
export const monthOf = (s: string) => {
  const iso = /^(\d{4})-(\d{2})/.exec(s);
  if (iso) return Number(iso[1]) * 12 + Number(iso[2]) - 1;
  const named = /^([A-Z][a-z]+) (\d{4})$/.exec(s.trim());
  const m = named ? MONTHS.indexOf(named[1].slice(0, 3)) : -1;
  if (!named || m < 0) throw new Error(`site-pages: "${s}" is not a month and a year`);
  return Number(named[2]) * 12 + m;
};
export const monthLabel = (month: number) => `${MONTHS[month % 12]} ${Math.floor(month / 12)}`;

export const YEARS = (() => {
  const [y, m] = P.careerStart.split('-').map(Number);
  const now = new Date();
  return Math.floor(now.getFullYear() - y + (now.getMonth() + 1 - m) / 12);
})();
// #endregion

// #region Credentials
// newest first, the order every page shows them in; the content file keeps the race's oldest first order
export const CREDENTIALS = [...credentialsJson].sort((a, b) => monthOf(b.date) - monthOf(a.date));
export const CERTIFICATES = CREDENTIALS.filter((c) => c.kind === 'certificate');
export const AWARDS = CREDENTIALS.filter((c) => c.kind === 'award');
// "Spot Award (4 times)": each award title once, newest first
export const awardNames = () => {
  const counts = new Map<string, number>();
  for (const a of AWARDS) counts.set(a.title, (counts.get(a.title) ?? 0) + 1);
  return [...counts].map(([title, n]) => (n > 1 ? `${title} (${n} times)` : title));
};
// #endregion

// #region Person
export const SKILL_TOOLS = [...new Set(P.skills.flatMap((s) => s.tools))];
export const educationLine = (e: (typeof P.education)[number]) =>
  `${e.degree.replace(', ', ' in ')}${'minor' in e && e.minor ? ` with a ${e.minor}` : ''}, ${e.institution}, ${e.duration}${'grade' in e && e.grade ? `, ${e.grade}` : ''}`;

// the full Person node; /about/ and the home carry it, every other page points at its id
export const personNode = () => ({
  '@type': 'Person',
  '@id': PERSON_ID,
  name: P.name,
  givenName: P.name.split(' ')[0],
  familyName: P.name.split(' ').slice(1).join(' '),
  alternateName: A.alternateName,
  url: HOME,
  image: { '@type': 'ImageObject', '@id': `${SITE}/#portrait`, url: PORTRAIT, contentUrl: PORTRAIT, width: 1170, height: 1170, caption: P.name },
  email: `mailto:${P.email}`,
  jobTitle: P.role,
  description: A.identity,
  disambiguatingDescription: A.disambiguatingDescription,
  homeLocation: {
    '@type': 'Place',
    name: `${A.location.city}, ${A.location.country}`,
    address: { '@type': 'PostalAddress', addressLocality: A.location.city, addressCountry: A.location.countryCode },
  },
  nationality: { '@type': 'Country', name: A.location.country },
  hasOccupation: {
    '@type': 'Occupation',
    name: P.role,
    occupationLocation: { '@type': 'City', name: A.location.city, containedInPlace: { '@type': 'Country', name: A.location.country } },
    skills: SKILL_TOOLS.join(', '),
  },
  knowsAbout: [...new Set([...SKILL_TOOLS, ...A.extraKnowsAbout])],
  worksFor: { '@type': 'Organization', name: P.company },
  alumniOf: A.alumniOf.map((s) => ({
    '@type': s.type,
    name: s.name,
    ...('alternateName' in s && { alternateName: s.alternateName }),
    sameAs: s.sameAs,
  })),
  hasCredential: [
    {
      '@type': 'EducationalOccupationalCredential',
      name: `${P.education[0].degree}, ${P.education[0].minor}`,
      credentialCategory: 'degree',
      recognizedBy: { '@type': 'CollegeOrUniversity', name: P.education[0].institution },
    },
    ...CERTIFICATES.map((c) => ({
      '@type': 'EducationalOccupationalCredential',
      name: c.title,
      credentialCategory: 'certificate',
      recognizedBy: { '@type': 'Organization', name: c.issuer },
      dateCreated: c.date,
      ...(c.verify && { url: c.verify }),
    })),
  ],
  award: awardNames(),
  sameAs: P.links.map((l) => l.href),
  mainEntityOfPage: { '@id': `${ABOUT}#profile` },
});
// #endregion
