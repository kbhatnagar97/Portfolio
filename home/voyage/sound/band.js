// The players and the mixing desk. Every sound is one of the page's own takes (tools/bake-sounds.py), moved to the right pitch, place and loudness.
import { FILE, PAD_ROUND, TAKES } from './takes.js';
import { rng } from '../engine/clock.js';

const CLICK_BEFORE = 0.25; // the click that opens the file comes within so many seconds
const OPEN = 17000, CLOSED = 520, SHUT = 3200, BEHIND = 1500; // how far the whole mix opens, in hertz, how dull it gets behind a page, how dull just before a new song, and how dull the noises of the picture get behind a page
const SOFT = 0.03; // seconds a note takes to die when it is let go
const MOST = 40; // a phone can play about this many sounds at once. Past it the small ones are left out
const CEILING = 0.84; // nothing leaves louder than this, so no speaker ever clips
const TRIM = 0.5; // how hot the band goes into the tape and the compressor. Lower is cleaner and quieter

// loud: how it sits in the mix. pan: where it stands. held: it lasts as long as the note, others ring out.
// spread: how far apart its notes lie, low ones left and high ones right, for every octave away from its middle note.
// turns: it is struck again and again, so it goes round its takes. soft: it has a take for light strokes. both: a note sounds from the takes on either side of it in turn.
// twice: it is played by two hands, the second a moment later, a little softer and this far to the right, each from a different take
const PLAYERS = {
  rhodes: { desk: 'keys', loud: 0.3, held: true, middle: 58, spread: 0.5 }, bark: { desk: 'keys', loud: 0.3, held: true, middle: 58, spread: 0.5 }, pad: { desk: 'pad', loud: 0.07, middle: 71, spread: 0.9 },
  sub: { desk: 'bass', loud: 0.46, held: true }, log: { desk: 'bass', loud: 0.46, held: true },
  guitar: { desk: 'lead', loud: 0.24, pan: -0.4, held: true, both: true, twice: 0.65 }, chuck: { desk: 'lead', loud: 0.2, pan: -0.4, both: true, twice: 0.65 }, kalimba: { desk: 'lead', loud: 0.24, pan: 0.35, both: true }, marimba: { desk: 'lead', loud: 0.3, pan: 0.15, both: true },
  horns: { desk: 'horns', loud: 0.17, pan: 0.2, held: true, middle: 72, spread: 0.4 }, brass: { desk: 'horns', loud: 0.15, pan: -0.1, middle: 72, spread: 0.5 },
  kick: { desk: 'kick', loud: 0.74, soft: true }, snare: { desk: 'hands', loud: 0.16, pan: 0.05 },
  rim: { desk: 'hands', loud: 0.25, pan: 0.22, turns: true }, claps: { desk: 'hands', loud: 0.33, pan: -0.06, turns: true }, snap: { desk: 'hands', loud: 0.27, pan: -0.18, turns: true },
  conga: { desk: 'hands', loud: 0.26, pan: -0.3, turns: true }, tumba: { desk: 'hands', loud: 0.3, pan: -0.16, turns: true }, slap: { desk: 'hands', loud: 0.25, pan: -0.3, turns: true }, tip: { desk: 'hands', loud: 0.12, pan: -0.24, turns: true },
  talkLow: { desk: 'hands', loud: 0.3, pan: 0.3 }, talkUp: { desk: 'hands', loud: 0.3, pan: 0.3 }, talkHigh: { desk: 'hands', loud: 0.26, pan: 0.3 }, talkDown: { desk: 'hands', loud: 0.28, pan: 0.3 },
  djembe: { desk: 'hands', loud: 0.24, pan: 0.26, turns: true }, djslap: { desk: 'hands', loud: 0.22, pan: 0.26 }, djun: { desk: 'hands', loud: 0.36, pan: 0.1 },
  bell: { desk: 'hands', loud: 0.1, pan: 0.42 }, bellLow: { desk: 'hands', loud: 0.11, pan: 0.42 },
  shaker: { desk: 'tops', loud: 0.4, pan: 0.45, turns: true }, shekere: { desk: 'tops', loud: 0.46, pan: -0.45, turns: true }, hat: { desk: 'tops', loud: 0.22, pan: 0.3, turns: true }, openhat: { desk: 'tops', loud: 0.17, pan: 0.3 },
  crash: { desk: 'tops', loud: 0.16, pan: -0.2 }, key: { desk: 'scene', loud: 0.14, pan: -0.38 }, flap: { desk: 'scene', loud: 0.1, pan: 0.5 },
};
const NOISE = { desk: 'scene', loud: 0.3 }; // everything the pictures do

