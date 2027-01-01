// Usage: node scripts/seo/check.mjs <distDir>. Asserts the crawlable identity and SEO contract on a built site.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { extname, join, relative } from 'node:path'
import { gzipSync } from 'node:zlib'

const dist = process.argv[2]
if (!dist || !existsSync(join(dist, 'index.html'))) {
  console.error('usage: node scripts/seo/check.mjs <distDir>')
  process.exit(2)
}

const SITE = 'https://kshitijbhatnagar.com'
const CV = '/kshitij-bhatnagar-cv.pdf'
const content = (name) => JSON.parse(readFileSync(new URL(`../../src/content/${name}.json`, import.meta.url), 'utf8'))
const profile = content('profile')
const credentials = content('credentials')
const automations = content('automations')

const walk = (dir) => readdirSync(dir).flatMap((f) => (statSync(join(dir, f)).isDirectory() ? walk(join(dir, f)) : [join(dir, f)]))
const files = walk(dist)
const htmlFiles = files.filter((f) => f.endsWith('.html'))
const read = (f) => readFileSync(f, 'utf8')

const decode = (s) =>
  s
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&amp;/g, '&')
const visible = (html) =>
  decode(
    html
      .replace(/<head[\s\S]*?<\/head>/i, ' ')
      .replace(/<(script|style|noscript)[\s\S]*?<\/\1>/gi, ' ')
      .replace(/<!--[\s\S]*?-->/g, '')
      .replace(/<[^>]+>/g, ' '),
  )
    .replace(/\s+/g, ' ')
    .trim()
