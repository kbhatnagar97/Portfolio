// The sound of the page. It starts only when someone asks for it, and only then is anything loaded.
// The scroll leads: it says which songs are near, how fast the music breathes, and when the pictures make a noise of their own.
import { CUES, PARTS } from './score.js';
import { createBand, loadTakes } from './band.js';
import { createConductor } from './conductor.js';
import { clamp, lerp, smooth } from '../engine/clock.js';

const AHEAD = 0.45, TICK_MS = 60; // notes are handed over this many seconds early, so a busy moment on screen never makes one late
const AHEAD_WAITING = 0.12; // while the file is still on its way, far less, so the instruments can join the moment it is here
const LOUD = 0.9, FAST = 0.7; // how many screens a second count as full speed
const CALM = 0.84; // how loud the band is while someone reads, against while they scroll
const RISES = 0.25, FALLS = 0.8; // seconds the music takes to notice that someone scrolls, and that they stopped
const JUMP = 0.5, AGAIN = 700; // a clock that moves farther than this in one picture has leapt, not scrolled. A noise waits so many milliseconds before it can come again
const D = 2; // the key the tuned noises were made in
const ARPEGGIO = 24; // the small answers to a press ring this far above the piano's chord

const near = (away) => smooth(clamp(1 - away));

// what the page needs to know of one place on the road, for every chapter around it
export const listenTo = (chapters, place) => chapters.map((one) => ({ id: one.id, clock: place - one.at, through: clamp((place - one.at) / one.len), share: near(Math.max(0, one.at - place, place - one.at - one.len)) }));

// Turns places on the road into music. It knows nothing of the page or of loading, so a whole ride can be played without either
export function createPlayer(band, start) {
  const conductor = createConductor(band), clocks = new Map(), lately = new Map();
  let drive = 0, last = start;
  conductor.begin(start);

  const tuned = () => 2 ** (((((conductor.root - D) % 12) + 18) % 12 - 6) / 12);
  const noises = ({ id, clock, share }, at) => {
    const before = clocks.get(id);
    clocks.set(id, clock);
    if (before === undefined || Math.abs(clock - before) > JUMP) return;
    for (const [moment, take, { loud = 1, pan = 0, rate = 1, sings = false, times = 1, every = 0.09, onward = false } = {}] of CUES[id] || []) {
      const forward = before < moment && clock >= moment, back = before >= moment && clock < moment, name = `${id} ${moment} ${take}`;
      if (!(forward || (back && !onward)) || at - (lately.get(name) ?? -9) < AGAIN / 1000) continue;
      lately.set(name, at);
      for (let i = 0; i < times; i++) band.play(take, at + i * every * (0.85 + 0.3 * Math.random()), { loud: loud * (forward ? 1 : 0.55) * Math.max(0.4, share) * (times > 1 ? 0.7 + 0.3 * Math.random() : 1), pan, rate: rate * (sings ? tuned() : 1) });
    }
  };

  return {
    conductor,
    // chapters: see listenTo. speed: screens a second. aside: 1 while a page stands in front
    follow(chapters, speed, aside, at) {
      const fast = Math.abs(speed), most = (name) => chapters.reduce((top, { id, share }) => Math.max(top, (PARTS[id]?.[name] || 0) * share), 0), inside = chapters.reduce((top, { share }) => Math.max(top, share), 0);
      const goal = clamp(fast / FAST), passed = clamp(at - last, 0, 0.1);
      last = at;
      drive += (goal - drive) * (1 - Math.exp(-passed / (goal > drive ? RISES : FALLS)));
      conductor.follow(chapters, drive);
      chapters.forEach((one) => noises(one, at));
      band.open(clamp(0.82 + 0.18 * drive - 0.08 * (1 - inside)) * lerp(1, 0.45, aside), aside, at);
      const arc = chapters.reduce((sum, { id, share }) => sum + (PARTS[id]?.level ?? 1) * share, 0) / (chapters.reduce((sum, { share }) => sum + share, 0) || 1);
      band.loud(arc * lerp(CALM, 1, smooth(clamp(drive * 3))), at);
      band.hum(Math.max(most('hum'), (1 - inside) * 0.5), fast, at);
      band.wind(clamp(fast * 0.7 + (1 - inside) * 0.4), fast, at);
      band.motor(most('motor') * clamp(0.3 + fast), fast, at);
      band.dust(most('dust'), at);
    },
    // small sounds for what someone does
    hit(kind, at) {
      const { chord } = conductor, arpeggio = (notes, loud) => notes.forEach((note, i) => band.play('kalimba', at + i * 0.065, { note: note + ARPEGGIO, loud, pan: -0.7 + i * 0.27 }));
      if (kind === 'press') { band.play('key', at, { loud: 1.4 }); band.play('kalimba', at + 0.02, { note: chord[2] + ARPEGGIO, loud: 0.6 }); }
      if (kind === 'dive') { band.play('whoosh', at, { loud: 0.7 }); arpeggio([...chord].reverse(), 0.5); }
      if (kind === 'rise') { band.play('whoosh', at, { loud: 0.5, rate: 1.25 }); arpeggio(chord, 0.5); }
      if (kind === 'leap') { band.play('swell', at, { loud: 0.7, rate: 1.2 }); band.play('boom', at + 0.8, { loud: 0.6 }); }
      if (kind === 'menu') band.play('flap', at, { loud: 1.2 });
    },
    until: conductor.until,
  };
}

// told: hears whether the sound is on, also when it could not be loaded
export function createSound({ told }) {
  let audio = null, band = null, player = null, on = false, timer = 0;
  let seen = null; // where the page last said we are, kept so the first notes need not wait for the next picture

  const tick = () => {
    if (player.conductor.next < audio.currentTime) player.conductor.begin(audio.currentTime + 0.03);
    player.until(audio.currentTime + (band.ready ? AHEAD : AHEAD_WAITING));
  };
  const hear = () => { const [chapters, place, speed, aside] = seen; player.follow(listenTo(chapters, place), speed, aside, audio.currentTime + 0.01); };
  const run = (go) => { clearInterval(timer); if (go && player) timer = setInterval(tick, TICK_MS); };
  const fade = (to, slow) => band?.volume(to, audio.currentTime, slow);
  // The band starts at once and holds the first chord with plain tones. Its instruments join, in time, when the file has come
  const load = async () => {
    band = createBand(audio);
    player = createPlayer(band, audio.currentTime + 0.03);
    fade(LOUD, 0.12);
    run(true);
    if (seen) { hear(); tick(); }
    band.arrive(await loadTakes(audio));
  };
  const turn = (to) => {
    on = to;
    told(on);
    if (on) audio.resume(); else setTimeout(() => { if (!on) audio.suspend(); }, 700);
    run(on);
    fade(on ? LOUD : 0, on ? 0.5 : 0.12);
  };

  return {
    toggle() {
      const first = !audio;
      audio ??= new AudioContext({ latencyHint: 'balanced' });
      turn(!on);
      if (first) load().catch((err) => { console.error(err); run(false); audio.close(); audio = band = player = null; on = false; told(false); });
    },
    rest(hidden) { if (!on) return; run(!hidden); if (hidden) audio.suspend(); else audio.resume(); },
    at(...where) { seen = where; if (on && player) hear(); },
    hit(kind) { if (on && player) player.hit(kind, audio.currentTime + 0.01); },
  };
}
