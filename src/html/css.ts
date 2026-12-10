import { preprocessCSS, transformWithEsbuild, type ResolvedConfig } from 'vite';

// Build time only: the static pages' stylesheets live in src/html/style as SCSS; each page inlines the ones it needs,
// compiled and minified here, so no page waits on a stylesheet request.

type TNodeFs = { readFile: (path: URL, encoding: 'utf8') => Promise<string> };
const STYLE = new URL('./style/', import.meta.url);

export type TSheet = 'base' | 'doc' | 'about' | 'automations';
export type TSheets = Record<TSheet, string>;

const compile = async (config: ResolvedConfig, sheet: TSheet, vars: Record<string, string>) => {
  const fs = (await import('node:fs/promises' as string)) as TNodeFs;
  const file = new URL(`${sheet}.scss`, STYLE);
  const path = decodeURIComponent(file.pathname);
  const head = Object.entries(vars)
    .map(([name, value]) => `$${name}: ${value};\n`)
    .join('');
  const { code } = await preprocessCSS(head + (await fs.readFile(file, 'utf8')), path, config);
  const { code: min } = await transformWithEsbuild(code, path.replace(/\.scss$/, '.css'), { loader: 'css', minify: true });
  return min.trim();
};

/** Every static page stylesheet, compiled once per build. `vars` become SCSS variables at the top of each sheet. */
export const compileSheets = async (config: ResolvedConfig, vars: Record<string, string>): Promise<TSheets> => {
  const sheets: TSheet[] = ['base', 'doc', 'about', 'automations'];
  const css = await Promise.all(sheets.map((s) => compile(config, s, vars)));
  return Object.fromEntries(sheets.map((s, i) => [s, css[i]])) as TSheets;
};
