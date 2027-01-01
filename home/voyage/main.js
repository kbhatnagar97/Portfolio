// The page around the voyage: scroll turned into a place on the road, the way in, the frame with its live numbers, and keeping it smooth.
// ?still shows it without motion, ?plain without 3D.
// On the computer it is made on, ?only=hole,earth builds just those chapters and ?frame builds all of them on a phone's size too.
import { createWorld } from './engine/world.js';
import { clamp, damp, smoother } from './engine/clock.js';
import { STORY, LAMPS } from './story.js';
import { createVeil } from './engine/veil.js';
import { createReach } from './reach.js';
import { createMenu } from './menu.js';
import { createPages } from './pages/pages.js';
import { showPlain } from './plain.js';
import { createSound } from './sound/sound.js';
import { createPace } from '../lib/pace.js';
import { createFilms } from '../lib/films.js';

const $ = (s) => document.querySelector(s);
const params = new URLSearchParams(location.search), atWork = ['127.0.0.1', 'localhost'].includes(location.hostname), only = atWork ? params.get('only')?.split(',') : undefined;
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches || params.has('still'), small = innerWidth < 800;
const rest = (ms) => new Promise((done) => setTimeout(done, ms));
const FONTS = ['800 40px Archivo', '640 40px Archivo', '400 20px "Instrument Serif"', 'italic 400 20px "Instrument Serif"', '400 14px "JetBrains Mono"', '500 14px "JetBrains Mono"'];
const GLIDE = 7; // how quickly the picture catches up with the scroll
const WAY_IN = 1.3, WAY_IN_SECONDS = 5.2; // screens flown before the top of the page while it opens
const IDLE = 6; // seconds without scrolling before the cue comes back
const FAR = 3.4, LEAP = 1.6; // farther than so many screens we do not fly past everything but leap, in so many seconds
const AHEAD = small && !(atWork && params.has('frame')) ? 10 : Infinity; // a phone builds only the chapters this many screens away, and the rest when you get there
const STILL_STEP = 0.8; // with motion off the road is a row of still pictures, this many screens apart

const road = $('#road'), stage = $('#stage'), where = $('#where'), reading = $('#reading'), cue = $('#cue'), hello = $('#hello');
const films = createFilms({ calm }), pace = createPace(), veil = createVeil($('#veil'));
const sound = createSound({ told(on) { $('#sound').setAttribute('aria-pressed', on); $('#sound').textContent = on ? 'Sound on' : 'Sound off'; } });
let world, reach, pages, menu, stills = [];

// ---- size ----
let W = 0, H = 0;
const fit = () => world.size(W, stage.clientHeight || H, Math.min(devicePixelRatio || 1, pace.step));
const measure = (force) => {
  const w = innerWidth, h = innerHeight;
  if (!force && w === W && Math.abs(h - H) < 130 && w < 820) return; // a phone's address bar sliding away is not a new size
  const at = H ? scrollY / H : 0;
  W = w;
  H = h;
  road.style.height = `${Math.ceil((calm ? (stills.length - 1) * STILL_STEP : reach.scrollAt(world.total)) * H + H)}px`;
  fit();
  if (at && Math.abs(scrollY - at * H) > 2) scrollTo(0, at * H);
};

// ---- going somewhere ----
let flight = null, leap = null;
const goTo = (p, ms = 1400) => {
  if (calm) { const near = stills.reduce((best, s, i) => (Math.abs(s - p) < Math.abs(stills[best] - p) ? i : best), 0); scrollTo(0, near * STILL_STEP * H); return; }
  const from = reach.roadAt(scrollY / H);
  if (Math.abs(p - from) > FAR) { leap = { to: clamp(p, 0, world.total), k: 0, landed: false, colors: world.colorsAt(p) }; flight = null; sound.hit('leap'); return; }
  flight = { from, to: clamp(p, 0, world.total), k: 0, ms: Math.min(3600, ms + Math.abs(p - from) * 90) };
};
const fly = (ms) => {
  flight.k = Math.min(1, flight.k + ms / flight.ms);
  scrollTo(0, reach.scrollAt(flight.from + (flight.to - flight.from) * smoother(flight.k)) * H);
  if (flight.k === 1) flight = null;
};

// a drop of the next place's color grows over the screen, and thins out once we are there
const leaping = (dt) => {
  leap.k = Math.min(leap.landed ? 1 : 0.5, leap.k + dt / LEAP);
  if (leap.k >= 0.5 && !leap.landed && world.ready(leap.to)) { scrollTo(0, reach.scrollAt(leap.to) * H); place = leap.to; leap.landed = true; }
  veil.set(leap.k, [W / 2, H / 2], leap.colors);
  if (leap.k === 1) leap = null;
};
const goToChapter = (id, at = 0) => { const one = world.plan.find((o) => o.id === id); if (one) goTo(one.at + at); };

// everything that can be asked for by pressing something in the scene or in its words
const act = (order) => {
  sound.hit('press');
  if (order.href) { if (order.href.startsWith('mailto')) location.href = order.href; else open(order.href, '_blank', 'noopener'); }
  if (order.to) goToChapter(order.to, order.at);
  if (order.page) { flight = null; pages.open(order.page, order.at); }
};

