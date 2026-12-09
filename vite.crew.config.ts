import { defineConfig, type Plugin } from 'vite'
import blocklist from './scripts/seo/race-blocklist.json'
import { abs, analyticsHead, esc, HOME, ld, PERSON_ID, personRef, SITE, WEBSITE_ID } from './src/html/core'
import { renderCrew } from './src/crew/render'
import { CREW_DESCRIPTION, CREW_IMAGE, CREW_IMAGE_ALT, CREW_PATH, CREW_TITLE } from './src/crew/meta'

// The crew page is its own build, run after the site build into the same dist. It is vanilla TypeScript with no
// dependency, so it shares no chunk with the home or the race and adds nothing to either.

const PAGE_ID = `${SITE}${CREW_PATH}#page`
const BREADCRUMB_ID = `${SITE}${CREW_PATH}#breadcrumb`

const crewJsonLd = () =>
  ld({
    '@context': 'https://schema.org',
    '@graph': [
      personRef(),
      {
        '@type': 'WebPage',
        '@id': PAGE_ID,
        url: SITE + CREW_PATH,
        name: CREW_TITLE,
        description: CREW_DESCRIPTION,
        inLanguage: 'en',
        about: { '@id': PERSON_ID },
        isPartOf: { '@id': WEBSITE_ID },
        primaryImageOfPage: { '@type': 'ImageObject', url: abs(CREW_IMAGE), width: 1200, height: 630 },
        breadcrumb: { '@id': BREADCRUMB_ID },
      },
      {
        '@type': 'BreadcrumbList',
        '@id': BREADCRUMB_ID,
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Kshitij Bhatnagar', item: HOME },
          { '@type': 'ListItem', position: 2, name: 'My work, built while you scroll', item: SITE + CREW_PATH },
        ],
      },
    ],
  })

const crewHead = (): Plugin => ({
  name: 'crew-head',
  transformIndexHtml: {
    order: 'pre',
    handler: (html) =>
      html
        .replaceAll('{{CREW_TITLE}}', esc(CREW_TITLE))
        .replaceAll('{{CREW_DESCRIPTION}}', esc(CREW_DESCRIPTION))
        .replaceAll('{{CREW_IMAGE}}', esc(abs(CREW_IMAGE)))
        .replaceAll('{{CREW_IMAGE_ALT}}', esc(CREW_IMAGE_ALT))
        .replace('<!--analytics-->', analyticsHead())
        .replace('<!--crew-jsonld-->', crewJsonLd()),
  },
})

// the body is prerendered from the audited chips; a chip that went missing is left out with a warning, not a broken page
const crewBody = (): Plugin => ({
  name: 'crew-body',
  buildStart() {
    for (const problem of renderCrew().problems) this.warn(`crew content: ${problem}`)
  },
  transformIndexHtml: {
    order: 'pre',
    handler: (html) => html.replace('<!--crew-body-->', renderCrew().html),
  },
})

// the configs have no Node typings: vite.config.ts loads child_process the same way
type TNodeFs = {
  existsSync: (path: string) => boolean
  readdirSync: (path: string, options: { recursive: true }) => string[]
  readFileSync: { (path: URL | string): Uint8Array; (path: string, encoding: 'utf8'): string }
}
type TNodeZlib = { gzipSync: (data: string | Uint8Array, options: { level: number }) => Uint8Array }
type TNodeCrypto = { createHash: (algorithm: string) => { update: (data: Uint8Array) => { digest: (encoding: 'hex') => string } } }

// og:image needs a stable address, which a hashed asset would not have
const crewShareImage = (): Plugin => ({
  name: 'crew-share-image',
  apply: 'build',
  async generateBundle() {
    const fs = (await import('node:fs' as string)) as TNodeFs
    this.emitFile({ type: 'asset', fileName: CREW_IMAGE.slice(1), source: fs.readFileSync(new URL('./crew/og.jpg', import.meta.url)) })
  },
})

const KIB = 1024
// gzip at level 9, measured 2026-12-09 at 11.7 KiB of script and 13.0 KiB of page with its stylesheet, plus about a
// fifth for growth; the page is counted with its stylesheet so it holds whether or not the stylesheet is inlined yet
const BUDGET = { js: 14 * KIB, page: 16 * KIB }
const kib = (bytes: number) => `${(bytes / KIB).toFixed(1)} KiB`
const text = (source: string | Uint8Array) => (typeof source === 'string' ? source : new TextDecoder().decode(source))

const crewBudget = (): Plugin => ({
  name: 'crew-budget',
  apply: 'build',
  // post: Vite emits the page itself in its own generateBundle
  generateBundle: {
    order: 'post',
    async handler(_, bundle) {
      const zlib = (await import('node:zlib' as string)) as TNodeZlib
      const gzip = (data: string | Uint8Array) => zlib.gzipSync(data, { level: 9 }).length
      let js = 0
      let css = 0
      let html = 0
      for (const file of Object.values(bundle)) {
        if (file.type === 'chunk') js += gzip(file.code)
        else if (file.fileName.endsWith('.css')) css += gzip(file.source)
        else if (file.fileName.endsWith('.html')) html += gzip(file.source)
      }
      this.warn(`crew JS gzip ${kib(js)}, page with stylesheet ${kib(html + css)}`)
      if (js > BUDGET.js) this.error(`crew JS is ${kib(js)} gzip, budget ${kib(BUDGET.js)}`)
      if (html + css > BUDGET.page) this.error(`crew/index.html with its stylesheet is ${kib(html + css)} gzip, budget ${kib(BUDGET.page)}`)
    },
  },
})

