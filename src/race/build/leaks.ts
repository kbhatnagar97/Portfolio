// Build time only, gdd 19.3 for the code: every module under src/race in the bundle, read from its source file so
// comments count too. Library modules are out of scope, since react-dom's key name table holds a blocked token.
import type { Plugin } from 'vite';
import blocklist from '../../../scripts/seo/race-blocklist.json';

// no Node typings in this repo, so the builtin loads untyped
type TNodeFs = { existsSync: (path: string) => boolean; readFileSync: (path: string, encoding: 'utf8') => string };

const BLOCKED = [...blocklist.caseSensitive.map((p) => new RegExp(p)), ...blocklist.caseInsensitive.map((p) => new RegExp(p, 'i'))];

export const raceLeaks = (): Plugin => ({
  name: 'race-leaks',
  apply: 'build',
  async generateBundle(_, bundle) {
    const fs = (await import('node:fs' as string)) as TNodeFs;
    for (const chunk of Object.values(bundle)) {
      if (chunk.type !== 'chunk') continue;
      for (const [id, module] of Object.entries(chunk.modules)) {
        if (!id.includes('/src/race/')) continue;
        const path = id.split('?')[0];
        const source = fs.existsSync(path) ? fs.readFileSync(path, 'utf8') : (module.code ?? '');
        const hit = BLOCKED.find((pattern) => pattern.test(source));
        if (hit) this.error(`${id.slice(id.indexOf('/src/race/') + 1)} contains a blocked name (${hit.source})`);
      }
    }
  },
});
