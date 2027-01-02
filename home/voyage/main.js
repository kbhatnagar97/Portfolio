// Puts the voyage together: the world, the way through it, the pages beside it and the sound, and then one picture after the other.
// ?still shows it without motion, ?plain without 3D.
// On the computer it is made on, ?only=hole,earth builds just those chapters and ?frame builds all of them on a phone's size too.
import { createWorld } from './engine/world.js';
import { STORY, LAMPS } from './story.js';
import { suitArrived } from './cast/suit.js';
import { createVeil } from './engine/veil.js';
import { createReach } from './reach.js';
import { createTravel } from './travel.js';
import { createReadout } from './readout.js';
import { buildAhead } from './builder.js';
import { createMenu } from './menu.js';
import { createPages } from './pages/pages.js';
import { showPlain } from './plain.js';
import { createComeback } from './comeback.js';
import { createSound } from './sound/sound.js';
import { createSoundButton } from './sound-button.js';
import { createPace } from '../lib/pace.js';
import { createFilms } from '../lib/films.js';

const $ = (s) => document.querySelector(s);
const params = new URLSearchParams(location.search), atWork = ['127.0.0.1', 'localhost'].includes(location.hostname), only = atWork ? params.get('only')?.split(',') : undefined;
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches || params.has('still');
const PHONE = 600; // px, more than the shorter side of any phone's screen
const small = innerWidth < 800 || Math.min(screen.width, screen.height) < PHONE, near = small || matchMedia('(pointer: coarse)').matches; // a tablet gets a laptop's pictures, but has a phone's memory
const rest = (ms) => new Promise((done) => setTimeout(done, ms));
// the page's other letters. The first ones are already there: the name was written with them (hello/hello.js)
const FONTS = ['800 40px Archivo', '640 40px Archivo', '400 20px "Instrument Serif"', 'italic 400 20px "Instrument Serif"', '400 14px "JetBrains Mono"', '500 14px "JetBrains Mono"'];
const LETTERS_WAIT = 3500; // ms, after which we go on with the letters that are there
const AHEAD = near && !(atWork && params.has('frame')) ? 10 : Infinity; // a phone builds only the chapters this many screens away, and the rest when you get there
const ADDRESS_BAR = 130; // px that a phone's address bar takes at most. A change smaller than that is not a new size
const TELL_EVERY = 100; // ms between two readings of the numbers

const road = $('#road'), stage = $('#stage');
const comeback = createComeback(), films = createFilms({ calm }), pace = createPace(comeback.lighter ? { start: 3, top: 3 } : {}), veil = createVeil($('#veil'));
const sound = createSound({ told: createSoundButton($('#sound'), () => sound.toggle()) });
let world, reach, travel, pages, menu, readout, over = false;

// ---- size ----
let W = 0, H = 0, refit = false;
const fit = () => { refit = false; world.ctx.sharp = pace.step; world.size(W, stage.clientHeight || H, Math.min(devicePixelRatio || 1, pace.step)); };
const measure = (force) => {
  const w = innerWidth, h = innerHeight;
  if (!force && w === W && Math.abs(h - H) < ADDRESS_BAR && w < 820) return;
  const at = H ? scrollY / H : 0;
  W = w;
  H = h;
  travel.size(W, H);
  road.style.height = `${Math.ceil((travel.screens + 1) * H)}px`;
  if (force) fit(); else refit = true; // a new size empties the canvas, so it is taken right before the next picture is painted
  if (at && Math.abs(scrollY - at * H) > 2) scrollTo(0, at * H);
};
// less sharpness helps at once, more of it can wait until nothing moves
const fitNow = () => refit && (pace.step < world.ctx.sharp || Math.abs(world.ctx.speed) < 0.05 || world.ctx.W !== W);

// everything that can be asked for by pressing something in the scene or in its words
const act = (order) => {
  sound.hit('press');
  if (order.href) { if (order.href.startsWith('mailto')) location.href = order.href; else open(order.href, '_blank', 'noopener'); }
  if (order.again) travel.again();
  if (order.to) travel.goToChapter(order.to, order.at);
  if (order.page) { travel.stop(); pages.open(order.page, order.at); }
};

// ---- every picture ----
let last = 0, lastTold = 0, frames = 0, rate = 60;
const tell = (p, now) => menu.at(readout(p, { rate, restedFor: travel.restedFor(now), mayCue: travel.opened >= 1 && !calm && !pages.isOpen }).id);
// one picture of a place on the road, or of the page that is open beside it
const paint = (road, now, dt) => {
  const { place: p, aside } = pages.frame(road, dt);
  if (aside !== world.ctx.aside) document.documentElement.style.setProperty('--aside', (world.ctx.aside = aside));
  const near = world.frame(p, now, dt);
  sound.at(near, p, world.ctx.speed, aside);
  return p;
};
const frame = (now) => {
  if (over) return;
  requestAnimationFrame(frame);
  if (document.hidden || globalThis.ORBIT?.hold) return;
  const ms = now - last, dt = Math.min(0.05, ms / 1000 || 0.016);
  last = now;
  if (fitNow()) fit();
  const road = travel.step(now, ms, dt);
  world.ctx.intro = travel.opened;
  const p = paint(road, calm ? 6 : now / 1000, dt);
  films.rest(now);
  comeback.at(p, now);
  frames++;
  if (now - lastTold > TELL_EVERY) {
    if (ms < 200) rate += ((frames * 1000) / (now - lastTold) - rate) * 0.2;
    frames = 0;
    lastTold = now;
    tell(p, now);
  }
  if (pace(ms)) refit = true;
};

