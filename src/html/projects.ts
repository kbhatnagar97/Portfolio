import type { TPlayData, TTile, TTone } from '../play/types';
import { LISTED } from '../cases/build/select';
import { abs, esc, HOME, OG, OG_ALT, PERSON_ID, personRef, SITE, WEBSITE_ID } from './core';
import { P, pagePath, PROJECTS, slugOf, TYPE_LABEL, type IProjectSeo } from './facts';
import { crumbs, MQ, page, type TPageShell } from './shell';

// Build time only: /projects/<slug>/, one reading page per project, with the playground canvas acting out its stack.

// #region Playground: its data block and module script
const playTail = (src: string, data: TPlayData) => `    <script type="application/json" id="play-data">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>
    <script type="module" src="/${src}"></script>`;

const tile = (t: string, tone: TTone, extra: Partial<TTile> = {}): TTile => ({ t, k: 'chip', tone, ...extra });

const projectPlay = (p: IProjectSeo): TPlayData => {
  const tiles = [tile(p.name, 'gold', { serif: true }), tile(TYPE_LABEL(p.category), 'muted'), ...p.stack.map((t) => tile(t, 'text', { dot: p.accent }))];
  return { v: 1, mq: MQ, sets: { stack: { caption: p.name, tiles, band: tiles, bot: true } } };
};
// #endregion

// #region Parts
const rail = (items: [id: string, label: string, n: string][]) => `<aside class="rail">
<div class="rail__in">
<nav class="toc" aria-label="On this page"><ol>
${items.map(([id, label, n]) => `<li><a href="#${id}"><span class="toc__n" aria-hidden="true">${n}</span>${esc(label)}</a></li>`).join('\n')}
</ol></nav>
<div class="play" data-play aria-hidden="true"></div>
</div>
</aside>`;

const sec = (id: string, n: string, title: string, inner: string, set?: string) => `<section id="${id}" class="sec"${set ? ` data-play-set="${set}"` : ''}>
<span class="num" aria-hidden="true">${n}</span>
<h2>${esc(title)}</h2>
${inner}
</section>`;

const band = (set: string) => `<div class="play-band" data-play-band="${set}" aria-hidden="true"></div>`;

const chips = (xs: string[], label: string, tone: string) =>
  `<ul class="chips" aria-label="${esc(label)}" style="--tone:${esc(tone)}">${xs.map((t) => `<li data-play-tile="${esc(t)}">${esc(t)}</li>`).join('')}</ul>`;

const STATUS_CLASS: Record<string, string> = { 'In progress': 'progress', 'Open source': 'open' };
const statusChip = (p: IProjectSeo) =>
  `<span class="status status--${p.live ? 'live' : (STATUS_CLASS[p.status] ?? 'private')}">${esc(p.live ? 'Live' : p.status)}</span>`;

const outLink = (u: string, cls: string, label: string) =>
  `<a class="${cls}" href="${esc(u)}"${u.startsWith('/') ? '' : ' rel="noopener"'}><span>${esc(label)}</span></a>`;

// whole sentences when they fit, else a word boundary cut, so no description falls back to a thin tagline
export const snippet = (p: IProjectSeo, n = 160) => {
  if (p.description) return p.description;
  const sentences = p.summary.trim().split(/(?<=[.!?])\s+/);
  let out = '';
  for (const s of sentences) {
    const next = out ? `${out} ${s}` : s;
    if (next.length > n) break;
    out = next;
  }
  if (out) return out;
  if (!sentences[0]) return `${p.tagline}. Built by ${P.name}.`;
  const cut = sentences[0].slice(0, n - 5);
  return `${cut.slice(0, cut.lastIndexOf(' ')).replace(/[\s,;:.!?]+$/, '')}.`;
};
// #endregion

