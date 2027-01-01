import { defineConfig, type Plugin } from 'vite'
import { contentDay } from './src/html/content-day'
import { homePage } from './src/html/home'
import { quotePage } from './src/html/quote'
import { STAMPS } from './home/models/stamps.js'

const homeWords = (): Plugin => ({
  name: 'home-words',
  transformIndexHtml: {
    order: 'pre',
    handler: async (html, ctx) => (ctx.filename.endsWith('/quote/index.html') ? quotePage : homePage)(html, await contentDay()),
  },
})

// The page starts with the few kilobytes that write the name in light (home/hello), and those ask for the flight, which asks for the astronaut. Told early, the browser fetches them all at once.
const inHead = (attrs: Record<string, string | boolean>) => ({ tag: 'link', attrs: { crossorigin: true, ...attrs }, injectTo: 'head' as const })
const flightAhead = (): Plugin => ({
  name: 'flight-ahead',
  transformIndexHtml: {
    order: 'post',
    handler: (_html, { chunk }) => {
      const flight = chunk?.dynamicImports ?? []
      return flight.length ? [...flight.map((file) => inHead({ rel: 'modulepreload', href: `/${file}` })), inHead({ rel: 'preload', as: 'fetch', href: `/home/shapes/suit.pack?${STAMPS.suit}` })] : []
    },
  },
})

// The home at / is a flight through one 3D world, written as plain modules in home/ (home/README.md). It is its own build,
// run last into the same dist, so three.js never reaches the reading pages and the race keeps its own copy and budget.
// /quote/ is its second page: the price list and its bag alone, without the flight, so it opens at once.
export default defineConfig({
  root: 'home',
  plugins: [homeWords(), flightAhead()],
  cacheDir: '../node_modules/.vite-home',
  build: {
    outDir: '../dist',
    // the site build empties dist first; this one only adds the home and its files
    emptyOutDir: false,
    // three.js and the whole road in one file; the big models lie in public/home/shapes and load when their stop is near
    chunkSizeWarningLimit: 1600,
    rollupOptions: { input: { index: 'home/index.html', quote: 'home/quote/index.html' } },
  },
})
