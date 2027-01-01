import { caseLlms, caseLlmsFull, caseSitemapUrls } from '../cases/build/seo';
import { SELECTED } from '../cases/build/select';
import { JOURNEY_PAGE } from '../journey/meta';
import { RACE_DESCRIPTION, RACE_IMAGE, RACE_NAME, RACE_PATH } from '../race/meta';
import { MONACO_PAGE } from '../race/venues/monaco/meta';
import { ABOUT, abs, esc, HOME, ld, PERSON_ID, PORTRAIT, SITE, WEBSITE_ID } from './core';
import {
  A,
  AUTOMATIONS,
  BUILDS,
  CREDENTIALS,
  EARLY,
  educationLine,
  isAutomation,
  LIVE,
  monthLabel,
  monthOf,
  P,
  pagePath,
  personNode,
  POSTS,
  PROJECTS,
  ROLES,
  TYPE_LABEL,
  type IProjectSeo,
  type TAutomation,
  type TCredential,
} from './facts';
import { PRIVACY_URL } from './privacy';
import { QUOTE, quoteLlms } from './quote';

// Build time only: the home's JSON-LD, the sitemap and the two llms files, all composed from src/content.

const AUTOMATIONS_URL = `${SITE}/automations/`;
const CV_URL = `${SITE}/kshitij-bhatnagar-cv.pdf`;
export const homeJsonLd = (today: string) =>
  ld({
    '@context': 'https://schema.org',
    '@graph': [
      personNode(),
      {
        '@type': 'WebSite',
        '@id': WEBSITE_ID,
        name: P.name,
        alternateName: ['Kshitij', 'kshitijbhatnagar.com'],
        url: HOME,
        publisher: { '@id': PERSON_ID },
        inLanguage: 'en',
      },
      {
        '@type': 'WebPage',
        '@id': `${SITE}/#home`,
        url: HOME,
        name: A.title,
        description: A.metaDescription,
        inLanguage: 'en',
        about: { '@id': PERSON_ID },
        isPartOf: { '@id': WEBSITE_ID },
        primaryImageOfPage: { '@id': `${SITE}/#portrait` },
        dateModified: today,
      },
      {
        '@type': 'ItemList',
        '@id': `${SITE}/#projects`,
        name: `Projects by ${P.name}`,
        url: HOME,
        numberOfItems: PROJECTS.length,
        itemListElement: PROJECTS.map((p, i) => ({ '@type': 'ListItem', position: i + 1, name: p.name, url: SITE + pagePath(p) })),
      },
    ],
  });

export const sitemap = (today: string) => {
  const entry = (loc: string, image?: { src: string; title: string }) =>
    `  <url>\n    <loc>${esc(loc)}</loc>\n    <lastmod>${today}</lastmod>\n${
      image
        ? `    <image:image>\n      <image:loc>${esc(image.src)}</image:loc>\n      <image:title>${esc(image.title)}</image:title>\n    </image:image>\n`
        : ''
    }  </url>`;
  const me = { src: PORTRAIT, title: P.name };
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">',
    entry(HOME, me),
    entry(ABOUT, me),
    entry(AUTOMATIONS_URL),
    entry(SITE + QUOTE.path),
    entry(SITE + JOURNEY_PAGE.path),
    entry(SITE + RACE_PATH, { src: abs(RACE_IMAGE), title: RACE_NAME }),
    entry(SITE + MONACO_PAGE.path, { src: abs(MONACO_PAGE.image), title: MONACO_PAGE.name }),
    entry(PRIVACY_URL),
    ...PROJECTS.map((p) => entry(SITE + pagePath(p), p.poster ? { src: abs(p.poster), title: p.name } : undefined)),
    ...caseSitemapUrls(SELECTED).map((u) => entry(u.loc, u.image)),
    '</urlset>',
    '',
  ].join('\n');
};

// #region llms.txt and llms-full.txt
const projectLine = (p: IProjectSeo) =>
  `- [${p.name}](${SITE}${pagePath(p)}): ${p.tagline}. ${p.live ? 'Live' : p.status}, ${p.year}.${p.url ? ` Link: ${abs(p.url)}` : ''}${p.repo ? ` Source: ${p.repo}` : ''}`;

const projectFull = (p: IProjectSeo) =>
  [
    `### ${p.name}`,
    '',
    `${p.tagline}. ${p.live ? 'Live' : p.status}, ${p.year}, ${p.category}. Page: ${SITE}${pagePath(p)}${p.url ? `. Link: ${abs(p.url)}` : ''}`,
    '',
    p.summary,
    '',
    `The spark: ${p.spark}`,
    '',
    `What was built: ${p.build}`,
    '',
    'Architecture:',
    ...p.architecture.map((x) => `- ${x}`),
    '',
    'Highlights:',
    ...p.highlights.map((x) => `- ${x}`),
    '',
    `Built with: ${p.stack.join(', ')}.`,
    '',
  ].join('\n');

