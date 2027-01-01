// Time. The conductor keeps one beat for the whole road and hands the notes of one song to the band, a little ahead of when they sound.
// The beat never stops. While someone reads, the bed plays: kick, shaker, a light hand drum, bass, soft piano. When they scroll, the busy drums and the figures come in on the next beat, and the tunes and horns a bar later.
// On the way to another stop the drums play a fill, a cymbal swells, the music goes dull, and the next song lands on the first beat of a bar.
// Only one song sounds at a time, so two keys never meet.
import { FILLS, SONGS, STEPS } from './songs.js';
import { PARTS } from './score.js';
import { clamp, lerp, smooth } from '../engine/clock.js';

const HOW_LOUD = { x: 1, o: 0.62, '.': 0.3 };
const GROOVE_IN = 0.16, GROOVE_OUT = 0.08, LEAD_IN = 0.3, LEAD_OUT = 0.18; // how much scrolling brings a layer in, and how little sends it home
const COMING = 0.3, LEFT = 0.75, GONE = 0.05, ARRIVED = 0.9; // how near the next stop must be, and how far the last one, before the song changes
const SETTLE = 2 * STEPS; // a new song plays at least this long
const PATIENCE = 0.08; // how quickly the tempo follows, per step
const SWELL = 1.9; // seconds the cymbal takes to swell
const MUTED = 'abcd';
const PAD_UP = 12; // the pad lies this many half steps above the chord of the piano

// How a hand plays the four sixteenths of a beat: how many thousandths of a second late, and how hard. Written down, not thrown by dice, so the groove is the same every time.
// Claps and snaps drag, the hand drums lean forward, the shakers push the beat and swallow the strokes between
const FEEL = {
  shaker: { late: [0, 6, 2, 8], hard: [1, 0.6, 0.84, 0.7] }, shekere: { late: [0, 5, 1, 7], hard: [1, 0.7, 0.9, 0.78] }, hat: { late: [0, 4, 2, 5], hard: [1, 0.7, 0.9, 0.75] },
  claps: { late: [13, 13, 13, 13], hard: [1, 0.8, 0.9, 0.8] }, snap: { late: [19, 19, 19, 19], hard: [1, 0.8, 0.9, 0.8] }, rim: { late: [3, 5, 3, 5], hard: [1, 0.86, 0.94, 0.88] },
  kick: { late: [0, 2, 0, 2], hard: [1, 0.9, 0.96, 0.9] }, hands: { late: [-5, -1, -4, 0], hard: [1, 0.84, 0.94, 0.88] },
};
const HANDS = ['conga', 'tumba', 'slap', 'tip', 'djembe', 'djslap', 'djun', 'talkLow', 'talkUp', 'talkHigh', 'talkDown']; // they stop for a fill

const stepsUntilNext = (bar, beat) => { const wait = bar.slice(beat + 1).search(/[^-]/); return wait < 0 ? STEPS - beat : wait + 1; };

