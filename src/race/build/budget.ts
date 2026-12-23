// Build time only: weighs what each race page loads against its budget. Up front and total fail the build, everything
// else warns, and every page gets one report line.
import type { Plugin, Rollup } from 'vite';
import type { TVenueId } from '../contracts';
import { filesIn, textOf } from './bundle';
import { missingShared, REACT_CHUNK, THREE_CHUNK } from './chunks';
import { PAGES, type TPage } from './pages';

const KIB = 1024;

interface IPageLimits {
  readonly upFront: number;
  readonly total: number;
  readonly css: number;
  readonly lazy: readonly string[]; // the library chunks a page may only load on demand
}

// In KiB of gzip at level 9.
// game (gdd 18): caps hold the heavier page's measured 390.7 KiB in all and 194.0 of game code (Monaco) plus 3 and 6
// percent. The replica wheel, the Real tyres, the road's mirror, motion blur, rain, laps, the ghost and the replay came
// to 33 KiB over the version before, all of it code, no pictures or sounds to fetch; both games still run 60 fps on the phone tier
// journey: React hydrates the prerendered page up front; three.js, the drive, the project story and the automation
// labs come on demand. Caps hold the measured 118.2 and 498.3 KiB (2026-12-11) plus 8 percent
const LIMITS: Readonly<Record<TPage['kind'], IPageLimits>> = {
  game: { upFront: 6 * KIB, total: 404 * KIB, css: 8 * KIB, lazy: [THREE_CHUNK, REACT_CHUNK] },
  journey: { upFront: 128 * KIB, total: 540 * KIB, css: 20 * KIB, lazy: [THREE_CHUNK] },
};
const CHUNK_BUDGET: Record<string, number> = { [THREE_CHUNK]: 150 * KIB, [REACT_CHUNK]: 64 * KIB };
const WARN = { game: 206 * KIB, html: 32 * KIB, poster: 120 * KIB };