// Each group of players has its own place in the room. room: a small wooden one that makes drums sound played. hall: the long one behind everything. echo: repeats in time
const DESKS = {
  kick: { room: 0.04 }, bass: { room: 0.03 }, hands: { room: 0.32, hall: 0.12 }, tops: { room: 0.12, hall: 0.04 },
  keys: { room: 0.14, hall: 0.22, echo: 0.08 }, pad: { hall: 0.4 }, lead: { room: 0.2, hall: 0.26, echo: 0.2 }, horns: { room: 0.3, hall: 0.3, echo: 0.06 }, scene: { hall: 0.3, echo: 0.1 },
};
const DUCKED = { bass: 1, pad: 0.7, keys: 0.45 }; // who makes room for the kick, and how much of the dip they take

// the two takes nearest to a note, and how much faster or slower each has to run. Worked out once for every note, because notes come by the thousand
const known = new Map();
const nearest = (name, note) => {
  const key = name + note, takes = TAKES[name];
  if (!known.has(key)) known.set(key, Object.keys(takes).map(Number).sort((a, b) => Math.abs(a - note) - Math.abs(b - note)).slice(0, 2).map((made) => ({ take: takes[made], rate: 2 ** ((note - made) / 12) })));
  return known.get(key);
};
const TURNS = Object.fromEntries(Object.entries(TAKES).map(([name, takes]) => [name, Object.keys(takes).length]));
// a curve for a shaper: what comes out for everything that goes in between -1 and 1
const curve = (shape) => Float32Array.from({ length: 2049 }, (_, i) => { const x = i / 1024 - 1; return Math.sign(x) * shape(Math.abs(x)); });

// Browsers cut a different sliver off the front of a compressed file. The opening click tells how much
const clickIn = (buffer) => {
  const wave = buffer.getChannelData(0), end = Math.floor(CLICK_BEFORE * buffer.sampleRate);
  let loudest = 0;
  for (let i = 1; i < end; i++) if (Math.abs(wave[i]) > Math.abs(wave[loudest])) loudest = i;
  return loudest / buffer.sampleRate;
};
export async function loadTakes(audio) {
  const answer = await fetch(FILE);
  if (!answer.ok) throw new Error(`${FILE} answered ${answer.status}`);
  const buffer = await audio.decodeAudioData(await answer.arrayBuffer());
  return { buffer, click: clickIn(buffer) };
}

