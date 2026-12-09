// The presenter (gdd 9.5 and 11): at 10 Hz it turns the notes the fixed step left and the game's status into the hud
// snapshot and the game's fields of ui, with every string filled from the copy. It owns the toast queue, the radio
// card queue, the sector card, the one hint slot, the launch line and the polite announcements.
import type {
  IBoard,
  ICarState,
  IChip,
  IGameState,
  IHudSnapshot,
  IInput,
  IRadioCard,
  IReferenceLap,
  ISectorCard,
  IStore,
  ITrack,
  ITrail,
  IUiSnapshot,
  TAssistMode,
  TGhostChoice,
  TMedal,
  TPauseReason,
  TPhase,
  TSectorIndex,
  TSectorState,
} from '../contracts';
import { COPY, fill } from '../content';
import { seconds3, splitTime, tenthsTime, wholeTime } from './format';
import { ghostTimeAt, type IGhostLap } from './ghost';
import { MEDAL_ORDER } from './medals';
import { NOTE, type ISession } from './session';
import { createToastQueue } from './toasts';

const SECTOR_CARD_MS = 2500;
const LONG_PAIR_WORDS = 6;
const ANNOUNCE_GAP_MS = 2000;
const HINT_CONTROLS_MS = 3000;
const FIRST_CORNER = [60, 200] as const;
const STOPPED_HINT_S = 3;
const MEDAL_TARGET_MS = 3000;
const H = COPY.hud;
const T = COPY.toast;
const [PIP_NEW, PIP_CAUGHT, PIP_SET, PIP_OPEN] = [...'ncso'].map((letter) => letter.charCodeAt(0));

/** What the game decided; the presenter only reads it. */
export interface IStatus {
  phase: TPhase;
  pauseReason: TPauseReason | null;
  lap: number;
  lights: number;
  assist: TAssistMode;
  autodrive: boolean;
  ghost: TGhostChoice;
  ghostOwnerReady: boolean;
  calm: boolean;
  clockMs: number; // game time, stopped while paused
  revved: boolean; // a forward input reached the grid
  goMs: number; // game time at lights out
  steered: boolean; // a steer input since lights out
  launch: 'perfect' | 'reaction' | null; // the launch line of gdd 8.2
  launchUntilMs: number;
  reactionMs: number;
  ready: boolean; // the 0.8 s beat after Resume
  stoppedS: number; // stopped under auto hold
  deltaLap: Readonly<IGhostLap> | null; // the active ghost, null for none or the reference
  deltaReference: boolean; // the active ghost is the reference lap
  deltaPurple: boolean; // the active ghost is Kshitij's or stands in for it
  ghostS: number; // NaN while the ghost is hidden
  medalsMs: readonly number[];
}

export interface IPresenterDeps {
  readonly hud: IStore<IHudSnapshot>;
  readonly ui: IStore<IUiSnapshot>;
  readonly track: ITrack;
  readonly chips: readonly IChip[];
  readonly trails: readonly ITrail[];
  readonly boards: readonly IBoard[];
  readonly state: Readonly<IGameState>;
  readonly session: ISession;
  readonly car: Readonly<ICarState>;
  readonly input: IInput;
  readonly reference: Readonly<IReferenceLap>;
  readonly refAtMs: Float32Array; // reference lap time per metre
  readonly sectorTotals: readonly [number, number, number];
  readonly lapMaxima: readonly number[]; // per sector: one chip per fork pair
  readonly status: IStatus;
}

export interface IPresenter {
  /** 10 Hz: one hud patch and one ui patch. */
  publish(): void;
  /** Phase level fields at once, so the camera and the key router never wait for the next publish. */
  phase(): void;
  /** A polite announcement, at most one every 2 s; a newer one of the same kind replaces a waiting one. */
  announce(kind: string, text: string): void;
  /** A new lap or the grid: transient text is cleared. */
  reset(): void;
}

const words = (text: string) => text.split(/\s+/).filter(Boolean).length;

