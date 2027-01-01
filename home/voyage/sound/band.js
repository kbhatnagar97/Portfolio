// The players and the mixing desk. Every sound is one of the page's own takes (tools/bake-sounds.py), moved to the right pitch, place and loudness.
import { TAKES } from './takes.js';

const FILE = 'home/sound/band.m4a', CLICK_BEFORE = 0.25; // the click that opens the file comes within so many seconds
const OPEN = 17000, CLOSED = 480; // how far the whole mix opens, in hertz, and how dull it gets behind a page
const SOFT = 0.03; // seconds a note takes to die when it is let go

// loud: how it sits in the mix. hall and echo: how much of it goes into the room and into the repeats. held: it lasts as long as the note, others ring out.
// wide: how far its notes lie apart, low ones left and high ones right, in octaves from one side to the other
const PLAYERS = {
  keys: { desk: 'piano', loud: 0.21, pan: -0.1, hall: 0.3, echo: 0.14, wide: 2.2 }, felt: { desk: 'piano', loud: 0.27, pan: 0, hall: 0.4, echo: 0.14, wide: 2.2 },
  bass: { desk: 'bass', loud: 0.5, pan: 0, hall: 0.03, echo: 0, held: true },
  sitar: { desk: 'lead', loud: 0.3, pan: 0, hall: 0.42, echo: 0.3 }, flute: { desk: 'lead', loud: 0.24, pan: 0, hall: 0.62, echo: 0.3, held: true },
  vibes: { desk: 'lead', loud: 0.26, pan: -0.15, hall: 0.5, echo: 0.3, wide: 2.6 }, tanpura: { desk: 'drone', loud: 0.11, pan: 0.1, hall: 0.5, echo: 0 },
  kick: { desk: 'drums', loud: 0.56, pan: 0, hall: 0.02 }, snare: { desk: 'drums', loud: 0.26, pan: 0.05, hall: 0.16 }, rim: { desk: 'drums', loud: 0.18, pan: 0.18, hall: 0.24 },
  brush: { desk: 'drums', loud: 0.14, pan: -0.1, hall: 0.12 }, hat: { desk: 'drums', loud: 0.1, pan: 0.28, hall: 0.04 }, open: { desk: 'drums', loud: 0.09, pan: 0.28, hall: 0.08 },
  ride: { desk: 'drums', loud: 0.13, pan: -0.32, hall: 0.1 }, shaker: { desk: 'drums', loud: 0.07, pan: 0.42, hall: 0.06 }, snap: { desk: 'drums', loud: 0.2, pan: -0.15, hall: 0.3 },
  na: { desk: 'drums', loud: 0.2, pan: 0.24, hall: 0.14 }, tin: { desk: 'drums', loud: 0.18, pan: 0.22, hall: 0.18 }, te: { desk: 'drums', loud: 0.13, pan: 0.2, hall: 0.08 }, ge: { desk: 'drums', loud: 0.34, pan: -0.2, hall: 0.08 },
  key: { desk: 'drums', loud: 0.14, pan: -0.38, hall: 0.06 }, flap: { desk: 'drums', loud: 0.1, pan: 0.5, hall: 0.05 },
};
const NOISE = { desk: 'scene', loud: 0.3, pan: 0, hall: 0.3, echo: 0.1 }; // everything the pictures do

// the take nearest to a note, and how much faster or slower it has to run
const nearest = (takes, note) => {
  let best = null;
  for (const made in takes) if (best === null || Math.abs(made - note) < Math.abs(best - note)) best = made;
  return { take: takes[best], rate: 2 ** ((note - best) / 12) };
};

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

