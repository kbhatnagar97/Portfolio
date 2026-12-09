import type { IAudioFrame, TCue } from '../contracts';
import { db, reap, seeded } from './util';

export interface ISynth {
  fade(on: boolean): void;
  update(frame: Readonly<IAudioFrame>): void;
  cue(cue: TCue, strength: number): void;
}

const RAMP_S = 0.03; // setTargetAtTime constant for the 30 Hz updates: no zipper noise
const MASTER = db(-6);
const ENGINE = db(-10);
const TYRES = db(-8);
const WIND = db(-14);
const KERB = db(-12);
const TUNNEL_WET = 0.35;
const MAX_VOICES = 8;
const HARMONICS = 24;
// the two band passes keep about a quarter of the pulse train's peak, so they are lifted back before the body sine joins
const FORMANT_LIFT = 4;
// major pentatonic semitones; 15 rungs span three octaves from C5
const PENTATONIC = [0, 2, 4, 7, 9];
const C5 = 523.25;

const softClip = () => {
  const curve = new Float32Array(1024);
  for (let i = 0; i < curve.length; i++) {
    const x = (i / (curve.length - 1)) * 2 - 1;
    curve[i] = Math.tanh(2.5 * x) / Math.tanh(2.5);
  }
  return curve;
};

const noiseBuffer = (ctx: BaseAudioContext, seconds: number, channels: number, decay: number) => {
  const random = seeded(97);
  const buffer = ctx.createBuffer(channels, Math.round(ctx.sampleRate * seconds), ctx.sampleRate);
  for (let c = 0; c < channels; c++) {
    const data = buffer.getChannelData(c);
    // decay 0 keeps flat noise; otherwise -60 dB at the end of the buffer
    for (let i = 0; i < data.length; i++) data[i] = (random() * 2 - 1) * (decay ? Math.exp((-6.9 * i) / data.length) : 1);
  }
  return buffer;
};