const automationLine = (a: TAutomation) => {
  const g = a.glance;
  return `- [${a.name}](${AUTOMATIONS_URL}#${a.id}): ${g.line}. Trigger: ${g.trigger}. Steps: ${g.steps.join(', ')}. Output: ${g.output}. Runs on: ${g.runsOn}. Saves: ${g.saves}.${'note' in a && a.note ? ` ${a.note}` : ''}`;
};

const credentialLine = (c: TCredential) =>
  `- ${c.title}, ${c.issuer}, ${monthLabel(monthOf(c.date))}. ${c.line}${c.verify ? ` Verify: ${c.verify}` : ''}`;

export const llms = (full: boolean, today: string) => {
  const out = [
    `# ${P.name}`,
    '',
    `> ${A.identity}`,
    '',
    `Last updated: ${today}`,
    '',
    `Also known as: ${A.alternateName.join(', ')}. Headline: ${A.headline}. Website: ${HOME}. About page: ${ABOUT}.`,
    '',
    '## About',
    '',
    A.identity,
    '',
    A.byline,
    '',
    `Current role: ${P.role} at ${P.company}. Location: ${P.location}.`,
    '',
    '## Career',
    '',
    A.experienceLead,
    '',
    ...ROLES.map((r) => `- ${r.POSITION} (${r.DURATION}), ${TYPE_LABEL(r.TYPE)}: ${r.ACHIEVEMENTS.join('; ')}.`),
    ...EARLY.map((e) => `- ${e.ROLE}, ${e.COMPANY} (${e.DURATION}): ${e.FOCUS}.`),
    '',
    '## Education',
    '',
    ...P.education.map((e) => `- ${educationLine(e)}.`),
    '',
    '## Skills',
    '',
    ...P.skills.map((s) => `- ${s.title}: ${s.tools.join(', ')}. Proof: ${s.proof.join('; ')}.`),
    '',
    '## How Kshitij works',
    '',
    A.howWork,
    '',
    A.howQuote,
    '',
    A.howProcess,
    '',
    `## What Kshitij builds (${PROJECTS.length} projects, ${LIVE.length} live)`,
    '',
    "Taglines and project write ups are quoted in Kshitij's own words.",
    '',
    '### Live products',
    '',
    ...LIVE.map(projectLine),
    '',
    '### In progress and private builds',
    '',
    ...BUILDS.map(projectLine),
    '',
    '## Automations',
    '',
    `Every automation as a flow, on one page: ${AUTOMATIONS_URL}`,
    '',
    ...AUTOMATIONS.map(automationLine),
    '',
    ...caseLlms(SELECTED),
    ...quoteLlms(full),
    '## Certificates and awards',
    '',
    ...CREDENTIALS.map(credentialLine),
    '',
    '## Latest LinkedIn posts',
    '',
    ...POSTS.map((x) => `- ${monthLabel(monthOf(x.date))}: ${x.title}. "${x.hook}"`),
    '',
    '## The race and its games',
    '',
    `- [${JOURNEY_PAGE.name}](${SITE}${JOURNEY_PAGE.path}): ${JOURNEY_PAGE.description}`,
    `- [${RACE_NAME}](${SITE}${RACE_PATH}): ${RACE_DESCRIPTION}`,
    `- [${MONACO_PAGE.name}](${SITE}${MONACO_PAGE.path}): ${MONACO_PAGE.description}`,
    '',
    '## Profiles and contact',
    '',
    `- [Website](${HOME})`,
    `- [About](${ABOUT})`,
    `- [Automations](${AUTOMATIONS_URL})`,
    `- [${QUOTE.name}](${SITE}${QUOTE.path})`,
    `- [Resume, one page PDF](${CV_URL})`,
    ...P.links.map((l) => `- [${l.label}](${l.href})`),
    `- Email: ${P.email}`,
    `- [Portrait](${PORTRAIT})`,
    '',
  ];
  if (!full) return [...out, '## Optional', '', `- [Full profile with every project write up](${SITE}/llms-full.txt)`, ''].join('\n');
  const written = [...LIVE, ...BUILDS, ...PROJECTS.filter((p) => isAutomation(p.id))];
  return [
    ...out,
    '## Leadership at university',
    '',
    ...P.leadership.map((x) => `- ${x}`),
    '',
    '## Before software',
    '',
    ...P.collegeProjects.map((c) => `- ${c.title} (${c.year}): ${c.body} Built with ${c.tech}.`),
    '',
    '## Project write ups',
    '',
    ...written.map(projectFull),
    ...caseLlmsFull(SELECTED),
  ].join('\n');
};
// #endregion
