import { analyticsHead, esc, OG_ALT } from './core';
import { A, BUILDS, educationLine, EARLY, isAutomation, LIVE, P, pagePath, PROJECTS, ROLES, TYPE_LABEL, type IProjectSeo } from './facts';
import { homeJsonLd } from './seo';
import { REL_ME } from './shell';

// Build time only: what the home says before its flight starts. Its words live in the 3D scene, so without this a search
// engine, a reader without JavaScript and a slow phone would all meet an empty page. The flight removes it when it starts.

const link = (href: string, label: string) => `<a href="${esc(href)}">${esc(label)}</a>`;
const list = (items: string[]) => `<ul>${items.map((x) => `<li>${x}</li>`).join('')}</ul>`;
const project = (p: IProjectSeo) => `${link(pagePath(p), p.name)}: ${esc(p.tagline)}.`;

const reading = () => {
  const automations = PROJECTS.filter((p) => isAutomation(p.id));
  return [
    `<h1>${esc(P.name)}</h1>`,
    `<p>${esc(P.role)}, ${esc(P.company)}. ${esc(P.location)}.</p>`,
    `<p>${esc(P.intro)}</p>`,
    `<nav aria-label="Pages">${list([
      link('/about/', 'About'),
      link('/case-studies/', 'Case studies'),
      link('/automations/', 'Automations'),
      link('/quote/', 'Website prices and quote'),
      link('/race/', 'Race through my career'),
      link('/kshitij-bhatnagar-cv.pdf', 'CV'),
      link('/privacy/', 'Privacy'),
    ])}</nav>`,
    `<h2>${PROJECTS.length} built, ${LIVE.length} live</h2>`,
    list(LIVE.map(project)),
    '<h2>In progress and private builds</h2>',
    list(BUILDS.map(project)),
    '<h2>Automations</h2>',
    list(automations.map(project)),
    '<h2>What I do</h2>',
    ...P.skills.map((s) => `<h3>${esc(s.title)}</h3><p>${esc(s.body)}</p>`),
    '<h2>Career</h2>',
    list([
      ...ROLES.map((r) => `${esc(r.POSITION)}, ${esc(r.DURATION)}, ${esc(TYPE_LABEL(r.TYPE))}. ${r.ACHIEVEMENTS.map(esc).join('. ')}.`),
      ...EARLY.map((e) => `${esc(e.ROLE)}, ${esc(e.COMPANY)}, ${esc(e.DURATION)}. ${esc(e.FOCUS)}.`),
      ...P.education.map((e) => `${esc(educationLine(e))}.`),
    ]),
    '<h2>Contact</h2>',
    list([link(`mailto:${P.email}`, P.email), ...P.links.map((l) => link(l.href, l.label))]),
  ].join('\n');
};

const READING = '<!--reading-->';

/** The home's index.html with its head filled and its words in place. */
export const homePage = (html: string, today: string) => {
  if (!html.includes(READING)) throw new Error('home: the place for the words is missing from index.html');
  return html
    .replaceAll('{{TITLE}}', esc(A.title))
    .replaceAll('{{DESCRIPTION}}', esc(A.metaDescription))
    .replaceAll('{{OG_TITLE}}', esc(A.ogTitle))
    .replaceAll('{{IMAGE_ALT}}', esc(OG_ALT))
    .replaceAll('{{PROJECT_COUNT}}', String(PROJECTS.length))
    .replaceAll('{{LIVE_COUNT}}', String(LIVE.length))
    .replace('<!--analytics-->', analyticsHead())
    .replace('<!--rel-me-->', REL_ME)
    .replace('<!--jsonld-->', () => homeJsonLd(today))
    .replace(READING, reading);
};
