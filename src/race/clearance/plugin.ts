// Build time only: lays both venues out in a Vite SSR server and fails the race build when anything stands inside a
// barrier line (check.ts). Adds about two seconds to the build.
import type { Plugin } from 'vite';
import { withSsr } from '../../html/ssr';

const CHECK = '/src/race/clearance/check.ts';
// the worlds' factories ask for canvas textures, which need a document; the layout never reads one
const CANVAS = /\/src\/race\/world\/canvas\.ts$/;
const CANVAS_STUB = 'export const createCanvasTexture = () => ({ texture: null, jobs: () => [], upload() {}, dispose() {} });';

export const raceClearance = (): Plugin => {
  let root = '';
  return {
    name: 'race-clearance',
    apply: 'build',
    configResolved(config) {
      root = config.root;
    },
    async buildStart() {
      const stubCanvas: Plugin = { name: 'race-clearance-canvas', enforce: 'pre', load: (id) => (CANVAS.test(id) ? CANVAS_STUB : null) };
      const problems = await withSsr(root, [stubCanvas], async (load) => {
        const { checkClearance } = (await load(CHECK)) as { checkClearance: () => Promise<string[]> };
        return checkClearance();
      });
      if (problems.length) this.error(`race clearance: ${problems.length} structures stand on the road\n${problems.join('\n')}`);
    },
  };
};
