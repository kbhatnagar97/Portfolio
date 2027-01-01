// The players: every sound is made here by the page itself, there are no recordings
const hertz = (note) => 440 * 2 ** ((note - 69) / 12);
const SILENT = 0.0001; // a loudness curve may not touch zero

export function createBand(audio) {
  const out = audio.createGain(), limit = audio.createDynamicsCompressor(), dry = audio.createGain(), echo = audio.createDelay(1.5), room = audio.createConvolver();
  const noise = audio.createBuffer(1, audio.sampleRate * 2, audio.sampleRate);
  noise.getChannelData(0).forEach((_, i, all) => { all[i] = Math.random() * 2 - 1; });

  // a large room: noise that fades over four seconds
  const hall = audio.createBuffer(2, audio.sampleRate * 4, audio.sampleRate);
  for (const side of [0, 1]) hall.getChannelData(side).forEach((_, i, all) => { all[i] = (Math.random() * 2 - 1) * (1 - i / all.length) ** 3.4; });
  room.buffer = hall;

  const level = (value) => { const g = audio.createGain(); g.gain.value = value; return g; };
  const filter = (type, frequency, q = 0.7) => { const f = audio.createBiquadFilter(); f.type = type; f.frequency.value = frequency; f.Q.value = q; return f; };
  const chain = (...nodes) => { nodes.reduce((a, b) => (a.connect(b), b)); return nodes[0]; };

  out.gain.value = 0;
  limit.threshold.value = -12;
  limit.ratio.value = 8;
  chain(out, limit, audio.destination);
  dry.connect(out);
  chain(room, level(0.32), out);
  const again = level(0.34);
  echo.delayTime.value = 0.536; // three steps
  chain(echo, filter('lowpass', 2400), again, echo);
  chain(again, level(0.9), out);

  // up fast, down slowly
  const shape = (at, loud, rise, fall) => {
    const g = audio.createGain();
    g.gain.setValueAtTime(SILENT, at);
    g.gain.linearRampToValueAtTime(Math.max(SILENT, loud), at + rise);
    g.gain.exponentialRampToValueAtTime(SILENT, at + rise + fall);
    return g;
  };
  const tone = (type, frequency, at, length, to) => {
    const o = audio.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(frequency, at);
    o.connect(to);
    o.start(at);
    o.stop(at + length + 0.1);
    return o;
  };
  const hiss = (at, length, to) => { const s = audio.createBufferSource(); s.buffer = noise; s.connect(to); s.start(at, Math.random() * 1.2, length + 0.05); };
  const send = (node, { far = 0.5, back = 0.3 } = {}) => { node.connect(dry); if (far) chain(node, level(far), room); if (back) chain(node, level(back), echo); };

  // several pure tones at once, each [times the note, how loud], the way an organ builds one key
  const sum = (note, at, loud, rise, fall, parts, where) => {
    const g = shape(at, loud, rise, fall);
    for (const [times, share] of parts) { const own = level(share); own.connect(g); tone('sine', hertz(note) * times, at, rise + fall, own); }
    send(g, where);
  };
  const PIPES = [[1, 0.6], [2, 0.34], [3, 0.12], [4, 0.1], [0.5, 0.3]], BRONZE = [[1, 0.5], [2.76, 0.22], [5.4, 0.08], [2, 0.16]], WOOD = [[1, 0.8], [3.93, 0.16]], STRUCK = [[1, 0.62], [2, 0.2], [3, 0.08], [1.004, 0.3]];
  const voices = {
    organ: (note, at, loud) => sum(note, at, loud * 0.12, 0.05, 0.9, PIPES, { far: 0.9, back: 0.35 }),
    bell: (note, at, loud) => sum(note, at, loud * 0.1, 0.004, 2.6, BRONZE, { far: 0.9, back: 0.4 }),
    keys: (note, at, loud) => sum(note, at, loud * 0.13, 0.008, 1.5, STRUCK, { far: 0.6, back: 0.25 }),
    wood: (note, at, loud) => sum(note, at, loud * 0.13, 0.003, 0.28, WOOD, { far: 0.45, back: 0.25 }),
    pluck(note, at, loud) {
      const g = shape(at, loud * 0.09, 0.004, 0.34), soft = filter('lowpass', 2600, 2);
      soft.frequency.setValueAtTime(2600, at);
      soft.frequency.exponentialRampToValueAtTime(380, at + 0.3);
      soft.connect(g);
      tone('sawtooth', hertz(note), at, 0.4, soft);
      send(g, { far: 0.5, back: 0.3 });
    },
  };

  return {
    out,
    play: (voice, note, at, loud) => voices[voice](note, at, loud),
    strings(notes, at, length, loud) {
      const g = audio.createGain(), soft = filter('lowpass', 820);
      g.gain.setValueAtTime(0, at);
      g.gain.linearRampToValueAtTime(loud * 0.028, at + length * 0.4);
      g.gain.linearRampToValueAtTime(0, at + length * 1.3);
      soft.connect(g);
      for (const note of notes) for (const off of [0.997, 1.003]) tone('sawtooth', hertz(note) * off, at, length * 1.3, soft);
      send(g, { near: 1, far: 0.9, back: 0 });
    },
    bass(note, at, loud) {
      const g = shape(at, loud * 0.3, 0.012, 0.7), soft = level(0.25);
      soft.connect(g);
      tone('sine', hertz(note), at, 0.8, g);
      tone('triangle', hertz(note), at, 0.8, soft);
      g.connect(dry);
    },
    kick(at, loud) {
      const g = shape(at, loud * 0.42, 0.003, 0.3), o = tone('sine', 128, at, 0.4, g);
      o.frequency.exponentialRampToValueAtTime(46, at + 0.07);
      g.connect(dry);
    },
    hat(at, loud) {
      const g = shape(at, loud * 0.05, 0.001, 0.045);
      hiss(at, 0.06, chain(filter('highpass', 8000), g));
      g.connect(dry);
    },
    // things that sound on and on, turned up and down as you go
    forever() {
      const humLevel = level(0), humTone = filter('lowpass', 180), windLevel = level(0), windTone = filter('bandpass', 400, 0.8), engineLevel = level(0), engineTone = filter('lowpass', 360);
      for (const [frequency, share] of [[36.7, 0.6], [73.4, 0.3], [73.8, 0.24], [110.1, 0.1]]) { const o = audio.createOscillator(); o.type = frequency > 40 ? 'sawtooth' : 'sine'; o.frequency.value = frequency; chain(o, level(share), humTone); o.start(); }
      chain(humTone, humLevel, out);
      const wind = audio.createBufferSource();
      wind.buffer = noise;
      wind.loop = true;
      chain(wind, windTone, windLevel, out);
      windLevel.connect(room);
      wind.start();
      const motor = audio.createOscillator();
      motor.type = 'sawtooth';
      motor.frequency.value = 60;
      chain(motor, engineTone, engineLevel, out);
      motor.start();
      const glide = (param, to, slow = 0.25) => param.setTargetAtTime(to, audio.currentTime, slow);
      return {
        hum(loud, speed) { glide(humLevel.gain, loud * 0.13); glide(humTone.frequency, 160 + Math.min(1, speed) * 240); },
        wind(loud, speed) { glide(windLevel.gain, loud * 0.05, 0.18); glide(windTone.frequency, 260 + Math.min(2, speed) * 900, 0.18); },
        engine(loud, speed) { glide(engineLevel.gain, loud * 0.03, 0.12); glide(motor.frequency, 48 + Math.min(3, speed) * 60, 0.12); },
      };
    },
  };
}
