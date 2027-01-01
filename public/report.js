// "Report a problem": the one form every page of the site opens. The browser fetches it when the button is pressed
// (home/lib/report.js). It sends the words, an address if one was typed and the page's path to /api/report, and nothing else.
// The colors are fixed, because the home's own change with the scene behind it. The typeface is the page's.
const STYLE = `
.kb-report { box-sizing: border-box; width: min(460px, calc(100vw - 32px)); max-width: none; max-height: calc(100dvh - 32px); margin: auto; padding: 22px; overflow: auto; overscroll-behavior: contain; border: 1px solid rgb(160 182 235 / 0.28); border-radius: 20px; background: #0d1326; color: #f3efe7; color-scheme: dark; font-size: 16px; line-height: 1.5; text-align: left; touch-action: manipulation; }
.kb-report::backdrop { background: rgb(2 3 8 / 0.7); }
.kb-report * { box-sizing: border-box; }
.kb-report h2 { margin: 0 0 16px; font: inherit; font-size: 24px; font-weight: 650; line-height: 1.2; letter-spacing: -0.02em; text-transform: none; color: inherit; }
.kb-report form { position: static; margin: 0; }
.kb-report label { display: block; margin: 0 0 16px; font-size: 15px; font-weight: 550; }
.kb-report :is(textarea, input) { display: block; width: 100%; min-height: 44px; margin: 6px 0 0; padding: 10px 12px; border: 1px solid #7d88a6; border-radius: 12px; background: #070a14; color: inherit; font: inherit; font-size: 16px; font-weight: 400; -webkit-user-select: text; user-select: text; }
.kb-report textarea { resize: vertical; }
.kb-report .kb-hp { position: absolute; left: -9999px; width: 1px; height: 1px; overflow: hidden; }
.kb-report p { max-width: none; margin: 0 0 16px; font: inherit; color: inherit; }
.kb-report p:empty { margin: 0; }
.kb-report .kb-acts { display: flex; flex-wrap: wrap; gap: 10px; }
.kb-report button { min-height: 44px; padding: 0 22px; border: 1px solid #f3efe7; border-radius: 999px; background: none; color: #f3efe7; font: inherit; font-weight: 600; line-height: 1; cursor: pointer; }
.kb-report .kb-send { background: #f3efe7; color: #070a14; }
.kb-report button:disabled { opacity: 0.6; cursor: default; }
.kb-report :focus-visible { outline: 3px solid #f0b44c; outline-offset: 2px; }`

const FORM = `
<h2 id="kb-report-title">Report a problem</h2>
<form>
  <label>What went wrong?<textarea name="text" rows="5" maxlength="1000" required></textarea></label>
  <label>Email, only if you want a reply<input name="email" type="email" maxlength="254" autocomplete="email"></label>
  <div class="kb-hp" aria-hidden="true"><label>Website<input name="website" tabindex="-1" autocomplete="off"></label></div>
  <p role="status"></p>
  <div class="kb-acts"><button class="kb-send">Send</button><button type="button" data-close>Close</button></div>
</form>`

const ANSWERS = { 200: 'Thanks. I read every one of these.', 429: 'That is all I can take in one day. Please try again tomorrow.' }

let dialog

/** Closed before it was sent, it keeps what was typed for the next press. */
export function open() {
  dialog ??= build()
  dialog.showModal()
}

function build() {
  const made = document.createElement('dialog')
  made.className = 'kb-report'
  made.setAttribute('aria-labelledby', 'kb-report-title')
  // the pages with their own scroll leave these alone: the classic home's smooth scroll and the race's
  made.setAttribute('data-lenis-prevent', '')
  made.setAttribute('data-native-scroll', '')
  made.innerHTML = `<style>${STYLE}</style>${FORM}`
  document.body.append(made)
  const form = made.querySelector('form')
  const note = made.querySelector('p')
  const send = made.querySelector('.kb-send')
  const close = made.querySelector('[data-close]')
  // the race drives with the letters, and an open menu listens for Escape
  for (const type of ['keydown', 'keyup']) made.addEventListener(type, (event) => event.stopPropagation())
  close.addEventListener('click', () => made.close())
  form.addEventListener('submit', async (event) => {
    event.preventDefault()
    if (send.disabled) return
    send.disabled = true
    note.textContent = 'Sending'
    const status = await post(Object.fromEntries(new FormData(form)))
    send.disabled = false
    note.textContent = ANSWERS[status] ?? "That didn't send. Please try again."
    if (status !== 200) return
    for (const part of form.querySelectorAll('label, .kb-hp, .kb-send')) part.remove()
    close.focus()
    made.addEventListener('close', () => { made.remove(); dialog = undefined }, { once: true })
  })
  return made
}

/** The answer's status, or 0 when there was none. */
async function post(fields) {
  try {
    const response = await fetch('/api/report', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ ...fields, page: location.pathname }),
      signal: AbortSignal.timeout(20_000),
    })
    return response.status
  } catch {
    return 0
  }
}