export function createBand(audio, { buffer, click }) {
  const level = (value) => { const g = audio.createGain(); g.gain.value = value; return g; };
  const filter = (type, frequency, q = 0.7) => { const f = audio.createBiquadFilter(); f.type = type; f.frequency.value = frequency; f.Q.value = q; return f; };
  const chain = (...nodes) => { nodes.reduce((a, b) => (a.connect(b), b)); return nodes[0]; };

  // ---- the desk: the music goes through one filter that opens and closes with the page, what the pictures do goes beside it ----
  const out = level(0), limit = audio.createDynamicsCompressor(), music = filter('lowpass', OPEN), hall = audio.createConvolver(), echo = audio.createDelay(2), again = level(0.36);
  limit.threshold.value = -9;
  limit.knee.value = 8;
  limit.ratio.value = 10;
  limit.attack.value = 0.004;
  limit.release.value = 0.18;
  chain(out, limit, audio.destination);
  music.connect(out);

  // a hall: noise that fades over three seconds, duller as it goes
  const room = audio.createBuffer(2, audio.sampleRate * 3, audio.sampleRate);
  for (const side of [0, 1]) {
    const wave = room.getChannelData(side);
    for (let i = 0, last = 0; i < wave.length; i++) { const k = i / wave.length, dull = 0.25 + 0.68 * k; last += (Math.random() * 2 - 1 - last) * (1 - dull); wave[i] = last * (1 - k) ** 4.2; }
  }
  hall.buffer = room;
  chain(hall, filter('highpass', 160), level(1.25), music);
  echo.delayTime.value = 0.5;
  chain(echo, filter('lowpass', 2300), again, echo);
  chain(again, level(0.8), music);
  again.connect(hall);

  const desks = Object.fromEntries(['piano', 'bass', 'lead', 'drone', 'drums', 'scene'].map((name) => { const g = level(1); g.connect(name === 'scene' ? out : music); return [name, g]; }));
  const glide = (param, to, at, slow) => param.setTargetAtTime(to, at, slow);

  // one take, played once. slideFrom: the note it slides in from. steps are not known here, only seconds
  const play = (name, at, { note = 0, loud = 1, pan = 0, long = 0, slideFrom = null, rate: faster = 1 } = {}) => {
    const how = PLAYERS[name] || NOISE, { take: [from, length], rate } = nearest(TAKES[name], note), speed = rate * faster, source = audio.createBufferSource(), g = audio.createGain(), side = audio.createStereoPanner();
    const full = length / speed, lasts = how.held && long ? Math.min(full, long) : full, volume = loud * how.loud;
    if (volume < 0.0005) return;
    source.buffer = buffer;
    source.playbackRate.setValueAtTime(speed, at);
    if (slideFrom) { source.playbackRate.setValueAtTime(speed * 2 ** ((slideFrom - note) / 12), at); source.playbackRate.exponentialRampToValueAtTime(speed, at + 0.11); }
    side.pan.value = Math.max(-1, Math.min(1, how.pan + pan + (how.wide ? (note - 64) / 6 / how.wide : 0)));
    g.gain.setValueAtTime(volume, at);
    if (lasts < full) { g.gain.setValueAtTime(volume, at + lasts); g.gain.setTargetAtTime(0, at + lasts, SOFT); }
    chain(source, g, side, desks[how.desk]);
    if (how.hall) chain(side, level(how.hall), hall);
    if (how.echo) chain(side, level(how.echo), echo);
    source.start(at, click + from, length);
    if (lasts < full) source.stop(at + lasts + SOFT * 6);
  };

  // ---- what sounds on and on, turned up and down as you go ----
  const noise = audio.createBuffer(1, audio.sampleRate * 4, audio.sampleRate), dust = audio.createBuffer(1, audio.sampleRate * 5, audio.sampleRate);
  noise.getChannelData(0).forEach((_, i, all) => { all[i] = Math.random() * 2 - 1; });
  for (let i = 0, wave = dust.getChannelData(0); i < 90; i++) wave[Math.floor(Math.random() * wave.length)] = (Math.random() * 2 - 1) * Math.random() ** 2;
  const loop = (sound) => { const s = audio.createBufferSource(); s.buffer = sound; s.loop = true; s.start(); return s; };
  const hum = level(0), humTone = filter('lowpass', 180), wind = level(0), windTone = filter('bandpass', 400, 0.8), crackle = level(0), motor = level(0), motorTone = filter('lowpass', 420), spin = audio.createOscillator();
  for (const [frequency, share] of [[36.7, 0.6], [73.4, 0.3], [73.8, 0.24], [110.1, 0.1]]) { const o = audio.createOscillator(); o.type = frequency > 40 ? 'sawtooth' : 'sine'; o.frequency.value = frequency; chain(o, level(share), humTone); o.start(); }
  chain(humTone, hum, out);
  chain(loop(noise), windTone, wind, out);
  chain(wind, level(0.5), hall);
  chain(loop(dust), filter('bandpass', 2600, 0.6), crackle, music);
  spin.type = 'sawtooth';
  chain(spin, motorTone, motor, out);
  spin.start();

  return {
    play,
    volume(loud, at, slow) { glide(out.gain, loud, at, slow); },
    // how loud each desk plays, and the repeats in time with the music
    desk(name, loud, at, slow = 0.12) { glide(desks[name].gain, loud, at, slow); },
    beat(seconds, at) { glide(echo.delayTime, Math.min(1.9, seconds * 0.75), at, 0.3); },
    // everything dips a little under each kick, so the low end stays clear
    duck(at, by) { for (const name of ['piano', 'drone']) { const { gain } = desks[name]; gain.setTargetAtTime(1 - by, at, 0.008); gain.setTargetAtTime(1, at + 0.07, 0.09); } },
    // open: 0 is behind a wall, 1 is in the room
    open(k, at) { glide(music.frequency, CLOSED * (OPEN / CLOSED) ** k, at, 0.16); },
    hum(loud, speed, at) { glide(hum.gain, loud * 0.1, at, 0.3); glide(humTone.frequency, 150 + Math.min(1, speed) * 240, at, 0.25); },
    wind(loud, speed, at) { glide(wind.gain, loud * 0.05, at, 0.18); glide(windTone.frequency, 260 + Math.min(2, speed) * 900, at, 0.18); },
    motor(loud, speed, at) { glide(motor.gain, loud * 0.026, at, 0.12); glide(spin.frequency, 48 + Math.min(3, speed) * 60, at, 0.12); },
    dust(loud, at) { glide(crackle.gain, loud * 0.5, at, 0.4); },
  };
}