export function createConductor(band) {
  let step = 0, bpm = 104, next = 0, parts = [], drive = 0;
  let id = null, song = null, from = 0, settled = 0; // the song that plays, the step it began on, and the step until which it stays
  let grooves = false, leads = false, leaving = null, turnBar = -1, chapter = null, padOn = null;
  let nearBefore = new Map(), downbeat = 0;
  const heard = new Map(); // how loud each player was when last asked, for the moment nobody near says

  // How loud a player is, by the chapters around you that share this song. A pair of numbers grows from the first to the second through the chapter
  const mix = (name, group) => {
    let sum = 0, weight = 0;
    for (const { part, share, through } of parts) {
      if (part.song !== id) continue;
      const level = part[name] ?? part[group] ?? 1;
      sum += (Array.isArray(level) ? lerp(level[0], level[1], through) : level) * share;
      weight += share;
    }
    if (weight) heard.set(name, sum / weight);
    return heard.get(name) ?? 1;
  };
  // how far the scrolling has come between two amounts of it, 0 to 1
  const moving = (little, much) => smooth(clamp((drive - little) / (much - little)));

  // ---- the song begins ----
  function land(to, at, first) {
    id = to;
    song = SONGS[to];
    from = step;
    settled = step + SETTLE;
    leaving = null;
    turnBar = -1;
    chapter = null;
    padOn = null;
    heard.clear();
    band.tune(song.tonic, at);
    if (first) { bpm = song.bpm; return; }
    band.lift(at);
    band.play('crash', at, { loud: 0.5 + 0.5 * moving(0, 0.5) });
  }

  // ---- once a beat: who is near, which layers play, is it time to go ----
  function decide(local, at, length) {
    const near = new Map();
    let top = null;
    for (const { part, share, id: where } of parts) {
      near.set(part.song, Math.max(near.get(part.song) || 0, share));
      if (!top || share > top.share) top = { share, where, song: part.song };
    }
    if (!top) return;
    if (!song) land(top.song, at, true);
    const atBar = local % STEPS === 0;
    if (!grooves && drive > GROOVE_IN) grooves = true; else if (grooves && atBar && drive < GROOVE_OUT) grooves = false;
    if (atBar) leads = grooves && drive > (leads ? LEAD_OUT : LEAD_IN);
    // another stop that shares this song: the drums mark it with a fill, and the players change
    if (top.song === id && top.where !== chapter) { if (chapter) turnBar = Math.floor(local / STEPS) + (local % STEPS > 8 ? 1 : 0); chapter = top.where; }

    if (!leaving && step >= settled) {
      const mine = near.get(id) || 0;
      let other = null;
      for (const [name, share] of near) if (name !== id && (!other || share > other.share)) other = { name, share };
      const coming = other && other.share > COMING && mine < LEFT && other.share > (nearBefore.get(other.name) || 0);
      if (other && (coming || mine < GONE || (other.share > ARRIVED && other.share > mine))) {
        // the new song lands on the next bar line, so never more than a bar away. Close to the line the fill is short
        const left = STEPS - (local % STEPS), wait = mine < GONE ? 4 : left, lands = at + wait * length;
        leaving = { to: other.name, at: step + wait };
        band.play('swell', Math.max(at, lands - SWELL), { loud: 0.8, skip: Math.max(0, SWELL - wait * length) });
        band.shut(at, lands);
      }
    }
    nearBefore = near;
  }

  // ---- one step of the song ----
  function write(local, at, length) {
    const beat = local % STEPS, bar = Math.floor(local / STEPS), chord = song.chords[bar % song.chords.length], swung = at + (beat % 2 ? song.swing * length : 0);
    if (beat === 0) downbeat = at;
    // In the last half bar before another song only the drums play on, so the old chords have faded when the new ones come
    const going = leaving && leaving.at - step <= STEPS, breaks = going && beat >= 8, filling = beat >= 8 && (going || bar % 8 === 7 || (grooves && bar === turnBar));
    const bed = 0.78 + 0.22 * moving(0, 0.3), groove = 0.6 + 0.4 * moving(GROOVE_OUT, 0.45), lead = 0.7 + 0.3 * moving(LEAD_OUT, 0.6);
    const strike = (name, mark, loud) => {
      const feel = FEEL[name] || FEEL.hands, k = beat % 4, strength = HOW_LOUD[mark] * feel.hard[k] * loud;
      band.play(name, swung + feel.late[k] / 1000, { loud: strength, soft: mark !== 'x' });
      if (name === 'kick') band.duck(swung, 0.55 * strength);
    };
    const rows = (layer, loud) => {
      for (const name in layer) {
        const mark = layer[name][bar % layer[name].length][beat];
        if (HOW_LOUD[mark] && !(filling && HANDS.includes(name))) strike(name, mark, loud * mix(name, 'drums'));
      }
    };

    // drums
    rows(song.drums.bed, bed);
    if (grooves) rows(song.drums.groove, groove);
    if (leads) rows(song.drums.lead, lead);
    if (filling) {
      // while someone reads the fill is only hinted at
      const fill = { ...FILLS[song.fill], ...(going && FILLS.away) }, rise = going ? 0.7 + 0.3 * ((beat - 8) / 7) : grooves ? 0.85 : 0.5;
      for (const name in fill) if (HOW_LOUD[fill[name][beat - 8]]) strike(name, fill[name][beat - 8], rise * Math.max(groove, 0.8) * mix(name, 'drums'));
    }

    // the pad holds every chord until the next one, above the piano so the two do not crowd each other
    if (chord !== padOn) { padOn = chord; band.hold('pad', chord.high.slice(1).map((note) => note + PAD_UP), at, mix('pad')); }
    if (going && beat === 8) band.hold('pad', [], at);
    if (breaks) return;

    // bass: each note lasts until the next
    const low = song.bass.bars[bar % song.bass.bars.length], bass = low[beat];
    if (bass !== '-') band.play(song.bass.by, swung, { note: chord.low[bass] ?? chord.low[0], long: stepsUntilNext(low, beat) * length * 0.9, loud: mix('bass') * bed * (beat ? 0.86 : 1) });

    // the piano: soft chords while someone reads. With the groove it barks on the accents.
    // A new song always opens with its chord
    const comp = song.comp[bar % song.comp.length], mark = local === 0 && comp[0] === '-' ? 'o' : comp[beat];
    if (mark !== '-') {
      const hard = mark === 'x' && grooves, keys = mix('keys') * (grooves ? groove : 0.7), long = stepsUntilNext(comp, beat) * length * 0.95;
      const held = mark === 'x' || mark === 'o' ? chord.high : [chord.high[mark]];
      held.forEach((note, i) => band.play(hard ? 'bark' : 'rhodes', swung + i * 0.009, { note, long, loud: keys * (mark === 'x' ? 1 : 0.8) }));
    }

    // figures made of the chord
    for (const riff of song.riffs) {
      const line = riff.bars[bar % riff.bars.length], sign = line[beat];
      if (sign === '-' || !(riff.layer === 'lead' ? leads : grooves)) continue;
      const loud = mix(riff.by, 'lead') * riff.loud * (riff.layer === 'lead' ? lead : groove) * (beat % 4 ? 0.85 : 1), long = Math.min(stepsUntilNext(line, beat), 8) * length * 0.95;
      // a letter is the same note as its digit, damped with the palm
      const damped = MUTED.indexOf(sign), played = sign === 'x' || sign === 'o' ? chord.high.slice(1) : [chord.high[damped < 0 ? sign : damped]];
      played.forEach((note, i) => band.play(damped < 0 ? riff.by : riff.muted, swung + i * 0.006, { note: note + riff.up, long, loud: loud * (sign === 'o' || damped >= 0 ? 0.7 : 1), pan: riff.pan }));
    }

    // the tunes, for whoever keeps going, and the piano's answers, which come with the groove
    for (const tune of song.tunes) if (tune.layer === 'lead' ? leads : grooves) for (const { step: on, steps, note } of tune.bars[bar % tune.bars.length]) if (on === beat) band.play(tune.by, swung, { note, long: steps * length * 0.95, loud: mix(tune.by, 'lead') * tune.loud * lead * (beat % 4 ? 0.88 : 1), pan: tune.pan });
  }

  const chordNow = () => (song ? song.chords[Math.max(0, Math.floor((step - from) / STEPS)) % song.chords.length] : null);
  return {
    get next() { return next; },
    // the notes of the chord that plays, and its lowest one, for sounds that want to be in tune
    get chord() { return chordNow()?.high ?? [53, 57, 60, 64]; },
    get root() { return chordNow()?.low[0] ?? 38; },
    // for tools that listen: which song, how fast, which layers, which bar and when it began
    get state() { return { leader: id, bpm, grooves, leads, bar: Math.floor((step - from) / STEPS), downbeat }; },
    begin(at) { next = at; },
    // near: [{ id, share, through }] of the chapters around you. speed: how much the visitor scrolls, 0 to 1
    follow(near, speed) { parts = near.filter(({ id: where, share }) => PARTS[where] && share > 0.02).map((one) => ({ ...one, part: PARTS[one.id] })); drive = speed; },
    // writes every note up to a moment
    until(end) {
      while (next < end) {
        if (leaving && step >= leaving.at) land(leaving.to, next, false);
        if (!song || (step - from) % 4 === 0) decide(step - from, next, 15 / bpm);
        if (!song) return; // nobody has said yet where on the road we are
        bpm += (SONGS[leaving?.to ?? id].bpm - bpm) * PATIENCE;
        const length = 15 / bpm;
        if ((step - from) % 4 === 0) band.beat(length, next);
        write(step - from, next, length);
        next += length;
        step++;
      }
    },
  };
}
