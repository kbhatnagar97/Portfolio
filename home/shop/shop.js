// The shop: the price list brought to life, with a bag beside it. One function, used by /quote/ and by the page inside the flight.
// The HTML of the list is written before this runs (shelves.js). Here it gets its bag, its prices in four currencies and its hands.
import {
  BAG_AT, add, change, currencyOf, emptyBag, fromAddress, given, hangsOn, isEmpty, leftAlone, listText, money, nowGiven, partOf, priceText, restore,
  startOf, takeOut, toAddress, totals, withStart,
} from './bag.js';
import { createGrains } from './grains.js';
import { barHtml, panelHtml, sendHtml, toastHtml } from './panel.js';
import { createRows, namesOf } from './rows.js';

const KEPT_BAG = 'quote-bag', KEPT_MONEY = 'quote-money';
const FLASH = 1400, UNDO = 7000, COUNT_UP = 450; // ms: how long a button says what happened, how long a phone offers to undo a step, how long a total counts
const NARROW = '(max-width: 899px), (max-aspect-ratio: 82/100)'; // below this the bag is a bar at the bottom that opens a sheet
const PAGE = '/quote/';
// on a phone the foot stands at the bottom: the line that says what happened, and under it the bar that opens the bag
const DOCK = `<aside class="bag" aria-label="Your bag"></aside>
  <div class="bag-foot"><div class="toast" hidden></div><button class="bag-bar" type="button" data-do="open-bag" aria-haspopup="dialog"></button></div>
  <dialog class="bag-sheet" aria-label="Your bag"></dialog>
  <div class="say" aria-live="polite"></div>`;
const UNDO_ACT = { do: 'undo', label: 'Undo' };
const plural = (list, one, many) => (list.length > 1 ? many : one);

// while a total counts, it only shows round amounts: £14,400 on the way to £14,450, never £14,417
function roughly(amount, goal) {
  const step = 10 ** Math.max(1, Math.floor(Math.log10(Math.max(goal, 1))) - 2);
  return Math.round(amount / step) * step;
}

// a private window may refuse to remember anything
const kept = (key) => { try { return localStorage.getItem(key); } catch { return null; } };
const keep = (key, value) => { try { if (value) localStorage.setItem(key, value); else localStorage.removeItem(key); } catch { /* then it lives in the address only */ } };

async function copy(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch { return false; }
}

/**
 * Brings the shop inside `host` to life. `dock` is where the bag stands: the flight gives its dialog, because the words there move.
 * `address` keeps the bag in the page's address. Gives back a function that takes everything away again.
 */
