// Build time only: fills each race page's head placeholders (title, description, share image, analytics, JSON-LD).
import type { Plugin } from 'vite';
import { abs, analyticsHead, esc, HOME, ld, PERSON_ID, personRef, SITE, WEBSITE_ID } from '../../html/core';
import { pageAt, type IPageHead } from './pages';

const raceJsonLd = ({ path, name, title, description, image }: IPageHead) => {
  const page = `${SITE}${path}#page`;
  const breadcrumb = `${SITE}${path}#breadcrumb`;
  return ld({
    '@context': 'https://schema.org',
    '@graph': [
      personRef(),
      {
        '@type': 'WebPage',
        '@id': page,
        url: SITE + path,
        name: title,
        description,
        inLanguage: 'en',
        about: { '@id': PERSON_ID },
        isPartOf: { '@id': WEBSITE_ID },
        primaryImageOfPage: { '@type': 'ImageObject', url: abs(image), width: 1200, height: 630 },
        breadcrumb: { '@id': breadcrumb },
      },
      {
        '@type': 'BreadcrumbList',
        '@id': breadcrumb,
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Kshitij Bhatnagar', item: HOME },
          { '@type': 'ListItem', position: 2, name, item: SITE + path },
        ],
      },
    ],
  });
};

export const raceHead = (): Plugin => ({
  name: 'race-head',
  transformIndexHtml: {
    order: 'pre',
    handler: (html, { filename }) => {
      const { head } = pageAt(filename);
      return html
        .replaceAll('{{RACE_TITLE}}', esc(head.title))
        .replaceAll('{{RACE_DESCRIPTION}}', esc(head.description))
        .replaceAll('{{RACE_IMAGE}}', esc(abs(head.image)))
        .replaceAll('{{RACE_IMAGE_ALT}}', esc(head.imageAlt))
        .replace('<!--analytics-->', analyticsHead())
        .replace('<!--race-jsonld-->', raceJsonLd(head));
    },
  },
});