// ---- every picture ----
let place = 0, opened = 0, last = 0, moved = 0, told = 0, frames = 0, rate = 60;
const follow = (now, dt) => {
  if (calm) { place = stills[clamp(Math.round(scrollY / H / STILL_STEP), 0, stills.length - 1)]; opened = 1; return place; }
  const goal = reach.roadAt(scrollY / H);
  if (Math.abs(goal - place) > 0.004) moved = now;
  place = Math.abs(goal - place) < 1e-4 ? goal : damp(place, goal, GLIDE, dt);
  if (opened < 1) opened = Math.min(1, opened + (dt / WAY_IN_SECONDS) * (1 + Math.min(4, place * 6))); // who scrolls at once does not have to wait
  return place - WAY_IN * (1 - smoother(opened)) ** 1.35;
};
const n = (v, digits = 2) => (v < 0 ? '' : ' ') + v.toFixed(digits);
// what the camera is doing, in numbers
const tell = (p, now) => {
  const one = world.chapterAt(p), { ctx } = world, { x, y, z } = ctx.camera.position;
  where.textContent = `${String(world.plan.indexOf(one) + 1).padStart(2, '0')}/${String(world.plan.length).padStart(2, '0')}  ${one.name}`;
  reading.textContent = `camera ${n(x)} ${n(y)} ${n(z)}   focus ${ctx.lens.focusAt.toFixed(2)}   ${Math.round(rate)}/s`;
  const waits = opened >= 1 && !calm && !pages.isOpen && p < world.total - 0.1 && (p < 0.05 || now - moved > IDLE * 1000);
  cue.style.opacity = waits ? 1 : 0;
  menu.at(one.id);
};
// one picture of a place on the road, or of the page that is open beside it
const paint = (road, now, dt) => {
  const { place: p, aside } = pages.frame(road, dt);
  if (aside !== world.ctx.aside) document.documentElement.style.setProperty('--aside', (world.ctx.aside = aside));
  const near = world.frame(p, now, dt);
  sound.at(near, p, world.ctx.speed, aside);
  return p;
};
const frame = (now) => {
  requestAnimationFrame(frame);
  if (document.hidden || globalThis.ORBIT?.hold) return;
  const real = now - last, dt = Math.min(0.05, real / 1000 || 0.016);
  last = now;
  if (flight) fly(real);
  if (leap) leaping(dt);
  const road = follow(now, dt);
  world.ctx.intro = opened;
  const p = paint(road, calm ? 6 : now / 1000, dt);
  films.rest(now);
  frames++;
  if (now - told > 100) { if (real < 200) rate += ((frames * 1000) / (now - told) - rate) * 0.2; frames = 0; told = now; tell(p, now); }
  if (pace(real)) fit();
};

// ---- start ----
const lettersReady = () => Promise.race([Promise.all(FONTS.map((f) => document.fonts.load(f))), new Promise((done) => setTimeout(done, 3500))]);
const listen = () => {
  addEventListener('resize', () => measure());
  addEventListener('wheel', () => { flight = null; }, { passive: true });
  addEventListener('touchstart', () => { flight = null; }, { passive: true });
  document.addEventListener('visibilitychange', () => { last = performance.now(); sound.rest(document.hidden); });
  $('#home').addEventListener('click', () => goTo(0));
  $('#sound').addEventListener('click', () => sound.toggle());
  cue.style.transition = 'opacity 700ms ease-out';
  stage.addEventListener('webglcontextlost', () => { globalThis.ORBIT.hold = true; showPlain(films); }); // a phone short of memory takes the picture away
};

async function start() {
  history.scrollRestoration = 'manual';
  scrollTo(0, 0);
  await lettersReady();
  world = createWorld({ canvas: stage, story: STORY, lamps: LAMPS, calm, small, films, act, words: $('#words'), marks: $('#marks') });
  reach = createReach(world.plan);
  stills = world.plan.flatMap((one) => (one.chapter.stills || [0]).map((c) => one.at + c));
  pages = createPages({ world, veil, films, calm, sound });
  menu = createMenu({ plan: world.plan, open: (id) => act({ page: id }), goTo: goToChapter, opened: () => sound.hit('menu') });
  measure(true);
  const wanted = world.plan.filter((one) => !only || only.includes(one.id)), show = { ready: 0, total: wanted.length, frame: (p, t, dt, look = {}) => { world.ctx.intro = 1; world.frame(p, t, dt, { x: look.px || 0, y: look.py || 0, seen: look.mx > -1e3, down: !!look.down }); tell(p, 0); }, size: world.size, S: { state: {}, x: { canvas: stage } } };
  globalThis.ORBIT = { show, world, PLAN: world.plan.map(({ id, at, len }) => ({ id, at, len, from: 0 })), renderer: world.renderer, reach, goTo, pages, paint, hold: false };
  // what a chapter brings in later never holds up the next chapter
  const make = async (one) => { await world.build(one); world.finish(one).catch((err) => console.error(one.id, err)).then(() => show.ready++); };
  await world.warmCast();
  await world.build(wanted[0]);
  const asked = pages.address();
  if (asked.page) { opened = 1; const one = world.plan.find((o) => o.id === asked.page.chapter); await world.build(one); pages.startFrom(asked); }
  listen();
  requestAnimationFrame((now) => { last = told = moved = now; frame(now); hello.classList.add('gone'); });
  for (const file of world.plan[1].chapter.files(small)) new Image().src = file;
  while (opened < 1 && !document.hidden && !globalThis.ORBIT.hold) await rest(60); // nothing may disturb the way in
  // the rest is made while the first scenes play, always the one the scroll will meet next
  const left = new Set(wanted), away = (one) => (one.at + one.len < place ? place - one.at + world.total : one.at - place);
  while (left.size) {
    const next = [...left].reduce((a, b) => (away(b) < away(a) ? b : a));
    if (away(next) > AHEAD) { await rest(400); continue; }
    left.delete(next);
    await make(next).catch((err) => { show.ready++; console.error(next.id, err); }); // one chapter that fails leaves a gap in the road, not the end of it
    if (!document.hidden) await rest(30);
  }
}

$('#first-words')?.remove(); // from here on the flight says it
if (params.has('plain')) showPlain(films);
else start().catch((err) => { console.error(err); showPlain(films); });