const BUILDERS: [RegExp, string][] = [
  [/\/src\/race\/(track|world)\//, 'track and world'],
  [/\/src\/race\/car\//, 'car'],
  [/\/src\/race\/(input|sim|game|content)\//, 'game'],
  [/\/src\/race\/app\/(?!mount\.tsx)/, 'hud'],
  [/\/src\/race\//, 'integration'],
  [/\/src\/(journey|site)\//, 'journey'],
  [/\/node_modules\/three\//, 'three'],
  [/\/node_modules\//, 'react'],
];
const builderOf = (moduleId: string) => BUILDERS.find(([test]) => test.test(moduleId))?.[1] ?? 'other';

const kib = (bytes: number) => `${(bytes / KIB).toFixed(1)} KiB`;

// no Node typings in this repo, so the builtin loads untyped
type TNodeZlib = { gzipSync: (data: string | Uint8Array, options: { level: number }) => Uint8Array };

const VENUE_PARTS = /\/src\/race\/venues\/(\w+)\/index\.ts$/;

/** The chunks a page can load: the scripts its HTML names and what they import up front (and, with onDemand, later),
 * except another venue's parts, which only that venue's page asks for. */
const chunksOf = (bundle: Rollup.OutputBundle, scripts: readonly string[], venue: TVenueId, onDemand: boolean) => {
  const found = new Map<string, Rollup.OutputChunk>();
  const visit = (name: string) => {
    const file = bundle[name];
    if (found.has(name) || file?.type !== 'chunk') return;
    const owner = file.facadeModuleId?.match(VENUE_PARTS)?.[1];
    if (owner && owner !== venue) return;
    found.set(name, file);
    for (const next of onDemand ? [...file.imports, ...file.dynamicImports] : file.imports) visit(next);
  };
  for (const script of scripts) visit(script);
  return [...found.values()];
};

export const raceBudget = (): Plugin => ({
  name: 'race-budget',
  apply: 'build',
  generateBundle: {
    // post: Vite emits the pages themselves in its own generateBundle
    order: 'post',
    async handler(_, bundle) {
      const zlib = (await import('node:zlib' as string)) as TNodeZlib;
      const gzip = (data: string | Uint8Array) => zlib.gzipSync(data, { level: 9 }).length;
      const over = (what: string, size: number, cap: number) => size > cap && this.warn(`${what} is ${kib(size)}, budget ${kib(cap)}`);
      // the pages share three.js, React and game code: gzip each file once
      const sizes = new Map<string, number>();
      const sizeOf = (fileName: string) => {
        const file = bundle[fileName];
        const size = sizes.get(fileName) ?? (file ? gzip(file.type === 'chunk' ? file.code : file.source) : 0);
        sizes.set(fileName, size);
        return size;
      };
      const sum = (files: readonly { fileName: string }[]) => files.reduce((total, { fileName }) => total + sizeOf(fileName), 0);

      const posters: string[] = [];
      for (const file of Object.values(bundle)) {
        if (file.type === 'chunk') continue;
        if (file.fileName.endsWith('.html')) over(file.fileName, sizeOf(file.fileName), WARN.html);
        else if (file.fileName.includes('poster')) {
          const bytes = typeof file.source === 'string' ? file.source.length : file.source.byteLength;
          over(file.fileName, bytes, WARN.poster);
          posters.push(`${file.fileName} ${kib(bytes)}`);
        }
      }

      for (const { kind, html, venue } of PAGES) {
        const page = bundle[html];
        if (page?.type !== 'asset') return this.error(`${html} is missing from the bundle`);
        const limits = LIMITS[kind];
        const source = textOf(page.source);
        // both games run the same main.ts, so Vite drops their empty entry chunks and points each page at the shared chunk
        const scripts = [...filesIn(source, 'script'), ...filesIn(source, 'preload')];
        if (!scripts.length) this.error(`${html} names no script`);
        const upFront = chunksOf(bundle, scripts, venue, false);
        if (sum(upFront) > limits.upFront) this.error(`${html} loads ${kib(sum(upFront))} gzip of JS up front, budget ${kib(limits.upFront)}`);
        const eager = upFront.find((chunk) => limits.lazy.includes(chunk.name));
        if (eager) this.error(`${html} imports ${eager.name} statically`);
        const loaded = chunksOf(bundle, scripts, venue, true);
        const total = sum(loaded);
        const code = sum(loaded.filter((chunk) => !(chunk.name in CHUNK_BUDGET)));
        const sheets = new Set([...filesIn(source, 'stylesheet'), ...loaded.flatMap((chunk) => [...(chunk.viteMetadata?.importedCss ?? [])])]);
        const css = sum([...sheets].map((fileName) => ({ fileName })));
        const byBuilder = new Map<string, string[]>();
        for (const chunk of loaded) {
          const cap = CHUNK_BUDGET[chunk.name];
          if (cap) over(chunk.fileName, sizeOf(chunk.fileName), cap);
          for (const [id, module] of Object.entries(chunk.modules)) {
            const builder = builderOf(id);
            byBuilder.set(builder, [...(byBuilder.get(builder) ?? []), module.code ?? '']);
          }
        }
        if (kind === 'game') over(`${html} game code`, code, WARN.game);
        over(`${html} CSS`, css, limits.css);
        const split = [...byBuilder].map(([builder, parts]) => `${builder} ${kib(gzip(parts.join('\n')))}`);
        this.warn(
          `${html}: JS gzip ${kib(total)}, up front ${kib(sum(upFront))}, ${kind} code ${kib(code)}, CSS ${kib(css)}: ` +
            `${loaded.map((chunk) => `${chunk.fileName} ${kib(sizeOf(chunk.fileName))}`).join(', ')}. By builder, before minification: ${split.join(', ')}`,
        );
        if (total > limits.total) this.error(`${html} loads ${kib(total)} gzip of JS, budget ${kib(limits.total)}`);
      }
      this.warn(`poster files: ${posters.sort().join(', ') || 'none'}`);
      const missing = missingShared(this.getModuleIds());
      if (missing.length) this.warn(`SHARED in chunks.ts names modules the build never loaded, so their code left its shared chunk: ${missing.join(', ')}`);
    },
  },
});