const textOf = (fragment) => decode(fragment.replace(/<!--[\s\S]*?-->/g, '').replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim()

let failed = 0
const check = (ok, label, detail = '') => {
  if (!ok) failed++
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${!ok && detail ? `\n      ${detail}` : ''}`)
}

const readIf = (...path) => (existsSync(join(dist, ...path)) ? read(join(dist, ...path)) : '')
const home = read(join(dist, 'index.html'))
const homeText = visible(home)
const aboutFile = join(dist, 'about', 'index.html')
const aboutHtml = readIf('about', 'index.html')
const aboutText = visible(aboutHtml)
const automationsFile = join(dist, 'automations', 'index.html')
const automationsHtml = readIf('automations', 'index.html')

check(/<article id="first-words">\s*<h1/.test(home), 'the home has its words without JavaScript')
const classic = readIf('classic', 'index.html')
check(/<div id="root">\s*<[^/]/.test(classic) && classic.includes('content="noindex, follow"'), 'the classic home is prerendered and stays out of search')

const h1 = home.match(/<h1[^>]*>([\s\S]*?)<\/h1>/)?.[1]
check(h1 !== undefined && textOf(h1) === profile.name, `home h1 reads "${profile.name}"`, `got "${h1 && textOf(h1)}"`)

check(homeText.includes(profile.role), `home shows the role "${profile.role}"`)
check(homeText.includes(profile.location), `home shows "${profile.location}"`)
for (const l of profile.links) check(home.includes(`href="${l.href}"`), `home links ${l.label}`)
check(home.includes('href="/about/"'), 'home links /about/')
check(!!aboutHtml, 'about/index.html exists')
check(!!automationsHtml, 'automations/index.html exists')

const llms = readIf('llms.txt')
const llmsFull = readIf('llms-full.txt')
check(!!llms && !!llmsFull, 'llms.txt and llms-full.txt exist')
// the closing bracket keeps /race/ from passing on the longer game addresses
const llmsMissing = [CV, '/automations/', '/race/', '/race/vegas/', '/race/monaco/'].filter((p) => !llms.includes(`${SITE}${p})`))
check(llmsMissing.length === 0, 'llms.txt links the CV, /automations/, the race and both games', llmsMissing.join(', '))

// the home draws its button in the menu with its own script, so its page carries none
const silent = htmlFiles.filter((f) => f !== join(dist, 'index.html') && !read(f).includes('Report a problem')).map((f) => relative(dist, f))
check(silent.length === 0 && existsSync(join(dist, 'report.js')), 'every page has its "Report a problem" button, and its form exists', silent.join(', '))

const missing = new Set()
for (const f of htmlFiles)
  for (const [, p] of read(f).matchAll(/href="(\/(?:projects|case-studies)\/[^"#?]*)"/g))
    if (!existsSync(join(dist, p.endsWith('/') ? `${p}index.html` : p))) missing.add(`${p} (from ${relative(dist, f)})`)
check(missing.size === 0, 'every /projects/ and /case-studies/ link resolves to a dist file', [...missing].join(', '))

const nodes = (data) => (Array.isArray(data) ? data : data['@graph'] ?? [data])
const ldBlocks = (html) => [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => m[1])
// every JSON-LD node of a page; a block that does not parse is reported once below
const ldOf = (html) =>
  ldBlocks(html).flatMap((body) => {
    try {
      return nodes(JSON.parse(body))
    } catch {
      return []
    }
  })
const badJson = []
for (const f of htmlFiles)
  for (const body of ldBlocks(read(f)))
    try {
      JSON.parse(body)
    } catch (e) {
      badJson.push(`${relative(dist, f)}: ${e.message}`)
    }
check(badJson.length === 0, 'every JSON-LD block parses', badJson.join('; '))
// the FAQ only restated the pages, so it went (content lane, v4)
const faqPages = htmlFiles.filter((f) => ldOf(read(f)).some((n) => n['@type'] === 'FAQPage')).map((f) => relative(dist, f))
check(faqPages.length === 0, 'no page carries FAQPage JSON-LD', faqPages.join(', '))

const personOf = (html) => ldOf(html).find((n) => n['@type'] === 'Person' && n['@id'] === `${SITE}/#person`)
const staleJob = Object.entries({ home, about: aboutHtml })
  .filter(([, html]) => personOf(html)?.jobTitle !== profile.role || personOf(html)?.worksFor?.name !== profile.company)
  .map(([name]) => name)
check(staleJob.length === 0, `the Person JSON-LD on the home and /about/ says ${profile.role} at ${profile.company}`, staleJob.join(', '))

const longTitles = htmlFiles
  .map((f) => [relative(dist, f), decode(read(f).match(/<title>([\s\S]*?)<\/title>/)?.[1] ?? '')])
  .filter(([, t]) => !t || t.length > 65)
check(longTitles.length === 0, 'every title is present and 65 chars or less', longTitles.map(([f, t]) => `${f}: ${t.length}`).join(', '))
const desc = decode(home.match(/<meta name="description" content="([^"]*)"/)?.[1] ?? '')
check(desc.length > 0 && desc.length <= 160, `home meta description is 160 chars or less (${desc.length})`)

const count = (s) => (s.match(/HashedIn/g) ?? []).length
check(count(homeText) === 1, `home visible text names the employer once (${count(homeText)})`)
check(count(aboutText) === 1, `/about/ visible text names the employer once (${count(aboutText)})`)

const dashed = files.filter((f) => /\.(html|txt)$/.test(f) && /[–—]/.test(read(f))).map((f) => relative(dist, f))
check(dashed.length === 0, 'no en or em dashes in HTML or txt files', dashed.join(', '))

// the site is public, so nothing built may carry a path from the machine that built it
const local = files.filter((f) => /\.(html|txt|xml|js|css|json)$/.test(f) && /\/Users\/|\/private\/(tmp|var)\/|\/var\/folders\/|\.agent\//.test(read(f))).map((f) => relative(dist, f))
check(local.length === 0, 'no local file paths in built files', local.join(', '))

const sitemap = existsSync(join(dist, 'sitemap.xml')) ? read(join(dist, 'sitemap.xml')) : ''
const locs = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1])
// vercel.json rewrites serve these paths from another deployment, so they have no file in dist
const rewrites = new Set(JSON.parse(readFileSync(new URL('../../vercel.json', import.meta.url), 'utf8')).rewrites?.map((r) => r.source) ?? [])
const deadLocs = locs.filter((u) => {
  const p = u.replace(SITE, '')
  return !rewrites.has(p) && !existsSync(join(dist, p.endsWith('/') ? `${p}index.html` : p))
})
check(locs.length > 0 && deadLocs.length === 0, `every sitemap URL exists in dist (${locs.length})`, deadLocs.join(', '))

