// "Report a problem": the button on every page, its form (public/report.js) and the function that passes the note on (api/report.js).
// Run: node --test home/lib/report.test.mjs
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { cleanPage, POST } from '../../api/report.js'
import { REPORT, reportButton } from './report.js'

const ROOT = new URL('../../', import.meta.url)
const read = (path) => readFileSync(new URL(path, ROOT), 'utf8')
const files = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], { cwd: ROOT, encoding: 'utf8' }).trim().split('\n').filter((path) => existsSync(new URL(path, ROOT)))

// #region The button
// every HTML file that ships, and where its button is written
const ENTRIES = {
  'home/index.html': ['home/voyage/menu.js', 'home/voyage/pages/html.js', 'home/voyage/plain.js'],
  'home/quote/index.html': ['src/html/quote.ts'],
  'classic/index.html': ['src/site/sections/Contact.tsx', 'src/site/sections/Nav.tsx'],
  'race/index.html': ['src/journey/finish/Footer.tsx', 'src/journey/sections/Nav.tsx'],
  'race/vegas/index.html': ['src/race/content/render.ts', 'src/race/app/hud/PauseMenu.tsx'],
  'race/monaco/index.html': ['src/race/content/render.ts', 'src/race/app/hud/PauseMenu.tsx'],
}
const BUTTON = /reportButton\(['")]|onClick=\{openReport\}|'click', openReport\)/

test('every HTML file that ships has the button', () => {
  const shipped = files.filter((path) => path.endsWith('.html') && !path.startsWith('home/tools/'))
  assert.deepEqual(shipped.sort(), Object.keys(ENTRIES).sort(), 'a new page needs its button, and a line here')
  for (const [page, places] of Object.entries(ENTRIES)) for (const place of places) assert.match(read(place), BUTTON, `${page}: ${place}`)
  for (const page of ['race/vegas/index.html', 'race/monaco/index.html']) assert.ok(read(page).includes('<!--race-footer-->'), page)
  assert.ok(read('home/quote/index.html').includes('<!--report-->'))
})

test('every page written at build time has the site footer, which has the button', () => {
  assert.match(read('src/html/shell.ts').split('export const siteFooter')[1].split('</footer>')[0], BUTTON)
  const pages = files.filter((path) => /^src\/.*\.ts$/.test(path) && /<!DOCTYPE html>/i.test(read(path)))
  assert.deepEqual(pages.sort(), ['src/html/not-found.ts', 'src/html/shell.ts'])
  for (const path of pages) assert.ok(read(path).includes('${siteFooter('), path)
})

test('the button fetches the form on the press and not before, and nothing of it floats', () => {
  assert.match(reportButton('pill'), /^<button class="pill" type="button" data-report onclick="import\('\/report\.js'\)[^"]+">Report a problem<\/button>$/)
  assert.equal(REPORT, 'Report a problem')
  for (const path of files.filter((one) => /\.(html|ts|tsx|js)$/.test(one) && one !== 'home/lib/report.js')) assert.ok(!/src=["']\/report\.js/.test(read(path)), path)
  for (const path of files.filter((one) => /\.(css|scss)$/.test(one))) for (const [, rule] of read(path).matchAll(/report[^{}]*\{([^}]*)\}/g)) assert.doesNotMatch(rule, /position:\s*(fixed|sticky)/, path)
  assert.doesNotMatch(read('public/report.js'), /addEventListener\('(scroll|resize)'/)
})
// #endregion

test('the privacy page says that I may write back, and what the dashboard keeps of it', () => {
  const privacy = read('src/html/privacy.ts')
  for (const said of ['I may write back to it by email', 'without names or your words', 'a one way code of your address']) assert.ok(privacy.includes(said), said)
})

// #region The form, in as much of a browser as it touches
test('a failed send keeps the words and says so; a good one says thanks', async () => {
  const sent = [], dialogs = []
  let status = 0
  class Part {
    textContent = ''; disabled = false; shown = 0; parts = {}; heard = {}
    addEventListener(name, act) { this.heard[name] = act }
    hear(name, event = { preventDefault() {} }) { return this.heard[name]?.(event) }
    querySelector(name) { return (this.parts[name] ??= new Part()) }
    querySelectorAll() { return [new Part()] }
    showModal() { this.shown += 1 }
    setAttribute() {}
    append() {}
    focus() {}
    close() { this.hear('close') }
    remove() { this.removed = true }
  }
  Object.assign(globalThis, {
    document: { createElement: () => (dialogs.push(new Part()), dialogs.at(-1)), body: new Part() },
    location: { pathname: '/about/' },
    FormData: class { *[Symbol.iterator]() { yield ['text', 'It broke'] } },
  })
  const before = globalThis.fetch
  globalThis.fetch = async (url, { body }) => { sent.push([url, JSON.parse(body)]); if (!status) throw new TypeError('offline'); return { status } }
  const { open } = await import('../../public/report.js')
  open()
  const [dialog] = dialogs, form = dialog.querySelector('form'), note = dialog.querySelector('p')
  for (status of [0, 502, 400]) {
    await form.hear('submit')
    assert.deepEqual([note.textContent, dialog.querySelector('.kb-send').disabled, dialog.removed], ["That didn't send. Please try again.", false, undefined])
  }
  dialog.close()
  open()
  assert.deepEqual([dialogs.length, dialog.shown], [1, 2], 'closed unsent, the same form comes back with its words')
  let kept = false
  dialog.hear('keydown', { stopPropagation: () => (kept = true) })
  assert.ok(kept, 'letters typed here never drive the car')
  status = 200
  await form.hear('submit')
  assert.equal(note.textContent, 'Thanks. I read every one of these.')
  assert.deepEqual(sent.at(-1), ['/api/report', { text: 'It broke', page: '/about/' }])
  dialog.close()
  open()
  assert.equal(dialogs.length, 2)
  globalThis.fetch = before
})
// #endregion

// #region The function
const ask = (body, headers = {}) =>
  POST(new Request('https://kshitijbhatnagar.com/api/report', {
    method: 'POST',
    headers: { origin: 'https://kshitijbhatnagar.com', host: 'kshitijbhatnagar.com', 'x-forwarded-host': 'kshitijbhatnagar.com', 'content-type': 'application/json', 'x-real-ip': '203.0.113.9', ...headers },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  }))

const withDashboard = async (answer, work) => {
  const before = [globalThis.fetch, console.error], calls = [], lines = []
  globalThis.fetch = async (url, init) => { calls.push({ url, init, body: JSON.parse(init.body) }); return answer() }
  console.error = (...line) => lines.push(line.join(' '))
  try { await work(calls, lines) } finally { [globalThis.fetch, console.error] = before }
}
const taken = () => new Response(null, { status: 202 })

test('a note goes to the dashboard whole, with the path cleaned, and only a 202 counts as sent', async () => {
  await withDashboard(taken, async (calls) => {
    assert.equal((await ask({ text: ' It <b>broke</b>\r\nhere\u0000 ', email: 'reply@example.com', page: '/About/?x=me@example.com#y', website: '' })).status, 200)
    const [{ url, init, body }] = calls
    assert.equal(url, 'https://apps.kshitijbhatnagar.com/report')
    assert.deepEqual([init.method, init.redirect, init.headers['user-agent']], ['POST', 'error', 'portfolio'])
    assert.ok(Math.abs(body.report.t - Date.now() / 1000) < 5)
    assert.deepEqual(body, { app: 'portfolio', report: { t: body.report.t, page: '/about/', text: 'It <b>broke</b>\nhere', email: 'reply@example.com' } })
  })
  for (const answer of [() => new Response(null, { status: 200 }), () => new Response('broke', { status: 500 }), () => Promise.reject(new TypeError('It broke'))])
    await withDashboard(answer, async (calls, lines) => {
      assert.equal((await ask({ text: 'It broke' }, { 'x-real-ip': `${Math.random()}` })).status, 502)
      assert.equal(lines.length, 1)
      assert.doesNotMatch(lines[0], /broke/)
    })
})

test('a filled hidden field, no words and a heap of links are thanked and go nowhere', async () => {
  await withDashboard(taken, async (calls) => {
    for (const body of [{ text: 'x', website: 'spam' }, { text: '  ' }, {}, { text: 'https://a.example www.b.example http://c.example https://d.example' }]) assert.equal((await ask(body)).status, 200)
    assert.equal(calls.length, 0)
  })
})

test('another site, another kind of body and too much of anything are refused', async () => {
  await withDashboard(taken, async (calls) => {
    for (const headers of [{ origin: 'https://example.com' }, { origin: 'null' }, { 'content-type': 'text/plain' }]) assert.equal((await ask({ text: 'x' }, headers)).status, 403)
    for (const body of ['{', 'null', '"x"', { text: 'x'.repeat(1001) }, { text: 'x', email: 'nobody' }, { text: 'x', more: 'x'.repeat(20_000) }]) assert.equal((await ask(body)).status, 400)
    assert.equal(calls.length, 0)
  })
})

test('ten a day from one address', async () => {
  await withDashboard(taken, async () => {
    for (let n = 0; n < 10; n++) assert.equal((await ask({ text: 'x' }, { 'x-real-ip': 'one' })).status, 200)
    assert.equal((await ask({ text: 'x' }, { 'x-real-ip': 'one' })).status, 429)
    assert.equal((await ask({ text: 'x' }, { 'x-real-ip': 'two' })).status, 200)
  })
})

test('the page is the path alone, with ids and anything odd starred', () => {
  const cases = { '/': '/', '/Projects/Habit-Tracker/': '/projects/habit-tracker/', '/case-studies/drawing-transmittal/': '/case-studies/drawing-transmittal/', '/404?x=1': '/404', '/a/123456': '/a/*', '/a/a1b2c3d4e5f6': '/a/*', '/me@example.com': '/*', [`/${'x'.repeat(25)}`]: '/*', [`/${'abcdefghi/'.repeat(9)}`]: '', about: '' }
  for (const [given, cleaned] of Object.entries(cases)) assert.equal(cleanPage(given), cleaned, given)
  assert.equal(cleanPage(undefined), '')
})

test('nothing in the way of /api/report, no address of his in the new files', () => {
  const { rewrites, redirects } = JSON.parse(read('vercel.json'))
  for (const { source, has } of [...rewrites, ...redirects]) assert.ok(has || !/^\/(:path|\(|api)/.test(source), source)
  for (const path of ['api/report.js', 'public/report.js', 'home/lib/report.js']) assert.doesNotMatch(read(path), /[\w.]+@[\w.]+\.\w/, path)
  assert.deepEqual(files.filter((path) => path.startsWith('api/')), ['api/report.js'], 'every file in api/ becomes a function')
})
// #endregion
