// Build time only, gdd 18 caps a 3D visit at 10 requests: the shell stylesheet moves into each game page, while
// hud.scss stays a file of the overlay's chunk. Runs after raceBudget, which weighs both stylesheets against the CSS
// budget. The journey keeps its sheet as a cached file: inlined, it would outweigh the prerendered page.
import type { Plugin, Rollup } from 'vite';
import { PAGES, textOf } from './pages';

export const raceInlineCss = (): Plugin => ({
  name: 'race-inline-css',
  apply: 'build',
  generateBundle: {
    order: 'post',
    handler(_, bundle) {
      const games = PAGES.filter(({ kind }) => kind === 'game')
        .map(({ html }) => bundle[html])
        .filter((file): file is Rollup.OutputAsset & { source: string } => file?.type === 'asset' && typeof file.source === 'string');
      for (const [name, file] of Object.entries(bundle)) {
        const link = `<link rel="stylesheet" crossorigin href="/${name}">`;
        const linking = games.filter((page) => page.source.includes(link));
        if (file.type !== 'asset' || !name.endsWith('.css') || !linking.length) continue;
        for (const page of linking) page.source = page.source.replace(link, () => `<style>${textOf(file.source)}</style>`);
        delete bundle[name];
      }
    },
  },
});