// /about/ says each fact once and names Kshitij, the role and the employer where crawlers and AI assistants look first
const mainText = visible(aboutHtml.match(/<main[^>]*>([\s\S]*?)<\/main>/)?.[1] ?? '')
const opening = mainText.split(' ').slice(0, 100).join(' ')
const unnamed = [profile.name, profile.role, profile.company].filter((s) => !opening.includes(s))
check(unnamed.length === 0, '/about/ names Kshitij, the role and the employer in the first 100 words of <main>', unnamed.join(', '))
const seen = new Map()
for (const s of aboutText.split(/[.?!]\s/).map((x) => x.trim()).filter((x) => x.length >= 40)) seen.set(s, (seen.get(s) ?? 0) + 1)
const repeated = [...seen].filter(([, n]) => n > 1).map(([s]) => s)
check(repeated.length === 0, '/about/ repeats no sentence of 40 chars or more', repeated.join(' | '))

// the credentials wall: one card per credential, and every card opens its certificate
const wall = aboutHtml.match(/<section[^>]*\sid="credentials"[\s\S]*?<\/section>/)?.[0] ?? ''
const cards = (wall.match(/<li class="cred[\s"]/g) ?? []).length
check(cards === credentials.length, `/about/ #credentials shows every credential (${cards} of ${credentials.length})`)
const unopened = [...aboutHtml.matchAll(/\spopovertarget="([^"]+)"/g)].map((m) => m[1]).filter((id) => !new RegExp(`<[a-z]+\\b[^>]*\\sid="${id}"[^>]*\\spopover[\\s=>]`).test(aboutHtml))
check(unopened.length === 0, 'every popover button on /about/ opens an element that exists', [...new Set(unopened)].join(', '))

