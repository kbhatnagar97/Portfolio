// The page behind every chapter. Opening one never leaves the scene: the words of the road step back, the camera moves the object aside, and the page's own words come up next to it.
// The scroll of the page plays the same chapter on, so what stands beside the words keeps living.
// The whole trip is one number, k: 0 where you left, 1 where you go. It can turn round at any moment.
import { clamp, damp, lerp, seg, smooth, smoother } from '../engine/clock.js';
import { pageOf } from './book.js';

const HOME = null;
const TRIP = 1.5, STILL_TRIP = 0.3; // seconds
const NEAR = 1.6; // up to so many screens apart the camera simply moves over. Farther away, a drop of the new place's color grows over the picture
const FROM = 0.18, TO = 0.9; // the stretch of its chapter a page plays while it is read
const HURRY = 3;
const TITLE = document.title;

export function createPages({ world, veil, films, calm, sound }) {
  const dialog = document.querySelector('#page'), words = dialog.querySelector('#page-words'), back = dialog.querySelector('#page-back');
  let here = HOME, trip = null, written = HOME, read = 0, pressedAt = null;

  const chapterOf = (page) => world.plan.find((one) => one.id === page.chapter) || world.plan[0];
  const clockOf = (page, k) => { const one = chapterOf(page); return one.at + (calm ? one.chapter.stills?.[0] ?? one.len * FROM : one.len * lerp(FROM, TO, k)); };

  // "#career/role-2" is the page "career", at its part "role-2"
  const address = () => {
    const [id, at = null] = decodeURIComponent(location.hash.replace(/^#\/?/, '')).split('/'), page = id && pageOf(id);
    return page ? { page, at } : { page: HOME, at: null };
  };

  // ---- the words ----
  const goTo = (at, smoothly) => {
    const el = at && words.querySelector('#at-' + CSS.escape(at));
    if (!el) return;
    dialog.scrollTo({ top: el.offsetTop - (el.offsetHeight < dialog.clientHeight ? 96 : 24), behavior: smoothly && !calm ? 'smooth' : 'instant' });
    el.focus({ preventScroll: true });
  };
  const write = (page, at) => {
    if (page?.id === written?.id) return;
    written = page;
    if (!page) { words.replaceChildren(); return; }
    words.innerHTML = page.html(calm);
    films.fill(words);
    dialog.scrollTop = 0;
    read = 0;
    page.opened?.(words);
    goTo(at);
  };
  const showWords = (k) => { dialog.style.setProperty('--shown', k.toFixed(3)); };

  // ---- the trip ----
  const begin = (from, to, at) => {
    const start = from ? clockOf(from, read) : null, end = to ? clockOf(to, 0) : null;
    trip = { from, to, at, k: 0, dir: 1, rate: 1, start, end, spot: pressedAt || [innerWidth / 2, innerHeight / 2] };
    if (!dialog.open) dialog.showModal();
    showWords(from ? 1 : 0);
    sound?.hit(to ? 'dive' : 'rise');
  };
  const settle = () => {
    here = trip.k >= 1 ? trip.to : trip.from;
    const { at } = trip;
    trip = null;
    veil.set(0);
    write(here, at);
    document.title = here ? `${here.name}, by Kshitij Bhatnagar` : TITLE;
    if (here) { showWords(1); if (!at) words.querySelector('h1')?.focus({ preventScroll: true }); } else dialog.close();
  };
  const travel = ({ page, at }) => {
    if (trip) {
      if (page?.id === trip.from?.id) { trip.dir = -1; return; }
      if (page?.id === trip.to?.id) { trip.dir = 1; return; }
      trip.k = 1;
      settle();
    }
    if (page?.id === here?.id) goTo(at, true); else begin(here, page, at);
  };

  // ---- addresses ----
  const remember = (page, at, state, how) => { try { history[how](state, '', page ? `#${page.id}${at ? '/' + at : ''}` : location.pathname + location.search); } catch { /* some frames may not have an address */ } };
  const heading = () => (trip ? (trip.dir > 0 ? trip.to : trip.from) : here);
  const open = (id, at = null) => {
    const page = pageOf(id);
    if (!page) return;
    if (page.id === heading()?.id) { if (at) { remember(page, at, history.state, 'replaceState'); travel({ page, at }); } return; }
    remember(page, at, { deep: (history.state?.deep || 0) + 1 }, 'pushState');
    travel({ page, at });
  };
  const close = () => {
    const deep = history.state?.deep || 0, home = { page: HOME, at: null }, left = heading()?.id;
    if (!deep) { remember(HOME, null, null, 'replaceState'); travel(home); return; }
    history.go(-deep);
    // a frame without its own history never answers
    setTimeout(() => { if (heading()?.id === left) travel(home); }, 300);
  };
  addEventListener('popstate', () => travel(address()));

  // ---- hands on it ----
  addEventListener('pointerdown', (e) => { pressedAt = [e.clientX, e.clientY]; }, { capture: true, passive: true });
  addEventListener('keydown', () => { pressedAt = null; }, { capture: true });
  dialog.addEventListener('cancel', (e) => { e.preventDefault(); close(); });
  dialog.addEventListener('wheel', () => { if (trip) trip.rate = HURRY; }, { passive: true });
  back.addEventListener('click', close);
  words.addEventListener('click', (e) => {
    const onward = e.target.closest('[data-go]');
    if (onward) open(...onward.dataset.go.split('/')); else if (e.target.closest('[data-back]')) close();
  });

  // where the picture is taken while a page is open or on its way: the place on the road, and how far the object has moved aside
  const move = (road, dt) => {
    const { from, to } = trip, start = trip.start ?? road, end = trip.end ?? road, near = Math.abs(end - start) < NEAR && !calm;
    const step = (trip.dir * trip.rate * dt) / (calm ? STILL_TRIP : TRIP), waits = !near && (trip.k + step - 0.5) * (trip.k - 0.5) <= 0 && !world.ready(trip.dir > 0 ? end : start);
    if (!waits) trip.k = clamp(trip.k + step);
    const { k } = trip;
    showWords((written?.id === from?.id && from ? 1 - smooth(seg(k, 0, 0.22)) : 0) || (to && k > 0.5 ? smooth(seg(k, 0.7, 1)) : 0));
    if (k > 0.5 && written?.id !== to?.id) write(to, trip.at);
    const eased = smoother(k), late = k >= 0.5;
    let place = lerp(start, end, eased), aside = lerp(from ? 1 : 0, to ? 1 : 0, eased);
    if (!near) {
      place = late ? end : start;
      aside = (late ? to : from) ? 1 : 0;
      veil.set(k, trip.spot, to ? world.colorsOf(chapterOf(to)) : world.colorsAt(end));
    }
    if (k <= 0 || k >= 1) settle();
    return { place, aside };
  };

  return {
    open, close, address, placeOf: (page) => clockOf(page, 0),
    get isOpen() { return !!here || !!trip; },
    // someone followed a link to a page: start there
    startFrom({ page, at }) {
      here = page;
      // its words come in as the name on the loading screen goes out
      if (!calm) { dialog.classList.add('arriving'); dialog.addEventListener('animationend', () => dialog.classList.remove('arriving'), { once: true }); }
      dialog.showModal();
      write(page, at);
      showWords(1);
      document.title = `${page.name}, by Kshitij Bhatnagar`;
    },
    frame(road, dt) {
      if (trip) return move(road, dt);
      if (!here) return { place: road, aside: 0 };
      const long = dialog.scrollHeight - dialog.clientHeight, goal = long > 0 ? clamp(dialog.scrollTop / long) : 0;
      read = calm ? 0 : damp(read, goal, 5, dt);
      return { place: clockOf(here, read), aside: 1 };
    },
  };
}
