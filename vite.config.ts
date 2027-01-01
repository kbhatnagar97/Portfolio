import { defineConfig, type Plugin, type ResolvedConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { buildDay, contentDay } from './src/html/content-day'
import { analyticsHead } from './src/html/core'
import { PROJECTS, slugOf } from './src/html/facts'
import { aboutPage } from './src/html/about'
import { automationCards } from './src/html/automation-cards'
import { automationsPage } from './src/html/automations'
import { compileSheets } from './src/html/css'
import { notFound } from './src/html/not-found'
import { privacyPage } from './src/html/privacy'
import { mountMarkup, renderApp } from './src/html/prerender'
import { projectPage } from './src/html/projects'
import { llms, sitemap } from './src/html/seo'
import { MQ } from './src/html/shell'
import { caseCards, caseChunks, caseInputs, emitCasePages } from './src/cases/build/plugin'
import { assertBuildable } from './src/cases/build/select'

// the home the site had until January 2027; /automations/ and the project pages still open its boards and stories
const CLASSIC = 'classic/index.html'

// The classic home's markup, and every static page of the site: about, automations, the project pages, privacy, 404, the
// case studies, the sitemap and the llms files. The home at / is the last build (vite.home.config.ts).
const siteSeo = (): Plugin => {
  let config: ResolvedConfig
  let today = buildDay()
  return {
    name: 'site-seo',
    async configResolved(resolved) {
      config = resolved
      today = await contentDay()
      // drafts and partial previews must never reach a deploy; the dev server skips this
      if (resolved.command === 'build') await assertBuildable(resolved.root, resolved.build.outDir)
    },
    transformIndexHtml: { order: 'pre', handler: (html) => html.replace('<!--analytics-->', analyticsHead()) },
    generateBundle: {
      // after vite:build-html, which emits the page in its own generateBundle
      order: 'post',
      async handler(_, bundle) {
        const classic = bundle[CLASSIC]
        if (classic?.type !== 'asset') throw new Error(`site-seo: ${CLASSIC} missing from the bundle`)
        classic.source = mountMarkup(classic.source.toString(), await renderApp(config.root, '/src/App.tsx'), 'site-seo')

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
      input: { index: CLASSIC, play: 'src/play/main.ts', ...caseInputs },
      output: { manualChunks: caseChunks },
    },
  },
})
