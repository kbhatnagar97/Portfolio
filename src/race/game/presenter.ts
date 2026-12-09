// The presenter (v3 section 7): at 10 Hz it turns the notes the fixed step left and the game's status into the hud
// snapshot and the game's fields of ui: the tower rows, the one message slot, the one chapter card, the hint, the
// launch line and the polite announcements. Every string is built here from the copy, never inside a step.
import type {
  IChapterCard,
  IHudSnapshot,
  IInput,
  IMessage,
  IRivalInfo,
  IStore,
  ITowerRow,
  IUiSnapshot,
  TAssistMode,
  TPauseReason,
  TPhase,
  TSectorIndex,
  TSectorState,
} from '../contracts';
import { COPY, fill } from '../content';
import { DUEL_RIVAL, PLAYER, type IField } from '../sim/field';
import { seconds3, signedPoints, towerGap } from './format';
import { NOTE, type INotes } from './notes';
import type { IRules, TGameStateWritable } from './rules';

const G = COPY.game;
const ANNOUNCE_GAP_MS = 2000;
const HINT_CONTROLS_MS = 4000;
const HINT_BOOST_MS = 4000;
const HINT_BOOST_AFTER_MS = 6000;
const STOPPED_HINT_S = 3;
const MESSAGE_MS = { overtake: 2200, lost: 1800, contact: 1800, boost: 1500, tow: 1500, sector: 1800, info: 1500 } as const;
const PRIORITY = { overtake: 3, lost: 3, contact: 3, sector: 2, boost: 1, tow: 1, info: 1 } as const;
const CARD_ITEMS = 3;
const GAP_FLOOR = 10; // m/s: a car crawling off the grid would read an endless gap
const TOW_SHOWN = 0.3;
const OVERTAKE_ENERGY = 0.1;
const AERO_SHOWN = 0.5;
const ENERGY_STEPS = 50;

/** What the game decided; the presenter only reads it. */
export interface IStatus {
  phase: TPhase;
  pauseReason: TPauseReason | null;
  races: number;
  lights: number;
  assist: TAssistMode;
  autodrive: boolean;
  calm: boolean;
  clockMs: number; // game time, stopped while paused
  goMs: number; // game time at lights out
  steered: boolean; // a steer input since lights out
  boosted: boolean; // boost used this race
  launch: 'perfect' | 'reaction' | null;
  launchUntilMs: number;
  reactionMs: number;
  ready: boolean; // the 0.8 s beat after Resume
  stoppedS: number; // stopped under auto hold
  bestMs: number | null; // fastest race on this device
}

export interface IPresenterDeps {
  readonly hud: IStore<IHudSnapshot>;
  readonly ui: IStore<IUiSnapshot>;
  readonly field: IField;
  readonly info: readonly IRivalInfo[];
  readonly state: Readonly<TGameStateWritable>;
  readonly rules: IRules;
  readonly notes: INotes;
  readonly input: IInput;
  readonly sectorMarks: readonly [number, number, number];
  readonly status: IStatus;
}

export interface IPresenter {
  /** 10 Hz: one hud patch and one ui patch. */
  publish(): void;
  /** Phase level fields at once, so the camera and the key router never wait for the next publish. */
  phase(): void;
  /** A polite announcement, at most one every 2 s; a newer one of the same kind replaces a waiting one. */
  announce(kind: string, text: string): void;
  /** A new race or the grid: the message, the card and waiting announcements are cleared. */
  reset(): void;
}

const words = (text: string) => text.split(/\s+/).filter(Boolean).length;

