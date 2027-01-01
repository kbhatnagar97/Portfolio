import { defineConfig, type Plugin } from 'vite'
import { contentDay } from './src/html/content-day'
import { homePage } from './src/html/home'

const homeWords = (): Plugin => ({
  name: 'home-words',
  transformIndexHtml: { order: 'pre', handler: async (html) => homePage(html, await contentDay()) },
})

// The home at / is a flight through one 3D world, written as plain modules in home/ (home/README.md). It is its own build,
// run last into the same dist, so three.js never reaches the reading pages and the race keeps its own copy and budget.
export default defineConfig({
  root: 'home',
  plugins: [homeWords()],
  cacheDir: '../node_modules/.vite-home',
  build: {
    outDir: '../dist',
    // the site build empties dist first; this one only adds the home and its files
    emptyOutDir: false,
    // three.js and the whole road in one file; the two big models stay apart and load when their stop is near
    chunkSizeWarningLimit: 1600,
  },
})
