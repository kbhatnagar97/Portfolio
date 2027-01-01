// Time. The conductor reads the songs of the chapters you are near and hands the notes to the band, a little ahead of when they sound.
// On the way from one chapter to the next the songs change over like two records on a desk: the tempo glides from one to the other,
// the drums of both follow the scroll, and everything with a key (piano, strings, bass, singer) only ever belongs to the song that leads, so two keys never sound at once.
import { SONGS } from './songs.js';
import { PARTS } from './score.js';
import { clamp, lerp, smooth } from '../engine/clock.js';

const LEADS = 0.45, SINGS = 0.8; // how present a song must be before its bass plays, and its singer
const PATIENCE = 0.14; // how quickly the tempo follows, per step
const HOW_LOUD = { x: 1, o: 0.55, '.': 0.24 };
const ROLL = ['te', 'na', 'te', 'na', 'tin', 'na', 'ge', 'na']; // the tabla rolls into every new song

export function createConductor(band) {
  let step = 0, bpm = 74, next = 0, parts = [], leader = null, energy = 0, roll = 0;
  const playing = new Map(); // song id to where it began and how present it is

  // how much of a player the chapters around you ask for, in one song
  const mixOf = (id, name) => parts.reduce((most, { part, share }) => (part.song === id ? Math.max(most, (part[name] || 0) * share) : most), 0);

  // ---- who is near ----
  function listen() {
    const present = new Map();
    for (const { part, share } of parts) present.set(part.song, Math.max(present.get(part.song) || 0, share));
    for (const id of playing.keys()) if (!present.has(id)) playing.delete(id);
    for (const [id, share] of present) {
      const one = playing.get(id);
      if (one) one.share = share; else playing.set(id, { share, song: SONGS[id], from: Math.ceil(step / 4) * 4 });
    }
    const first = [...playing].reduce((best, one) => (!best || one[1].share > best[1].share ? one : best), null)?.[0] ?? null;
    if (first !== leader && first) { if (leader) roll = ROLL.length; leader = first; const one = playing.get(first); if (one.share < 0.7) one.from = Math.ceil((step + 4) / 4) * 4; }
  }

  // ---- one step of one song ----
  const late = (song, at, length, beat) => { const k = song.swingOn === 2 ? (beat % 4 === 2 ? 2 : 0) : beat % 2; return at + k * length * song.swing * 0.5; };
  function drums(song, beat, at, loud) {
    for (const name in song.drums) {
      const mark = song.drums[name][beat];
      if (!HOW_LOUD[mark]) continue;
      const tuned = name === 'na' || name === 'tin' ? 2 ** (song.tune / 12) : 1, human = 0.9 + 0.2 * Math.random();
      // the small strokes come with the speed of the scroll
      const strength = HOW_LOUD[mark] * (mark === '.' ? 0.5 + energy : 1);
      band.play(name, at + Math.random() * 0.005, { loud: loud * strength * human, rate: tuned * (0.99 + 0.02 * Math.random()) });
      if (name === 'kick' && mark === 'x') band.duck(at, 0.2 * loud);
    }
  }
  function singers(song, bar, beat, at, length, loud) {
    for (const { by, pan, loud: own, bars } of song.lead) {
      // the tune, then as long a rest in which the piano has the room to itself
      const round = bar % (bars.length * 1.5);
      if (round >= bars.length) continue;
      const line = bars[round], i = line.findIndex((one) => one.step === beat);
      if (i < 0) continue;
      const { note, steps, slide } = line[i], before = slide && (line[i - 1] || bars[(round + bars.length - 1) % bars.length].at(-1));
      band.play(by, at, { note, pan, long: steps * length * 0.94, loud: loud * own * (beat % 4 ? 0.82 : 1) * (0.94 + 0.12 * Math.random()), slideFrom: before?.note });
    }
  }
  function write(id, { song, share, from }, at, length) {
    const local = step - from;
    if (local < 0) return;
    const beat = local % song.steps, bar = Math.floor(local / song.steps), chord = song.chords[Math.floor(bar / song.hold) % song.chords.length], when = late(song, at, length, beat), leads = id === leader, last = bar % 8 === 7 && beat >= song.steps - 4;
    drums(song, beat, when, mixOf(id, 'drums') * share * lerp(0.82, 1.1, energy) * (last ? 1.15 : 1));
    if (!leads) return;
    const comp = song.comp[beat], low = song.bass[beat], piano = mixOf(id, 'piano');
    if (comp === 'x' || comp === 'o') chord.high.forEach((note, i) => band.play(song.piano, when + i * 0.011, { note, loud: piano * (comp === 'x' ? 0.8 : 0.45) * (0.9 + 0.15 * Math.random()) }));
    else if (comp !== '-') band.play(song.piano, when, { note: chord.high[comp], loud: piano * 0.7 });
    if (beat % 4 === 0 && song.drone[beat / 4]) band.play('tanpura', when, { note: song.drone[beat / 4], loud: mixOf(id, 'drone') });
    if (share < LEADS) return;
    if (low !== '-') { const wait = song.bass.slice(beat + 1).search(/\d/) + 1 || song.steps - beat; band.play('bass', when, { note: chord.low[low] ?? chord.low[0], long: wait * length * 0.92, loud: mixOf(id, 'bass') * smooth(clamp((share - LEADS) / 0.4)) * (beat ? 0.86 : 1) }); }
    if (share > SINGS) singers(song, bar, beat, when, length, mixOf(id, 'lead') * smooth(clamp((share - SINGS) / 0.15)));
  }

  return {
    get next() { return next; },
    get chord() { const one = playing.get(leader); if (!one) return [62, 65, 69, 72]; const bar = Math.max(0, Math.floor((step - one.from) / one.song.steps)); return one.song.chords[Math.floor(bar / one.song.hold) % one.song.chords.length].high; },
    get state() { return { leader, bpm, playing: [...playing].map(([id, { share }]) => [id, share]) }; },
    begin(at) { next = at; },
    // near: [{ id, share }] of the chapters around you, speed: how fast the scroll goes, 0 to 1
    follow(near, speed) { parts = near.filter(({ id, share }) => PARTS[id] && share > 0.02).map(({ id, share }) => ({ part: PARTS[id], share })); energy = speed; },
    // writes every note up to a moment
    until(end) {
      while (next < end) {
        listen();
        let sum = 0, weight = 0;
        for (const { song, share } of playing.values()) { sum += song.bpm * share * share; weight += share * share; }
        if (weight) bpm += (sum / weight - bpm) * PATIENCE;
        const length = 15 / bpm;
        if (step % 4 === 0) band.beat(length * 4, next);
        for (const [id, one] of playing) write(id, one, next, length);
        if (roll) { const i = ROLL.length - roll--; band.play(ROLL[i], next, { loud: 0.35 + i * 0.08 }); }
        next += length;
        step++;
      }
    },
  };
}
