// Build time only: main.ts reads ?lab=<folder> only in development, yet Rollup still loads every lab its glob names. A
// lab mid build would break the page build, so production builds load each one as an empty module.
import type { Plugin } from 'vite';

export const raceNoLabs = (): Plugin => ({
  name: 'race-no-labs',
  apply: 'build',
  enforce: 'pre',
  load: (id) => (/\/src\/race\/[^/]+\/lab\.ts($|\?)/.test(id) ? 'export default () => {}' : null),
});
