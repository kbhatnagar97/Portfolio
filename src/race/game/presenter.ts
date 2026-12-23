// The presenter: at 10 Hz it turns the notes the fixed step left and the game's status into the hud snapshot and the
// game's fields of ui: the cars ahead and behind, the combo, the boost, the next corner's advice, the one message slot,
// the hint, the launch line and the polite announcements. Every string is built here, never inside a step.
import type {
  ICarInfo,
  ICornerAdvice,
  IHudSnapshot,
  IInput,
  IMessage,
  IRivalInfo,
  IStore,
  ITowerRow,
  ITrack,
  IUiSnapshot,
  TAssistMode,
  TLaps,
  TWeather,
  TPauseReason,
  TPhase,
  TVenueId,
  TVenueMode,
} from '../contracts';
import { PLAYER, type IField } from '../sim/field';
import { brakeCapability } from '../sim/limits';
import { GAME_COPY as C } from './copy';
import { lapTime, towerGap } from './format';
import { NOTE, type INotes } from './notes';
import type { IRules, TGameStateWritable } from './rules';
import { CHAIN_S } from './score';
import type { ILapClock } from './laps';
import { OPEN_K } from '../sim/vehicle';
import type { ITokens } from './tokens';

const ANNOUNCE_GAP_MS = 2000;
const HINT_CONTROLS_MS = 4000;
const HINT_BOOST_MS = 4000;
const HINT_REWIND_MS = 3500;
// sat on the line this close behind a car for this long: it will not move over by itself, so the hint says what to do
const HELD_UP = { withinM: 24, offM: 1, afterMs: 1800, showMs: 5000, againMs: 14000 };
const STOPPED_HINT_S = 3;
const MESSAGE_MS: Readonly<Record<IMessage['kind'], number>> = {
  overtake: 2000,
  lost: 1600,
  contact: 1400,
  collect: 1200,
  combo: 1400,
  nearMiss: 1400,
  slipstream: 1600,
  boost: 1400,
  rewind: 1600,
  info: 1400,
};
const PRIORITY: Readonly<Record<IMessage['kind'], number>> = {
  overtake: 3,
  lost: 3,
  rewind: 3,
  combo: 2,
  nearMiss: 2,
  slipstream: 2,
  contact: 2,
  collect: 1,
  boost: 1,
  info: 1,
};
const GAP_FLOOR = 10; // m/s: a car crawling off the grid would read an endless gap
const TOW_SHOWN = 0.3;
const BOOST_MIN = 0.02;
const BOOST_STEPS = 50;
const COMBO_STEPS = 20;
const ADVICE_M = 400; // the next corner shows from this far out
// too fast: slowing to the corner's speed needs more than this share of what the brakes give on the way down, which is
// less the slower the car gets, once the time it takes to see the call and act on it has gone by
const ADVICE_BRAKE_SHARE = 0.7;
const ADVICE_REACT_S = 0.4;

/** What the game decided; the presenter only reads it. */
export interface IStatus {
  phase: TPhase;
  pauseReason: TPauseReason | null;
  races: number;
  lights: number;
  assist: TAssistMode;
  laps: TLaps; // chosen for the next race
  weather: TWeather;
  replay: boolean;
  autodrive: boolean;
  calm: boolean;
  clockMs: number; // game time, stopped while paused
  goMs: number; // game time at lights out
  steered: boolean; // a steer input since lights out
  boosted: boolean; // boost used this race
  setback: boolean; // a crash or a lost place this race: the rewind hint is due
  launch: 'perfect' | 'reaction' | null;
  launchUntilMs: number;
  reactionMs: number;
  ready: boolean; // the 0.8 s beat after Resume
  stoppedS: number; // stopped under auto hold
}

export interface IPresenterDeps {
  readonly venue: TVenueId;
  readonly mode: TVenueMode;
  readonly track: ITrack;
  readonly hud: IStore<IHudSnapshot>;
  readonly ui: IStore<IUiSnapshot>;
  readonly field: IField;
  readonly info: readonly IRivalInfo[];
  readonly state: Readonly<TGameStateWritable>;
  readonly rules: IRules;
  readonly tokens: ITokens;
  readonly laps: ILapClock;
  readonly notes: INotes;
  readonly input: IInput;
  readonly status: IStatus;
}

