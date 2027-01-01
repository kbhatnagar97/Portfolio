/** The whole shop as HTML. title: with its own headline, for the page that stands alone. calm: for a visitor who asked for no motion. */
export function shopHtml(options: { email: string; title?: boolean; calm?: boolean }): string;
/** The parts of a shelf in the order they are shown, each with how far it stands in under the part it needs. */
export function shelfOrder(shelf: import('./catalogue.js').IShelf): { part: import('./catalogue.js').IPart; depth: number }[];
