import type { TCue } from '../contracts';
import { weather } from '../fx/weather';
import type { ISoundFrame } from './index';
import { db, reap, seeded } from './util';

export interface ISynth {
  fade(on: boolean): void;
  update(frame: Readonly<ISoundFrame>): void;
  cue(cue: TCue, strength: number): void;
  /** After the flag: the engine and the race layers fade out under a soft music loop; false brings them back. */
  music(on: boolean): void;
}

const RAMP_S = 0.03; // setTargetAtTime constant for the 30 Hz updates: no zipper noise
const MASTER = db(-6);
const ENGINE = db(-10);
const TYRES = db(-10);
const SQUEAL = db(-16);
const WIND = db(-14);
const KERB = db(-12);
// the race layers stay under the engine: they colour it, never cover it (brief 13)
const BOOST = db(-17);
const TOW = db(-19);
const NEAR = db(-15);
const MUSIC = db(-16);
const MAX_VOICES = 8;
const RIVAL = db(-15);
const RAIN = db(-25);
const CYCLE = 6; // a V6 fires six times a cycle, over two turns of the crank
const HARMONICS = CYCLE * 22;
// the two band passes keep about a quarter of the pulse train's peak, so they are lifted back before the body sine joins
const FORMANT_LIFT = 4;

const softClip = () => {
  const curve = new Float32Array(1024);
  for (let i = 0; i < curve.length; i++) {
    const x = (i / (curve.length - 1)) * 2 - 1;
    curve[i] = Math.tanh(2.5 * x) / Math.tanh(2.5);
  }
  return curve;
};

