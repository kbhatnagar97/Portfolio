import { defineConfig, type Plugin, type Rollup } from 'vite'
import react from '@vitejs/plugin-react'
import blocklist from './scripts/seo/race-blocklist.json'
import { caseCards } from './src/cases/build/plugin'
import { automationCards } from './src/html/automation-cards'
import { abs, analyticsHead, esc, HOME, ld, PERSON_ID, personRef, SITE, WEBSITE_ID } from './src/html/core'
import { A } from './src/html/facts'
import { mountMarkup, renderApp } from './src/html/prerender'
import { JOURNEY_PAGE } from './src/journey/meta'
import { raceClearance } from './src/race/clearance/plugin'
import type { TVenueId } from './src/race/contracts'
import { checkContent } from './src/race/content/check'
import { renderFooter, renderIntro, renderTemplates } from './src/race/content/render'
import { RACE_DESCRIPTION, RACE_IMAGE, RACE_IMAGE_ALT, RACE_NAME, RACE_PATH, RACE_TITLE } from './src/race/meta'
import { MONACO_PAGE } from './src/race/venues/monaco/meta'

// The race pages (the journey at /race/ and one page per game) are their own build, run after the site build into the
// same dist: sharing React or three.js with the home would split them into chunks the home then loads up front, which
// its lean home guard rightly refuses. The journey and the games share one copy of three.js and React here.

interface IPageHead {
  readonly path: string
  readonly name: string
  readonly title: string
  readonly description: string
  readonly image: string
  readonly imageAlt: string
}

interface IGamePage {
  readonly kind: 'game'
  readonly html: string // from the project root
  readonly venue: TVenueId
  readonly head: IPageHead
}

interface IJourneyPage {
  readonly kind: 'journey'
  readonly html: string
  readonly venue: TVenueId // the world its drive borrows, so the budget leaves the other venue's parts out
  readonly head: IPageHead
  readonly app: string // the module whose default export is prerendered into #root
}

type TPage = IGamePage | IJourneyPage

const VEGAS_HEAD: IPageHead = {
  path: RACE_PATH,
  name: RACE_NAME,
  title: RACE_TITLE,
  description: RACE_DESCRIPTION,
  image: RACE_IMAGE,
  imageAlt: RACE_IMAGE_ALT,
}

// shares the home's share image until the journey has its own
const JOURNEY_HEAD: IPageHead = { ...JOURNEY_PAGE, image: '/og.jpg', imageAlt: A.imageAlt }

/** The pages by Rollup input name: the journey, then one page per game; both games run src/race/main.ts, which reads
 * the page's data-venue. */
const PAGES: Readonly<Record<string, TPage>> = {
  race: { kind: 'journey', html: 'race/index.html', venue: 'vegas', head: JOURNEY_HEAD, app: '/src/journey/App.tsx' },
  'race-vegas': { kind: 'game', html: 'race/vegas/index.html', venue: 'vegas', head: VEGAS_HEAD },
  'race-monaco': { kind: 'game', html: 'race/monaco/index.html', venue: 'monaco', head: MONACO_PAGE },
}

const pageAt = (filename: string) => {
  const page = Object.values(PAGES).find(({ html }) => filename.endsWith(`/${html}`))
  if (!page) throw new Error(`${filename} is not a race page`)
  return page
}

const textOf = (source: string | Uint8Array) => (typeof source === 'string' ? source : new TextDecoder().decode(source))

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

// the game pages' hero, footer and Start slot templates are prerendered from content, which
// checkContent holds to the content rules before anything is built; the journey page has none of these markers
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

// The journey is a React page: its markup is rendered at build into #root and hydrated, like the home.
const journeyPrerender = (): Plugin => {
  let root = ''
  return {
    name: 'journey-prerender',
    apply: 'build',
    configResolved(config) {
      root = config.root
    },
    // post: Vite emits the pages themselves in its own generateBundle
    generateBundle: { order: 'post', async handler(_, bundle) {
      for (const page of Object.values(PAGES)) {
        if (page.kind !== 'journey') continue
        const file = bundle[page.html]
        if (file?.type !== 'asset') return this.error(`${page.html} is missing from the bundle`)
        file.source = mountMarkup(textOf(file.source), await renderApp(root, page.app), page.html)
      }
    } },
  }
}

