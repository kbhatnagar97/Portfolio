// Build time only: both games run one main.ts, so Vite drops their empty entry chunks and names every chunk main.ts
// imports as a script of the page. Only main.ts is one: the modules it shares with the journey become preloads, as on
// any other page.
import type { Plugin } from 'vite';
import { PAGES, textOf } from './pages';

const GAME_ENTRY = '/src/race/main.ts';

export const raceOneScript = (): Plugin => ({
  name: 'race-one-script',
  apply: 'build',
  generateBundle: {
    order: 'post',
    handler(_, bundle) {
      const entry = Object.values(bundle).find((file) => file.type === 'chunk' && file.moduleIds.some((id) => id.endsWith(GAME_ENTRY)));
      if (!entry) return this.error(`no chunk holds ${GAME_ENTRY}`);
      for (const { kind, html } of PAGES) {
        const page = bundle[html];
        if (kind !== 'game' || page?.type !== 'asset') continue;
        page.source = textOf(page.source).replace(/<script type="module" crossorigin src="\/([^"]+)"><\/script>/g, (tag, file) =>
          file === entry.fileName ? tag : `<link rel="modulepreload" crossorigin href="/${file}">`,
        );
      }
    },
  },
});
