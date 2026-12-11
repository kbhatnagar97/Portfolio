// Build time only: how the race plugins read the pages Vite emits. The shape of Vite's own tags is written down here
// once, so a Vite release that changes it breaks one place and the budget's "names no script" check says so.

const TAGS = {
  script: /<script type="module" crossorigin src="\/([^"]+)"><\/script>/g,
  preload: /<link rel="modulepreload" crossorigin href="\/([^"]+)">/g,
  stylesheet: /<link rel="stylesheet" crossorigin href="\/([^"]+)">/g,
};
type TTag = keyof typeof TAGS;

export const textOf = (source: string | Uint8Array) => (typeof source === 'string' ? source : new TextDecoder().decode(source));

/** The bundle files a page names with one kind of tag, in page order. */
export const filesIn = (html: string, tag: TTag) => [...html.matchAll(TAGS[tag])].map(([, file]) => file);

/** The page with every tag of one kind swapped for what `swap` returns for it. */
export const swapTags = (html: string, tag: TTag, swap: (tag: string, file: string) => string) => html.replace(TAGS[tag], swap);

export const preloadTag = (file: string) => `<link rel="modulepreload" crossorigin href="/${file}">`;