const KIB = 1024
// In KiB of gzip at level 9: up front and total fail the build, everything else warns. `lazy` names the library chunks
// a page may only load on demand.
// game (gdd 18): total and code caps hold the heavier page's measured 357.5 and 164.0 KiB (Monaco, 2026-12-10: real
// brand marks, the Monaco world, token gates) plus 5 percent; both games still run 60 fps on the phone tier
// journey: React hydrates the prerendered page up front; three.js, the drive, the project story and the automation
// labs come on demand. Caps hold the measured 118.2 and 498.3 KiB (2026-12-11) plus 8 percent
interface IPageLimits {
  readonly upFront: number
  readonly total: number
  readonly css: number
  readonly lazy: readonly string[]
}
const LIMITS: Readonly<Record<TPage['kind'], IPageLimits>> = {
  game: { upFront: 6 * KIB, total: 376 * KIB, css: 8 * KIB, lazy: ['race-three', 'race-react'] },
  journey: { upFront: 128 * KIB, total: 540 * KIB, css: 20 * KIB, lazy: ['race-three'] },
}
const CHUNK_BUDGET: Record<string, number> = { 'race-three': 150 * KIB, 'race-react': 64 * KIB }
const WARN = { game: 172 * KIB, html: 32 * KIB, poster: 120 * KIB }
const BUILDERS: [RegExp, string][] = [
  [/\/src\/race\/(track|world)\//, 'track and world'],
  [/\/src\/race\/car\//, 'car'],
  [/\/src\/race\/(input|sim|game|content)\//, 'game'],
  [/\/src\/race\/app\/(?!mount\.tsx)/, 'hud'],
  [/\/src\/race\//, 'integration'],
  [/\/src\/(journey|site)\//, 'journey'],
  [/\/node_modules\/three\//, 'three'],
  [/\/node_modules\//, 'react'],
]
const kib = (bytes: number) => `${(bytes / KIB).toFixed(1)} KiB`

// the configs have no Node typings: vite.config.ts loads child_process the same way
type TNodeFs = { existsSync: (path: string) => boolean; readFileSync: (path: string, encoding: 'utf8') => string }
type TNodeZlib = { gzipSync: (data: string | Uint8Array, options: { level: number }) => Uint8Array }

const VENUE_PARTS = /\/src\/race\/venues\/(\w+)\/index\.ts$/

// both games run the same main.ts, so Vite drops their empty entry chunks and points each page at the shared chunk
const pageFiles = (html: string, extension: 'js' | 'css') =>
  [...html.matchAll(new RegExp(`<(?:script|link)\\b[^>]*?\\s(?:src|href)="/([^"]+\\.${extension})"`, 'g'))].map(([, file]) => file)

/** The chunks a page can load: the scripts its HTML names and what they import up front (and, with onDemand, later),
 * except another venue's parts, which only that venue's page asks for. */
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
    // the pages share three.js, React and game code: gzip each file once
    const sizes = new Map<string, number>()
    const sizeOf = (fileName: string) => {
      const file = bundle[fileName]
      const size = sizes.get(fileName) ?? (file ? gzip(file.type === 'chunk' ? file.code : file.source) : 0)
      sizes.set(fileName, size)
      return size
    }
    const sum = (files: readonly { fileName: string }[]) => files.reduce((total, { fileName }) => total + sizeOf(fileName), 0)
    const posters: string[] = []
    for (const file of Object.values(bundle)) {
      if (file.type === 'chunk') continue
      if (file.fileName.endsWith('.html')) over(file.fileName, sizeOf(file.fileName), WARN.html)
      else if (file.fileName.includes('poster')) {
        const bytes = typeof file.source === 'string' ? file.source.length : file.source.byteLength
        over(file.fileName, bytes, WARN.poster)
        posters.push(`${file.fileName} ${kib(bytes)}`)
      }
    }
    for (const { kind, html, venue } of Object.values(PAGES)) {
      const page = bundle[html]
      if (page?.type !== 'asset') return this.error(`${html} is missing from the bundle`)
      const limits = LIMITS[kind]
      const source = textOf(page.source)
      const scripts = pageFiles(source, 'js')
      if (!scripts.length) this.error(`${html} names no script`)
      const upFront = chunksOf(bundle, scripts, venue, false)
      if (sum(upFront) > limits.upFront) this.error(`${html} loads ${kib(sum(upFront))} gzip of JS up front, budget ${kib(limits.upFront)}`)
      const eager = upFront.find((chunk) => limits.lazy.includes(chunk.name))
      if (eager) this.error(`${html} imports ${eager.name} statically`)
      const loaded = chunksOf(bundle, scripts, venue, true)
      const total = sum(loaded)
      const code = sum(loaded.filter((chunk) => !(chunk.name in CHUNK_BUDGET)))
      const sheets = new Set([...pageFiles(source, 'css'), ...loaded.flatMap((chunk) => [...(chunk.viteMetadata?.importedCss ?? [])])])
      const css = sum([...sheets].map((fileName) => ({ fileName })))
      const byBuilder = new Map<string, string[]>()
      for (const chunk of loaded) {
        const cap = CHUNK_BUDGET[chunk.name]
        if (cap) over(chunk.fileName, sizeOf(chunk.fileName), cap)
        for (const [id, module] of Object.entries(chunk.modules)) {
          const builder = BUILDERS.find(([test]) => test.test(id))?.[1] ?? 'other'
          byBuilder.set(builder, [...(byBuilder.get(builder) ?? []), module.code ?? ''])
        }
      }
      if (kind === 'game') over(`${html} game code`, code, WARN.game)
      over(`${html} CSS`, css, limits.css)
      const split = [...byBuilder].map(([builder, parts]) => `${builder} ${kib(gzip(parts.join('\n')))}`)
      this.warn(
        `${html}: JS gzip ${kib(total)}, up front ${kib(sum(upFront))}, ${kind} code ${kib(code)}, CSS ${kib(css)}: ` +
          `${loaded.map((chunk) => `${chunk.fileName} ${kib(sizeOf(chunk.fileName))}`).join(', ')}. By builder, before minification: ${split.join(', ')}`,
      )
      if (total > limits.total) this.error(`${html} loads ${kib(total)} gzip of JS, budget ${kib(limits.total)}`)
    }
    this.warn(`poster files: ${posters.join(', ') || 'none'}`)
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

// gdd 18 caps a 3D visit at 10 requests: the shell stylesheet moves into each game page, while hud.scss stays a file of
// the overlay's chunk; it runs after raceBudget, which weighs both stylesheets against the CSS budget. The journey
// keeps its sheet as a cached file: inlined, it would outweigh the prerendered page.
const raceInlineCss = (): Plugin => ({
  name: 'race-inline-css',
  apply: 'build',
  generateBundle: {
    order: 'post',
    handler(_, bundle) {
      const games = Object.values(PAGES)
        .filter(({ kind }) => kind === 'game')
        .map(({ html }) => bundle[html])
        .filter((file): file is Rollup.OutputAsset & { source: string } => file?.type === 'asset' && typeof file.source === 'string')
      for (const [name, file] of Object.entries(bundle)) {
        const link = `<link rel="stylesheet" crossorigin href="/${name}">`
        const linking = games.filter((page) => page.source.includes(link))
        if (file.type !== 'asset' || !name.endsWith('.css') || !linking.length) continue
        for (const page of linking) page.source = page.source.replace(link, () => `<style>${textOf(file.source)}</style>`)
        delete bundle[name]
      }
    },
  },
})

// Both games run one main.ts, so Vite drops their empty entry chunks and names every chunk main.ts imports as a script
// of the page. Only main.ts is one: the modules it shares with the journey become preloads, as on any other page.
const GAME_ENTRY = '/src/race/main.ts'
const raceOneScript = (): Plugin => ({
  name: 'race-one-script',
  apply: 'build',
  generateBundle: {
    order: 'post',
    handler(_, bundle) {
      const entry = Object.values(bundle).find((file) => file.type === 'chunk' && file.moduleIds.some((id) => id.endsWith(GAME_ENTRY)))
      if (!entry) return this.error(`no chunk holds ${GAME_ENTRY}`)
      for (const { kind, html } of Object.values(PAGES)) {
        const page = bundle[html]
        if (kind !== 'game' || page?.type !== 'asset') continue
        page.source = textOf(page.source).replace(/<script type="module" crossorigin src="\/([^"]+)"><\/script>/g, (tag, file) =>
          file === entry.fileName ? tag : `<link rel="modulepreload" crossorigin href="/${file}">`,
        )
      }
    },
  },
})

export default defineConfig({
  plugins: [
    raceNoLabs(),
    react(),
    // the journey's cards, as on the home
    automationCards(),
    caseCards(),
    raceHead(),
    raceContent(),
    raceClearance(),
    // before raceBudget, which weighs the prerendered page
    journeyPrerender(),
    raceBudget(),
    raceLeaks(),
    raceOneScript(),
    raceInlineCss(),
  ],
  // the site build's prerender server optimizes into node_modules/.vite and would delete this dev server's three.js
  cacheDir: 'node_modules/.vite-race',
  build: {
    // the site build empties dist first; this one only adds the race pages and their assets
    emptyOutDir: false,
    copyPublicDir: false,
    // three.js alone is larger than the default warning size
    chunkSizeWarningLimit: 1400,
    rollupOptions: {
      input: Object.fromEntries(Object.entries(PAGES).map(([name, { html }]) => [name, html])),
      output: {
        // libraries in their own files: a deploy that changes only page code keeps them cached
        manualChunks: (id) =>
          id.includes('/node_modules/three/') ? 'race-three' : /\/node_modules\/(react|react-dom|scheduler)\//.test(id) ? 'race-react' : undefined,
      },
    },
  },
})
