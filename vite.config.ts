import { createElement, StrictMode, type ComponentType } from 'react'
import { defineConfig, type Plugin, type ResolvedConfig } from 'vite'
import react from '@vitejs/plugin-react'
import automationsJson from './src/content/automations.json'
import { analyticsHead, esc } from './src/html/core'
import { A, LIVE, PROJECTS, slugOf } from './src/html/facts'
import { aboutPage } from './src/html/about'
import { automationsPage } from './src/html/automations'
import { compileSheets } from './src/html/css'
import { notFound } from './src/html/not-found'
import { privacyPage } from './src/html/privacy'
import { projectPage } from './src/html/projects'
import { homeJsonLd, llms, sitemap } from './src/html/seo'
import { MQ, REL_ME } from './src/html/shell'
import { withSsr } from './src/html/ssr'
import { caseCards, caseChunks, caseInputs, emitCasePages } from './src/cases/build/plugin'
import { assertBuildable } from './src/cases/build/select'

const CONTENT_FILES = 'src/content index.html'

// no @types/node in this repo, so the one node builtin loads untyped
const lastModified = async () => {
  try {
    const cp = (await import('node:child_process' as string)) as { execSync: (cmd: string) => { toString(): string } }
    return cp.execSync(`git log -1 --format=%cs -- ${CONTENT_FILES}`).toString().trim() || new Date().toISOString().slice(0, 10)
  } catch {
    return new Date().toISOString().slice(0, 10)
  }
}

// #region Automation cards
// The home's cards ship only what a card shows and its bot crew acts out; node bodies, board positions, edges and the
// full run stay in automations.json, which only the lazy lab chunk imports.
const CARDS_ID = 'virtual:automation-cards'
const cardOf = (a: (typeof automationsJson)[number]) => {
  const crewIds: string[] | undefined = 'crew' in a ? a.crew : undefined
  const kept = crewIds ? a.run.filter((s) => crewIds.includes(s.node)) : a.run
  if (crewIds && kept.length !== crewIds.length) throw new Error(`automation-cards: ${a.id} crew names a step the run does not have`)
  return {
    id: a.id,
    name: a.name,
    tagline: a.tagline,
    cadence: a.cadence,
    accent: a.accent,
    status: 'status' in a ? a.status : undefined,
    note: 'note' in a ? a.note : undefined,
    writeup: 'writeup' in a ? a.writeup : undefined,
    stats: a.stats,
    stages: a.nodes.length,
    lines: a.edges.length,
    crew: {
      id: a.id,
      // a fallback that ends the run has no card version, so the crew never acts out a crash it would then ignore
      nodes: a.nodes.map((n) => {
        const fb = 'fallback' in n ? n.fallback : undefined
        return { id: n.id, kind: n.kind, label: n.label, fallback: fb && !('then' in fb) ? fb : undefined }
      }),
      // the crew has room for one human call, so only its last step keeps its ask
      run: kept.map((s, i) => ({
        node: s.node,
        log: 'card' in s && s.card ? s.card : s.log,
        branches: 'branches' in s ? s.branches : undefined,
        ask: i === kept.length - 1 && 'ask' in s ? s.ask : undefined,
      })),
    },
  }
}
const automationCards = (): Plugin => ({
  name: 'automation-cards',
  resolveId: (id) => (id === CARDS_ID ? `\0${CARDS_ID}` : undefined),
  load: (id) => (id === `\0${CARDS_ID}` ? `export default ${JSON.stringify(automationsJson.map(cardOf))}` : undefined),
})
// #endregion

// React clears this markup and paints the same DOM, so crawlers and no-JS readers get the real page, not a copy.
const prerender = (root: string) =>
  withSsr(root, [react(), automationCards(), caseCards()], async (load) => {
    const { renderToString } = await import('react-dom/server')
    const { default: App } = (await load('/src/App.tsx')) as { default: ComponentType }
    return renderToString(createElement(StrictMode, null, createElement(App)))
  })

