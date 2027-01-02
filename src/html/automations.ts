import moreJson from '../content/automations-more.json';
import { esc, HOME, OG, OG_ALT, PERSON_ID, personRef, SITE, WEBSITE_ID } from './core';
import { AUTOMATIONS, NUMBER_WORDS, P, pagePath, projectOf, SITE_CREATED, slugOf, type TAutomation } from './facts';
import { DISPLAY_FONT, page, type TPageShell } from './shell';

// Build time only: /automations/, every automation as a flow card: one chain of plain word nodes from what starts it to
// what it hands back, then where it runs and what it saves. The full board with every branch lives in the interactive
// lab on the home, so each card links there to run it.

/** An automation listed by name only, from automations-more.json. */
interface IAutomationLine {
  name: string;
  does: string;
  cadence: string;
  status?: string;
  project?: string;
}

const PATH = '/automations/';
const PAGE_URL = SITE + PATH;
const TITLE = `Automations | ${P.name}`;
const DESCRIPTION =
  'Five live automations Kshitij Bhatnagar built: a LinkedIn newsroom, a job watcher, inbox triage, a Claude watchdog and a paper money trading lab.';
const MORE = moreJson as IAutomationLine[];

// a flow without a status is live
type TRunning = { cadence: string; status?: string };
const statusOf = (a: TRunning) => `${a.status ?? 'Live'} · ${a.cadence}`;
const isLive = (a: TRunning) => (a.status ?? 'Live') === 'Live';
// the lab opens over the classic home; /classic/?lab=<id> is its address
const labHref = (a: TAutomation) => `/classic/?lab=${a.id}`;

// what starts it, its steps and what it hands back, as one chain of five to seven nodes
const graph = (a: TAutomation) => {
  const g = a.glance;
  const node = (kind: string, label: string, kicker = '') =>
    `<li class="graph__n graph__n--${kind}">${kicker ? `<span class="graph__k">${kicker}</span>` : ''}${esc(label)}</li>`;
  return `<ol class="graph" aria-label="${esc(`${a.name}, step by step`)}">${[node('start', g.trigger, 'When'), ...g.steps.map((x) => node('step', x)), node('end', g.output, 'Result')].join('')}</ol>`;
};

const card = (a: TAutomation, i: number) => {
  const g = a.glance;
  const project = projectOf(a.id);
  const note = 'note' in a ? a.note : undefined;
  const writeup = 'writeup' in a ? a.writeup : undefined;
  return `<article class="flow" id="${a.id}" style="--accent:${esc(a.accent)}">
<header class="flow__head">
<span class="flow__n" aria-hidden="true">${String(i + 1).padStart(2, '0')}</span>
<div class="flow__title"><h2>${esc(a.name)}</h2><p>${esc(g.line)}</p></div>
<span class="flow__live${isLive(a) ? '' : ' flow__live--soon'}">${esc(statusOf(a))}</span>
</header>
${graph(a)}
<footer class="flow__foot">
<dl class="flow__tags"><div><dt>Runs on</dt><dd>${esc(g.runsOn)}</dd></div><div><dt>Saves</dt><dd>${esc(g.saves)}</dd></div></dl>
${note ? `<p class="flow__note">${esc(note)}</p>\n` : ''}<p class="flow__acts"><a class="btn btn--red" href="${labHref(a)}" data-track="${a.id}" data-track-type="automation">Run it in the lab</a>${project ? `<a class="btn" href="${pagePath(project)}">Project page</a>` : ''}${writeup ? `<a class="btn btn--out" href="${esc(writeup)}" rel="noopener">How it works</a>` : ''}</p>
</footer>
</article>`;
};

const moreList = () =>
  MORE.length
    ? `<section class="au-more" aria-labelledby="au-more">
<h2 id="au-more" class="au-sub">More automations</h2>
<ul>${MORE.map((m) => {
        const project = m.project ? projectOf(m.project) : undefined;
        const name = project ? `<a href="${pagePath(project)}">${esc(m.name)}</a>` : esc(m.name);
        return `<li id="${slugOf(m.name)}"><strong>${name}</strong><span>${esc(m.does)}</span><span class="au-more__c">${esc(statusOf(m))}</span></li>`;
      }).join('')}</ul>
</section>`
    : '';

const hero = () => {
  const live = AUTOMATIONS.filter(isLive).length;
  return `<section class="au-hero">
<h1 class="display au-hero__title">Automations</h1>
<p class="au-hero__line">${NUMBER_WORDS[live] ?? live} live flows, from every minute to once a day. Each one stops for my tap where it counts.</p>
<p class="au-hero__lab">Pick a flow, press run, knock a step offline and watch it recover.</p>
<nav class="au-index" aria-label="The automations"><ol>${AUTOMATIONS.map((a) => `<li><a href="#${a.id}" style="--accent:${esc(a.accent)}"><span>${esc(a.name)}</span><small>${esc(a.cadence)}</small></a></li>`).join('')}</ol></nav>
</section>`;
};

export const automationsPage = (shell: TPageShell) =>
  page({
    path: PATH,
    title: TITLE,
    description: DESCRIPTION,
    ogType: 'website',
    image: OG,
    imageAlt: OG_ALT,
    main: 'pg automations',
    head: DISPLAY_FONT,
    body: [hero(), ...AUTOMATIONS.map(card), moreList()].filter(Boolean).join('\n'),
    ...shell,
    tail: '',
    jsonld: {
      '@context': 'https://schema.org',
      '@graph': [
        {
          '@type': 'CollectionPage',
          '@id': PAGE_URL,
          url: PAGE_URL,
          name: TITLE,
          description: DESCRIPTION,
          inLanguage: 'en',
          dateCreated: SITE_CREATED,
          dateModified: shell.today,
          about: { '@id': PERSON_ID },
          isPartOf: { '@id': WEBSITE_ID },
          breadcrumb: { '@id': `${PAGE_URL}#breadcrumb` },
          mainEntity: {
            '@type': 'ItemList',
            numberOfItems: AUTOMATIONS.length + MORE.length,
            itemListElement: [...AUTOMATIONS.map((a) => ({ name: a.name, description: a.glance.line, id: a.id })), ...MORE.map((m) => ({ name: m.name, description: m.does, id: slugOf(m.name) }))].map(
              (x, i) => ({
                '@type': 'ListItem',
                position: i + 1,
                item: { '@type': 'CreativeWork', name: x.name, description: x.description, url: `${PAGE_URL}#${x.id}`, creator: { '@id': PERSON_ID } },
              }),
            ),
          },
        },
        {
          '@type': 'BreadcrumbList',
          '@id': `${PAGE_URL}#breadcrumb`,
          itemListElement: [
            { '@type': 'ListItem', position: 1, name: P.name, item: HOME },
            { '@type': 'ListItem', position: 2, name: 'Automations', item: PAGE_URL },
          ],
        },
        personRef(),
      ],
    },
  });