export interface IPresenter {
  /** 10 Hz: one hud patch and one ui patch. */
  publish(): void;
  /** Phase level fields at once, so the camera and the key router never wait for the next publish. */
  phase(): void;
  /** A polite announcement, at most one every 2 s; a newer one of the same kind replaces a waiting one. */
  announce(kind: string, text: string): void;
  /** A new race or the grid: the message and waiting announcements are cleared. */
  reset(): void;
}

export const createPresenter = (deps: IPresenterDeps): IPresenter => {
  const { laps, venue, mode, track, hud, ui, field, info, state, rules, tokens, notes, input, status } = deps;
  const car = field.cars[PLAYER];
  const { curvature, straight, count } = track.tables;
  const fieldSize = () => (field.state.enabled ? field.cars.length : 1);
  const announcements: { kind: string; text: string }[] = [];
  const shown = { boostFromMs: -1, rewindFromMs: -1, heldFromMs: -1, passFromMs: -Infinity, collectPoints: 0 };
  // each token's row takes the name of the corner it leads into, 'Casino row +150'
  const rowNames = tokens.tokens.map(({ s }) => {
    let best = track.corners[0];
    for (const corner of track.corners) if (track.wrap(corner.zoneTo - s) < track.wrap(best.zoneTo - s)) best = corner;
    return best?.name ?? '';
  });
  let lastAnnounceMs = -Infinity;
  let message: IMessage | null = null;
  let messageUntil = 0;
  let messageId = 1;
  // rows and advice are rebuilt only when a value changes, so the store's shallow compare sees no change
  let ahead: ITowerRow | null = null;
  let behind: ITowerRow | null = null;
  let corner: ICornerAdvice | null = null;

  const say = (kind: IMessage['kind'], text: string) => {
    const now = status.clockMs;
    if (message !== null && now < messageUntil && PRIORITY[message.kind] > PRIORITY[kind]) return;
    message = { id: messageId++, text, kind, ms: MESSAGE_MS[kind] };
    messageUntil = now + message.ms;
  };

  /** A row of tokens is one pop: while it shows, each token taken raises its sum in place under the same id. */
  const collected = (token: number, points: number) => {
    const now = status.clockMs;
    if (message !== null && message.kind === 'collect' && now < messageUntil) {
      shown.collectPoints += points;
      message = { ...message, text: C.collect(shown.collectPoints, rowNames[token]) };
      messageUntil = now + message.ms;
      return;
    }
    shown.collectPoints = points;
    say('collect', C.collect(points, rowNames[token]));
  };

  const drain = () => {
    while (notes.head < notes.tail) {
      const at = notes.head++ % notes.kind.length;
      const a = notes.a[at];
      const b = notes.b[at];
      switch (notes.kind[at]) {
        case NOTE.overtake:
        case NOTE.lead:
          say('overtake', notes.kind[at] === NOTE.lead ? C.lead(b) : C.overtake(info[a].driver.split(' ').at(-1) ?? '', b));
          presenter.announce('pass', C.announcePass(info[a].driver, state.position));
          break;
        case NOTE.retake:
          say('overtake', C.retake(b));
          presenter.announce('pass', C.announcePass(info[a].driver, b));
          break;
        case NOTE.lost:
          status.setback = true;
          say('lost', C.lost(info[a].code));
          presenter.announce('pass', C.announceLost(info[a].driver, b));
          break;
        case NOTE.collect:
          collected(a, b);
          break;
        case NOTE.combo:
          say('combo', C.combo(a));
          break;
        case NOTE.nearMiss:
          say('nearMiss', C.nearMiss(b));
          break;
        case NOTE.slipstream:
          say('slipstream', C.slipstream(b));
          break;
        case NOTE.rewind:
          say('rewind', C.rewind(a));
          break;
        case NOTE.lap:
          say('info', C.lap(lapTime(b)));
          break;
        case NOTE.lastLap:
          say('info', C.lastLap);
          break;
        case NOTE.crash:
          status.setback = true;
          break;
        case NOTE.light:
          presenter.announce('lights', C.announceLights(a));
          break;
        case NOTE.go:
          presenter.announce('lights', C.announceGo);
          break;
      }
    }
  };

  const cell = (s: number) => Math.min(count - 1, Math.floor(track.wrap(s)));

  /** On the line right behind a rival, going nowhere. */
  const heldUp = () => {
    if (!field.state.enabled || state.position < 2) return false;
    const gap = field.progress[field.state.order[state.position - 2]] - field.progress[PLAYER];
    return gap > 0 && gap < HELD_UP.withinM && Math.abs(field.traffic.offset[PLAYER]) < HELD_UP.offM && Math.abs(field.traffic.aim[PLAYER]) < HELD_UP.offM;
  };

  /** One line; a later row replaces an earlier one. */
  const hint = () => {
    const { phase, clockMs } = status;
    const since = clockMs - status.goMs;
    const touch = input.device === 'touch';
    let text: string | null = null;
    if (phase === 'running' && !status.autodrive) {
      if (!status.steered && since < HINT_CONTROLS_MS) {
        const source = input.lastSource;
        const real = source === 'keys' ? C.hintRealKeys : touch ? C.hintRealTouch : C.hintRealPointer;
        text = status.assist === 'real' ? real : status.assist === 'pro' ? (touch ? C.hintBrakeTouch : C.hintBrake) : source === 'keys' ? C.hintKeys : source === 'touch' ? C.hintTouch : C.hintDesktop;
      }
      if (!status.boosted && shown.boostFromMs < 0 && since >= HINT_CONTROLS_MS && straight[cell(car.s)] === 1) shown.boostFromMs = clockMs;
      if (!status.boosted && shown.boostFromMs >= 0 && clockMs - shown.boostFromMs < HINT_BOOST_MS) text = touch ? C.hintBoostTouch : C.hintBoostDesktop;
      if (!heldUp()) shown.heldFromMs = -1;
      else if (shown.heldFromMs < 0) shown.heldFromMs = clockMs;
      else if (clockMs - shown.heldFromMs > HELD_UP.afterMs) {
        if (clockMs - shown.passFromMs > HELD_UP.againMs) shown.passFromMs = clockMs;
        if (clockMs - shown.passFromMs < HELD_UP.showMs) text = C.hintPass;
      }
      if (status.setback && shown.rewindFromMs < 0 && state.rewinds > 0) shown.rewindFromMs = clockMs;
      if (shown.rewindFromMs >= 0 && clockMs - shown.rewindFromMs < HINT_REWIND_MS) text = touch ? C.hintRewindTouch : C.hintRewindDesktop;
      if (status.stoppedS >= STOPPED_HINT_S) text = C.stopped;
    }
    if (phase === 'paused' && status.ready) text = C.ready;
    return text;
  };

  const launchLine = (now: number) => {
    if (status.launch === null || now >= status.launchUntilMs) return null;
    return status.launch === 'perfect' ? C.perfectLaunch : C.reaction((Math.max(0, status.reactionMs) / 1000).toFixed(3));
  };

  /** The row of car id at a gap in seconds; the same object while nothing on it changed. */
  const row = (cached: ITowerRow | null, id: number, seconds: number): ITowerRow => {
    const gap = towerGap(seconds);
    if (cached !== null && cached.car === id && cached.gap === gap) return cached;
    const { number, code, team, livery }: ICarInfo = info[id - 1];
    return { car: id, number, code, team, colour: livery.base, gap };
  };

  const neighbours = () => {
    const { order, enabled } = field.state;
    const p = state.position - 1;
    const mine = field.progress[PLAYER];
    if (!enabled || p <= 0) ahead = null;
    else {
      const id = order[p - 1];
      ahead = row(ahead, id, (field.progress[id] - mine) / Math.max(GAP_FLOOR, car.speed));
    }
    if (!enabled || p >= order.length - 1) behind = null;
    else {
      const id = order[p + 1];
      behind = row(behind, id, -(mine - field.progress[id]) / Math.max(GAP_FLOOR, field.cars[id].speed));
    }
  };

  /** The next corner within 400 m: where to brake, the speed to take it at, and whether the car is too fast for it now. */
  const advice = (): ICornerAdvice | null => {
    if (status.phase !== 'running') return null;
    const next = track.nextCorner(car.s);
    const toMarker = track.delta(car.s, next.markerS);
    if (toMarker <= 0 || toMarker > ADVICE_M) return null;
    const apex = next.apexS ?? next.markerS;
    const kmh = Math.round((next.apexKmh ?? 0) / 5) * 5;
    const inM = Math.max(0, Math.round(track.delta(car.s, next.brakeS ?? next.markerS) / 10) * 10);
    const target = kmh / 3.6;
    const toApex = Math.max(1, track.delta(car.s, apex));
    // Assisted brakes by itself: the call is for those who do it themselves
    const left = Math.max(1, toApex - ADVICE_REACT_S * car.speed);
    const brakes = (brakeCapability(car.speed) + brakeCapability(target)) / 2;
    const tooFast = status.assist !== 'assisted' && car.speed > target && (car.speed * car.speed - target * target) / (2 * left) > ADVICE_BRAKE_SHARE * brakes;
    if (corner !== null && corner.label === next.label && corner.inM === inM && corner.kmh === kmh && corner.tooFast === tooFast) return corner;
    return { label: next.label, name: next.name, turn: curvature[cell(apex)] >= 0 ? 'left' : 'right', brake: next.brakeS !== null, inM, kmh, tooFast };
  };

  const publishHud = () => {
    const finished = status.phase === 'finish' || status.phase === 'summary';
    neighbours();
    corner = advice();
    hud.set({
      venue,
      mode,
      speedKmh: Math.round(car.speed * 3.6),
      gear: car.gear,
      raceMs: finished ? Math.round(state.raceMs) : Math.floor(state.raceMs / 100) * 100,
      position: state.position,
      fieldSize: fieldSize(),
      ahead,
      behind,
      points: state.points,
      combo: state.combo,
      comboLeft01: Math.round((rules.chain.left / CHAIN_S) * COMBO_STEPS) / COMBO_STEPS,
      boost01: Math.round(car.energy01 * BOOST_STEPS) / BOOST_STEPS,
      boosting: car.boosting,
      boostReady: Math.abs(curvature[cell(car.s)]) < OPEN_K && car.energy01 > BOOST_MIN,
      towing: car.tow01 > TOW_SHOWN,
      rewinds: state.rewinds,
      collected: state.collected,
      tokens: tokens.tokens.length * tokens.laps,
      progress: Math.round((Math.max(0, field.progress[PLAYER]) / track.length) * 1000) / 1000 % 1,
      lap: state.lap,
      laps: state.laps,
      lapMs: finished ? Math.round(state.lapMs) : Math.floor(state.lapMs / 100) * 100,
      delta: Number.isNaN(laps.delta) || status.phase !== 'running' ? null : Math.round(laps.delta * 20) / 20,
      corner,
    });
  };

  const presenter: IPresenter = {
    publish() {
      drain();
      const now = status.clockMs;
      if (message !== null && now >= messageUntil) message = null;
      let announce = ui.get().announce;
      // wall time, not game time: a screen reader keeps talking through a pause
      if (announcements.length > 0 && performance.now() - lastAnnounceMs >= ANNOUNCE_GAP_MS) {
        lastAnnounceMs = performance.now();
        announce = (announcements.shift() as { text: string }).text;
      }
      ui.set({ announce, device: input.device, lastSource: input.lastSource, hint: hint(), launch: launchLine(now), message });
      publishHud();
    },
    phase() {
      ui.set({
        phase: status.phase,
        pauseReason: status.pauseReason,
        races: status.races,
        lights: status.lights,
        assist: status.assist,
        laps: status.laps,
        weather: status.weather,
        replay: status.replay,
        autodrive: status.autodrive,
        calm: status.calm,
      });
    },
    announce(kind, text) {
      const same = announcements.findIndex((waiting) => waiting.kind === kind);
      if (same >= 0) announcements[same].text = text;
      else announcements.push({ kind, text });
    },
    reset() {
      message = null;
      ahead = null;
      behind = null;
      corner = null;
      announcements.length = 0;
      shown.boostFromMs = -1;
      shown.rewindFromMs = -1;
      shown.heldFromMs = -1;
      shown.passFromMs = -Infinity;
      shown.collectPoints = 0;
    },
  };
  return presenter;
};