const noiseBuffer = (ctx: BaseAudioContext, seconds: number) => {
  const random = seeded(97);
  const buffer = ctx.createBuffer(1, Math.round(ctx.sampleRate * seconds), ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = random() * 2 - 1;
  return buffer;
};

/**
 * Every sound of the race from oscillators and noise, nothing downloaded: engine, tyres, wind, kerb, boost, slipstream
 * and nearby car layers updated at 30 Hz, and short cue voices (at most 8) that disconnect when they end.
 */
export const createSynth = (ctx: AudioContext): ISynth => {
  const limiter = ctx.createDynamicsCompressor();
  limiter.threshold.value = -2;
  limiter.knee.value = 0;
  limiter.ratio.value = 20;
  limiter.attack.value = 0.002;
  limiter.release.value = 0.12;
  limiter.connect(ctx.destination);
  const master = ctx.createGain();
  master.gain.value = 0;
  master.connect(limiter);
  const drive = ctx.createGain();
  drive.connect(master);
  const cues = ctx.createGain();
  cues.connect(master);

  const noise = noiseBuffer(ctx, 1);
  const loop = () => {
    const source = ctx.createBufferSource();
    source.buffer = noise;
    source.loop = true;
    return source;
  };
  const filter = (type: BiquadFilterType, frequency: number, q = 0.7) => {
    const node = ctx.createBiquadFilter();
    node.type = type;
    node.frequency.value = frequency;
    node.Q.value = q;
    return node;
  };
  const gain = (value: number) => {
    const node = ctx.createGain();
    node.gain.value = value;
    return node;
  };
  const oscillator = (type: OscillatorType, frequency: number) => {
    const node = ctx.createOscillator();
    node.type = type;
    node.frequency.value = frequency;
    return node;
  };

  // engine: one turn of the wave is a whole engine cycle, six firing pulses of slightly different strength, so the
  // pitch is the firing frequency f0 = rpm / 20 and the rasp under it is the two banks and the uneven cylinders, as in
  // a real V6. Two formants for the exhaust, a body sine an octave down, combustion noise gated by the pulses, a soft
  // clip, then a low pass the throttle opens.
  const firing = ctx.createOscillator();
  const uneven = seeded(33);
  const harmonics = new Float32Array(HARMONICS + 1);
  const phases = new Float32Array(HARMONICS + 1);
  for (let k = 1; k <= HARMONICS; k++) {
    const order = k % CYCLE === 0 ? 1 : k % (CYCLE / 2) === 0 ? 0.42 : 0.07 + 0.13 * uneven();
    const roll = 1 / (1 + (k / (CYCLE * 9)) ** 2);
    harmonics[k] = order * roll;
    if (k % CYCLE) phases[k] = order * roll * (uneven() - 0.5);
  }
  const cycleWave = ctx.createPeriodicWave(harmonics, phases);
  firing.setPeriodicWave(cycleWave);
  const body = oscillator('sine', 100);
  const formants = gain(FORMANT_LIFT);
  const shaper = ctx.createWaveShaper();
  shaper.curve = softClip();
  shaper.oversample = '2x';
  const engineTone = filter('lowpass', 900);
  const engineLevel = gain(0);
  const shiftDip = gain(1);
  firing.connect(filter('bandpass', 700, 2)).connect(formants);
  firing.connect(filter('bandpass', 2200, 2)).connect(formants);
  formants.connect(shaper);
  body.connect(gain(db(-12))).connect(shaper);
  shaper.connect(engineTone).connect(engineLevel).connect(shiftDip).connect(drive);
  const combustion = loop();
  const gate = gain(0);
  firing.connect(gain(0.9)).connect(gate.gain);
  combustion.connect(filter('bandpass', 1700, 0.8)).connect(gate).connect(formants);
  // the turbine: a thin whistle that follows the revs and the throttle
  const turbo = oscillator('sine', 5200);
  const turboLevel = gain(0);
  turbo.connect(turboLevel).connect(shiftDip);

  // the car nearest by: the same engine through the air, its pitch bent by how fast the gap closes
  const other = ctx.createOscillator();
  other.setPeriodicWave(cycleWave);
  const otherLevel = gain(0);
  const otherTone = filter('lowpass', 1200);
  other.connect(filter('bandpass', 900, 0.9)).connect(otherTone).connect(otherLevel).connect(drive);

  // under cover the walls throw it all back: a second of dense echoes that close down as they fade
  const echo = ctx.createConvolver();
  const tail = ctx.createBuffer(2, Math.round(ctx.sampleRate * 1.1), ctx.sampleRate);
  for (let side = 0; side < 2; side++) {
    const data = tail.getChannelData(side);
    const random = seeded(11 + side);
    let soft = 0;
    for (let i = 0; i < data.length; i++) {
      const at = i / data.length;
      soft += (random() * 2 - 1 - soft) * (0.7 - 0.55 * at);
      data[i] = soft * (1 - at) ** 3;
    }
  }
  echo.buffer = tail;
  const echoLevel = gain(0);
  drive.connect(echoLevel).connect(echo).connect(master);

  const rain = loop();
  const rainLevel = gain(0);
  rain.connect(filter('highpass', 2600, 0.5)).connect(rainLevel).connect(master);

  const tyres = loop();
  const tyreLevel = gain(0);
  tyres.connect(filter('bandpass', 1100, 1.5)).connect(tyreLevel).connect(drive);
  // the squeal: rubber sticking and letting go, two rough tones close together that rise as the slide grows
  const squeal = [oscillator('sawtooth', 780), oscillator('sawtooth', 823)];
  const squealTone = filter('bandpass', 1500, 2.2);
  const squealLevel = gain(0);
  for (const voice of squeal) voice.connect(squealTone);
  squealTone.connect(squealLevel).connect(drive);

  const wind = loop();
  const windTone = filter('lowpass', 300);
  const windLevel = gain(0);
  wind.connect(windTone).connect(windLevel).connect(drive);

  const kerb = oscillator('square', 30);
  const kerbLevel = gain(0);
  kerb.connect(filter('lowpass', 140)).connect(kerbLevel).connect(drive);

  // boost: the electric motor's whine four times the firing frequency over a band of rushing air
  const boostAir = loop();
  const whine = oscillator('sine', 1600);
  const boostLevel = gain(0);
  boostAir.connect(filter('bandpass', 2400, 1.2)).connect(boostLevel);
  whine.connect(gain(db(-6))).connect(boostLevel);
  boostLevel.connect(drive);

  // slipstream: a low, wide rush of air behind the car ahead
  const towAir = loop();
  const towTone = filter('lowpass', 500);
  const towLevel = gain(0);
  towAir.connect(towTone).connect(towLevel).connect(drive);

  // a car alongside: its air brightens and swells as the gap closes, the passing whoosh
  const nearAir = loop();
  const nearTone = filter('bandpass', 500, 1.4);
  const nearLevel = gain(0);
  nearAir.connect(nearTone).connect(nearLevel).connect(drive);

  const start = ctx.currentTime;
  for (const source of [firing, body, kerb, whine, turbo, other, ...squeal]) source.start(start);
  combustion.start(start, 0.6);
  rain.start(start, 0.1);
  tyres.start(start);
  wind.start(start, 0.5);
  boostAir.start(start, 0.25);
  towAir.start(start, 0.75);
  nearAir.start(start, 0.4);

  let voices = 0;
  const play = (build: (t: number, srcs: AudioScheduledSourceNode[], nodes: AudioNode[]) => void) => {
    if (voices >= MAX_VOICES) return;
    voices++;
    const srcs: AudioScheduledSourceNode[] = [];
    const nodes: AudioNode[] = [];
    build(ctx.currentTime + 0.005, srcs, nodes);
    reap(srcs, nodes, () => voices--);
  };
  const envelope = (t: number, length: number, peak: number) => {
    const node = ctx.createGain();
    node.gain.setValueAtTime(0, t);
    node.gain.linearRampToValueAtTime(peak, t + 0.004);
    node.gain.exponentialRampToValueAtTime(0.0001, t + length);
    return node;
  };
  const tone = (srcs: AudioScheduledSourceNode[], nodes: AudioNode[], t: number, frequency: number, length: number, peak: number, type: OscillatorType = 'sine') => {
    const source = oscillator(type, frequency);
    const level = envelope(t, length, peak);
    source.connect(level).connect(cues);
    source.start(t);
    source.stop(t + length + 0.02);
    srcs.push(source);
    nodes.push(source, level);
  };
  const burst = (srcs: AudioScheduledSourceNode[], nodes: AudioNode[], t: number, length: number, peak: number, type: BiquadFilterType, from: number, to = from, q = 1) => {
    const source = ctx.createBufferSource();
    source.buffer = noise;
    const band = filter(type, from, q);
    if (to !== from) band.frequency.exponentialRampToValueAtTime(to, t + length);
    const level = envelope(t, length, peak);
    source.connect(band).connect(level).connect(cues);
    source.start(t, Math.random() * 0.5);
    source.stop(t + length + 0.02);
    srcs.push(source);
    nodes.push(source, band, level);
  };
  const chord = (notes: readonly number[], spacing: number, length: number, peak: number) =>
    play((t, srcs, nodes) => notes.forEach((note, i) => tone(srcs, nodes, t + i * spacing, note, length, peak, i % 2 ? 'triangle' : 'sine')));
  const twoNote = (from: number, to: number, peak: number) =>
    play((t, s, n) => {
      tone(s, n, t, from, 0.12, peak, 'triangle');
      tone(s, n, t + 0.09, to, 0.22, peak, 'triangle');
    });

  // the loop after the flag: C, G, A minor and F, a bar each, a plucked arpeggio of eighths over a held chord and a bass
  const BEAT_S = 0.24;
  const BARS = [
    [261.63, 329.63, 392],
    [196, 246.94, 293.66],
    [220, 261.63, 329.63],
    [174.61, 220, 261.63],
  ];
  const PLUCK = [0, 1, 2, 1, 2, 1, 0, 1];
  const musicLevel = gain(0);
  musicLevel.connect(master);
  let musicTimer = 0;
  let nextBeat = 0;
  let beat = 0;
  const note = (t: number, frequency: number, length: number, peak: number, type: OscillatorType) => {
    const source = oscillator(type, frequency);
    const level = envelope(t, length, peak);
    source.connect(level).connect(musicLevel);
    source.onended = () => level.disconnect();
    source.start(t);
    source.stop(t + length + 0.02);
  };
  // a lookahead scheduler: notes are placed on the audio clock a little ahead, so a slow frame never makes them late
  const scheduleMusic = () => {
    while (nextBeat < ctx.currentTime + 0.6) {
      const bar = BARS[Math.floor(beat / 8) % BARS.length];
      const step = beat % 8;
      note(nextBeat, bar[PLUCK[step]] * 2, 0.5, 0.3, 'triangle');
      if (step === 0) for (const f of bar) note(nextBeat, f, BEAT_S * 8, 0.12, 'sine');
      if (step % 4 === 0) note(nextBeat, bar[0] / 2, BEAT_S * 4, 0.35, 'sine');
      nextBeat += BEAT_S;
      beat++;
    }
  };

  /** The stands at the flag: a crowd's roar, swelling and dying away. */
  const cheer = (peak: number) =>
    play((t, s, n) => {
      for (const [frequency, q] of [[620, 0.9], [1150, 1.4]] as const) {
        const source = loop();
        const band = filter('bandpass', frequency, q);
        const level = gain(0);
        level.gain.setValueAtTime(0, t);
        level.gain.linearRampToValueAtTime(peak, t + 0.7);
        level.gain.setTargetAtTime(0, t + 1.6, 1.1);
        source.connect(band).connect(level).connect(cues);
        source.start(t, Math.random());
        source.stop(t + 6);
        s.push(source);
        n.push(source, band, level);
      }
    });
  /** Unburnt fuel lighting in the exhaust as the throttle shuts: a few short cracks. */
  const crackle = () =>
    play((t, s, n) => {
      const count = 2 + Math.floor(Math.random() * 3);
      for (let i = 0; i < count; i++) burst(s, n, t + i * 0.045 + Math.random() * 0.03, 0.035, 0.1 + Math.random() * 0.12, 'bandpass', 500 + Math.random() * 700, undefined, 1.4);
    });
  let throttle = 0;
  let near = 0;

  const recipes: Record<TCue, (strength: number) => void> = {
    light: () => play((t, s, n) => tone(s, n, t, 880, 0.08, 0.25)),
    go: () => play((t, s, n) => burst(s, n, t, 0.3, 0.5, 'lowpass', 400)),
    perfect: () =>
      play((t, s, n) => {
        tone(s, n, t, 784, 0.12, 0.2);
        tone(s, n, t + 0.08, 1175, 0.2, 0.2);
      }),
    // a pass rises, a lost place falls; a clean pass rings a little brighter
    overtake: (clean) => twoNote(659.25, 987.77, 0.12 + 0.06 * clean),
    lost: () => twoNote(659.25, 493.88, 0.1),
    bump: (impact) =>
      play((t, s, n) => {
        tone(s, n, t, 70, 0.22, 0.25 + 0.45 * impact);
        burst(s, n, t, 0.06, 0.1 + 0.3 * impact, 'lowpass', 900);
      }),
    // the moment the battery deploys; the layer carries the rest while the button is held
    boost: (on) => {
      if (on) play((t, s, n) => burst(s, n, t, 0.28, 0.16, 'bandpass', 600, 2400, 1.2));
    },
    tow: (on) => {
      if (on) play((t, s, n) => burst(s, n, t, 0.35, 0.08, 'lowpass', 400, 900));
    },
    contact: (impact) =>
      play((t, s, n) => {
        tone(s, n, t, 60, 0.25, 0.3 + 0.4 * impact);
        burst(s, n, t, 0.08, 0.2 + 0.4 * impact, 'highpass', 1800);
      }),
    scrape: () => play((t, s, n) => burst(s, n, t, 0.4, 0.25, 'bandpass', 1500, 1500, 3)),
    // a token: one bright blip
    collect: () => play((t, s, n) => tone(s, n, t, 1568, 0.08, 0.1, 'triangle')),
    // the combo climbs: a quick rising arpeggio
    combo: () => chord([784, 987.77, 1318.5], 0.045, 0.25, 0.09),
    // the tape runs back: a falling sweep
    rewind: () =>
      play((t, s, n) => {
        burst(s, n, t, 0.5, 0.18, 'bandpass', 2400, 300, 2);
        tone(s, n, t, 440, 0.4, 0.06, 'sawtooth');
      }),
    best: () => chord([523.25, 659.25, 784, 1046.5], 0.03, 0.6, 0.1),
    finish: () => {
      chord([523.25, 784], 0.04, 0.5, 0.1);
      cheer(0.16);
    },
    win: () => {
      chord([523.25, 659.25, 784, 1046.5, 1318.5], 0.07, 1.2, 0.09);
      cheer(0.3);
    },
    shift: () => {
      const t = ctx.currentTime;
      shiftDip.gain.cancelScheduledValues(t);
      shiftDip.gain.setValueAtTime(1, t);
      shiftDip.gain.linearRampToValueAtTime(0.3, t + 0.012);
      shiftDip.gain.linearRampToValueAtTime(1, t + 0.04);
    },
    ui: () => play((t, s, n) => tone(s, n, t, 2000, 0.003, 0.1, 'square')),
  };

  return {
    fade(on) {
      const t = ctx.currentTime;
      master.gain.cancelScheduledValues(t);
      master.gain.setValueAtTime(master.gain.value, t);
      master.gain.linearRampToValueAtTime(on ? MASTER : 0, t + 0.2);
    },
    update(frame) {
      const t = ctx.currentTime;
      const f0 = (4000 + frame.rpm01 * 8000) / 20;
      const speed01 = Math.min(1, frame.speed01);
      firing.frequency.setTargetAtTime(f0 / CYCLE, t, RAMP_S);
      turbo.frequency.setTargetAtTime(3000 + 4200 * frame.rpm01, t, RAMP_S * 3);
      turboLevel.gain.setTargetAtTime(0.012 * frame.throttle * frame.rpm01, t, RAMP_S * 3);
      if (throttle > 0.6 && frame.throttle < 0.25 && frame.rpm01 > 0.45) crackle();
      throttle = frame.throttle;
      const slide = Math.min(1, Math.max(0, (frame.slip01 - 0.25) / 0.6)) * (1 - 0.8 * weather.wet);
      squeal[0].frequency.setTargetAtTime(700 + 260 * slide + 40 * Math.sin(t * 9), t, RAMP_S);
      squeal[1].frequency.setTargetAtTime(742 + 275 * slide + 40 * Math.sin(t * 7.3), t, RAMP_S);
      squealLevel.gain.setTargetAtTime(SQUEAL * slide * Math.min(1, speed01 * 4), t, RAMP_S);
      // closing raises its note and leaving drops it, as a passing car's does
      const doppler = 1 + Math.max(-0.12, Math.min(0.12, (frame.near01 - near) * 3));
      near = frame.near01;
      other.frequency.setTargetAtTime((f0 / CYCLE) * 0.94 * doppler, t, 0.08);
      otherTone.frequency.setTargetAtTime(500 + 2600 * frame.near01, t, RAMP_S);
      otherLevel.gain.setTargetAtTime(RIVAL * frame.near01, t, 0.06);
      rainLevel.gain.setTargetAtTime(frame.enclosed ? 0 : RAIN * weather.rain, t, 0.2);
      echoLevel.gain.setTargetAtTime(frame.enclosed ? 0.55 : 0, t, 0.12);
      body.frequency.setTargetAtTime(f0 / 2, t, RAMP_S);
      engineTone.frequency.setTargetAtTime(900 + 3600 * frame.throttle, t, RAMP_S);
      engineLevel.gain.setTargetAtTime(ENGINE * (0.3 + 0.7 * frame.throttle), t, RAMP_S);
      tyreLevel.gain.setTargetAtTime(TYRES * frame.slip01 * frame.slip01, t, RAMP_S);
      windTone.frequency.setTargetAtTime(300 + 1500 * speed01, t, RAMP_S);
      windLevel.gain.setTargetAtTime(WIND * speed01 * speed01, t, RAMP_S);
      kerbLevel.gain.setTargetAtTime(frame.kerb ? KERB : 0, t, RAMP_S);
      whine.frequency.setTargetAtTime(f0 * 4, t, RAMP_S);
      boostLevel.gain.setTargetAtTime(BOOST * frame.boost01, t, RAMP_S);
      towTone.frequency.setTargetAtTime(500 + 700 * frame.tow01, t, RAMP_S);
      towLevel.gain.setTargetAtTime(TOW * frame.tow01 * speed01, t, RAMP_S);
      nearTone.frequency.setTargetAtTime(500 + 1500 * frame.near01, t, RAMP_S);
      nearLevel.gain.setTargetAtTime(NEAR * frame.near01 * frame.near01 * speed01, t, RAMP_S);
    },
    cue(cue, strength) {
      recipes[cue](strength);
    },
    music(on) {
      const t = ctx.currentTime;
      for (const [node, to] of [
        [drive.gain, on ? 0 : 1],
        [musicLevel.gain, on ? MUSIC : 0],
      ] as const) {
        node.cancelScheduledValues(t);
        node.setValueAtTime(node.value, t);
        node.linearRampToValueAtTime(to, t + (on ? 1.5 : 0.3));
      }
      window.clearInterval(musicTimer);
      if (!on) return;
      nextBeat = t + 0.8;
      beat = 0;
      scheduleMusic();
      musicTimer = window.setInterval(scheduleMusic, 200);
    },
  };
};