export const createPresenter = (deps: IPresenterDeps): IPresenter => {
  const { hud, ui, track, chips, trails, boards, state, session, car, input, reference, refAtMs, sectorTotals: totals, lapMaxima, status } = deps;
  const sectorNames = track.sectors.map((sector) => sector.name);
  const slalomTotal = chips.filter((chip) => chip.placement === 'slalom').length;
  const boardOrder = [...boards].sort((a, b) => a.s - b.s);
  const boardText = boardOrder.map((board) => `${board.lines[0]} · ${board.lines[1]}`);
  const toasts = createToastQueue();
  const merge = (n: number, group: string) => fill(T.burst, { n, sector: group });
  const setDone = [false, false, false];
  const announcements: { kind: string; text: string }[] = [];
  let lastAnnounceMs = -Infinity;
  let radio: IRadioCard | null = null;
  let radioUntil = 0;
  let radioWaiting = -1;
  let radioId = 1;
  let sectorCard: ISectorCard | null = null;
  let sectorUntil = 0;
  let sectorId = 1;
  // tuples are rebuilt only when a value changes, so the shallow compare in the store sees no change
  let sectorStates: readonly [TSectorState, TSectorState, TSectorState] = ['live', 'none', 'none'];
  let sectorMs: readonly [number | null, number | null, number | null] = [null, null, null];
  let lapBySector: readonly [number, number, number] = [0, 0, 0];
  let setBySector: readonly [number, number, number] = [0, 0, 0];

  const showRadio = (index: number) => {
    const chip = chips[index];
    radio = {
      id: radioId++,
      header: COPY.radio.header,
      title: chip.title,
      line: chip.radio,
      label: chip.label,
      footer: COPY.radio.logged,
      ms: Math.min(5, Math.max(3, words(chip.radio) / 3 + 1)) * 1000,
    };
    radioUntil = status.clockMs + radio.ms;
    presenter.announce('gold', fill(H.announceGold, { title: chip.title, line: chip.radio }));
  };

  const chipNote = (index: number, fresh: boolean) => {
    const chip = chips[index];
    if (chip.gold && fresh) {
      // gdd 9.5: one card shows and one may wait; a third goes straight to the log, where every line already is
      if (radio === null) showRadio(index);
      else radioWaiting = index;
      return;
    }
    if (chip.gold) return toasts.push(fill(T.chipShort, { title: chip.title }), 'gold', false, null, null);
    const tagged = fresh && status.lap >= 2; // gdd 11.3: "New" reads against the set, which the HUD shows from lap 2
    if (chip.placement === 'slalom') {
      let got = 0;
      for (let i = 0; i < chips.length; i++) if (chips[i].placement === 'slalom') got += state.collected[i];
      return toasts.push(fill(T.slalom, { got, total: slalomTotal }), 'chip', tagged, null, 'slalom');
    }
    const pair = fill(T.chip, { title: chip.title, tag: chip.tag });
    const text = words(pair) > LONG_PAIR_WORDS ? fill(T.chipShort, { title: chip.title }) : pair;
    toasts.push(text, 'chip', tagged, sectorNames[chip.sector], null);
  };

  const sectorNote = (index: TSectorIndex) => {
    const split = state.sectorMs[index];
    const sectorState = session.splitStates[index];
    const got = session.lapBySector[index];
    const owner = reference.targetLabel;
    const time = splitTime(split);
    const stateText = sectorState === 'purple' || sectorState === 'green' || sectorState === 'yellow' ? fill(H.states[sectorState], { owner }) : '';
    presenter.announce('sector', fill(H.announceSector, { n: index + 1, time, state: stateText, got, total: totals[index] }));
    if (index === 2) return; // the finish shows the summary instead
    const badges: string[] = [];
    if (sectorState === 'purple') badges.push(fill(COPY.sectorCard.purple, { owner }));
    if (sectorState === 'green') badges.push(COPY.sectorCard.personalBest);
    if (got === lapMaxima[index]) badges.push(COPY.sectorCard.clean);
    if (setDone[index]) badges.push(COPY.sectorCard.setDone[index]);
    setDone[index] = false;
    sectorCard = {
      id: sectorId++,
      title: fill(COPY.sectorCard.title, { n: index + 1, name: sectorNames[index] }),
      count: fill(COPY.sectorCard.count, { got, total: totals[index] }),
      split: fill(COPY.sectorCard.split, { time }),
      state: sectorState,
      badges,
      ms: SECTOR_CARD_MS,
    };
    sectorUntil = status.clockMs + SECTOR_CARD_MS;
  };

  const drain = () => {
    const corners = track.corners;
    while (session.noteHead < session.noteTail) {
      const at = session.noteHead++ % session.noteKind.length;
      const a = session.noteA[at];
      const b = session.noteB[at];
      switch (session.noteKind[at]) {
        case NOTE.chip:
          chipNote(a, b === 1);
          break;
        case NOTE.trail:
          toasts.push(fill(T.toolSet, { short: trails[a].short, count: trails[a].tools.length }), 'trail', false, null, null);
          break;
        case NOTE.fullSet:
          toasts.push(fill(T.fullSet, { total: chips.length }), 'set', false, null, null);
          break;
        case NOTE.kiss:
          toasts.push(T.kiss, 'style', false, null, null);
          break;
        case NOTE.corner:
          toasts.push(fill(b === 1 ? T.perfect : T.good, { corner: corners[a].name }), 'style', false, null, null);
          break;
        case NOTE.contact:
          toasts.push(T.contact, 'warn', false, null, 'contact');
          break;
        case NOTE.chain:
          toasts.push(fill(T.chain, { n: a }), 'style', false, null, 'chain');
          break;
        case NOTE.recovered:
          toasts.push(T.recovered, 'style', false, null, null);
          break;
        case NOTE.century:
          toasts.push(T.century, 'style', false, null, null);
          break;
        case NOTE.sector:
          sectorNote(a as TSectorIndex);
          break;
        case NOTE.setDone:
          setDone[a] = true;
          break;
        case NOTE.light:
          presenter.announce('lights', fill(H.announceLights, { n: a }));
          break;
        case NOTE.go:
          presenter.announce('lights', H.announceGo);
          break;
      }
    }
  };

  /** gdd 9.5: one line; a later row of the table replaces an earlier one. */
  const hint = () => {
    const { phase, clockMs } = status;
    const touch = input.device === 'touch';
    let text: string | null = null;
    if (phase === 'grid' && !status.revved && !ui.get().sound) text = touch ? COPY.sound.hintTouch : COPY.sound.hintDesktop;
    if ((phase === 'grid' || phase === 'lights') && status.revved) text = COPY.start.revHint;
    if (phase === 'running' && status.lap === 1) {
      if (!status.steered && clockMs - status.goMs < HINT_CONTROLS_MS) {
        const source = input.lastSource;
        text = source === 'keys' ? H.hintKeys : source === 'touch' ? H.hintTouch : H.hintDesktop;
      }
      if (status.assist === 'cruise' && !status.autodrive && car.s >= FIRST_CORNER[0] && car.s <= FIRST_CORNER[1]) text = COPY.assist.firstCorner;
    }
    if (phase === 'running' && status.stoppedS >= STOPPED_HINT_S) text = H.stopped;
    if (phase === 'paused' && status.ready) text = COPY.pause.ready;
    return text;
  };

  const launchLine = (now: number) => {
    if (status.launch === null || now >= status.launchUntilMs) return null;
    return status.launch === 'perfect' ? COPY.start.perfectLaunch : fill(COPY.start.reaction, { time: seconds3(status.reactionMs) });
  };

  const refAt = (s: number) => {
    const i = Math.min(refAtMs.length - 2, Math.floor(s));
    return refAtMs[i] + (refAtMs[i + 1] - refAtMs[i]) * (s - i);
  };

  /** gdd 6.5: in Sector 3, the best medal whose time the projection comes within 3 s of. */
  const medalTarget = () => {
    if (status.phase !== 'running' || status.autodrive || car.s < track.sectors[2].from || Number.isNaN(reference.lapMs)) return null;
    const projection = (state.lapMs * reference.lapMs) / Math.max(1, refAt(car.s));
    for (let rank = MEDAL_ORDER.length - 1; rank >= 1; rank--) {
      const threshold = status.medalsMs[rank - 1];
      if (projection - threshold <= MEDAL_TARGET_MS) {
        const medal = MEDAL_ORDER[rank] as Exclude<TMedal, 'none'>;
        // the Author time is T_A itself, so whole seconds would round it the wrong way
        return fill(H.medalTarget, { medal: COPY.summary.medals[medal], time: medal === 'author' ? tenthsTime(threshold) : wholeTime(threshold) });
      }
    }
    return null;
  };

  const delta = () => {
    if (status.phase !== 'running' || status.lap < 2 || (!status.deltaLap && !status.deltaReference)) return null;
    const then = status.deltaReference ? refAt(car.s) : ghostTimeAt(status.deltaLap as IGhostLap, car);
    return Number.isNaN(then) ? null : Math.round((state.lapMs - then) / 10) * 10;
  };

  const nextBoard = () => {
    for (let i = 0; i < boardOrder.length; i++) if (boardOrder[i].s > car.s) return boardText[i];
    return boardText[0];
  };

  const trailHere = () => {
    for (let i = 0; i < trails.length; i++) if (car.s >= trails[i].from && car.s <= trails[i].to) return i;
    return -1;
  };

  // the pips string is rebuilt only when a pip changes: fifty characters at 10 Hz would be garbage for nothing
  const pipCodes = new Uint8Array(chips.length);
  const ascii = new TextDecoder();
  let pipsText = '';
  const pips = () => {
    let changed = false;
    for (let i = 0; i < chips.length; i++) {
      const code = state.collected[i] === 1 ? (session.freshLap[i] === 1 ? PIP_NEW : PIP_CAUGHT) : state.set[i] === 1 ? PIP_SET : PIP_OPEN;
      if (code === pipCodes[i]) continue;
      pipCodes[i] = code;
      changed = true;
    }
    if (changed) pipsText = ascii.decode(pipCodes);
    return pipsText;
  };
  const inSet = new Int32Array(3);

  const tuple = <T extends string | number | null>(cached: readonly [T, T, T], a: T, b: T, c: T): readonly [T, T, T] =>
    cached[0] === a && cached[1] === b && cached[2] === c ? cached : [a, b, c];

  const publishHud = () => {
    const finished = status.phase === 'finish' || status.phase === 'summary' || status.phase === 'finale';
    const running = status.phase === 'running';
    const sector: TSectorIndex = finished ? 2 : car.s >= track.sectors[2].from ? 2 : car.s >= track.sectors[1].from ? 1 : 0;
    const split = (i: number) => (Number.isNaN(state.sectorMs[i]) ? null : Math.round(state.sectorMs[i]));
    sectorStates = tuple(sectorStates, session.splitStates[0], session.splitStates[1], session.splitStates[2]);
    sectorMs = tuple(sectorMs, split(0), split(1), split(2));
    lapBySector = tuple(lapBySector, session.lapBySector[0], session.lapBySector[1], session.lapBySector[2]);
    inSet.fill(0);
    let set = 0;
    for (let i = 0; i < chips.length; i++) {
      inSet[chips[i].sector] += state.set[i];
      set += state.set[i];
    }
    setBySector = tuple(setBySector, inSet[0], inSet[1], inSet[2]);
    const trail = running ? trailHere() : -1;
    const deltaMs = delta();
    hud.set({
      speedKmh: Math.round(car.speed * 3.6),
      gear: car.gear,
      lapMs: finished ? Math.round(state.lapMs) : Math.floor(state.lapMs / 100) * 100,
      bestMs: session.best ? session.best.ms : null,
      deltaMs,
      deltaState: deltaMs === null ? 'none' : deltaMs < 0 ? (status.deltaPurple ? 'purple' : 'green') : 'yellow',
      sector,
      sectorStates,
      sectorMs,
      chips: state.chips,
      chipsTotal: chips.length,
      set,
      newThisLap: session.newThisLap,
      setFull: set === chips.length,
      pips: pips(),
      lapBySector,
      setBySector,
      sectorTotals: totals,
      trail: trail >= 0 ? trails[trail].short : null,
      trailGot: trail >= 0 ? session.toolsByTrail[trail] : 0,
      score: state.score,
      multiplier: state.multiplier,
      chain01: state.multiplier >= 5 ? 1 : (state.chain % 15) / 15,
      pending: state.pending,
      progress: Math.round((car.s / track.length) * 1000) / 1000,
      ghostProgress: Number.isNaN(status.ghostS) ? null : Math.round((status.ghostS / track.length) * 1000) / 1000,
      next: nextBoard(),
      pushing: car.pushing,
      medalTarget: medalTarget(),
    });
  };

  const presenter: IPresenter = {
    publish() {
      drain();
      const now = status.clockMs;
      if (radio !== null && now >= radioUntil) {
        radio = null;
        if (radioWaiting >= 0) {
          showRadio(radioWaiting);
          radioWaiting = -1;
        }
      }
      if (sectorCard !== null && now >= sectorUntil) sectorCard = null;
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
        toasts: toasts.tick(now, merge),
        radio,
        sectorCard,
      });
      publishHud();
    },
    phase() {
      ui.set({
        phase: status.phase,
        pauseReason: status.pauseReason,
        lap: status.lap,
        lights: status.lights,
        assist: status.assist,
        autodrive: status.autodrive,
        ghost: status.ghost,
        ghostOwnerReady: status.ghostOwnerReady,
        calm: status.calm,
      });
    },
    announce(kind, text) {
      const same = announcements.findIndex((waiting) => waiting.kind === kind);
      if (same >= 0) announcements[same].text = text;
      else announcements.push({ kind, text });
    },
    reset() {
      toasts.clear();
      radio = null;
      radioWaiting = -1;
      sectorCard = null;
      setDone.fill(false);
    },
  };
  return presenter;
};