// The home's head placeholders, its prerendered markup, and every static page beside it: about, automations, the
// project pages, privacy, 404, the case studies, the sitemap and the llms files.
const siteSeo = (): Plugin => {
  let config: ResolvedConfig
  let today = new Date().toISOString().slice(0, 10)
  return {
    name: 'site-seo',
    async configResolved(resolved) {
      config = resolved
      today = await lastModified()
      // drafts and partial previews must never reach a deploy; the dev server skips this
      if (resolved.command === 'build') await assertBuildable(resolved.root, resolved.build.outDir)
    },
    transformIndexHtml: {
      order: 'pre',
      handler: (html) =>
        html
          .replaceAll('{{TITLE}}', esc(A.title))
          .replaceAll('{{DESCRIPTION}}', esc(A.metaDescription))
          .replaceAll('{{OG_TITLE}}', esc(A.ogTitle))
          .replaceAll('{{IMAGE_ALT}}', esc(A.imageAlt))
          .replaceAll('{{PROJECT_COUNT}}', String(PROJECTS.length))
          .replaceAll('{{LIVE_COUNT}}', String(LIVE.length))
          .replace('<!--analytics-->', analyticsHead())
          .replace('<!--rel-me-->', REL_ME)
          .replace('<!--jsonld-->', homeJsonLd(today)),
    },
    generateBundle: {
      // after vite:build-html, which emits index.html in its own generateBundle
      order: 'post',
      async handler(_, bundle) {
        const index = bundle['index.html']
        if (index?.type !== 'asset') throw new Error('site-seo: index.html missing from the bundle')
        const markup = await prerender(config.root)
        // a failed build keeps the last good deploy live, which beats shipping an empty root
        if (!/<h1[^>]*>[\s\S]*Kshitij[\s\S]*<\/h1>/.test(markup)) throw new Error('site-seo: prerendered home has no h1')
        const html = index.source.toString()
        if (!html.includes('<div id="root"></div>')) throw new Error('site-seo: #root placeholder not found')
        // React emits resource hints (the hero photo preload) ahead of the tree; they work best in the head
        const hints = markup.match(/^(?:<link [^>]*\/>)*/)?.[0] ?? ''
        index.source = html
          .replace('</head>', () => `${hints}</head>`)
          .replace('<div id="root"></div>', () => `<div id="root">${markup.slice(hints.length)}</div>`)

        const play = Object.values(bundle).find((c) => c.type === 'chunk' && c.isEntry && c.name === 'play')
        if (play?.type !== 'chunk') throw new Error('site-seo: the play entry chunk is missing')
        // a shared chunk would make the project pages download the home bundle
        if (play.imports.length > 0 || play.dynamicImports.length > 0)
          throw new Error(`site-seo: the play chunk imports ${[...play.imports, ...play.dynamicImports].join(', ')}`)

        const sheets = await compileSheets(config, { 'rail-mq': JSON.stringify(MQ) })
        const reading = { css: sheets.base + sheets.doc, today }
        const emit = (fileName: string, source: string) => this.emitFile({ type: 'asset', fileName, source })
        emit('about/index.html', aboutPage({ css: sheets.base + sheets.about, today }))
        emit('automations/index.html', automationsPage({ css: sheets.base + sheets.automations, today }))
        PROJECTS.forEach((p, i) => emit(`projects/${slugOf(p.name)}/index.html`, projectPage(p, i, reading, play.fileName)))
        emit('privacy/index.html', privacyPage(reading))
        emit('404.html', notFound({ css: sheets.base, today }))
        emit('sitemap.xml', sitemap(today))
        emit('llms.txt', llms(false, today))
        emit('llms-full.txt', llms(true, today))
        await emitCasePages(this, bundle, config.root, reading)
      },
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), automationCards(), caseCards(), siteSeo()],
  build: {
    rollupOptions: {
      input: { index: 'index.html', play: 'src/play/main.ts', ...caseInputs },
      output: { manualChunks: caseChunks },
    },
  },
})