const BLOCKED = [...blocklist.caseSensitive.map((p) => new RegExp(p)), ...blocklist.caseInsensitive.map((p) => new RegExp(p, 'i'))]

// the race page's list of names that must never show, applied to the built page and to the source of every crew
// module, read from its file so comments count too
const crewLeaks = (): Plugin => ({
  name: 'crew-leaks',
  apply: 'build',
  generateBundle: {
    order: 'post',
    async handler(_, bundle) {
      const fs = (await import('node:fs' as string)) as TNodeFs
      const sources: [string, string][] = []
      for (const file of Object.values(bundle)) {
        if (file.type === 'asset' && file.fileName.endsWith('.html')) sources.push([file.fileName, text(file.source)])
        if (file.type !== 'chunk') continue
        for (const [id, module] of Object.entries(file.modules)) {
          if (!id.includes('/src/crew/')) continue
          const path = id.split('?')[0]
          sources.push([id.slice(id.indexOf('/src/crew/') + 1), fs.existsSync(path) ? fs.readFileSync(path, 'utf8') : (module.code ?? '')])
        }
      }
      for (const [name, source] of sources) {
        const hit = BLOCKED.find((pattern) => pattern.test(source))
        if (hit) this.error(`${name} contains a blocked name (${hit.source})`)
      }
    },
  },
})

// the page ships only its own code: nothing from the other pages' folders and no framework
const FOREIGN = /\/src\/(?!crew\/)|\/node_modules\//

const crewIsolation = (): Plugin => ({
  name: 'crew-isolation',
  apply: 'build',
  generateBundle(_, bundle) {
    for (const file of Object.values(bundle)) {
      if (file.type !== 'chunk') continue
      const foreign = Object.keys(file.modules).find((id) => FOREIGN.test(id))
      if (foreign) this.error(`${file.fileName} bundles ${foreign}; the crew page ships only src/crew`)
    }
  },
})

// the crew build runs after the site build into the same dist, so it proves it changed none of the files already there;
// its own files may be there from an earlier crew build and are the only ones it may rewrite
const OWN = /^(crew\/|assets\/crew-)/

const crewHomeGuard = (): Plugin => {
  const before = new Map<string, string>()
  let dist = ''
  const files = async () => {
    const fs = (await import('node:fs' as string)) as TNodeFs
    const crypto = (await import('node:crypto' as string)) as TNodeCrypto
    const hashes = new Map<string, string>()
    if (!fs.existsSync(dist)) return hashes
    for (const name of fs.readdirSync(dist, { recursive: true })) {
      if (OWN.test(name)) continue
      try {
        hashes.set(name, crypto.createHash('sha256').update(fs.readFileSync(`${dist}/${name}`)).digest('hex'))
      } catch {
        // a folder, which has no bytes of its own
      }
    }
    return hashes
  }
  return {
    name: 'crew-home-guard',
    apply: 'build',
    configResolved(config) {
      dist = config.build.outDir.startsWith('/') ? config.build.outDir : `${config.root}/${config.build.outDir}`
    },
    async buildStart() {
      before.clear()
      for (const [name, hash] of await files()) before.set(name, hash)
    },
    async closeBundle() {
      const after = await files()
      const changed = [...before].filter(([name, hash]) => after.get(name) !== hash).map(([name]) => name)
      if (changed.length) this.error(`the crew build changed files it does not own: ${changed.slice(0, 5).join(', ')}`)
    },
  }
}

// one stylesheet request less before first paint: the page is unreadable without it
const crewInlineCss = (): Plugin => ({
  name: 'crew-inline-css',
  apply: 'build',
  generateBundle: {
    order: 'post',
    handler(_, bundle) {
      const page = bundle['crew/index.html']
      if (page?.type !== 'asset' || typeof page.source !== 'string') return
      for (const [name, file] of Object.entries(bundle)) {
        const link = `<link rel="stylesheet" crossorigin href="/${name}">`
        if (file.type !== 'asset' || !name.endsWith('.css') || !page.source.includes(link)) continue
        page.source = page.source.replace(link, `<style>${text(file.source)}</style>`)
        delete bundle[name]
      }
    },
  },
})

export default defineConfig({
  plugins: [crewHead(), crewBody(), crewShareImage(), crewBudget(), crewLeaks(), crewIsolation(), crewHomeGuard(), crewInlineCss()],
  // the other builds' dev servers optimize into their own cache folders
  cacheDir: 'node_modules/.vite-crew',
  build: {
    // the site build empties dist first; this one only adds crew/index.html, its script and its share image
    emptyOutDir: false,
    copyPublicDir: false,
    rollupOptions: {
      input: { crew: 'crew/index.html' },
      // prefixed, so no crew file can ever take the name of a file the site build wrote
      output: {
        entryFileNames: 'assets/crew-[hash].js',
        chunkFileNames: 'assets/crew-[name]-[hash].js',
        assetFileNames: 'assets/crew-[name]-[hash][extname]',
      },
    },
  },
})