// /automations/: one flow card per automation whose graph runs five to seven nodes, a CollectionPage, and a lab link the classic home opens
const flowIssues = automations.flatMap((a) => {
  const card = automationsHtml.match(new RegExp(`<article class="flow" id="${a.id}"[\\s\\S]*?</article>`))?.[0]
  if (!card) return [`${a.id}: no card`]
  const nodes = (card.match(/<li class="graph__n /g) ?? []).length
  return [...(nodes >= 5 && nodes <= 7 ? [] : [`${a.id}: ${nodes} nodes`]), ...(card.includes(`href="/classic/?lab=${a.id}"`) ? [] : [`${a.id}: no lab link`])]
})
check(/<h1[^>]*>/.test(automationsHtml) && flowIssues.length === 0, `/automations/ has an h1 and a card with a five to seven node graph and a lab link per automation (${automations.length})`, flowIssues.join(', '))
const automationsTypes = new Set(ldOf(automationsHtml).map((n) => n['@type']))
check(['CollectionPage', 'BreadcrumbList'].every((t) => automationsTypes.has(t)) && !!personOf(automationsHtml), '/automations/ carries CollectionPage and BreadcrumbList JSON-LD with the Person id')

// the project pages carry the playground: decoration only, wired to data that exists
const projectPages = htmlFiles.filter((f) => relative(dist, f).startsWith('projects'))
const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr'])
const attr = (tag, name) => tag.match(new RegExp(`\\s${name}="([^"]*)"`))?.[1]
const imgIssues = []
for (const f of [aboutFile, automationsFile, ...projectPages].filter(existsSync))
  for (const [tag] of read(f).matchAll(/<img\b[^>]*>/g)) if (!attr(tag, 'width') || !attr(tag, 'height')) imgIssues.push(`${relative(dist, f)}: ${attr(tag, 'src')}`)
check(imgIssues.length === 0, 'every image on the about, automations and project pages has width and height', imgIssues.join(', '))
check(!/\/assets\/play-/.test(aboutHtml + automationsHtml), 'the about and automations pages load no playground')

const hostIssues = []
const playIssues = []
for (const f of projectPages) {
  const html = read(f)
  const name = relative(dist, f)
  for (const m of html.matchAll(/<[a-z]+\b[^>]*\sdata-play(?:-band)?(?=[\s=>])[^>]*>/g)) {
    if (!m[0].includes('aria-hidden="true"')) hostIssues.push(`${name}: host without aria-hidden`)
    if (!/^<\//.test(html.slice(m.index + m[0].length))) hostIssues.push(`${name}: host is not empty`)
  }
  for (const [tag] of html.matchAll(/<canvas\b[^>]*>/g)) if (!tag.includes('aria-hidden="true"')) hostIssues.push(`${name}: canvas without aria-hidden`)

  const scripts = [...html.matchAll(/<script type="module" src="(\/assets\/play-[^"]+)"><\/script>/g)].map((m) => m[1])
  if (scripts.length !== 1 || !existsSync(join(dist, scripts[0]))) playIssues.push(`${name}: ${scripts.length} play scripts`)
  const blocks = [...html.matchAll(/<script type="application\/json" id="play-data">([\s\S]*?)<\/script>/g)]
  let data
  try {
    data = blocks.length === 1 ? JSON.parse(blocks[0][1]) : undefined
  } catch {
    data = undefined
  }
  if (data?.v !== 1 || !data.sets) {
    playIssues.push(`${name}: ${blocks.length} play-data blocks, or one that does not parse to v 1`)
    continue
  }
  // walk the tags so every chip and wave is checked against the set of the section it sits in
  const stack = [{ tag: '', set: undefined }]
  const markup = html.replace(/<(script|style)[\s\S]*?<\/\1>/gi, '').replace(/<!--[\s\S]*?-->/g, '')
  for (const [tag, close, tagName] of markup.matchAll(/<(\/?)([a-z][a-z0-9]*)\b[^>]*>/gi)) {
    const t = tagName.toLowerCase()
    if (close) {
      while (stack.length > 1 && stack.pop().tag !== t);
      continue
    }
    const own = attr(tag, 'data-play-set')
    const set = own ?? stack[stack.length - 1].set
    const bandKey = attr(tag, 'data-play-band')
    for (const key of [own, bandKey]) if (key !== undefined && !data.sets[key]) playIssues.push(`${name}: no set "${key}"`)
    const tileName = attr(tag, 'data-play-tile')
    if (tileName !== undefined && !data.sets[set]?.tiles.some((x) => x.t === decode(tileName))) playIssues.push(`${name}: tile "${tileName}" is not in set "${set}"`)
    const wave = attr(tag, 'data-play-wave')
    if (wave !== undefined && !data.sets[set]?.tiles.some((x) => x.wave === wave)) playIssues.push(`${name}: wave "${wave}" has no tiles in set "${set}"`)
    if (!VOID.has(t) && !tag.endsWith('/>')) stack.push({ tag: t, set })
  }
}
check(projectPages.length > 1 && hostIssues.length === 0, `playground hosts are empty and aria-hidden (${projectPages.length} pages)`, hostIssues.join(', '))
check(playIssues.length === 0, 'project pages load one play script with matching play data', playIssues.slice(0, 8).join(', '))
check(!home.includes('/assets/play-'), 'home does not load the playground')
const lost = [...home.matchAll(/\s(?:src|href)="(\/assets\/[^"]+)"/g)].map((m) => m[1]).filter((u) => !existsSync(join(dist, u)))
check(lost.length === 0 && !home.includes('{{') && existsSync(join(dist, 'home', 'media')), 'the home finds its script, styles and films, and no placeholder is left', lost.join(', '))

// case studies: static pages emitted from src/cases, one case script each, readable without the home or the playground
const overviewFile = join(dist, 'case-studies', 'index.html')
const overviewHtml = existsSync(overviewFile) ? read(overviewFile) : ''
const caseFiles = htmlFiles.filter((f) => /^case-studies[/\\][^/\\]+[/\\]index\.html$/.test(relative(dist, f)))
const casePages = [...caseFiles, ...(overviewHtml ? [overviewFile] : [])]
const slugOf = (f) => relative(join(dist, 'case-studies'), f).split(/[/\\]/)[0]
check(!!overviewHtml && caseFiles.length > 0, `case-studies/index.html and the case pages exist (${caseFiles.length} cases)`)
check(home.includes('href="/case-studies/"'), 'home links /case-studies/')
const unlisted = caseFiles.map(slugOf).filter((s) => !overviewHtml.includes(`href="/case-studies/${s}/"`))
check(unlisted.length === 0, 'the overview links every case page', unlisted.join(', '))

const mediaMissing = new Set()
for (const f of htmlFiles)
  for (const [, , value] of read(f).matchAll(/\s(src|href|data-src|data-poster|srcset)="([^"]*)"/g))
    for (const u of value.split(',').map((x) => x.trim().split(/\s+/)[0]))
      if (/^\/case-studies\/[^/]+\/media\//.test(u) && !existsSync(join(dist, decodeURIComponent(u)))) mediaMissing.add(`${u} (from ${relative(dist, f)})`)
check(mediaMissing.size === 0, 'every case media src and href exists in dist', [...mediaMissing].join(', '))

const caseIssues = []
const ldIssues = []
for (const f of casePages) {
  const html = read(f)
  const name = relative(dist, f)
  const scripts = [...html.matchAll(/<script type="module"[^>]*\ssrc="([^"]+)"/g)].map((m) => m[1])
  if (scripts.length !== 1 || !/^\/assets\/case-[\w-]+\.js$/.test(scripts[0])) caseIssues.push(`${name}: module scripts ${scripts.join(' ') || 'none'}`)
  if (html.includes('/assets/play-')) caseIssues.push(`${name}: loads the playground`)
  for (const [, u] of html.matchAll(/\s(?:href|src)="(\/assets\/[^"]+)"/g)) if (!existsSync(join(dist, u))) caseIssues.push(`${name}: ${u} is missing`)
  for (const [tag] of html.matchAll(/<img\b[^>]*>/g)) if (!attr(tag, 'width') || !attr(tag, 'height')) caseIssues.push(`${name}: img ${attr(tag, 'src')} has no width or height`)
  for (const [tag] of html.matchAll(/<video\b[^>]*>/g))
    if (/\sposter=/.test(tag) || attr(tag, 'preload') !== 'none') caseIssues.push(`${name}: a video with a poster attribute or without preload="none"`)
  const description = decode(html.match(/<meta name="description" content="([^"]*)"/)?.[1] ?? '')
  if (description.length > 160) caseIssues.push(`${name}: description is ${description.length} chars`)
  const og = html.match(/<meta property="og:image" content="([^"]*)"/)?.[1] ?? ''
  if (og.startsWith(SITE) && !existsSync(join(dist, decodeURIComponent(og.slice(SITE.length))))) caseIssues.push(`${name}: og:image ${og} is missing`)
  const graph = ldOf(html)
  const types = new Set(graph.map((n) => n['@type']))
  const needs = f === overviewFile ? ['CollectionPage', 'BreadcrumbList'] : ['Article', 'BreadcrumbList']
  const lacking = [...needs.filter((t) => !types.has(t)), ...(graph.some((n) => n['@id'] === `${SITE}/#person`) ? [] : ['the Person id'])]
  if (lacking.length) ldIssues.push(`${name}: missing ${lacking.join(', ')}`)
}
check(casePages.length > 0 && caseIssues.length === 0, `case pages load one case script, no playground, sized images, lazy videos, short descriptions (${casePages.length} pages)`, caseIssues.slice(0, 8).join(', '))
check(casePages.length > 0 && ldIssues.length === 0, 'case pages carry Article and BreadcrumbList, the overview CollectionPage, all with the Person id', ldIssues.join(', '))

// metadata can name a place, a camera or a person, and the anonymised case must leak none of it
const METADATA = { '.jpg': ['Exif'], '.jpeg': ['Exif'], '.avif': ['Exif'], '.webp': ['EXIF', 'XMP '], '.png': ['eXIf'] }
const media = files.filter((f) => /case-studies[/\\][^/\\]+[/\\]media[/\\]/.test(f) && extname(f).toLowerCase() in METADATA)
const tagged = media.filter((f) => {
  const bytes = readFileSync(f)
  return [...METADATA[extname(f).toLowerCase()], 'http://ns.adobe.com/xap/1.0/'].some((m) => bytes.includes(m))
})
check(tagged.length === 0, `case media carry no Exif or XMP metadata (${media.length} checked)`, tagged.map((f) => relative(dist, f)).join(', '))

const portraits = files.filter((f) => /images[/\\]kshitij-bhatnagar[^/\\]*\.jpg$/.test(f))
const exif = portraits.filter((f) => readFileSync(f).includes('Exif')).map((f) => relative(dist, f))
check(portraits.length > 0 && exif.length === 0, `portraits carry no Exif (${portraits.length} checked)`, exif.join(', '))

// the race pages are their own build, run after the site build. Each game page carries its own head and the Person,
// stays out of the home, shows the fan line, links home and never the CV. Real brand names are allowed (owner, 2026-12-10); the blocklist keeps the rest.
const FAN_LINE = 'Fan made. Not affiliated with Formula 1, the FIA, any team, driver or sponsor. Trademarks belong to their owners.'
const blocklist = JSON.parse(readFileSync(new URL('./race-blocklist.json', import.meta.url), 'utf8'))
const blocked = [...blocklist.caseSensitive.map((p) => new RegExp(p)), ...blocklist.caseInsensitive.map((p) => new RegExp(p, 'i'))]
check(home.includes('href="/race/"'), 'home links /race/')
check(!/\/assets\/race-/.test(home), 'the home loads no race asset')
const gamePages = [join('race', 'vegas', 'index.html'), join('race', 'monaco', 'index.html')]
check(gamePages.every((p) => existsSync(join(dist, p))), 'both game pages exist (the race build ran after the site build)')
for (const name of gamePages) {
  const html = read(join(dist, name))
  const graph = ldOf(html)
  const issues = []
  const description = decode(html.match(/<meta name="description" content="([^"]*)"/)?.[1] ?? '')
  if (!description || description.length > 160) issues.push(`description is ${description.length} chars`)
  if (!graph.some((n) => n['@type'] === 'Person' && n['@id'] === `${SITE}/#person`)) issues.push('no Person id in the JSON-LD')
  const og = html.match(/<meta property="og:image" content="([^"]+)"/)?.[1] ?? ''
  if (!og.startsWith(SITE) || !existsSync(join(dist, og.slice(SITE.length)))) issues.push(`og:image ${og || 'none'} is not in dist`)
  if ((html.match(/<script type="module"/g) ?? []).length !== 1) issues.push('not one module script')
  if (!/<h1[^>]*>/.test(html)) issues.push('no h1')
  if (!visible(html).includes(FAN_LINE)) issues.push('no fan line in the HTML')
  if (!/href="\/(about\/)?(#[^"]*)?"/.test(html)) issues.push('no link home')
  if (html.includes(CV)) issues.push('links the CV')
  check(issues.length === 0, `${name}: description, Person id, og:image, one module script, h1, fan line, a link home, no CV`, issues.join(', '))
  // gdd 19.3 for the page: its visible text, the templates main.ts shows, the attributes people read and the JSON-LD
  const shown = [
    visible(html),
    // visible() drops noscript, which is what a visitor without JavaScript reads
    ...[...html.matchAll(/<noscript>([\s\S]*?)<\/noscript>/g)].map((m) => visible(m[1])),
    ...[...html.matchAll(/\s(?:alt|title|aria-label|content|placeholder)="([^"]*)"/g)].map((m) => decode(m[1])),
    JSON.stringify(graph),
  ]
  const leaks = blocked.filter((p) => shown.some((s) => p.test(s))).map((p) => p.source)
  check(leaks.length === 0, `${name} shows no blocked word`, leaks.join(', '))
}

// the race journey at /race/: a prerendered React page that leads to both games; three.js only loads on demand
const journey = readIf('race', 'index.html')
const journeyGraph = ldOf(journey)
const journeyH1 = [...journey.matchAll(/<h1[^>]*>([\s\S]*?)<\/h1>/g)].map((m) => textOf(m[1]))
const journeyIssues = [
  [!/<div id="root">\s*<[^/]/.test(journey), '#root is not prerendered'],
  [journeyH1.length !== 1 || journeyH1[0] !== profile.name, `h1 reads "${journeyH1.join('", "')}"`],
  [!journey.includes(`<link rel="canonical" href="${SITE}/race/" />`), 'canonical is not /race/'],
  ...['/race/vegas/', '/race/monaco/', CV].map((p) => [!journey.includes(`href="${p}"`), `no link to ${p}`]),
  [(journey.match(/<script type="module"/g) ?? []).length !== 1, 'not one module script'],
  [/<(?:script|link)\b[^>]*\/assets\/race-three-/.test(journey), 'loads three.js up front'],
  [!journeyGraph.some((n) => n['@type'] === 'Person' && n['@id'] === `${SITE}/#person`), 'no Person id in the JSON-LD'],
  [!journeyGraph.some((n) => n['@type'] === 'BreadcrumbList'), 'no BreadcrumbList'],
].filter(([bad]) => bad).map(([, issue]) => issue)
check(journeyIssues.length === 0, 'race/index.html: prerendered, one h1 with the name, canonical, links both games and the CV, one module script, no three.js up front, Person and BreadcrumbList', journeyIssues.join(', '))
check(existsSync(join(dist, CV)), `${CV} is in dist`)
check(sitemap.includes(`<loc>${SITE}/automations/</loc>`) && aboutHtml.includes('href="/automations/"'), '/automations/ is in the sitemap and the static nav')

// the quote page at /quote/: the whole price list in the HTML with real prices, the same prices in the JSON-LD, found from the home,
// the sitemap and llms.txt, and light enough to open at once on a phone
const { SHELVES, STARTS } = await import(new URL('../../home/shop/catalogue.js', import.meta.url))
// what travels to the phone (compressed) and what the phone has to read (as written)
const QUOTE_BUDGET = { sent: 30 * 1024, read: 90 * 1024 }
const quote = readIf('quote', 'index.html')
const quoteText = visible(quote)
const pounds = (n) => `£${n.toLocaleString('en-GB')}`
const pricesOf = (part) => (part.sizes ?? [part]).map((one) => one.price ?? one.monthly)
const listed = [...STARTS, ...SHELVES.flatMap((shelf) => shelf.parts)]
const quoteH1 = [...quote.matchAll(/<h1[^>]*>([\s\S]*?)<\/h1>/g)]
const quoteDescription = decode(quote.match(/<meta name="description" content="([^"]*)"/)?.[1] ?? '')
const quoteHead = [
  [quoteH1.length !== 1, `${quoteH1.length} h1`],
  [!quote.includes(`<link rel="canonical" href="${SITE}/quote/">`), 'canonical is not /quote/'],
  [!quoteDescription || quoteDescription.length > 160, `description is ${quoteDescription.length} chars`],
  [!/<meta property="og:image" content="[^"]+"/.test(quote) || !quote.includes('name="twitter:card"'), 'no share tags'],
  [quote.includes('{{') || quote.includes('unbuilt'), 'a placeholder or the unbuilt script is left'],
  [!quote.includes('href="/"') || !quote.includes('href="/#work"'), 'no way back to the flight and the work'],
].filter(([bad]) => bad).map(([, issue]) => issue)
check(!!quote && quoteHead.length === 0, 'quote/index.html: one h1, canonical, description, share tags, no placeholder, a way back to the flight and the work', quoteHead.join(', '))

const unpriced = listed.filter((one) => !quoteText.includes(one.name) || !pricesOf(one).every((price) => price > 0 && quoteText.includes(pounds(price)))).map((one) => one.id)
check(listed.length > 100 && unpriced.length === 0, `the quote page shows every start and part with its price without JavaScript (${listed.length})`, unpriced.join(', '))

// offers sit inside catalogs inside the Service, so they are gathered from any depth
const offersIn = (node) => (Array.isArray(node) ? node.flatMap(offersIn) : node && typeof node === 'object' ? [...(node['@type'] === 'Offer' ? [node] : []), ...Object.values(node).flatMap(offersIn)] : [])
const quoteGraph = ldOf(quote)
const offers = offersIn(quoteGraph)
const offerPrices = listed.flatMap(pricesOf).sort((a, b) => a - b)
const offerIssues = [
  [!quoteGraph.some((n) => n['@type'] === 'Service' && n.hasOfferCatalog?.['@type'] === 'OfferCatalog'), 'no Service with an OfferCatalog'],
  [offers.length !== offerPrices.length, `${offers.length} offers for ${offerPrices.length} prices`],
  [offers.some((o) => o.priceCurrency !== 'GBP' || !(o.price > 0)), 'an offer without a price in GBP'],
  [offers.map((o) => o.price).sort((a, b) => a - b).join() !== offerPrices.join(), 'the offers do not carry the prices of the list'],
  [!personOf(quote) || !quoteGraph.some((n) => n['@type'] === 'BreadcrumbList'), 'no Person id or BreadcrumbList'],
].filter(([bad]) => bad).map(([, issue]) => issue)
check(offerIssues.length === 0, `the quote page's JSON-LD is an OfferCatalog with every price in GBP (${offers.length} offers)`, offerIssues.join(', '))

// what the page loads from this site: its scripts, the chunks they import, and its styles
const quoteFiles = new Set([...quote.matchAll(/\s(?:src|href)="(\/assets\/[^"]+\.(?:js|css))"/g)].map((m) => m[1]))
for (const file of quoteFiles) if (file.endsWith('.js') && existsSync(join(dist, file))) for (const [, chunk] of read(join(dist, file)).matchAll(/from\s*"\.\/([^"]+\.js)"/g)) quoteFiles.add(`/assets/${chunk}`)
const quoteLost = [...quoteFiles].filter((file) => !existsSync(join(dist, file)))
const quoteOwn = [...quoteFiles].filter((file) => !quoteLost.includes(file)).map((file) => readFileSync(join(dist, file)))
const quoteBytes = quoteOwn.reduce((sum, file) => sum + file.length, 0)
const quoteSent = quoteOwn.reduce((sum, file) => sum + gzipSync(file).length, 0)
const quoteHeavy = [...quoteFiles].filter((file) => file.endsWith('.js') && !quoteLost.includes(file) && /WebGLRenderer|three\.module/.test(read(join(dist, file))))
const lightIssues = [
  [(quote.match(/<script type="module"/g) ?? []).length !== 1, 'not one module script'],
  [quoteLost.length > 0, `missing ${quoteLost.join(' ')}`],
  [quoteHeavy.length > 0, `three.js in ${quoteHeavy.join(' ')}`],
  [quoteBytes === 0 || quoteBytes > QUOTE_BUDGET.read || quoteSent > QUOTE_BUDGET.sent, `${quoteBytes} bytes of its own JavaScript and CSS, ${quoteSent} compressed`],
].filter(([bad]) => bad).map(([, issue]) => issue)
check(lightIssues.length === 0, `the quote page is light: one module script, no three.js, ${(quoteSent / 1024).toFixed(1)} KB of its own JavaScript and CSS sent (${QUOTE_BUDGET.sent / 1024} at most), ${(quoteBytes / 1024).toFixed(1)} KB as written (${QUOTE_BUDGET.read / 1024} at most)`, lightIssues.join(', '))
check(
  sitemap.includes(`<loc>${SITE}/quote/</loc>`) && llms.includes(`${SITE}/quote/)`) && llmsFull.includes(`${SITE}/quote/)`) && home.includes('href="/quote/"') && aboutHtml.includes('href="/quote/"'),
  '/quote/ is in the sitemap, both llms files, the home and the static nav',
)
const llmsUnpriced = listed.filter((one) => !llmsFull.includes(`- ${one.name}: `)).map((one) => one.id)
check(llmsUnpriced.length === 0 && STARTS.every((start) => llms.includes(`- ${start.name}: ${pounds(start.price)}.`)), 'llms.txt prices every start and llms-full.txt lists every part', llmsUnpriced.join(', '))

// privacy and analytics: every page links the policy, and the tag is on every page or on none, with consent set before config
const unlinked = htmlFiles.filter((f) => !/404\.html$/.test(f) && !read(f).includes('href="/privacy/"')).map((f) => relative(dist, f))
check(existsSync(join(dist, 'privacy', 'index.html')) && unlinked.length === 0, 'privacy/index.html exists and every page links /privacy/', unlinked.join(', '))
const tags = htmlFiles.map((f) => [relative(dist, f), [...read(f).matchAll(/<script>([^<]*googletagmanager\.com\/gtag\/js[\s\S]*?)<\/script>/g)].map((m) => m[1])])
const withTag = tags.filter(([, t]) => t.length > 0)
const badTags = withTag.filter(([, t]) => {
  const at = (needle) => t[0].indexOf(needle)
  return t.length !== 1 || at("gtag('consent','default'") < 0 || at("gtag('consent','default'") > at("gtag('config'") || at("gtag('config'") > at('createElement(\'script\')') || t[0].includes('@')
})
check(withTag.length === 0 || (withTag.length === htmlFiles.length && badTags.length === 0), `the analytics tag is on ${withTag.length ? 'every page, consent defaults first' : 'no page (no measurement ID yet)'}`, withTag.length !== htmlFiles.length ? `${withTag.length} of ${htmlFiles.length} pages` : badTags.map(([f]) => f).join(', '))

console.log(`\n${failed ? `${failed} check(s) failed` : 'all checks passed'}`)
process.exit(failed ? 1 : 0)
