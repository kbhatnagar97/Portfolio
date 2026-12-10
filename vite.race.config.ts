import { defineConfig, type Plugin, type Rollup } from 'vite'
import react from '@vitejs/plugin-react'
import blocklist from './scripts/seo/race-blocklist.json'
import { abs, analyticsHead, esc, HOME, ld, PERSON_ID, personRef, SITE, WEBSITE_ID } from './src/html/core'
import type { TVenueId } from './src/race/contracts'
import { checkContent } from './src/race/content/check'
import { renderFooter, renderIntro, renderTemplates } from './src/race/content/render'
import { RACE_DESCRIPTION, RACE_IMAGE, RACE_IMAGE_ALT, RACE_NAME, RACE_PATH, RACE_TITLE } from './src/race/meta'
import { MONACO_PAGE } from './src/race/venues/monaco/meta'

// The game pages are their own build, run after the site build into the same dist: sharing React or three.js with the
// home would split them into chunks the home then loads up front, which its lean home guard rightly refuses.

interface IPageHead {
  readonly path: string
  readonly name: string
  readonly title: string
  readonly description: string
  readonly image: string
  readonly imageAlt: string
}

interface IGamePage {
  readonly html: string // from the project root
  readonly venue: TVenueId
  readonly head: IPageHead
}

const VEGAS_HEAD: IPageHead = {
  path: RACE_PATH,
  name: RACE_NAME,
  title: RACE_TITLE,
  description: RACE_DESCRIPTION,
  image: RACE_IMAGE,
  imageAlt: RACE_IMAGE_ALT,
}

/** One page per game, by its Rollup input name; both run src/race/main.ts, which reads the page's data-venue. */
const PAGES: Readonly<Record<string, IGamePage>> = {
  race: { html: 'race/index.html', venue: 'vegas', head: VEGAS_HEAD },
  'race-monaco': { html: 'race/monaco/index.html', venue: 'monaco', head: MONACO_PAGE },
}

const pageAt = (filename: string) => Object.values(PAGES).find(({ html }) => filename.endsWith(`/${html}`)) ?? PAGES.race

const raceJsonLd = ({ path, name, title, description, image }: IPageHead) => {
  const page = `${SITE}${path}#page`
  const breadcrumb = `${SITE}${path}#breadcrumb`
  return ld({
    '@context': 'https://schema.org',
    '@graph': [
      personRef(),
      {
        '@type': 'WebPage',
        '@id': page,
        url: SITE + path,
        name: title,
        description,
        inLanguage: 'en',
        about: { '@id': PERSON_ID },
        isPartOf: { '@id': WEBSITE_ID },
        primaryImageOfPage: { '@type': 'ImageObject', url: abs(image), width: 1200, height: 630 },
        breadcrumb: { '@id': breadcrumb },
      },
      {
        '@type': 'BreadcrumbList',
        '@id': breadcrumb,
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Kshitij Bhatnagar', item: HOME },
          { '@type': 'ListItem', position: 2, name, item: SITE + path },
        ],
      },
    ],
  })
}

const raceHead = (): Plugin => ({
  name: 'race-head',
  transformIndexHtml: {
    order: 'pre',
    handler: (html, { filename }) => {
      const { head } = pageAt(filename)
      return html
        .replaceAll('{{RACE_TITLE}}', esc(head.title))
        .replaceAll('{{RACE_DESCRIPTION}}', esc(head.description))
        .replaceAll('{{RACE_IMAGE}}', esc(abs(head.image)))
        .replaceAll('{{RACE_IMAGE_ALT}}', esc(head.imageAlt))
        .replace('<!--analytics-->', analyticsHead())
        .replace('<!--race-jsonld-->', raceJsonLd(head))
    },
  },
})

// the hero, the footer and the Start slot templates are prerendered from content, which
// checkContent holds to the content rules before anything is built
const raceContent = (): Plugin => ({
  name: 'race-content',
  buildStart() {
    const problems = checkContent()
    if (problems.length) this.error(`race content:\n${problems.join('\n')}`)
  },
  transformIndexHtml: {
    order: 'pre',
    handler: (html) =>
      html
        .replace('<!--race-intro-->', renderIntro())
        .replace('<!--race-footer-->', renderFooter())
        .replace('<!--race-templates-->', renderTemplates()),
  },
})

