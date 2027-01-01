// The music follows the scroll: chapters you are near play, the others are silent. It starts only when someone asks for it.
import { BARS_PER_CHORD, BEAT, CHORDS, PARTS, STEPS } from './score.js';
import { createBand } from './band.js';
import { clamp, smooth } from '../engine/clock.js';

const STEP = BEAT / 4, AHEAD = 0.18, TICK_MS = 45; // notes are written a little ahead, so a busy moment on screen never makes one late
const LOUD = 0.85;

export function createSound() {
  let audio = null, band, lasting, on = false, timer = 0, next = 0, step = 0, shares = [];

  const write = (at) => {
    const beat = step % STEPS, bar = Math.floor(step / STEPS), chord = CHORDS[Math.floor(bar / BARS_PER_CHORD) % CHORDS.length], human = 0.9 + 0.1 * Math.sin(step * 2.3);
    for (const [id, share] of shares) {
      const part = PARTS[id], note = part.play[beat];
      if (note !== '-') band.play(part.voice, chord.notes[note] + 12 * part.up, at, part.level * share * human * (beat ? 0.8 : 1));
      if (part.low?.[beat] === '0') band.bass(chord.root, at, share);
      if (part.kick && part.kick[beat] !== '-') band.kick(at, share * (part.kick[beat] === 'x' ? 1 : 0.5));
      if (part.hat && part.hat[beat] !== '-') band.hat(at, share * (part.hat[beat] === 'x' ? 1 : 0.5));
    }
    if (beat === 0 && bar % BARS_PER_CHORD === 0) band.strings(chord.notes, at, STEP * STEPS * BARS_PER_CHORD, shares.reduce((sum, [id, share]) => sum + PARTS[id].pad * share, 0));
    step++;
  };
  const tick = () => {
    if (next < audio.currentTime) next = audio.currentTime + 0.03;
    for (; next < audio.currentTime + AHEAD; next += STEP) write(next);
  };
  const run = (go) => { clearInterval(timer); if (go) { next = audio.currentTime + 0.06; timer = setInterval(tick, TICK_MS); } };

  return {
    get on() { return on; },
    toggle() {
      if (!audio) { audio = new AudioContext(); band = createBand(audio); lasting = band.forever(); }
      on = !on;
      if (on) audio.resume();
      run(on);
      band.out.gain.setTargetAtTime(on ? LOUD : 0, audio.currentTime, on ? 0.5 : 0.12);
      if (!on) setTimeout(() => { if (!on) audio.suspend(); }, 700);
      return on;
    },
    rest(hidden) { if (!on) return; run(!hidden); if (hidden) audio.suspend(); else audio.resume(); },
    // near: [{ id, away }] with away in screens, 0 while you are in the chapter. speed: screens a second
    at(near, speed) {
      if (!on) return;
      shares = near.filter(({ id }) => PARTS[id]).map(({ id, away }) => [id, smooth(clamp(1 - away))]).filter(([, share]) => share > 0.02);
      const most = (name) => shares.reduce((sum, [id, share]) => Math.max(sum, (PARTS[id][name] || 0) * share), 0), fast = Math.abs(speed), inside = shares.reduce((sum, [, share]) => Math.max(sum, share), 0);
      lasting.hum(Math.max(most('hum'), (1 - inside) * 0.9), fast);
      lasting.wind(clamp(fast * 0.7 + (1 - inside) * 0.5), fast);
      lasting.engine(most('engine') * clamp(0.4 + fast), fast);
    },
    // small sounds for what you do
    hit(kind) {
      if (!on) return;
      const at = audio.currentTime + 0.01, { notes } = CHORDS[Math.floor(step / STEPS / BARS_PER_CHORD) % CHORDS.length];
      if (kind === 'press') band.play('wood', notes[2] + 12, at, 0.8);
      if (kind === 'dive') notes.forEach((note, i) => band.play('bell', note, at + i * 0.07, 0.7));
      if (kind === 'rise') [...notes].reverse().forEach((note, i) => band.play('bell', note, at + i * 0.07, 0.6));
    },
  };
}
