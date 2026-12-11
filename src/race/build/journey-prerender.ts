// Build time only: the journey is a React page, so its markup is rendered into #root and hydrated, like the home.
import type { Plugin } from 'vite';
import { mountMarkup, renderApp } from '../../html/prerender';
import { textOf } from './bundle';
import { PAGES } from './pages';

export const journeyPrerender = (): Plugin => {
  let root = '';
  return {
    name: 'journey-prerender',
    apply: 'build',
    configResolved(config) {
      root = config.root;
    },
    generateBundle: {
      // post: Vite emits the pages themselves in its own generateBundle
      order: 'post',
      async handler(_, bundle) {
        for (const page of PAGES) {
          if (page.kind !== 'journey') continue;
          const file = bundle[page.html];
          if (file?.type !== 'asset') return this.error(`${page.html} is missing from the bundle`);
          file.source = mountMarkup(textOf(file.source), await renderApp(root, page.app), page.html);
        }
      },
    },
  };
};
