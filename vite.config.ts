import { defineConfig, type Plugin, type ResolvedConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { analyticsHead, esc } from './src/html/core'
import { A, LIVE, PROJECTS, slugOf } from './src/html/facts'
import { aboutPage } from './src/html/about'
import { automationCards } from './src/html/automation-cards'
import { automationsPage } from './src/html/automations'
import { compileSheets } from './src/html/css'
import { notFound } from './src/html/not-found'
import { privacyPage } from './src/html/privacy'
import { mountMarkup, renderApp } from './src/html/prerender'
import { projectPage } from './src/html/projects'
import { homeJsonLd, llms, sitemap } from './src/html/seo'
import { MQ, REL_ME } from './src/html/shell'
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
        index.source = mountMarkup(index.source.toString(), await renderApp(config.root, '/src/App.tsx'), 'site-seo')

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
