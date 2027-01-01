// The site's top level links: the static pages' header and the race journey's nav both read them, so they always
// agree. No imports, so it bundles into the browser for free.

export interface ISiteLink {
  readonly label: string;
  readonly href: string;
  /** Path prefixes that belong to this link, so a page inside them marks it current. */
  readonly section?: readonly string[];
}

export const SITE_NAV: readonly ISiteLink[] = [
  { label: 'Work', href: '/#work', section: ['/projects/', '/case-studies/'] },
  { label: 'Automations', href: '/automations/' },
  // the race journey, whose last page offers both games side by side
  { label: 'Play', href: '/race/', section: ['/race/'] },
  { label: 'About', href: '/about/' },
  // what a website costs, with a bag to fill and send
  { label: 'Prices', href: '/quote/' },
  // every page ends in its contact block, so this stays on the page it is clicked on
  { label: 'Contact', href: '#contact' },
];
