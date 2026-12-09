import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import blocklist from './scripts/seo/race-blocklist.json'
import { abs, analyticsHead, esc, HOME, ld, PERSON_ID, personRef, SITE, WEBSITE_ID } from './src/html/core'
import { checkContent } from './src/race/content/check'
import { renderDebrief, renderDossier, renderFooter, renderIntro, renderTemplates } from './src/race/content/render'
import { RACE_DESCRIPTION, RACE_IMAGE, RACE_IMAGE_ALT, RACE_NAME, RACE_PATH, RACE_TITLE } from './src/race/meta'

// The race page is its own build, run after the site build into the same dist: sharing React or three.js with the
// home would split them into chunks the home then loads up front, which its lean home guard rightly refuses.

const PAGE_ID = `${SITE}${RACE_PATH}#page`
const BREADCRUMB_ID = `${SITE}${RACE_PATH}#breadcrumb`

const raceJsonLd = () =>
  ld({
    '@context': 'https://schema.org',
    '@graph': [
      personRef(),
      {
        '@type': 'WebPage',
        '@id': PAGE_ID,
        url: SITE + RACE_PATH,
        name: RACE_TITLE,
        description: RACE_DESCRIPTION,
        inLanguage: 'en',
        about: { '@id': PERSON_ID },
        isPartOf: { '@id': WEBSITE_ID },
        primaryImageOfPage: { '@type': 'ImageObject', url: abs(RACE_IMAGE), width: 1200, height: 630 },
        breadcrumb: { '@id': BREADCRUMB_ID },
      },
      {
        '@type': 'BreadcrumbList',
        '@id': BREADCRUMB_ID,
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Kshitij Bhatnagar', item: HOME },
          { '@type': 'ListItem', position: 2, name: RACE_NAME, item: SITE + RACE_PATH },
        ],
      },
    ],
  })

const raceHead = (): Plugin => ({
  name: 'race-head',
  transformIndexHtml: {
    order: 'pre',
    handler: (html) =>
      html
        .replaceAll('{{RACE_TITLE}}', esc(RACE_TITLE))
        .replaceAll('{{RACE_DESCRIPTION}}', esc(RACE_DESCRIPTION))
        .replaceAll('{{RACE_IMAGE}}', esc(abs(RACE_IMAGE)))
        .replaceAll('{{RACE_IMAGE_ALT}}', esc(RACE_IMAGE_ALT))
        .replace('<!--analytics-->', analyticsHead())
        .replace('<!--race-jsonld-->', raceJsonLd()),
  },
})

// the hero, the debrief shell, the dossier, the footer and the Start slot templates are prerendered from content, which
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
        .replace('<!--race-debrief-->', renderDebrief())
        .replace('<!--race-dossier-->', renderDossier())
        .replace('<!--race-footer-->', renderFooter())
        .replace('<!--race-templates-->', renderTemplates()),
  },
})

const KIB = 1024
// gdd 18, in KiB of gzip at level 9: only the entry and the total fail the build, everything else warns
// total and game code caps hold the measured 347.1 and 152.2 KiB (2026-12-09) plus 5 percent, above gdd 18's 300 and 80
const BUDGET = { entry: 6 * KIB, total: 360 * KIB }
const CHUNK_BUDGET: Record<string, number> = { 'race-three': 150 * KIB, 'race-react': 64 * KIB }
const WARN = { game: 159 * KIB, css: 8 * KIB, html: 32 * KIB, poster: 120 * KIB }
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

const raceBudget = (): Plugin => ({
  name: 'race-budget',
  apply: 'build',
  // post: Vite emits the page itself in its own generateBundle
  generateBundle: { order: 'post', async handler(_, bundle) {
    const zlib = (await import('node:zlib' as string)) as TNodeZlib
    const gzip = (data: string | Uint8Array) => zlib.gzipSync(data, { level: 9 }).length
    const over = (what: string, size: number, cap: number) => size > cap && this.warn(`${what} is ${kib(size)}, budget ${kib(cap)}`)
    const sizes: string[] = []
    const byBuilder = new Map<string, string[]>()
    let total = 0
    let game = 0
    let css = 0
    let html = 0
    let poster = 0
    for (const file of Object.values(bundle)) {
      if (file.type === 'asset') {
        if (file.fileName.endsWith('.css')) css += gzip(file.source)
        else if (file.fileName.endsWith('.html')) html += gzip(file.source)
        else if (file.fileName.includes('poster')) poster = typeof file.source === 'string' ? file.source.length : file.source.byteLength
        continue
      }
      const size = gzip(file.code)
      total += size
      sizes.push(`${file.fileName} ${kib(size)}`)
      if (file.isEntry && size > BUDGET.entry) this.error(`race entry ${file.fileName} is ${kib(size)} gzip, budget ${kib(BUDGET.entry)}`)
      if (file.isEntry && file.imports.some((name) => /race-(three|react)/.test(name))) this.error('the race entry imports three or React statically')
      const cap = CHUNK_BUDGET[file.name]
      if (cap) over(file.fileName, size, cap)
      else game += size
      for (const [id, module] of Object.entries(file.modules)) {
        const builder = BUILDERS.find(([test]) => test.test(id))?.[1] ?? 'other'
        byBuilder.set(builder, [...(byBuilder.get(builder) ?? []), module.code ?? ''])
      }
    }
    over('race game code', game, WARN.game)
    over('race CSS', css, WARN.css)
    over('race/index.html', html, WARN.html)
    over('the poster file', poster, WARN.poster)
    const split = [...byBuilder].map(([builder, code]) => `${builder} ${kib(gzip(code.join('\n')))}`)
    this.warn(
      `race JS gzip ${kib(total)}, game code ${kib(game)}: ${sizes.join(', ')}. By builder, before minification: ${split.join(', ')}. ` +
        `CSS ${kib(css)}, HTML ${kib(html)}, poster file ${kib(poster)}`,
    )
    if (total > BUDGET.total) this.error(`race JS is ${kib(total)} gzip, budget ${kib(BUDGET.total)}`)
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

// gdd 18 caps a 3D visit at 10 requests: the shell stylesheet moves into the page, while hud.scss stays a file of the
// overlay's chunk; it runs after raceBudget, which still weighs both stylesheets against the CSS budget
const raceInlineCss = (): Plugin => ({
  name: 'race-inline-css',
  apply: 'build',
  generateBundle: {
    order: 'post',
    handler(_, bundle) {
      const page = bundle['race/index.html']
      if (page?.type !== 'asset' || typeof page.source !== 'string') return
      for (const [name, file] of Object.entries(bundle)) {
        const link = `<link rel="stylesheet" crossorigin href="/${name}">`
        if (file.type !== 'asset' || !name.endsWith('.css') || !page.source.includes(link)) continue
        const css = typeof file.source === 'string' ? file.source : new TextDecoder().decode(file.source)
        page.source = page.source.replace(link, `<style>${css}</style>`)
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
    // the site build empties dist first; this one only adds race/index.html and its assets
    emptyOutDir: false,
    copyPublicDir: false,
    // three.js alone is larger than the default warning size
    chunkSizeWarningLimit: 1400,
    rollupOptions: {
      input: { race: 'race/index.html' },
      output: {
        // libraries in their own files: a deploy that changes only game code keeps them cached
        manualChunks: (id) =>
          id.includes('/node_modules/three/') ? 'race-three' : /\/node_modules\/(react|react-dom|scheduler)\//.test(id) ? 'race-react' : undefined,
      },
    },
  },
})