export function shop(host, { email, dock = host, address = false } = {}) {
  const root = host.querySelector('#shop');
  if (!root) return () => {};

  const ends = new AbortController(), on = (target, type, heard, more) => target.addEventListener(type, heard, { signal: ends.signal, ...more });
  const still = root.hasAttribute('data-calm') || matchMedia('(prefers-reduced-motion: reduce)').matches;
  const narrow = matchMedia(NARROW);
  const dockEl = Object.assign(document.createElement('div'), { id: 'shop-dock', innerHTML: DOCK });
  dock.append(dockEl);
  const [panel, foot, sheet, sayEl] = dockEl.children, [floater, bar] = foot.children, sendBox = root.querySelector('[data-send]');
  const folds = root.querySelectorAll('.start-more');
  const rows = createRows(root), grains = createGrains(dockEl), flashing = new Map();
  // toast: what just happened and how to take it back. brought: the parts that went in only because another part needed them
  const state = {
    bag: emptyBag(), code: currencyOf(kept(KEPT_MONEY)), draft: {}, asking: null, emptying: false,
    toast: null, toastTimer: 0, askStart: false, toStart: false, sent: false, brought: new Set(),
  };
  let shown = { once: 0, monthly: 0 }, goal = shown, counting = 0;

  // a link with a bag in it wins over the bag this device remembers, which can be brought back
  function firstBag() {
    const mine = fromAddress(kept(KEPT_BAG)), linked = address && location.hash.includes(BAG_AT) ? fromAddress(location.hash) : null;
    if (linked && !isEmpty(mine) && toAddress(mine) !== toAddress(linked)) {
      showToast('This link opened another bag.', [{ do: 'undo', label: 'Bring mine back' }], { bag: mine }, { lasts: 3 * UNDO });
    }
    return linked || mine;
  }

  // ---- what the pieces are told ----

  const choice = (id) => state.bag.parts[id] || state.draft[id] || { count: 1 };
  const linkOf = (bag) => `${location.origin}${PAGE}#${BAG_AT}${toAddress(bag)}`;
  const view = () => ({ ...state, choice, email: email || root.dataset.email, link: linkOf(state.bag) });
  const sumSaid = (bag) => { const sum = priceText(totals(bag, state.code), state.code); return sum ? `The bag is now ${sum}.` : ''; };

  function say(text) {
    sayEl.textContent = '';
    requestAnimationFrame(() => { sayEl.textContent = text; });
  }

  // ---- painting ----

  function keepFocus(box, write) {
    const key = box.contains(document.activeElement) ? document.activeElement.dataset.key : null, body = box.querySelector('.bag-body'), at = body?.scrollTop;
    write();
    if (at) box.querySelector('.bag-body').scrollTop = at;
    if (key) (box.querySelector(`[data-key="${key}"]:not(:disabled)`) || box.querySelector('[data-key="title"]') || box).focus({ preventScroll: true });
  }

  function writeSums() {
    for (const el of dockEl.querySelectorAll('[data-sum]')) {
      const key = el.dataset.sum, arrived = shown === goal, amount = arrived ? goal[key] : goal[key] && roughly(shown[key], goal[key]);
      el.textContent = amount ? money(amount, state.code) : 'Nothing';
      el.toggleAttribute('data-none', !amount);
    }
  }

  // totals count up to their new amount, they do not jump. A total that ends at nothing says so at once
  function countTo(next, from) {
    cancelAnimationFrame(counting);
    goal = next;
    const began = performance.now(), at = (key, near) => (next[key] ? from[key] + (next[key] - from[key]) * near : 0);
    const tick = (now) => {
      const k = Math.min(1, (now - began) / COUNT_UP), near = 1 - (1 - k) ** 3;
      shown = k < 1 ? { once: at('once', near), monthly: at('monthly', near) } : next;
      writeSums();
      if (k < 1) counting = requestAnimationFrame(tick);
    };
    const same = from.once === next.once && from.monthly === next.monthly;
    tick(still || same ? began + COUNT_UP : began);
  }

  function paintToast() {
    const html = toastHtml(state);
    for (const el of [floater, panel.querySelector('.toast')]) if (el) { el.innerHTML = html; el.hidden = !state.toast; }
  }

  function paint(sameMoney = true) {
    const now = view(), sum = totals(now.bag, now.code);
    rows.paint(now);
    root.toggleAttribute('data-ask-start', state.askStart && !now.bag.start);
    keepFocus(panel, () => { panel.innerHTML = panelHtml(now); });
    panel.toggleAttribute('data-empty', isEmpty(now.bag));
    keepFocus(sendBox, () => { sendBox.innerHTML = sendHtml(now); });
    bar.innerHTML = barHtml(now);
    paintToast();
    countTo(sum, sameMoney ? shown : sum);
  }

  function remember() {
    const spot = toAddress(state.bag);
    keep(KEPT_BAG, spot);
    if (!address) return;
    try { history.replaceState(history.state, '', spot ? `#${BAG_AT}${spot}` : location.pathname + location.search); } catch { /* a frame without an address */ }
  }

  function set(bag, said = '') {
    Object.assign(state, { bag, asking: null, emptying: false });
    remember();
    paint();
    if (said) say(said);
  }

  // ---- buttons that say what happened ----

  // `width` is what the button measured before its words changed, so it does not jump while it says what happened
  function flash(el, word, width = el.offsetWidth) {
    el.style.minWidth = `${width}px`;
    el.dataset.flash = '';
    el.textContent = word;
    clearTimeout(flashing.get(el));
    flashing.set(el, setTimeout(() => {
      flashing.delete(el);
      el.style.minWidth = '';
      delete el.dataset.flash;
      paint();
    }, FLASH));
  }

  // ---- what just happened, and the way back ----

  const focusBag = () => (narrow.matches && !sheet.open ? bar : panel.querySelector('[data-key="title"]')).focus({ preventScroll: true });

  function hideToast() {
    clearTimeout(state.toastTimer);
    state.toast = null;
  }
  function toastOver() {
    const held = !!dockEl.querySelector('.toast:focus-within');
    hideToast();
    paintToast();
    if (held) focusBag();
  }
  // `undo` says how to take the step back: { bag } for a whole bag, or what restore() in bag.js reads
  // In the bag on a wide screen it stays until the next change, so a keyboard can get there. On a phone it covers the list, and goes
  function showToast(text, acts, undo, { alone = [], lasts = UNDO } = {}) {
    hideToast();
    state.toast = { text, acts, undo, alone };
    if (narrow.matches) state.toastTimer = setTimeout(toastOver, lasts);
  }

  // ---- grains into the bag ----

  function flyFrom(el) {
    if (still || !el) return;
    const into = narrow.matches ? bar : panel.querySelector('.bag-sum') || panel;
    const land = () => { into.classList.remove('bump'); void into.offsetWidth; into.classList.add('bump'); };
    grains.fly(el.getBoundingClientRect(), into.getBoundingClientRect(), land);
  }

  // ---- the sheet on a phone ----

  // the line that speaks goes into the sheet too: what is behind an open sheet is not read aloud
  function openSheet() {
    sheet.append(panel, sayEl);
    sheet.showModal();
    panel.querySelector('[data-key="title"]').focus();
  }
  function sheetClosed() {
    dockEl.prepend(panel);
    dockEl.append(sayEl);
    if (!state.toStart) bar.focus({ preventScroll: true });
    state.toStart = false;
  }

  function goTo(place, focused = place) {
    place.scrollIntoView({ behavior: still ? 'auto' : 'smooth', block: 'start' });
    focused.focus({ preventScroll: true });
  }

  // to the starts. The sheet closes on the way, and its closing must not pull the focus back to the bar
  function toStart() {
    state.askStart = !state.bag.start;
    state.toStart = sheet.open;
    if (sheet.open) sheet.close();
    paint();
    if (state.askStart) say('Choose a start. Then the bag can be sent.');
    const first = root.querySelector('#at-start');
    goTo(first, root.querySelector('[data-chosen] .start-pick') || first.querySelector('.start-pick'));
  }

  // ---- what every button does ----

  // `left` are the parts that went out, `alone` the ones they brought in that nothing needs now, `earlier` what the same toast took before
  function tookOut(before, bag, left, alone = [], earlier = {}) {
    const back = { ...earlier, ...Object.fromEntries(left.map((id) => [id, before.parts[id]])) };
    const stays = alone.length ? ` ${namesOf(alone)} ${plural(alone, 'is', 'are')} still in the bag.` : '';
    const more = alone.length ? [{ do: 'out-more', label: plural(alone, 'Take it out too', 'Take them out too') }] : [];
    showToast(`Taken out: ${namesOf(left)}.${stays}`, [UNDO_ACT, ...more], { back }, { alone });
    set(bag, `${state.toast.text} Undo is in your bag.`);
  }

  function takeOutNow(id) {
    const before = state.bag, { bag, gone } = takeOut(before, id), left = [id, ...gone], free = given(bag);
    const brought = left.flatMap((one) => partOf(one).needs || []).filter((one) => state.brought.has(one) && !free.has(one));
    tookOut(before, bag, left, leftAlone(bag, [...new Set(brought)]));
  }

  function takeOutMore() {
    const { alone, undo } = state.toast, left = [];
    let bag = state.bag;
    for (const id of alone.filter((one) => state.bag.parts[one])) {
      const took = takeOut(bag, id);
      left.push(id, ...took.gone);
      bag = took.bag;
    }
    if (left.length) tookOut(state.bag, bag, left, [], undo.back); else toastOver();
    focusBag();
  }

  function setChoice(id, next) {
    if (state.bag.parts[id]) { hideToast(); return set(change(state.bag, id, next)); }
    state.draft[id] = { ...choice(id), ...next };
    paint();
  }

  const DO = {
    // a second press on the chosen start changes nothing, so a double click does not lose it. The bag takes a start out
    start(id, el) {
      if (state.bag.start === id) return say(`${startOf(id).name} is your start already.`);
      const before = state.bag, { bag, added } = withStart(before, id), freed = nowGiven(before, bag);
      const told = [
        freed.length && `${namesOf(freed)} now ${plural(freed, 'comes', 'come')} with your start.`,
        added.length && `${namesOf(added)} ${plural(added, 'was', 'were')} added, because a part in your bag needs ${plural(added, 'it', 'them')}.`,
      ].filter(Boolean).join(' ');
      if (told) showToast(told, [UNDO_ACT], { start: before.start, drop: added }); else hideToast();
      set(bag, `${startOf(id).name} is your start. ${told} ${sumSaid(bag)}`);
      flyFrom(el.querySelector('.cost'));
    },
    add(id, el) {
      if (flashing.has(el)) return;
      const before = state.bag, bag = add(before, id, choice(id)), fresh = Object.keys(bag.parts).filter((one) => !before.parts[one]);
      if (!fresh.length) return;
      hideToast();
      const width = el.offsetWidth;
      for (const one of fresh) if (one !== id) state.brought.add(one);
      state.brought.delete(id);
      set(bag, `${namesOf(fresh)} added. ${sumSaid(bag)}`);
      flash(el, 'Added', width);
      flyFrom(rows.costOf(id));
    },
    out(id, el) {
      if (flashing.has(el)) return;
      const gone = hangsOn(state.bag, id);
      if (!gone.length) return takeOutNow(id);
      state.asking = id;
      paint();
      say(`${namesOf(gone)} ${gone.length > 1 ? 'go' : 'goes'} with ${partOf(id).name}. Press again to take out all of them.`);
    },
    'out-yes': takeOutNow,
    'out-more': takeOutMore,
    'out-no'(id, el) {
      const inList = root.contains(el);
      state.asking = null;
      paint();
      (inList ? rows.buttonOf(id) : panel.querySelector(`[data-key="out:${id}"]`))?.focus();
    },
    'out-start'() {
      const before = state.bag, { bag, added } = withStart(before, null);
      const text = `Taken out: ${startOf(before.start).name}.${added.length ? ` Added: ${namesOf(added)}.` : ''}`;
      showToast(text, [UNDO_ACT], { start: before.start, drop: added });
      set(bag, text);
    },
    more: (id) => rows.toggleItem(id),
    shelf: (id) => rows.toggleShelf(id),
    plus: (id) => setChoice(id, { count: choice(id).count + 1 }),
    minus: (id) => setChoice(id, { count: choice(id).count - 1 }),
    money(code) {
      state.code = currencyOf(code);
      keep(KEPT_MONEY, state.code);
      paint(false);
      say(`Prices in ${document.querySelector(`[data-do="money"][data-id="${state.code}"]`)?.getAttribute('aria-label') || state.code}.`);
    },
    send(_, el) { state.sent = true; flash(el, 'Opening mail'); },
    'copy-link': async (_, el) => flash(el, (await copy(linkOf(state.bag))) ? 'Copied' : 'Not copied'),
    'copy-list': async (_, el) => flash(el, (await copy(`${listText(state.bag, state.code)}\n\n${linkOf(state.bag)}`)) ? 'Copied' : 'Not copied'),
    'copy-mail': async (_, el) => flash(el, (await copy(email || root.dataset.email)) ? 'Copied' : 'Not copied'),
    empty() { state.emptying = true; paint(); },
    'empty-no'() { state.emptying = false; paint(); },
    'empty-yes'() {
      showToast('The bag is empty.', [UNDO_ACT], { start: state.bag.start, back: state.bag.parts });
      set(emptyBag(), 'The bag is empty.');
    },
    // what was taken comes back on top of the bag as it is now, so nothing added since is lost
    undo() {
      if (!state.toast) return;
      const { undo } = state.toast;
      hideToast();
      set(undo.bag || restore(state.bag, undo), 'It is back.');
      focusBag();
    },
    'open-bag': openSheet,
    'close-bag': () => sheet.close(),
    'to-start': toStart,
    'to-parts': () => goTo(root.querySelector('#at-parts')),
    'to-bag': () => (narrow.matches ? openSheet() : focusBag()),
  };

  function pressed(event) {
    const el = event.target.closest('[data-do]');
    if (el && !el.disabled) DO[el.dataset.do]?.(el.dataset.id, el, event);
  }
  function sized(event) {
    const part = event.target.dataset?.size;
    if (part) setChoice(part, { size: event.target.value });
  }
  function fromElsewhere() {
    if (!location.hash.includes(BAG_AT)) return;
    hideToast();
    set(fromAddress(location.hash));
  }
  // on a phone what is in a start waits behind "What is in it", so the parts are not two screens away
  function fold() {
    for (const el of folds) el.open = !narrow.matches;
  }

  // ---- taking it all away again ----

  const watch = new MutationObserver(() => { if (!root.isConnected) end(); });
  function end() {
    ends.abort();
    watch.disconnect();
    clearTimeout(state.toastTimer);
    for (const timer of flashing.values()) clearTimeout(timer);
    cancelAnimationFrame(counting);
    grains.end();
    if (sheet.open) sheet.close();
    dockEl.remove();
  }

  for (const place of [root, dockEl]) on(place, 'click', pressed);
  on(root, 'change', sized);
  on(root.querySelector('[data-find]'), 'input', (event) => { const count = rows.find(event.target.value); if (event.target.value.trim()) say(`${count} found.`); });
  on(sheet, 'close', sheetClosed);
  on(narrow, 'change', () => { fold(); if (!narrow.matches && sheet.open) sheet.close(); });
  if (address) on(window, 'hashchange', fromElsewhere);
  watch.observe(host, { childList: true });
  state.bag = firstBag();
  fold();
  if (!isEmpty(state.bag) && !state.toast) remember(); // a bag from a link does not replace the one kept here until something in it changes
  paint(false);
  return end;
}
