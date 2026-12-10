// The site's five top level links: the static pages' header reads them, and the home's nav can import them too, so both
// always agree. No imports, so it bundles into the browser for free.

export interface ISiteLink {
  readonly label: string;
  readonly href: string;
  /** Path prefixes that belong to this link, so a page inside them marks it current. */
  readonly section?: readonly string[];
}

export const SITE_NAV: readonly ISiteLink[] = [
  { label: 'Work', href: '/#work', section: ['/projects/', '/case-studies/'] },
  { label: 'Automations', href: '/automations/' },
  // the home's games section offers both races side by side
  { label: 'Play', href: '/#play', section: ['/race/'] },
  { label: 'About', href: '/about/' },
  // every page ends in its contact block, so this stays on the page it is clicked on
  { label: 'Contact', href: '#contact' },
];