export const createPresenter = (deps: IPresenterDeps): IPresenter => {
  const { hud, ui, field, info, state, rules, notes, input, sectorMarks, status } = deps;
  const car = field.cars[PLAYER];
  const length = sectorMarks[2];
  const announcements: { kind: string; text: string }[] = [];
  let lastAnnounceMs = -Infinity;
  let message: IMessage | null = null;
  let messageUntil = 0;
  let messageId = 1;
  let card: IChapterCard | null = null;
  let cardUntil = 0;
  let cardId = 1;
  let boostHintFrom = -1; // game time the boost hint first showed this race
  let duelAnswered = false; // the duel car has passed the player back once this race
  // rows and tuples are rebuilt only when a value changes, so the store's shallow compare sees no change
  let ahead: ITowerRow | null = null;
  let behind: ITowerRow | null = null;
  let sectorStates: readonly [TSectorState, TSectorState, TSectorState] = ['none', 'none', 'none'];

  const say = (kind: IMessage['kind'], text: string) => {
    const now = status.clockMs;
    if (message !== null && now < messageUntil && PRIORITY[message.kind] > PRIORITY[kind]) return;
    message = { id: messageId++, text, kind, ms: MESSAGE_MS[kind] };
    messageUntil = now + message.ms;
  };

  const showCard = (rival: number, position: number) => {
    const { chapter, number, code, livery } = info[rival];
    const items = chapter.items.slice(0, CARD_ITEMS).map((item) => item.title);
    const seconds = Math.min(6, Math.max(3.5, words([chapter.title, chapter.line, ...items].join(' ')) / 3 + 1.5));
    card = {
      id: cardId++,
      position: `P${position}`,
      number,
      code,
      colour: livery.base,
      title: chapter.title,
      years: chapter.years,
      line: chapter.line,
      items,
      anchor: chapter.anchor,
      fresh: rules.fresh[rival] === 1,
      ms: seconds * 1000,
    };
    cardUntil = status.clockMs + card.ms;
  };

  const drain = () => {
    while (notes.head < notes.tail) {
      const at = notes.head++ % notes.kind.length;
      const a = notes.a[at];
      const b = notes.b[at];
      switch (notes.kind[at]) {
        case NOTE.overtake:
        case NOTE.lead: {
          const position = b & 15;
          const points = b >> 4;
          say('overtake', fill(notes.kind[at] === NOTE.lead ? G.lead : G.overtake, { code: info[a].code, points }));
          showCard(a, position);
          presenter.announce('pass', fill(G.announcePass, { code: info[a].code, short: info[a].chapter.short, position }));
          break;
        }
        case NOTE.retake:
          say('overtake', fill(G.retake, { position: b }));
          presenter.announce('pass', fill(G.announcePass, { code: info[a].code, short: info[a].chapter.short, position: b }));
          break;
        case NOTE.lost: {
          const fightsBack = a === DUEL_RIVAL && !duelAnswered;
          if (fightsBack) duelAnswered = true;
          say('lost', fill(fightsBack ? G.duelLost : G.lost, { code: info[a].code }));
          presenter.announce('pass', fill(G.announceLost, { code: info[a].code, short: info[a].chapter.short, position: b }));
          break;
        }
        case NOTE.duelWon:
          say('overtake', G.duelWon);
          break;
        case NOTE.contact:
          say('contact', fill(G.contact, { points: signedPoints(b) }));
          break;
        case NOTE.spin:
          say('contact', fill(G.spin, { points: signedPoints(b) }));
          break;
        case NOTE.wall:
          say('contact', fill(G.wall, { points: signedPoints(b) }));
          break;
        case NOTE.purple:
          say('sector', G.purple);
          break;
        case NOTE.ready:
          say('boost', G.overtakeReady);
          break;
        case NOTE.tow:
          say('tow', G.tow);
          break;
        case NOTE.light:
          presenter.announce('lights', fill(G.announceLights, { n: a }));
          break;
        case NOTE.go:
          presenter.announce('lights', G.announceGo);
          break;
      }
    }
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
        text = source === 'keys' ? G.hintKeys : source === 'touch' ? G.hintTouch : G.hintDesktop;
        if (status.assist === 'pro') text = G.hintBrake;
      }
      if (!status.boosted && boostHintFrom < 0 && since >= HINT_BOOST_AFTER_MS && car.aero01 > AERO_SHOWN) boostHintFrom = clockMs;
      if (!status.boosted && boostHintFrom >= 0 && clockMs - boostHintFrom < HINT_BOOST_MS) text = touch ? G.hintBoostTouch : G.hintBoostDesktop;
      if (status.stoppedS >= STOPPED_HINT_S) text = G.stopped;
    }
    if (phase === 'paused' && status.ready) text = COPY.hud.ready;
    return text;
  };

  const launchLine = (now: number) => {
    if (status.launch === null || now >= status.launchUntilMs) return null;
    return status.launch === 'perfect' ? G.perfectLaunch : fill(G.reaction, { time: seconds3(status.reactionMs) });
  };

  /** The tower row of car id at a gap in seconds; the same object while nothing on it changed. */
  const row = (cached: ITowerRow | null, id: number, seconds: number): ITowerRow => {
    const gap = towerGap(seconds);
    if (cached !== null && cached.car === id && cached.gap === gap) return cached;
    const { number, code, chapter, livery } = info[id - 1];
    return { car: id, number, code, short: chapter.short, colour: livery.base, gap };
  };

  const tower = () => {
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

  const publishHud = () => {
    const finished = status.phase === 'finish' || status.phase === 'summary';
    const progress = field.progress[PLAYER];
    const sector: TSectorIndex = finished || progress >= sectorMarks[1] ? 2 : progress >= sectorMarks[0] ? 1 : 0;
    const live = (i: number): TSectorState => (rules.sectorStates[i] !== 'none' ? rules.sectorStates[i] : status.phase === 'running' && i === sector ? 'live' : 'none');
    const [a, b, c] = [live(0), live(1), live(2)];
    if (sectorStates[0] !== a || sectorStates[1] !== b || sectorStates[2] !== c) sectorStates = [a, b, c];
    tower();
    hud.set({
      speedKmh: Math.round(car.speed * 3.6),
      gear: car.gear,
      raceMs: finished ? Math.round(state.raceMs) : Math.floor(state.raceMs / 100) * 100,
      bestMs: status.bestMs,
      position: state.position,
      fieldSize: field.state.enabled ? field.cars.length : 1,
      ahead,
      behind,
      energy01: Math.round(car.energy01 * ENERGY_STEPS) / ENERGY_STEPS,
      boosting: car.boosting,
      overtakeReady: car.overtakeMode && car.energy01 > OVERTAKE_ENERGY,
      towing: car.tow01 > TOW_SHOWN,
      aeroOpen: car.aero01 > AERO_SHOWN,
      sector,
      sectorStates,
      progress: Math.round(Math.min(1, Math.max(0, progress / length)) * 1000) / 1000,
      points: state.points,
    });
  };

  const presenter: IPresenter = {
    publish() {
      drain();
      const now = status.clockMs;
      if (message !== null && now >= messageUntil) message = null;
      if (card !== null && now >= cardUntil) card = null;
      let announce = ui.get().announce;
      // wall time, not game time: a screen reader keeps talking through a pause
      if (announcements.length > 0 && performance.now() - lastAnnounceMs >= ANNOUNCE_GAP_MS) {
        lastAnnounceMs = performance.now();
        announce = (announcements.shift() as { text: string }).text;
      }
      ui.set({
        announce,
        device: input.device,
        lastSource: input.lastSource,
        hint: hint(),
        launch: launchLine(now),
        message,
        chapter: card,
      });
      publishHud();
    },
    phase() {
      ui.set({
        phase: status.phase,
        pauseReason: status.pauseReason,
        races: status.races,
        lights: status.lights,
        assist: status.assist,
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
      card = null;
      ahead = null;
      behind = null;
      announcements.length = 0;
      boostHintFrom = -1;
      duelAnswered = false;
    },
  };
  return presenter;
};
