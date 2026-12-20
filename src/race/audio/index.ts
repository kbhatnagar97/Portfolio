import type { IAudio, IAudioFrame, TCue } from '../contracts';
import { onMoment, type TMomentKind } from '../game/moments';
import { createSynth, type ISynth } from './synth';
import { guarded } from './util';

type TNav = Navigator & { audioSession?: { type: string } };

/** The contract's frame plus the slipstream the loop reads from the car, which IAudioFrame does not carry. */
export interface ISoundFrame extends IAudioFrame {
  tow01: number;
}

export interface IRaceAudio extends IAudio {
  update(frame: Readonly<ISoundFrame>): void;
  /** True from the flag to the next start: music in place of the engine. */
  music(on: boolean): void;
}

// iPhone silent mode mutes Web Audio unless the session plays; that also pauses the visitor's music, so only while sound is on
const session = (type: 'playback' | 'auto') => {
  const audioSession = (navigator as TNav).audioSession;
  if (audioSession) audioSession.type = type;
};

const FADE_OUT_MS = 250;
// moments the sound marks by itself; the integration cues the game's events
const MOMENT_CUES: Partial<Record<TMomentKind, TCue>> = { collect: 'collect', combo: 'combo', rewind: 'rewind' };

/**
 * Sound for the race, off until the visitor turns it on (brief 13). The AudioContext is created or resumed only inside
 * enable(), which the caller runs inside a click, tap or key handler.
 */
export const createAudio = (): IRaceAudio => {
  let ctx: AudioContext | null = null;
  let synth: ISynth | null = null;
  let enabled = false;
  let musicOn = false;
  // a moment is emitted inside the fixed step: a failing sound must never stop the race
  const unlisten = onMoment(({ kind }) => {
    const cue = MOMENT_CUES[kind];
    if (!cue || !enabled || !synth) return;
    try {
      synth.cue(cue, 1);
    } catch {
      enabled = false;
    }
  });

  const safe = guarded({
    enable() {
      session('playback');
      if (!ctx) {
        ctx = new AudioContext({ latencyHint: 'interactive' });
        // one silent sample wakes iOS below 17
        const wake = ctx.createBufferSource();
        wake.buffer = ctx.createBuffer(1, 1, ctx.sampleRate);
        wake.connect(ctx.destination);
        wake.start();
        synth = createSynth(ctx);
      }
      void ctx.resume();
      synth?.fade(true);
      synth?.music(musicOn);
      enabled = true;
    },
    music(on: boolean) {
      if (on === musicOn) return;
      musicOn = on;
      if (enabled) synth?.music(on);
    },
    disable() {
      enabled = false;
      session('auto');
      synth?.fade(false);
      window.setTimeout(() => {
        if (!enabled) void ctx?.suspend();
      }, FADE_OUT_MS);
    },
    cue(cue: TCue, strength = 1) {
      if (enabled) synth?.cue(cue, strength);
    },
    suspend() {
      void ctx?.suspend();
    },
    resume() {
      if (enabled) void ctx?.resume();
    },
    dispose() {
      unlisten();
      synth?.music(false);
      enabled = false;
      session('auto');
      void ctx?.close();
      ctx = null;
      synth = null;
    },
  });

  return {
    get enabled() {
      return enabled;
    },
    // 30 times a second: kept out of guarded, which allocates an argument array per call
    update(frame: Readonly<ISoundFrame>) {
      if (!enabled || !synth) return;
      try {
        synth.update(frame);
      } catch {
        enabled = false;
      }
    },
    ...safe,
  };
};
