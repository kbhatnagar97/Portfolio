import profileJson from '../../content/profile.json';
import { esc, OG, OG_ALT } from '../../html/core';
import { crumbs, page, type TPageShell } from '../../html/shell';
import { headTags } from './assets';
import { HERO_END, offer, pager, sources, withChips } from './parts';
import { caseJsonLd, caseTitle, overviewJsonLd, posterUrl } from './seo';
import type { ICase, IEntryAssets, IOverview } from './types';

// Build time only. Wraps a template's story in the site shell: the first screen, then the rest of the story and its
// sources folded under one disclosure, then the offer and the pager.

const P = profileJson;

export const casePage = (c: ICase, story: string, assets: IEntryAssets, shell: TPageShell, cases: ICase[]) => {
  const [glance, full = ''] = story.split(HERO_END);
  return page({
    path: `/case-studies/${c.slug}/`,
    title: caseTitle(c),
    description: c.description,
    ogType: 'article',
    image: posterUrl(c),
    imageAlt: c.poster.alt || `${c.title} by ${P.name}`,
    jsonld: caseJsonLd(c, shell.today),
    head: headTags(assets),
    main: `case case--${c.slug}`,
    body: `${crumbs([[P.name, '/'], ['Case studies', '/case-studies/'], [c.title]])}
<article class="case__story" style="--accent:${esc(c.accent)}">
${withChips(c, glance)}
<details class="case-full" id="full">
<summary class="case-full__open"><span>Read the full write up</span></summary>
<div class="case-full__body">
${withChips(c, full)}
${sources(c)}
</div>
</details>
${withChips(c, offer(c))}
</article>
${pager(c, cases)}`,
    ...shell,
    tail: '',
  });
};

export const overviewPage = (o: IOverview, body: string, assets: IEntryAssets, shell: TPageShell, cases: ICase[]) =>
  page({
    path: '/case-studies/',
    title: o.seoTitle,
    description: o.description,
    ogType: 'website',
    image: OG,
    imageAlt: OG_ALT,
    jsonld: overviewJsonLd(o, cases, shell.today),
    head: headTags(assets),
    main: 'case overview',
    body: `${crumbs([[P.name, '/'], ['Case studies']])}
${body}`,
    ...shell,
    tail: '',
  });