const KIB = 1024
// gdd 18, in KiB of gzip at level 9: only the entry and the total fail the build, everything else warns
// total and game code caps hold the heavier page's measured 357.5 and 164.0 KiB (Monaco, 2026-12-10: real brand marks,
// the Monaco world, token gates) plus 5 percent; both games still run 60 fps on the phone tier
const BUDGET = { entry: 6 * KIB, total: 376 * KIB }
const CHUNK_BUDGET: Record<string, number> = { 'race-three': 150 * KIB, 'race-react': 64 * KIB }
const WARN = { game: 172 * KIB, css: 8 * KIB, html: 32 * KIB, poster: 120 * KIB }
const BUILDERS: [RegExp, string][] = [
  [/\/src\/race\/(track|world)\//, 'track and world'],
  [/\/src\/race\/car\//, 'car'],
  [/\/src\/race\/(input|sim|game|content)\//, 'game'],
  [/\/src\/race\/app\/(?!mount\.tsx)/, 'hud'],
  [/\/src\/race\//, 'integration'],
  [/\/node_modules\/three\//, 'three'],
  [/\/node_modules\//, 'react'],
]
const kib = (bytes: number) => `${(bytes / KIB).toFixed(1)} KiB`

// the configs have no Node typings: vite.config.ts loads child_process the same way
type TNodeFs = { existsSync: (path: string) => boolean; readFileSync: (path: string, encoding: 'utf8') => string }
type TNodeZlib = { gzipSync: (data: string | Uint8Array, options: { level: number }) => Uint8Array }

const VENUE_PARTS = /\/src\/race\/venues\/(\w+)\/index\.ts$/

// both pages run the same main.ts, so Vite drops their empty entry chunks and points each page at the shared chunk
const pageScripts = (html: string) => [...html.matchAll(/<(?:script|link)\b[^>]*?\s(?:src|href)="\/([^"]+\.js)"/g)].map(([, file]) => file)

/** The chunks a game page can load: the scripts its HTML names and what they import up front (and, with onDemand,
 * later), except another venue's parts, which only that venue's page asks for. */
const chunksOf = (bundle: Rollup.OutputBundle, scripts: readonly string[], venue: TVenueId, onDemand: boolean) => {
  const found = new Map<string, Rollup.OutputChunk>()
  const visit = (name: string) => {
    const file = bundle[name]
    if (found.has(name) || file?.type !== 'chunk') return
    const owner = file.facadeModuleId?.match(VENUE_PARTS)?.[1]
    if (owner && owner !== venue) return
    found.set(name, file)
    for (const next of onDemand ? [...file.imports, ...file.dynamicImports] : file.imports) visit(next)
  }
  for (const script of scripts) visit(script)
  return [...found.values()]
}

const raceBudget = (): Plugin => ({
  name: 'race-budget',
  apply: 'build',
  // post: Vite emits the pages themselves in its own generateBundle
  generateBundle: { order: 'post', async handler(_, bundle) {
    const zlib = (await import('node:zlib' as string)) as TNodeZlib
    const gzip = (data: string | Uint8Array) => zlib.gzipSync(data, { level: 9 }).length
    const over = (what: string, size: number, cap: number) => size > cap && this.warn(`${what} is ${kib(size)}, budget ${kib(cap)}`)
    // both pages share three.js, React and the game: gzip each chunk once
    const sizes = new Map<Rollup.OutputChunk, number>()
    const sizeOf = (chunk: Rollup.OutputChunk) => {
      const size = sizes.get(chunk) ?? gzip(chunk.code)
      sizes.set(chunk, size)
      return size
    }
    const sum = (chunks: readonly Rollup.OutputChunk[]) => chunks.reduce((total, chunk) => total + sizeOf(chunk), 0)
    let css = 0
    let poster = 0
    for (const file of Object.values(bundle)) {
      if (file.type === 'chunk') continue
      if (file.fileName.endsWith('.css')) css += gzip(file.source)
      else if (file.fileName.endsWith('.html')) over(file.fileName, gzip(file.source), WARN.html)
      else if (file.fileName.includes('poster')) poster = typeof file.source === 'string' ? file.source.length : file.source.byteLength
    }
    for (const { html, venue } of Object.values(PAGES)) {
      const page = bundle[html]
      if (page?.type !== 'asset') return this.error(`${html} is missing from the bundle`)
      const scripts = pageScripts(typeof page.source === 'string' ? page.source : new TextDecoder().decode(page.source))
      if (!scripts.length) this.error(`${html} names no script`)
      const upFront = chunksOf(bundle, scripts, venue, false)
      if (sum(upFront) > BUDGET.entry) this.error(`${html} loads ${kib(sum(upFront))} gzip of JS up front, budget ${kib(BUDGET.entry)}`)
      if (upFront.some((chunk) => chunk.name in CHUNK_BUDGET)) this.error(`${html} imports three or React statically`)
      const loaded = chunksOf(bundle, scripts, venue, true)
      const total = sum(loaded)
      const game = sum(loaded.filter((chunk) => !(chunk.name in CHUNK_BUDGET)))
      const byBuilder = new Map<string, string[]>()
      for (const chunk of loaded) {
        const cap = CHUNK_BUDGET[chunk.name]
        if (cap) over(chunk.fileName, sizeOf(chunk), cap)
        for (const [id, module] of Object.entries(chunk.modules)) {
          const builder = BUILDERS.find(([test]) => test.test(id))?.[1] ?? 'other'
          byBuilder.set(builder, [...(byBuilder.get(builder) ?? []), module.code ?? ''])
        }
      }
      over(`${html} game code`, game, WARN.game)
      const split = [...byBuilder].map(([builder, code]) => `${builder} ${kib(gzip(code.join('\n')))}`)
      this.warn(
        `${html}: JS gzip ${kib(total)}, up front ${kib(sum(upFront))}, game code ${kib(game)}: ` +
          `${loaded.map((chunk) => `${chunk.fileName} ${kib(sizeOf(chunk))}`).join(', ')}. By builder, before minification: ${split.join(', ')}`,
      )
      if (total > BUDGET.total) this.error(`${html} loads ${kib(total)} gzip of JS, budget ${kib(BUDGET.total)}`)
    }
    over('race CSS', css, WARN.css)
    over('the poster file', poster, WARN.poster)
    this.warn(`race CSS ${kib(css)}, poster file ${kib(poster)}`)
  } },
})

const BLOCKED = [...blocklist.caseSensitive.map((p) => new RegExp(p)), ...blocklist.caseInsensitive.map((p) => new RegExp(p, 'i'))]

// gdd 19.3 for the code: every module under src/race in the bundle, read from its source file so comments count too;
// library modules are out of scope, since react-dom's key name table holds a blocked token
const raceLeaks = (): Plugin => ({
  name: 'race-leaks',
  apply: 'build',
  async generateBundle(_, bundle) {
    const fs = (await import('node:fs' as string)) as TNodeFs
    for (const chunk of Object.values(bundle)) {
      if (chunk.type !== 'chunk') continue
      for (const [id, module] of Object.entries(chunk.modules)) {
        if (!id.includes('/src/race/')) continue
        const path = id.split('?')[0]
        const source = fs.existsSync(path) ? fs.readFileSync(path, 'utf8') : (module.code ?? '')
        const hit = BLOCKED.find((pattern) => pattern.test(source))
        if (hit) this.error(`${id.slice(id.indexOf('/src/race/') + 1)} contains a blocked name (${hit.source})`)
      }
    }
  },
})

// main.ts reads ?lab=<folder> only in development, yet Rollup still loads every lab its glob names: a lab mid build
// would break the page build, so production builds load each one as an empty module
const raceNoLabs = (): Plugin => ({
  name: 'race-no-labs',
  apply: 'build',
  enforce: 'pre',
  load: (id) => (/\/src\/race\/[^/]+\/lab\.ts($|\?)/.test(id) ? 'export default () => {}' : null),
})

// gdd 18 caps a 3D visit at 10 requests: the shell stylesheet moves into each page, while hud.scss stays a file of the
// overlay's chunk; it runs after raceBudget, which still weighs both stylesheets against the CSS budget
const raceInlineCss = (): Plugin => ({
  name: 'race-inline-css',
  apply: 'build',
  generateBundle: {
    order: 'post',
    handler(_, bundle) {
      const pages = Object.values(PAGES)
        .map(({ html }) => bundle[html])
        .filter((file): file is Rollup.OutputAsset & { source: string } => file?.type === 'asset' && typeof file.source === 'string')
      for (const [name, file] of Object.entries(bundle)) {
        const link = `<link rel="stylesheet" crossorigin href="/${name}">`
        const linking = pages.filter((page) => page.source.includes(link))
        if (file.type !== 'asset' || !name.endsWith('.css') || !linking.length) continue
        const css = typeof file.source === 'string' ? file.source : new TextDecoder().decode(file.source)
        for (const page of linking) page.source = page.source.replace(link, `<style>${css}</style>`)
        delete bundle[name]
      }
    },
  },
})

export default defineConfig({
  plugins: [raceNoLabs(), react(), raceHead(), raceContent(), raceBudget(), raceLeaks(), raceInlineCss()],
  // the site build's prerender server optimizes into node_modules/.vite and would delete this dev server's three.js
  cacheDir: 'node_modules/.vite-race',
  build: {
    // the site build empties dist first; this one only adds the game pages and their assets
    emptyOutDir: false,
    copyPublicDir: false,
    // three.js alone is larger than the default warning size
    chunkSizeWarningLimit: 1400,
    rollupOptions: {
      input: Object.fromEntries(Object.entries(PAGES).map(([name, { html }]) => [name, html])),
      output: {
        // libraries in their own files: a deploy that changes only game code keeps them cached
        manualChunks: (id) =>
          id.includes('/node_modules/three/') ? 'race-three' : /\/node_modules\/(react|react-dom|scheduler)\//.test(id) ? 'race-react' : undefined,
      },
    },
  },
})