// The desk can be built before the takes are there: until `arrive` hands them over, plain tones hold the chords, so a click is answered at once
export function createBand(audio) {
  let buffer = null, click = 0;
  const level = (value) => { const g = audio.createGain(); g.gain.value = value; return g; };
  const filter = (type, frequency, q = 0.7) => { const f = audio.createBiquadFilter(); f.type = type; f.frequency.value = frequency; f.Q.value = q; return f; };
  const shaper = (shape) => { const s = audio.createWaveShaper(); s.curve = curve(shape); return s; };
  const squeeze = (threshold, ratio, attack, release, knee = 8) => { const c = audio.createDynamicsCompressor(); Object.entries({ threshold, ratio, attack, release, knee }).forEach(([name, value]) => { c[name].value = value; }); return c; };
  const chain = (...nodes) => { nodes.reduce((a, b) => (a.connect(b), b)); return nodes[0]; };
  const glide = (param, to, at, slow) => param.setTargetAtTime(to, at, slow);
  // for what is set with every picture: only a real change is worth telling the sound card
  const aims = new Map(), steer = (param, to, at, slow) => { const aim = aims.get(param); if (aim === undefined || Math.abs(to - aim) > 0.01 * Math.max(Math.abs(aim), 0.01)) { aims.set(param, to); glide(param, to, at, slow); } };
  const chance = rng(11);

  // ---- the desk, mixed like a record ----
  // the music loses the rumble no speaker can play and gains a little air, goes through a filter that opens and closes with the page and one that sweeps shut before a new song,
  // then a little tape warmth and a compressor that glues it.
  // What the pictures do goes beside all that. At the very end a limiter, and a ceiling nothing can pass
  const out = level(0), music = level(1), sweep = filter('lowpass', OPEN, 0.9), tone = filter('lowpass', OPEN);
  const rumble = filter('highpass', 40), presence = filter('peaking', 5000), air = filter('highshelf', 7000), arc = level(1);
  presence.Q.value = 0.8; // wide, and centred above the 2.5 to 4 kHz where a mix turns harsh
  presence.gain.value = 5.5;
  air.gain.value = 3.5;
  chain(music, rumble, presence, air, sweep, tone, level(TRIM), shaper((x) => Math.tanh(1.3 * x) / 1.3), squeeze(-20, 2.5, 0.02, 0.22, 12), level(0.7), arc, out);
  chain(out, squeeze(-7, 12, 0.003, 0.12, 4), shaper((x) => (x < 0.6 ? x : 0.6 + (CEILING - 0.6) * Math.tanh((x - 0.6) / (CEILING - 0.6)))), audio.destination);

  // two rooms made of noise that dies away: a short bright one, and a hall that gets duller as it fades
  const space = (seconds, steep, dullEnd) => {
    const room = audio.createBuffer(2, audio.sampleRate * seconds, audio.sampleRate), convolver = audio.createConvolver();
    for (const side of [0, 1]) {
      const wave = room.getChannelData(side);
      for (let i = 0, last = 0; i < wave.length; i++) { const k = i / wave.length, dull = 0.2 + dullEnd * k; last += (chance() * 2 - 1 - last) * (1 - dull); wave[i] = last * (1 - k) ** steep; }
    }
    convolver.buffer = room;
    return convolver;
  };
  const room = space(0.32, 2.4, 0.3), hall = space(2.6, 4.4, 0.7), echo = audio.createDelay(2), again = level(0.32);
  // the rooms answer only above the bass, so the low end stays in the middle and dry
  chain(room, filter('highpass', 180), level(0.9), music);
  chain(hall, filter('highpass', 240), level(1.1), music);
  echo.delayTime.value = 0.4;
  chain(echo, filter('lowpass', 2600), again, echo);
  chain(again, level(0.8), music);
  again.connect(hall);

  // what the pictures do has its own way out, so it can step back and go dull when a page stands in front
  const pictures = filter('lowpass', OPEN), picturesLoud = level(1);
  chain(pictures, picturesLoud, out);
  const desks = Object.fromEntries(Object.entries(DESKS).map(([name, sends]) => {
    const desk = level(1);
    desk.connect(name === 'scene' ? pictures : music);
    if (sends.room) chain(desk, level(sends.room), room);
    if (sends.hall) chain(desk, level(sends.hall), hall);
    if (sends.echo) chain(desk, level(sends.echo), echo);
    return [name, desk];
  }));

  // ---- one take, played once ----
  const sounding = [], turn = {}, held = {};
  let most = 0, holding = 0, shutUntil = 0;
  const roomFor = (desk, until, at) => {
    while (sounding.length && sounding[0] < audio.currentTime) sounding.shift();
    if (sounding.length >= MOST && desk !== 'kick' && desk !== 'bass') return false;
    sounding.splice(sounding.findLastIndex((end) => end <= until) + 1, 0, until);
    most = Math.max(most, holding + sounding.length - sounding.findIndex((end) => end > at));
    return true;
  };
  const voice = (name, at, { note = 0, loud = 1, pan = 0, rate: faster = 1, soft = false }) => {
    const how = PLAYERS[name] || NOISE, takes = TAKES[name], count = (turn[name] = (turn[name] || 0) + 1);
    const { take: [from, length], rate } = how.turns ? { take: takes[count % TURNS[name]], rate: 1 } : how.soft ? { take: takes[soft ? 1 : 0], rate: 1 } : nearest(name, note)[how.both ? count % 2 : 0];
    const source = audio.createBufferSource(), g = audio.createGain(), side = audio.createStereoPanner(), speed = rate * faster;
    source.buffer = buffer;
    source.playbackRate.value = speed;
    side.pan.value = Math.max(-1, Math.min(1, (how.pan || 0) + pan + (how.spread ? ((note - how.middle) / 12) * how.spread : 0)));
    chain(source, g, side, desks[how.desk]);
    return { how, source, g, from: click + from, length, full: length / speed, volume: loud * how.loud };
  };
  // long: how many seconds a held note lasts. skip: start so far into the take
  const play = (name, at, { long = 0, skip = 0, second = false, ...rest } = {}) => {
    if (!buffer || !TAKES[name]) return;
    const twice = PLAYERS[name]?.twice;
    if (twice && !second) play(name, at + 0.011, { long, skip, ...rest, second: true, pan: (rest.pan || 0) + twice, loud: (rest.loud ?? 1) * 0.8 });
    const { how, source, g, from, length, full, volume } = voice(name, at, rest), lasts = how.held && long ? Math.min(full, long) : full - skip;
    if (volume < 0.0005 || lasts <= 0 || !roomFor(how.desk, at + lasts, at)) return;
    g.gain.setValueAtTime(volume, at);
    if (lasts < full - skip) { g.gain.setValueAtTime(volume, at + lasts); g.gain.setTargetAtTime(0, at + lasts, SOFT); }
    source.start(at, from + skip, length - skip);
    if (lasts < full - skip) source.stop(at + lasts + SOFT * 6);
  };
  // notes that sound until others take their place: the pad, which goes round inside its take
  const round = (name, note, at, loud, slow) => {
    const { source, g, from, volume } = voice(name, at, { note, loud });
    source.loop = true;
    source.loopStart = from + PAD_ROUND[0];
    source.loopEnd = source.loopStart + PAD_ROUND[1];
    g.gain.setValueAtTime(0, at);
    g.gain.setTargetAtTime(volume, at, slow);
    source.start(at, source.loopStart);
    return { source, g };
  };
  // the same note as a plain tone, for the moment before the takes have arrived
  const plain = (name, note, at, loud) => {
    const source = audio.createOscillator(), g = level(0);
    source.type = 'triangle';
    source.frequency.value = 440 * 2 ** ((note - 69) / 12);
    chain(source, g, desks[PLAYERS[name].desk]);
    g.gain.setTargetAtTime(loud * PLAYERS[name].loud * 0.8, at, 0.08);
    source.start(at);
    return { source, g };
  };
  const hold = (name, notes, at, loud = 1, slow = 0.35) => {
    for (const { source, g } of held[name] || []) { g.gain.setTargetAtTime(0, at, slow * 0.6); source.stop(at + slow * 4); }
    holding += notes.length - (held[name]?.length || 0);
    held[name] = notes.map((note) => (buffer ? round(name, note, at, loud, slow) : plain(name, note, at, loud)));
  };

  // ---- what sounds on and on, turned up and down as you go ----
  const noise = audio.createBuffer(1, audio.sampleRate * 4, audio.sampleRate), dust = audio.createBuffer(1, audio.sampleRate * 5, audio.sampleRate);
  noise.getChannelData(0).forEach((_, i, all) => { all[i] = chance() * 2 - 1; });
  for (let i = 0, wave = dust.getChannelData(0); i < 90; i++) wave[Math.floor(chance() * wave.length)] = (chance() * 2 - 1) * chance() ** 2;
  const loop = (sound) => { const s = audio.createBufferSource(); s.buffer = sound; s.loop = true; s.start(); return s; };
  const hum = level(0), humTone = filter('lowpass', 180), wind = level(0), windTone = filter('bandpass', 400, 0.8), crackle = level(0), motor = level(0), motorTone = filter('lowpass', 420), spin = audio.createOscillator();
  // the hum of space is a low fifth on the key of the song that plays, so it never argues with the bass
  const drones = [[0.5, 0.6], [1, 0.3], [1.005, 0.24], [1.5, 0.1]].map(([ratio, share]) => { const o = audio.createOscillator(); o.type = ratio < 1 ? 'sine' : 'sawtooth'; o.frequency.value = 73.4 * ratio; chain(o, level(share), humTone); o.start(); return { o, ratio }; });
  chain(humTone, hum, pictures);
  chain(loop(noise), windTone, wind, pictures);
  chain(wind, level(0.5), hall);
  chain(loop(dust), filter('bandpass', 2600, 0.6), crackle, music);
  spin.type = 'sawtooth';
  chain(spin, motorTone, motor, pictures);
  spin.start();

  return {
    play, hold,
    arrive(takes) { ({ buffer, click } = takes); },
    get ready() { return !!buffer; },
    get most() { return most; },
    volume(loud, at, slow) { glide(out.gain, loud, at, slow); },
    // the repeats come three steps apart, in time with the music
    beat(step, at) { glide(echo.delayTime, Math.min(1.9, step * 3), at, 0.3); },
    // the bass, the pad and the piano dip under each kick, so the low end stays clear
    duck(at, by) { for (const name in DUCKED) { const { gain } = desks[name]; gain.setTargetAtTime(1 - by * DUCKED[name], at, 0.006); gain.setTargetAtTime(1, at + 0.07, 0.07); } },
    // before a new song the music goes dull, as if a door closed, and it opens on the first beat
    shut(from, until) { sweep.frequency.setValueAtTime(OPEN, from); sweep.frequency.exponentialRampToValueAtTime(SHUT, until); shutUntil = until; },
    lift(at) { sweep.frequency.setTargetAtTime(OPEN, Math.max(at, shutUntil + 0.001), 0.03); },
    // open: 0 is behind a wall, 1 is in the room. quiet: how far the music steps back, for a page that stands in front
    open(k, quiet, at) {
      steer(tone.frequency, CLOSED * (OPEN / CLOSED) ** k, at, 0.16);
      steer(music.gain, 1 - 0.45 * quiet, at, 0.2);
      steer(pictures.frequency, OPEN * (BEHIND / OPEN) ** quiet, at, 0.16);
      steer(picturesLoud.gain, 1 - 0.5 * quiet, at, 0.2);
    },
    // the whole band a little louder or softer, after the compressor, so the road has its quiet and its loud stretches
    loud(by, at) { steer(arc.gain, by, at, 0.5); },
    tune(note, at) { for (const { o, ratio } of drones) steer(o.frequency, 440 * 2 ** ((note - 69) / 12) * ratio, at, 0.4); },
    hum(loud, speed, at) { steer(hum.gain, loud * 0.045, at, 0.3); steer(humTone.frequency, 150 + Math.min(1, speed) * 240, at, 0.25); },
    wind(loud, speed, at) { steer(wind.gain, loud * 0.045, at, 0.18); steer(windTone.frequency, 260 + Math.min(2, speed) * 900, at, 0.18); },
    motor(loud, speed, at) { steer(motor.gain, loud * 0.02, at, 0.12); steer(spin.frequency, 48 + Math.min(3, speed) * 60, at, 0.12); },
    dust(loud, at) { steer(crackle.gain, loud * 0.5, at, 0.4); },
  };
}
