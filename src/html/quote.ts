import { reportButton } from '../../home/lib/report.js';
import { SHELVES, STARTS, type IPart, type ISize } from '../../home/shop/catalogue.js';
import { shopHtml } from '../../home/shop/shelves.js';
import { analyticsHead, esc, HOME, ld, OG_ALT, PERSON_ID, personRef, SITE, WEBSITE_ID } from './core';
import { P } from './facts';
import { REL_ME } from './shell';

// Build time only: the quote page at /quote/. Its price list is written into the HTML here, so a search engine and a reader
// without JavaScript see every part and price. In the browser home/shop/shop.js brings the same HTML to life.

export const QUOTE = {
  path: '/quote/',
  name: 'Website prices and quote',
  title: `Website prices and quote | ${P.name}`,
  description: `What a website by ${P.name} costs, part by part, in pounds. Choose a start, add what it should do, see the total, and send the bag as a quote request.`,
};
const URL = SITE + QUOTE.path;
const pounds = (n: number) => `£${n.toLocaleString('en-GB')}`;

// #region JSON-LD
interface IPriced { name: string; line: string; price?: number; monthly?: number }

const offer = ({ name, line, price, monthly }: IPriced) => ({
  '@type': 'Offer',
  name,
  description: line,
  price: price ?? monthly,
  priceCurrency: 'GBP',
  ...(monthly ? { priceSpecification: { '@type': 'UnitPriceSpecification', price: monthly, priceCurrency: 'GBP', unitCode: 'MON' } } : {}),
  itemOffered: { '@type': 'Service', name },
});
const sized = (part: IPart, size: ISize): IPriced => ({ name: `${part.name}: ${size.name}`, line: size.line, price: size.price, monthly: size.monthly });
const offersOf = (part: IPart) => (part.sizes ? part.sizes.map((size) => offer(sized(part, size))) : [offer(part)]);
const catalog = (name: string, offers: object[]) => ({ '@type': 'OfferCatalog', name, itemListElement: offers });

const quoteJsonLd = (today: string) =>
  ld({
    '@context': 'https://schema.org',
    '@graph': [
      personRef(),
      {
        '@type': 'WebPage',
        '@id': `${URL}#page`,
        url: URL,
        name: QUOTE.title,
        description: QUOTE.description,
        inLanguage: 'en',
        isPartOf: { '@id': WEBSITE_ID },
        about: { '@id': `${URL}#service` },
        breadcrumb: { '@id': `${URL}#crumbs` },
        dateModified: today,
      },
      {
        '@type': 'BreadcrumbList',
        '@id': `${URL}#crumbs`,
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: P.name, item: HOME },
          { '@type': 'ListItem', position: 2, name: QUOTE.name, item: URL },
        ],
      },
      {
        '@type': 'Service',
        '@id': `${URL}#service`,
        name: 'Website design and build',
        serviceType: 'Web design and development',
        url: URL,
        provider: { '@id': PERSON_ID },
        hasOfferCatalog: {
          '@type': 'OfferCatalog',
          name: 'Website prices',
          itemListElement: [catalog('Starts', STARTS.map(offer)), ...SHELVES.map((shelf) => catalog(shelf.name, shelf.parts.flatMap(offersOf)))],
        },
      },
    ],
  });
// #endregion

// #region llms.txt
const priceOf = ({ price, monthly }: IPriced) => (monthly ? `${pounds(monthly)} a month` : pounds(price ?? 0));
const nameOf = (id: string) => SHELVES.flatMap((shelf) => shelf.parts).find((part) => part.id === id)?.name ?? id;

const partLine = (part: IPart) => {
  const price = part.sizes ? part.sizes.map((size) => `${size.name} ${priceOf(size)}`).join(', ') : priceOf(part) + (part.each ? ' each' : '');
  return `- ${part.name}: ${price}. ${part.line}${part.needs ? ` Needs: ${part.needs.map(nameOf).join(', ')}.` : ''}`;
};

/** The price list for the llms files: the starts always, every part in the full one. */
export const quoteLlms = (full: boolean) => [
  '## Website prices',
  '',
  `What a website costs, part by part, in pounds before tax. Anyone can fill a bag and send it as a quote request: [${QUOTE.name}](${URL})`,
  '',
  ...STARTS.map((start) => `- ${start.name}: ${pounds(start.price)}. ${start.line}`),
  '',
  ...(full ? SHELVES.flatMap((shelf) => [`### ${shelf.name}`, '', ...shelf.parts.map(partLine), '']) : []),
];
// #endregion

const SHOP = '<!--shop-->';
const REPORT = '<!--report-->';
// the script that writes the list when the page is served unbuilt. The build writes the list itself
const UNBUILT = '<script type="module" src="./unbuilt.js" data-unbuilt></script>';

/** The quote page's index.html with its head filled and the whole price list in place. */
export const quotePage = (html: string, today: string) => {
  if (!html.includes(SHOP) || !html.includes(UNBUILT)) throw new Error('quote: the place for the shop is missing from quote/index.html');
  if (!html.includes(REPORT)) throw new Error('quote: the place for "Report a problem" is missing from quote/index.html');
  return html
    .replace(UNBUILT, '')
    .replace(REPORT, () => reportButton())
    .replaceAll('{{TITLE}}', esc(QUOTE.title))
    .replaceAll('{{DESCRIPTION}}', esc(QUOTE.description))
    .replaceAll('{{IMAGE_ALT}}', esc(OG_ALT))
    .replaceAll('{{DAY}}', today)
    .replace('<!--analytics-->', analyticsHead())
    .replace('<!--rel-me-->', REL_ME)
    .replace('<!--jsonld-->', () => quoteJsonLd(today))
    .replace(SHOP, () => shopHtml({ email: P.email, title: true }));
};
