import { reportButton } from '../../home/lib/report.js';
import profileJson from '../content/profile.json';
import { analyticsHead, esc, ld, SITE } from './core';
import { SITE_NAV, type ISiteLink } from './nav';

// Build time only: the shell every static page shares (head, header, main, footer), used by vite.config.ts and the case pages.

const P = profileJson;

// shared by the reading pages' stylesheet and the playground, so the rail and its canvas switch at the same width
export const MQ = '(min-width: 1024px) and (min-height: 700px)';
export const REL_ME = P.links.map((l) => `<link rel="me" href="${esc(l.href)}" />`).join('\n    ');
// the pages whose first screen sets the big italic name preload its 16 KB face, so it never swaps in late
export const DISPLAY_FONT = '<link rel="preload" href="/fonts/saira-black-italic-caps.woff2" as="font" type="font/woff2" crossorigin />';

export interface IPage {
  path: string;
  title: string;
  description: string;
  ogType: 'profile' | 'website' | 'article';
  image: string;
  imageAlt: string;
  jsonld: object;
  body: string;
  // the page's compiled stylesheets, inlined so no page waits on a stylesheet request
  css: string;
  // the content date the footer shows
  today: string;
  // extra tags after the JSON-LD: stylesheets, preloads, the module script
  head?: string;
  // the lines before </body>; an empty tail adds none
  tail: string;
  // the main element's class, 'layout' by default
  main?: string;
}

// what every page takes from the build rather than from its own content
export type TPageShell = Pick<IPage, 'css' | 'today'>;

// a page inside a section marks the section link "true": "page" would claim the link opens this very page
const current = (path: string, l: ISiteLink) =>
  path === l.href ? ' aria-current="page"' : l.section?.some((s) => path.startsWith(s)) ? ' aria-current="true"' : '';

// the race journey's header (src/journey/sections/Nav.tsx) in static markup: the KB badge, the name, the site's links, and on a
// phone one row with a menu button whose sheet opens without any script
export const siteHeader = (path: string) => {
  const links = SITE_NAV.map((l) => `<a href="${l.href}"${current(path, l)}>${esc(l.label)}</a>`).join('');
  return `<header class="top">
      <div class="top__in">
        <a class="brand" href="/"><span class="brand__logo" aria-hidden="true">KB</span><span class="brand__name">${esc(P.name)}</span></a>
        <nav class="top__links" aria-label="Site">${links}</nav>
        <details class="top__menu">
          <summary><span class="sr-only">Menu</span><span aria-hidden="true"></span><span aria-hidden="true"></span></summary>
          <nav class="top__sheet" aria-label="Site menu">${links}<a class="top__mail" href="mailto:${esc(P.email)}">${esc(P.email)}</a>${reportButton('top__report')}</nav>
        </details>
      </div>
    </header>`;
};

// every page ends in this block; the header's Contact link lands on it
export const siteFooter = (today: string) => `<footer class="foot" id="contact">
      <div class="foot__in">
        <p class="eyebrow">Contact</p>
        <a class="foot__mail" href="mailto:${esc(P.email)}">${esc(P.email)}</a>
        <ul class="links" aria-label="${esc(P.name)} online">${P.links.map((l) => `<li><a class="pill pill--out" href="${esc(l.href)}" rel="me noopener" data-contact="${esc(l.label.toLowerCase())}"><span>${esc(l.label)}</span></a></li>`).join('')}</ul>
        ${reportButton('pill foot__report')}
        <p class="updated">${esc(P.name)}, ${esc(P.location)}. Updated ${today}. <a href="/privacy/">Privacy</a></p>
      </div>
    </footer>`;

export const page = (o: IPage) => `<!DOCTYPE html>
<html lang="en">
  <head>
    <script>document.documentElement.classList.add('js')</script>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />${analyticsHead()}
    <title>${esc(o.title)}</title>
    <meta name="description" content="${esc(o.description)}" />
    <link rel="canonical" href="${SITE}${o.path}" />
    <meta name="author" content="${esc(P.name)}" />
    <meta name="robots" content="index, follow, max-image-preview:large, max-snippet:-1" />
    <meta name="theme-color" content="#070a14" />
    <link rel="icon" type="image/png" sizes="32x32" href="/icon-32.png" />
    <link rel="icon" href="/favicon.ico" sizes="any" />
    <link rel="apple-touch-icon" href="/apple-touch-icon.png" />
    <link rel="manifest" href="/site.webmanifest" />
    ${REL_ME}
    <link rel="alternate" type="text/plain" title="Profile of Kshitij Bhatnagar for AI assistants" href="/llms.txt" />
    <link rel="preconnect" href="https://fonts.googleapis.com" />
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
    <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Geist:wght@300..700&family=Geist+Mono:wght@400;500&family=Instrument+Serif:ital@0;1&display=swap" />
    <meta property="og:type" content="${o.ogType}" />
    <meta property="og:site_name" content="${esc(P.name)}" />
    <meta property="og:url" content="${SITE}${o.path}" />
    <meta property="og:title" content="${esc(o.title)}" />
    <meta property="og:description" content="${esc(o.description)}" />
    <meta property="og:image" content="${esc(o.image)}" />
    <meta property="og:image:alt" content="${esc(o.imageAlt)}" />
    <meta property="og:locale" content="en_IN" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${esc(o.title)}" />
    <meta name="twitter:description" content="${esc(o.description)}" />
    <meta name="twitter:image" content="${esc(o.image)}" />
    <meta name="twitter:image:alt" content="${esc(o.imageAlt)}" />
    <style>${o.css}</style>
    ${ld(o.jsonld)}${o.head ? `\n    ${o.head}` : ''}
  </head>
  <body>
    ${siteHeader(o.path)}
    <main class="${o.main ?? 'layout'}">
${o.body}
    </main>
    ${siteFooter(o.today)}${o.tail ? `\n${o.tail}` : ''}
  </body>
</html>
`;

// the last crumb is the page itself, so it takes no link
export const crumbs = (trail: [label: string, href?: string][]) =>
  `<ol class="crumbs">${trail.map(([label, href]) => (href ? `<li><a href="${esc(href)}">${esc(label)}</a></li>` : `<li aria-current="page">${esc(label)}</li>`)).join('')}</ol>`;