/**
 * Every sound of gdd 16 from oscillators and noise, nothing downloaded: engine, tyres, wind and kerb layers
 * updated at 30 Hz, a generated tunnel reverb, and short cue voices (at most 8) that disconnect when they end.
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

  const reverb = ctx.createConvolver();
  reverb.buffer = noiseBuffer(ctx, 0.8, 2, 1);
  const wet = ctx.createGain();
  wet.gain.value = 0;
  drive.connect(reverb).connect(wet).connect(master);

  const noise = noiseBuffer(ctx, 1, 1, 0);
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

  // engine: a pulse train at the firing frequency f0 = rpm / 20 reads as firing strokes, where stacked saws read as a
  // synth pad; two formants, a body sine an octave down, a soft clip, then a low pass the throttle opens
  const firing = ctx.createOscillator();
  // equal cosine harmonics sum to a band limited impulse train
  const harmonics = new Float32Array(HARMONICS + 1).fill(1);
  harmonics[0] = 0;
  firing.setPeriodicWave(ctx.createPeriodicWave(harmonics, new Float32Array(HARMONICS + 1)));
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

  const tyres = loop();
  const tyreLevel = gain(0);
  tyres.connect(filter('bandpass', 1100, 1.5)).connect(tyreLevel).connect(drive);

  const wind = loop();
  const windTone = filter('lowpass', 300);
  const windLevel = gain(0);
  wind.connect(windTone).connect(windLevel).connect(drive);

  const kerb = oscillator('square', 30);
  const kerbLevel = gain(0);
  kerb.connect(filter('lowpass', 140)).connect(kerbLevel).connect(drive);

  const start = ctx.currentTime;
  for (const source of [firing, body, kerb]) source.start(start);
  tyres.start(start);
  wind.start(start, 0.5);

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
  const burst = (srcs: AudioScheduledSourceNode[], nodes: AudioNode[], t: number, length: number, peak: number, type: BiquadFilterType, from: number, to = from, q = 1, pan = 0) => {
    const source = ctx.createBufferSource();
    source.buffer = noise;
    const band = filter(type, from, q);
    if (to !== from) band.frequency.exponentialRampToValueAtTime(to, t + length);
    const level = envelope(t, length, peak);
    const panner = ctx.createStereoPanner();
    panner.pan.value = pan;
    source.connect(band).connect(level).connect(panner).connect(cues);
    source.start(t, Math.random() * 0.5);
    source.stop(t + length + 0.02);
    srcs.push(source);
    nodes.push(source, band, level, panner);
  };
  const chord = (notes: readonly number[], spacing: number, length: number, peak: number) =>
    play((t, srcs, nodes) => notes.forEach((note, i) => tone(srcs, nodes, t + i * spacing, note, length, peak, i % 2 ? 'triangle' : 'sine')));
  const bell = (t: number, srcs: AudioScheduledSourceNode[], nodes: AudioNode[], frequency: number) => {
    tone(srcs, nodes, t, frequency, 0.3, 0.2);
    tone(srcs, nodes, t, frequency * 2.76, 0.18, 0.07);
  };

  const recipes: Record<TCue, (strength: number) => void> = {
    light: () => play((t, s, n) => tone(s, n, t, 880, 0.08, 0.25)),
    go: () => play((t, s, n) => burst(s, n, t, 0.3, 0.5, 'lowpass', 400)),
    spark: (rung) =>
      play((t, s, n) => {
        const step = Math.min(14, Math.max(0, Math.round(rung)));
        tone(s, n, t, C5 * 2 ** ((12 * Math.floor(step / 5) + PENTATONIC[step % 5]) / 12), 0.06, 0.18);
      }),
    tool: () =>
      play((t, s, n) => {
        tone(s, n, t, 1318.5, 0.15, 0.15);
        tone(s, n, t + 0.08, 1975.5, 0.2, 0.12);
      }),
    trail: () => chord([1046.5, 1318.5, 1568], 0.09, 0.25, 0.14),
    chip: () => play((t, s, n) => bell(t, s, n, 880)),
    gold: () =>
      play((t, s, n) => {
        burst(s, n, t, 0.03, 0.3, 'bandpass', 2500, 2500, 2);
        bell(t + 0.04, s, n, 1046.5);
      }),
    kiss: (side) => play((t, s, n) => burst(s, n, t, 0.25, 0.4, 'bandpass', 2000, 600, 1.5, 1 - 2 * side)),
    perfect: () =>
      play((t, s, n) => {
        tone(s, n, t, 784, 0.12, 0.2);
        tone(s, n, t + 0.08, 1175, 0.2, 0.2);
      }),
    good: () =>
      play((t, s, n) => {
        tone(s, n, t, 659.25, 0.12, 0.11);
        tone(s, n, t + 0.08, 988, 0.2, 0.11);
      }),
    contact: (impact) =>
      play((t, s, n) => {
        tone(s, n, t, 60, 0.25, 0.3 + 0.4 * impact);
        burst(s, n, t, 0.08, 0.2 + 0.4 * impact, 'highpass', 1800);
      }),
    scrape: () => play((t, s, n) => burst(s, n, t, 0.4, 0.25, 'bandpass', 1500, 1500, 3)),
    chain: (level) =>
      play((t, s, n) => {
        const base = 880 * 2 ** (level / 2);
        tone(s, n, t, base, 0.2, 0.15);
        tone(s, n, t + 0.06, base * 1.5, 0.25, 0.15);
      }),
    // strength 1 purple (bright), 0.5 green (warm), 0 yellow (flat)
    sector: (state) =>
      play((t, s, n) => {
        const [low, high] = state >= 1 ? [1568, 2093] : state >= 0.5 ? [784, 988] : [659.25, 659.25];
        tone(s, n, t, low, 0.15, 0.16);
        tone(s, n, t + 0.1, high, 0.25, 0.16);
      }),
    best: () => chord([523.25, 659.25, 784, 1046.5], 0.03, 0.6, 0.1),
    lap: () => chord([523.25, 784], 0.04, 0.4, 0.1),
    medal: (rank) => chord(rank >= 0.75 ? [523.25, 659.25, 784, 1046.5, 1318.5] : [523.25, 659.25, 784], 0.05, 0.7, 0.09),
    set: () => chord([523.25, 659.25, 784, 1046.5, 1318.5, 1568], 0.12, 1.6, 0.08),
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
      firing.frequency.setTargetAtTime(f0, t, RAMP_S);
      body.frequency.setTargetAtTime(f0 / 2, t, RAMP_S);
      engineTone.frequency.setTargetAtTime(900 + 3600 * frame.throttle, t, RAMP_S);
      engineLevel.gain.setTargetAtTime(ENGINE * (0.3 + 0.7 * frame.throttle), t, RAMP_S);
      tyreLevel.gain.setTargetAtTime(TYRES * frame.slip01 * frame.slip01, t, RAMP_S);
      windTone.frequency.setTargetAtTime(300 + 1500 * speed01, t, RAMP_S);
      windLevel.gain.setTargetAtTime(WIND * speed01 * speed01, t, RAMP_S);
      kerbLevel.gain.setTargetAtTime(frame.kerb ? KERB : 0, t, RAMP_S);
      wet.gain.setTargetAtTime(frame.enclosed ? TUNNEL_WET : 0, t, RAMP_S);
    },
    cue(cue, strength) {
      recipes[cue](strength);
    },
  };
};
