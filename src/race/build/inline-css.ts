// Build time only, gdd 18 caps a 3D visit at 10 requests: the shell stylesheet moves into each game page, while
// hud.scss stays a file of the overlay's chunk. Runs after raceBudget, which weighs both stylesheets against the CSS
// budget. The journey keeps its sheet as a cached file: inlined, it would outweigh the prerendered page.
import type { Plugin } from 'vite';
import { swapTags, textOf } from './bundle';
import { PAGES } from './pages';

export const raceInlineCss = (): Plugin => ({
  name: 'race-inline-css',
  apply: 'build',
  generateBundle: {
    order: 'post',
    handler(_, bundle) {
      const inlined = new Set<string>();
      for (const { kind, html } of PAGES) {
        const page = bundle[html];
        if (kind !== 'game' || page?.type !== 'asset') continue;
        page.source = swapTags(textOf(page.source), 'stylesheet', (tag, file) => {
          const sheet = bundle[file];
          if (sheet?.type !== 'asset') return tag;
          inlined.add(file);
          return `<style>${textOf(sheet.source)}</style>`;
        });
      }
      for (const file of inlined) delete bundle[file];
    },
  },
});