// ---- start ----
const lettersReady = () => Promise.race([Promise.all(FONTS.map((f) => document.fonts.load(f))), rest(LETTERS_WAIT)]);
const listen = () => {
  addEventListener('resize', () => measure());
  for (const hand of ['wheel', 'touchstart']) addEventListener(hand, travel.stop, { passive: true }); // the visitor's own hand always wins
  document.addEventListener('visibilitychange', () => { last = performance.now(); sound.rest(document.hidden); });
  $('#home').addEventListener('click', () => travel.goTo(0));
};
const instead = () => showPlain(films, { retry: () => { comeback.forget(); location.reload(); } });
// The chip can take the picture away, when the phone is short of memory or the page was put aside for long. We start over where we were, as soon as someone looks
const pictureLost = () => {
  if (over) return;
  over = true;
  const again = () => { if (document.hidden) return; document.removeEventListener('visibilitychange', again); comeback.fall(); };
  document.addEventListener('visibilitychange', again);
  again();
};
const putTogether = () => {
  stage.addEventListener('webglcontextlost', pictureLost);
  world = createWorld({ atWork, canvas: stage, story: STORY, lamps: LAMPS, calm, small, near, lighter: comeback.lighter, films, act, words: $('#words'), marks: $('#marks') });
  reach = createReach(world.plan);
  travel = createTravel({ world, reach, veil, calm, hit: sound.hit });
  readout = createReadout({ world, where: $('#where'), reading: $('#reading'), cue: $('#cue') });
  pages = createPages({ world, veil, films, calm, sound });
  menu = createMenu({ plan: world.plan, open: (id) => act({ page: id }), goTo: travel.goToChapter, opened: () => sound.hit('menu') });
  measure(true);
};
// what the tools in home/tools take hold of to photograph and to measure any place on the road
const showToTools = (total) => {
  const show = {
    ready: 0, total, size: world.size, S: { state: {}, x: { canvas: stage } },
    frame(p, t, dt, look = {}) { world.ctx.intro = 1; world.frame(p, t, dt, { x: look.px || 0, y: look.py || 0, seen: look.mx > -1e3, down: !!look.down }); tell(p, 0); },
  };
  globalThis.ORBIT = { show, world, PLAN: world.plan.map(({ id, at, len }) => ({ id, at, len, from: 0 })), renderer: world.renderer, reach, goTo: travel.goTo, pages, paint, hold: false };
  return show;
};
// an address can ask for a page, which opens over the stop it belongs to. Gives it back once that stop is there
const pageAsked = async () => {
  const asked = pages.address();
  if (!asked.page) return null;
  travel.skipWayIn();
  while (!world.ready(pages.placeOf(asked.page))) await rest(60);
  return asked;
};

async function start({ told, leave }) {
  history.scrollRestoration = 'manual';
  scrollTo(0, 0);
  told(0.34);
  await lettersReady();
  told(0.42);
  await suitArrived();
  putTogether();
  const wanted = world.plan.filter((one) => !only || only.includes(one.id)), show = showToTools(wanted.length);
  told(0.5);
  await world.warmCast();
  told(0.66);
  const resume = calm || only ? 0 : comeback.place; // after a fall we go on where it happened
  if (resume) { travel.startAt(resume); world.ctx.p = resume; while (!world.ready(resume)) await rest(60); } else await world.build(wanted[0]);
  if (wanted[0].lost) throw new Error('The first stop could not be built');
  told(0.9);
  const asked = await pageAsked();
  listen();
  if (resume && !asked) world.frame(resume, 0, 0.016);
  else if (!calm && !asked) { world.ctx.intro = 0; world.frame(-travel.WAY_IN, 0, 0.016); } // the first picture is the slow one, so it is painted behind the loading screen
  world.ctx.sown = await leave({ toBar: !asked });
  if (asked) pages.startFrom(asked); // not before, or its words would stand on the loading screen
  requestAnimationFrame((now) => { last = lastTold = now; travel.begin(now); frame(now); });
  for (const file of world.plan[1].chapter.files(small)) new Image().src = file;
  while (travel.opened < 1 && !document.hidden && !globalThis.ORBIT.hold && !over) await rest(60); // nothing may disturb the way in
  await buildAhead({ world, wanted, bound: () => travel.bound, ahead: AHEAD, built: () => show.ready++, over: () => over });
}

// greeting: what stands on the screen until we are ready (hello/hello.js). told(part) moves it on, leave({ toBar }) ends it
export function begin(greeting) {
  $('#first-words')?.remove(); // from here on the flight says it
  const plainly = (show = showPlain) => { over = true; show(films); return greeting.leave(); };
  if (comeback.givenUp) return plainly(instead);
  return params.has('plain') ? plainly() : start(greeting).catch((err) => { console.error(err); return plainly(); });
}
