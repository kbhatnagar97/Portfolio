import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { caseCards } from './src/cases/build/plugin'
import { automationCards } from './src/html/automation-cards'
import { raceBudget } from './src/race/build/budget'
import { raceChunks } from './src/race/build/chunks'
import { raceContent } from './src/race/build/content'
import { raceHead } from './src/race/build/head'
import { raceInlineCss } from './src/race/build/inline-css'
import { journeyPrerender } from './src/race/build/journey-prerender'
import { raceLeaks } from './src/race/build/leaks'
import { raceNoLabs } from './src/race/build/no-labs'
import { raceOneScript } from './src/race/build/one-script'
import { PAGE_INPUTS } from './src/race/build/pages'
import { raceClearance } from './src/race/clearance/plugin'

// The race pages (the journey at /race/ and one page per game) are their own build, run after the site build into the
// same dist: sharing React or three.js with the home would split them into chunks the home then loads up front, which
// its lean home guard rightly refuses. The journey and the games share one copy of three.js and React here.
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
    // after raceBudget, which weighs the stylesheet as a file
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
    rollupOptions: { input: PAGE_INPUTS, output: { manualChunks: raceChunks } },
  },
})
