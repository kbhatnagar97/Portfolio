// POST /api/report: "Report a problem" (public/report.js). The site keeps nothing, so the note goes straight to the owner's
// private dashboard, which mails it to him. No address and no mail code here: this repository is public.
const DASHBOARD = 'https://apps.kshitijbhatnagar.com/report'
const APP = 'portfolio'
const TIMEOUT_MS = 3000

const MOST_BYTES = 20_000
const MOST_TEXT = 1000
const MOST_EMAIL = 254
const MOST_LINKS = 3
const EMAIL = /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/
const LINK = /(?:https?:\/\/|www\.)\S+/gi

// counted in this copy of the function alone and forgotten with it, which slows a flood down. The dashboard has the last word
const DAY_MS = 24 * 60 * 60_000
const A_DAY = 10
const A_DAY_FOR_ALL = 300
const ALL = 'all'
let counts = new Map()
let countedFrom = 0

const mayAsk = (caller, now = Date.now()) => {
  if (now - countedFrom > DAY_MS) [counts, countedFrom] = [new Map(), now]
  const mine = counts.get(caller) ?? 0
  const all = counts.get(ALL) ?? 0
  if (mine >= A_DAY || all >= A_DAY_FOR_ALL) return false
  counts.set(caller, mine + 1)
  counts.set(ALL, all + 1)
  return true
}

const MOST_PAGE = 80
const MOST_SEGMENT = 24
const LOOKS_LIKE_ID = /^\d{4,}$|^(?=.*\d)(?=.*[a-z])[a-z0-9_-]{10,}$/

/** The path alone, in small letters, with anything that is not plainly the name of a page turned into "*". */
export const cleanPage = (value) => {
  if (typeof value !== 'string' || !value.startsWith('/') || value.length > 2000) return ''
  const page = value
    .split(/[?#]/)[0]
    .toLowerCase()
    .split('/')
    .map((part) => (part.length > MOST_SEGMENT || /[^a-z0-9._-]/.test(part) || LOOKS_LIKE_ID.test(part) ? '*' : part))
    .join('/')
  return page.length > MOST_PAGE ? '' : page
}

// line breaks stay, every other control character goes
const cleanText = (value) => (typeof value === 'string' ? value.replace(/\r\n?/g, '\n').replace(/[^\P{Cc}\n]/gu, ' ').trim() : '')

const answer = (status) => Response.json({ ok: status === 200 }, { status, headers: { 'cache-control': 'private, no-store' } })

const isOurs = (request) => {
  const host = request.headers.get('x-forwarded-host') ?? request.headers.get('host')
  try {
    return new URL(request.headers.get('origin') ?? '').host === host
  } catch {
    return false
  }
}

/** True only when the dashboard took it. One log line when it did not, without a word of the note. */
const hand = async (report) => {
  try {
    const response = await fetch(DASHBOARD, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'user-agent': APP },
      body: JSON.stringify({ app: APP, report }),
      redirect: 'error',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
    if (response.status === 202) return true
    console.error(`report: not taken, ${response.status}`)
  } catch (error) {
    console.error(`report: not sent, ${error instanceof Error ? error.name : typeof error}`)
  }
  return false
}

export async function POST(request) {
  if (!isOurs(request) || !request.headers.get('content-type')?.startsWith('application/json')) return answer(403)
  let fields
  try {
    const body = await request.text()
    fields = body.length > MOST_BYTES ? null : JSON.parse(body)
  } catch {
    fields = null
  }
  if (typeof fields !== 'object' || fields === null) return answer(400)
  const text = cleanText(fields.text)
  const email = typeof fields.email === 'string' ? fields.email.trim() : ''
  if (text.length > MOST_TEXT || (email && (email.length > MOST_EMAIL || !EMAIL.test(email)))) return answer(400)
  // a robot fills in the field nobody can see, or pastes a heap of links. It is thanked like anybody else
  if (fields.website || !text || (text.match(LINK) ?? []).length > MOST_LINKS) return answer(200)
  const caller = request.headers.get('x-real-ip') ?? request.headers.get('x-forwarded-for')?.split(',')[0].trim() ?? 'unknown'
  if (!mayAsk(caller)) return answer(429)
  return answer((await hand({ t: Math.floor(Date.now() / 1000), page: cleanPage(fields.page), text, email })) ? 200 : 502)
}