export const projectPage = (p: IProjectSeo, i: number, shell: TPageShell, playSrc: string) => {
  const path = pagePath(p);
  const url = SITE + path;
  const prev = PROJECTS[(i - 1 + PROJECTS.length) % PROJECTS.length];
  const next = PROJECTS[(i + 1) % PROJECTS.length];
  const full = `${p.name} by ${P.name} | ${p.tagline}`;
  const title = full.length <= 65 ? full : `${p.name} by ${P.name}`;
  const image = p.poster ? abs(p.poster) : OG;
  const [spark, ...sparkRest] = p.spark.trim().split(/(?<=[.!?])\s+/);
  // a project with a case study points readers to it; the story link below stays the interactive modal
  const study = LISTED.find((c) => c.project === p.id);
  const body = `<section id="overview" class="opener" data-play-set="stack">
${crumbs([[P.name, '/'], ['Projects', '/#work'], [p.name]])}
<div class="statusrow">${statusChip(p)}<span>${esc(p.year)}</span><span>${esc(TYPE_LABEL(p.category))}</span></div>
<h1 class="title">${esc(p.name)}</h1>
<p class="deck">${esc(p.tagline)}</p>
${p.poster ? `<img class="poster" src="${esc(p.poster)}" alt="${esc(`${p.name} by ${P.name}`)}" width="1280" height="800" loading="eager" fetchpriority="high" decoding="async" />\n` : ''}${band('stack')}
<p class="lede">${esc(p.summary)}</p>
<div class="cta">
${p.url ? outLink(p.url, `pill pill--solid${p.url.startsWith('/') ? '' : ' pill--out'}`, `Visit ${p.name}`) : ''}
${p.repo ? outLink(p.repo, 'pill pill--out', 'Source on GitHub') : ''}
${p.writeup ? outLink(p.writeup, 'pill pill--out', 'How it works') : ''}
${study ? `<a class="pill" href="/case-studies/${study.slug}/" data-track="${study.slug}" data-track-type="case_study">Read the case study</a>\n` : ''}<a class="pill" href="/classic/?project=${slugOf(p.name)}">Open the interactive story</a>
</div>
</section>
${rail([
  ['overview', 'Overview', '00'],
  ['spark', 'The spark', '01'],
  ['built', 'What was built', '02'],
  ['architecture', 'Architecture', '03'],
  ['highlights', 'Highlights', '04'],
  ['stack', 'Built with', '05'],
])}
${sec('spark', '01', 'The spark', `<p class="pull">${esc(spark)}</p>${sparkRest.length ? `\n<p>${esc(sparkRest.join(' '))}</p>` : ''}`)}
${sec('built', '02', 'What was built', `<p>${esc(p.build)}</p>`)}
${sec('architecture', '03', 'Architecture', `<ol class="steps">\n${p.architecture.map((x) => `<li>${esc(x)}</li>`).join('\n')}\n</ol>`)}
${sec('highlights', '04', 'Highlights', `<ul class="marks">\n${p.highlights.map((x) => `<li>${esc(x)}</li>`).join('\n')}\n</ul>`)}
${sec('stack', '05', 'Built with', chips(p.stack, `${p.name} stack`, p.accent), 'stack')}
<nav class="pager" aria-label="More projects">
<a href="${pagePath(prev)}" rel="prev"><small>Previous</small><strong>${esc(prev.name)}</strong></a>
<a href="${pagePath(next)}" rel="next"><small>Next</small><strong>${esc(next.name)}</strong></a>
</nav>`;

  return page({
    path,
    title,
    description: snippet(p),
    ogType: 'article',
    image,
    imageAlt: p.poster ? `${p.name} by ${P.name}` : OG_ALT,
    body,
    ...shell,
    tail: playTail(playSrc, projectPlay(p)),
    jsonld: {
      '@context': 'https://schema.org',
      '@graph': [
        {
          '@type': 'CreativeWork',
          '@id': `${url}#work`,
          name: p.name,
          headline: p.tagline,
          description: p.summary,
          url: p.url ? abs(p.url) : url,
          image,
          dateCreated: p.year,
          keywords: p.stack.join(', '),
          creator: { '@id': PERSON_ID },
          author: { '@id': PERSON_ID },
        },
        {
          '@type': 'WebPage',
          '@id': url,
          url,
          name: title,
          description: snippet(p),
          inLanguage: 'en',
          dateModified: shell.today,
          mainEntity: { '@id': `${url}#work` },
          about: { '@id': PERSON_ID },
          isPartOf: { '@id': WEBSITE_ID },
          breadcrumb: { '@id': `${url}#breadcrumb` },
        },
        {
          '@type': 'BreadcrumbList',
          '@id': `${url}#breadcrumb`,
          itemListElement: [
            { '@type': 'ListItem', position: 1, name: P.name, item: HOME },
            { '@type': 'ListItem', position: 2, name: 'Projects', item: `${HOME}#work` },
            { '@type': 'ListItem', position: 3, name: p.name, item: url },
          ],
        },
        personRef(),
      ],
    },
  });
};
