// Scroll turned into a place on the road: the way in, following the scroll, flying to a stop, leaping when it is far, and waiting where nothing is built yet.
import { clamp, damp, smoother } from './engine/clock.js';

const GLIDE = 7; // how quickly the picture catches up with the scroll
const WAY_IN = 1.3, WAY_IN_SECONDS = 4.2; // screens flown before the top of the page while it opens
const FAR = 3.4, LEAP = 1.6; // farther than so many screens we do not fly past everything but leap, in so many seconds
const PATIENCE = 0.35; // seconds we wait at the edge of what is built before we leap to where the scroll already is
const LONGEST_VEIL = 10; // seconds the color may hide the screen. A stop that still has not come then shows its words alone
const FALL = 1.9; // seconds in which the last stop falls back into the point where the first one begins
const STILL_STEP = 0.8; // with motion off the road is a row of still pictures, this many screens apart

// hit: plays a sound by its name
export function createTravel({ world, reach, veil, calm, hit }) {
  const stills = world.plan.flatMap((one) => (one.chapter.stills || [0]).map((c) => one.at + c));
  let W = 1, H = 1, place = 0, opened = 0, moved = 0, held = 0, flight = null, leap = null, fall = 0;
  const scrolled = () => scrollY / H;

  // behind: the scroll is there already, and may still be moving, and the picture comes after it
  const leapTo = (to, behind = false) => { leap = { to, behind, k: 0, waited: 0, landed: false, colors: world.colorsAt(to) }; flight = null; hit('leap'); };
  const goTo = (p, ms = 1400) => {
    if (calm) { const near = stills.reduce((best, s, i) => (Math.abs(s - p) < Math.abs(stills[best] - p) ? i : best), 0); scrollTo(0, near * STILL_STEP * H); return; }
    const from = reach.roadAt(scrolled()), to = clamp(p, 0, world.total);
    if (Math.abs(p - from) > FAR) leapTo(to);
    else flight = { from, to, k: 0, ms: Math.min(3600, ms + Math.abs(p - from) * 90) };
  };
  const fly = (ms) => {
    flight.k = Math.min(1, flight.k + ms / flight.ms);
    scrollTo(0, reach.scrollAt(flight.from + (flight.to - flight.from) * smoother(flight.k)) * H);
    if (flight.k === 1) flight = null;
  };
  const land = () => {
    if (!leap.behind) scrollTo(0, reach.scrollAt(leap.to) * H);
    place = leap.to;
    leap.landed = true;
  };
  // a drop of the next place's color grows over the screen, and thins out once we are there
  const leaping = (dt) => {
    leap.k = Math.min(leap.landed ? 1 : 0.5, leap.k + dt / LEAP);
    if (leap.behind && !leap.landed) leap.to = reach.roadAt(scrolled());
    if (leap.k >= 0.5 && !leap.landed) {
      leap.waited += dt;
      if (world.ready(leap.to) || leap.waited > LONGEST_VEIL) land();
    }
    veil.set(leap.k, [W / 2, H / 2], leap.colors);
    if (leap.k === 1) leap = null;
  };
  // The end is the beginning: everything falls into one point, and the opening bursts out of it
  const again = () => { if (calm) goTo(0); else if (!fall) { fall = 1e-3; flight = leap = null; hit('dive'); } };
  const falling = (dt) => {
    fall = Math.min(1, fall + dt / FALL);
    const there = fall === 1 && world.ready(0);
    if (there) { scrollTo(0, 0); place = opened = fall = 0; world.ctx.sown = null; }
    world.ctx.fall = fall;
    document.documentElement.style.setProperty('--veiled', clamp(fall * 4).toFixed(3));
  };
  const follow = (now, dt) => {
    const goal = reach.roadAt(scrolled());
    if (Math.abs(goal - place) > 0.004) moved = now;
    // Nobody flies into a stop that is not there yet. We slow down before it, where the last one is still alive, and who has long scrolled past it leaps
    const open = leap ? place : world.openTo(place, goal);
    held = open === goal || leap ? 0 : held + dt;
    if (held > PATIENCE && Math.abs(goal - open) > 1) leapTo(goal, true);
    place = Math.abs(open - place) < 1e-4 ? open : damp(place, open, GLIDE, dt);
    if (opened < 1) opened = Math.min(1, opened + (dt / WAY_IN_SECONDS) * (1 + Math.min(4, place * 6))); // who scrolls at once does not have to wait
    return place - WAY_IN * (1 - smoother(opened)) ** 1.35;
  };

  return {
    WAY_IN,
    screens: calm ? (stills.length - 1) * STILL_STEP : reach.scrollAt(world.total), // how much there is to scroll
    size: (w, h) => { W = w; H = h; },
    goTo, again,
    goToChapter: (id, at = 0) => { const one = world.plan.find((o) => o.id === id); if (one) goTo(one.at + at); },
    stop: () => { flight = null; },
    skipWayIn: () => { opened = 1; },
    // begins in the middle of the road
    startAt(p) { place = p; opened = 1; scrollTo(0, reach.scrollAt(p) * H); },
    begin: (now) => { moved = now; },
    get opened() { return opened; },
    get place() { return place; },
    get bound() { return leap && !leap.landed ? leap.to : place; }, // where we are going, which is what has to be built first
    restedFor: (now) => now - moved,
    // one picture later: ms have really passed, dt is what the scene may take of it. Gives the place on the road
    step(now, ms, dt) {
      if (flight) fly(ms);
      if (leap) leaping(dt);
      if (fall) { falling(dt); if (fall) return place; }
      if (!calm) return follow(now, dt);
      opened = 1;
      place = stills[clamp(Math.round(scrolled() / STILL_STEP), 0, stills.length - 1)];
      world.ready(place);
      return place;
    },
  };
}
