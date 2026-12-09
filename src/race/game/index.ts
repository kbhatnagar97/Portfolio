// createGame (contracts IGame, v3): the phases of a race, the fixed step that runs the input, the player's driver, the
// field of 12 and the rules, the saved progress (race:v2), the presenter, the debrief and the confetti. The integration
// calls step at 120 Hz, frame every frame and publishHud at 10 Hz. Per step numbers live on preallocated objects; text
// and objects are built at 10 Hz or at the finish, never per step.
import type { IBuildJob, IDebriefView, IGame, IInputFrame, IRaceResult, ISavedRace, TAssistMode, TCreateGame, TPhase } from '../contracts';
import { CHAPTERS, COPY, fill, RIVALS } from '../content';
import { createInput } from '../input';
import { createAutopilot } from '../sim/autopilot';
import { createDriver } from '../sim/driver';
import { createField, DUEL, FIELD_SIZE, PLAYER } from '../sim/field';
import { RPM_IDLE } from '../sim/gearbox';
import { createLine, type ILinePoint } from '../sim/line';
import { createDebriefBuilder } from './debrief';
import { createEvents } from './events';
import { lapTime } from './format';
import { clearNotes, createNotes, note, NOTE } from './notes';
import { createPresenter, type IStatus } from './presenter';
import { createReference, REFERENCE_SLICES } from './reference';
import { createRules, type TGameStateWritable } from './rules';
import { betterRace, clearSave, HISTORY, loadSave, writeSave } from './save';
import { createConfetti } from './view';

const LIGHTS = {
  full: { lamps: 5, gapS: 0.3, holdS: [0.4, 1.0] }, // gdd 8.2
  quick: { lamps: 3, gapS: 0.2, holdS: [0.3, 0.3] }, // Race again
  test: { lamps: 5, gapS: 0.04, holdS: [0, 0] }, // ?test: 0.2 s in all
} as const;
const CALIBRATION_WAIT_S = 1.0;
const REV_LIMIT = 0.75; // the limiter holds the rev charge inside the Perfect band (gdd 8.2)
const PERFECT_LAUNCH = 0.6;
const SLOW_LAUNCH = 0.15;
const SLOW_DRIVE = 0.7;
const SLOW_MS = 400;
const REACTION_MIN_MS = 100;
const LAUNCH_SHOW_MS = 2000;
const READY_S = 0.8;
const RPM_TOP = 12000;
const SPEED_FULL = 95; // m/s that reads as speed01 1
const BOOST_FADE_MS = 300;
const NEAR_M = 30;
const PARK_FACTOR = 0.9;
const PARK_DECEL = 12; // m/s²: the car rolls to a stop a few hundred metres past the line
const PARK_SHIFT = 2; // m/s toward the side of the road, out of the finishing rivals' way
const PARK_WIDE = 30; // past any reach: the autopilot clamps the target to the road
const PARK_LOOK_M = 150;
const RECORD_LIMIT = 1.02; // ?record refuses a race more than 2 percent slower than the reference race
const BUILD = String(import.meta.env.VITE_BUILD_ID ?? 'dev');

const pad2 = (value: number) => String(value).padStart(2, '0');

/** The local date, YYYY-MM-DD. */
const today = () => {
  const now = new Date();
  return `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`;
};

/** Little endian Uint16 samples as base64: the board's plausibility trace. */
const encodeTrace = (trace: Uint16Array, count: number) => {
  let text = '';
  for (let i = 0; i < count; i++) text += String.fromCharCode(trace[i] & 255, trace[i] >> 8);
  return btoa(text);
};

export const createGame: TCreateGame = ({ track, root, stage, hud, ui, reducedMotion }) => {
  const params = new URLSearchParams(location.search);
  const lightsTest = params.has('test');
  const recording = import.meta.env.DEV && params.has('record');

  const input = createInput({ root, stage });
  const frame: IInputFrame = {
    charge: 0,
    brake: 0,
    steerU: 0,
    steerAxis: 0,
    pointerLive: false,
    touchLive: false,
    touchU: 0,
    nudgeU: 0,
    push: false,
    boost: false,
    forward: false,
    steerTouched: false,
    source: 'wheel',
  };
  const line = createLine(track);
  const field = createField(track, line, RIVALS);
  const vehicle = field.vehicles[PLAYER];
  const { car, prev } = vehicle;
  const driver = createDriver(track, line, vehicle, field.drivers[PLAYER], field.traffic, PLAYER);
  const park = createAutopilot(track, line, vehicle);
  park.factor = PARK_FACTOR;
  const events = createEvents();
  const { of } = events;
  const notes = createNotes();
  const state: TGameStateWritable = {
    phase: 'intro',
    assist: 'assisted',
    autodrive: false,
    races: 0,
    raceMs: 0,
    lightsLit: 0,
    sectorMs: new Float64Array([NaN, NaN, NaN]),
    points: 0,
    position: FIELD_SIZE,
    startPosition: FIELD_SIZE,
    overtakes: 0,
    clean: 0,
    contacts: 0,
    bestMs: NaN,
    reactionMs: NaN,
  };
  const reference = createReference(track, line);
  const sectorMarks = [track.sectors[1].from, track.sectors[2].from, track.length] as const;
  const rules = createRules({ field, state, events, notes, reference: reference.race, sectorMarks, sessionBest: new Float64Array(3).fill(NaN) });
  const status: IStatus = {
    phase: 'intro',
    pauseReason: null,
    races: 0,
    lights: 0,
    assist: 'assisted',
    autodrive: false,
    calm: reducedMotion,
    clockMs: 0,
    goMs: 0,
    steered: false,
    boosted: false,
    launch: null,
    launchUntilMs: 0,
    reactionMs: NaN,
    ready: false,
    stoppedS: 0,
    bestMs: null,
  };
  const presenter = createPresenter({ hud, ui, field, info: RIVALS, state, rules, notes, input, sectorMarks, status });
  const debrief = createDebriefBuilder(track, field, RIVALS);
  const confetti = createConfetti(car);
  const linePoint: ILinePoint = { s: 0, d: 0, slope: 0, bend: 0 };

  // the visitor's progress, written to race:v2 at the finish, on a pause, at 10 Hz when it changed, and on pagehide
  const saved = loadSave(new Set(CHAPTERS.map((chapter) => chapter.id)));
  const progress = {
    races: saved.races,
    best: saved.best,
    fastest: saved.fastest,
    history: [...saved.history],
    chapters: new Set(saved.chapters),
    bestReactionMs: saved.bestReactionMs ?? NaN,
    calm: saved.calm,
    camera: saved.camera,
  };

  // per step numbers on one object, so nothing a step does boxes a double
  const t = {
    lightsS: 0,
    lamps: 5,
    gapS: 0.3,
    outS: 0,
    calibrating: false,
    readyS: 0,
    resumePhase: 'running' as TPhase,
    waitReaction: false,
    slowUntilMs: 0,
    seeked: false,
    autodriveRace: false,
    boostAtMs: -Infinity,
    parkCap: 0,
    parkOffset: 0,
    parkWanted: 0,
    dirty: false,
    debriefId: 1,
  };
  let debriefView: IDebriefView | null = null;
  let lastResult: IRaceResult | null = null;

  const lineD = (s: number) => {
    linePoint.s = s;
    return line.sample(linePoint).d;
  };

  const persist = () => {
    t.dirty = false;
    writeSave({
      v: 2,
      races: progress.races,
      best: progress.best,
      fastest: progress.fastest,
      history: progress.history,
      chapters: [...progress.chapters],
      bestReactionMs: Number.isNaN(progress.bestReactionMs) ? null : progress.bestReactionMs,
      assist: state.assist,
      camera: progress.camera,
      calm: progress.calm,
    });
  };

  const showBest = () => {
    state.bestMs = progress.fastest?.ms ?? NaN;
    status.bestMs = progress.fastest?.ms ?? null;
  };

  const setPhase = (phase: TPhase) => {
    state.phase = phase;
    status.phase = phase;
    presenter.phase();
  };

  const setAssistMode = (mode: TAssistMode) => {
    state.assist = mode;
    status.assist = mode;
    driver.mode = mode;
    input.setTouchBrake(mode === 'pro');
  };

  /** Every car on the grid for a new race, with a new seed for the rivals' reactions and corner variation. */
  const toGrid = () => {
    field.grid(lightsTest ? 1 + state.races : 1 + Math.floor(Math.random() * 0x7ffffffe));
    driver.autodrive = state.autodrive;
    driver.launch = 1;
    driver.reset();
    rules.reset();
    for (const rival of RIVALS) rules.fresh[rival.index] = progress.chapters.has(rival.chapter.id) ? 0 : 1;
    car.charge = 0;
    car.pushing = false;
    state.raceMs = 0;
    state.lightsLit = 0;
    state.reactionMs = NaN;
    status.lights = 0;
    status.steered = false;
    status.boosted = false;
    status.launch = null;
    status.reactionMs = NaN;
    status.stoppedS = 0;
    status.ready = false;
    status.pauseReason = null;
    t.waitReaction = false;
    t.slowUntilMs = 0;
    t.seeked = false;
    t.autodriveRace = false;
    t.boostAtMs = -Infinity;
    clearNotes(notes);
    presenter.reset();
    confetti.clear();
  };

  const startLights = (kind: keyof typeof LIGHTS) => {
    const lights = LIGHTS[lightsTest ? 'test' : kind];
    t.lightsS = 0;
    t.lamps = lights.lamps;
    t.gapS = lights.gapS;
    t.outS = lights.lamps * lights.gapS + lights.holdS[0] + Math.random() * (lights.holdS[1] - lights.holdS[0]);
    setPhase('lights');
  };

  /** gdd 8.2: the rev charge at lights out decides the launch; without revs the reaction is timed. */
  const lightsOut = () => {
    state.lightsLit = -1;
    status.lights = -1;
    state.races++;
    status.races = state.races;
    state.raceMs = 0;
    status.goMs = status.clockMs;
    t.autodriveRace = driver.autodrive;
    const rev = car.charge;
    if (!driver.autodrive) {
      if (rev >= PERFECT_LAUNCH) {
        status.launch = 'perfect';
        status.launchUntilMs = status.clockMs + LAUNCH_SHOW_MS;
      } else if (rev >= SLOW_LAUNCH) t.slowUntilMs = status.clockMs + SLOW_MS;
      else t.waitReaction = true;
      if (rev >= SLOW_LAUNCH) {
        of.launch.perfect = rev >= PERFECT_LAUNCH;
        events.emit('launch');
      }
    }
    // the reaction is not known yet at lights out; the launch line shows it once measured
    of.go.reactionMs = NaN;
    events.emit('go');
    note(notes, NOTE.go, 0, 0);
    setPhase('running');
  };

  const revs = () => {
    car.charge = Math.min(REV_LIMIT, frame.charge);
    car.throttle = car.charge;
    car.rpm = RPM_IDLE + (RPM_TOP - RPM_IDLE) * car.charge;
  };

  const gridStep = (dt: number) => {
    input.sample(frame, dt);
    revs();
    status.clockMs += dt * 1000;
    if (frame.forward) startLights('full');
  };

  const lightsStep = (dt: number) => {
    input.sample(frame, dt);
    revs();
    status.clockMs += dt * 1000;
    t.lightsS += dt;
    const lit = Math.min(t.lamps, Math.floor(t.lightsS / t.gapS + 1e-6));
    if (lit > state.lightsLit) {
      state.lightsLit = lit;
      status.lights = lit;
      of.light.lit = lit;
      events.emit('light');
      note(notes, NOTE.light, lit, 0);
      presenter.phase();
    }
    // the governor may still be measuring: lights out waits for it, by at most a second
    if (t.lightsS >= t.outS && (!t.calibrating || t.lightsS >= t.outS + CALIBRATION_WAIT_S)) lightsOut();
  };

  const reaction = () => {
    t.waitReaction = false;
    const ms = status.clockMs - status.goMs;
    if (ms < REACTION_MIN_MS) return;
    state.reactionMs = ms;
    status.reactionMs = ms;
    status.launch = 'reaction';
    status.launchUntilMs = status.clockMs + LAUNCH_SHOW_MS;
    if (progress.bestReactionMs <= ms) return;
    progress.bestReactionMs = ms;
    t.dirty = true;
  };

  const runStep = (dt: number) => {
    input.sample(frame, dt);
    status.clockMs += dt * 1000;
    if (t.waitReaction && frame.forward) reaction();
    if (frame.steerTouched) status.steered = true;
    if (driver.autodrive) t.autodriveRace = true;
    driver.launch = 1 - (1 - SLOW_DRIVE) * (status.clockMs < t.slowUntilMs ? 1 : 0);
    field.step(driver.drive(frame, dt), dt);
    car.charge = frame.charge;
    car.pushing = driver.status.pushing;
    status.stoppedS = driver.status.stoppedS;
    state.raceMs = field.clock.raceS * 1000;
    if (car.boosting) {
      status.boosted = true;
      t.boostAtMs = status.clockMs;
    }
    if (rules.step(dt)) finish();
  };

  const pausedStep = (dt: number) => {
    if (!status.ready) return;
    t.readyS -= dt;
    if (t.readyS > 0) return;
    status.ready = false;
    input.setEnabled(true);
    setPhase(t.resumePhase);
  };

  /** Past the flag the car rolls to a stop at the side of the road while the rivals finish and cool down. */
  const afterStep = (dt: number) => {
    status.clockMs += dt * 1000;
    t.parkCap = Math.max(0, t.parkCap - PARK_DECEL * dt);
    const most = PARK_SHIFT * dt;
    t.parkOffset += Math.min(most, Math.max(-most, t.parkWanted - t.parkOffset));
    park.cap = t.parkCap;
    park.throttle = Math.min(1, t.parkCap);
    park.offset = t.parkOffset;
    field.step(park.drive(), dt);
    car.charge = 0;
    car.pushing = false;
  };

  /** The line is crossed: the time is exact first, then the points are banked, the progress saved, the debrief built. */
  const finish = () => {
    const raceMs = field.finishS[PLAYER] * 1000;
    state.raceMs = raceMs;
    rules.bank();
    const autodrive = t.autodriveRace;
    const counted = !autodrive && !t.seeked;
    const race: ISavedRace = {
      ms: raceMs,
      position: state.position,
      points: state.points,
      overtakes: state.overtakes,
      clean: state.clean,
      contacts: state.contacts,
      topKmh: Math.round(rules.log.topSpeed * 3.6),
      assist: state.assist,
      day: today(),
    };
    const isBest = counted && betterRace(race, progress.best);
    if (!t.seeked) progress.races++;
    if (counted) {
      if (isBest) progress.best = race;
      if (progress.fastest === null || raceMs < progress.fastest.ms) progress.fastest = race;
      progress.history = [race, ...progress.history].slice(0, HISTORY);
    }
    showBest();
    persist();
    lastResult = {
      v: 1,
      raceMs,
      position: race.position,
      points: race.points,
      overtakes: race.overtakes,
      clean: race.clean,
      contacts: race.contacts,
      topKmh: race.topKmh,
      reactionMs: Number.isNaN(state.reactionMs) ? null : state.reactionMs,
      assist: state.assist,
      autodrive,
      trace: encodeTrace(rules.log.trace, rules.log.traces),
      build: BUILD,
    };
    const owner = recording && counted && state.assist === 'pro' && raceMs <= reference.race.raceMs * RECORD_LIMIT;
    debriefView = debrief.build(
      { id: t.debriefId++, raceMs, autodrive, isBest, bestMs: progress.fastest?.ms ?? null, reactionMs: state.reactionMs, devOwnerRace: owner ? JSON.stringify(race) : null },
      state,
      rules,
    );
    input.setEnabled(false);
    input.releaseAll();
    const { line: racing, wallLeft, wallRight, count } = track.tables;
    const cell = Math.min(count - 1, Math.floor(track.wrap(car.s + PARK_LOOK_M)));
    t.parkWanted = (wallLeft[cell] - racing[cell] > wallRight[cell] + racing[cell] ? 1 : -1) * PARK_WIDE;
    t.parkOffset = car.d - lineD(car.s);
    t.parkCap = car.speed;
    field.park();
    confetti.fire();
    setPhase('finish');
    of.finish.timeMs = raceMs;
    of.finish.position = state.position;
    of.finish.points = state.points;
    of.finish.best = isBest;
    of.finish.autodrive = autodrive;
    if (field.state.enabled && Number.isNaN(field.finishS[DUEL])) note(notes, NOTE.duelWon, 0, 0);
    events.emit('finish');
    const fieldSize = field.state.enabled ? FIELD_SIZE : 1;
    presenter.announce('finish', fill(COPY.game.announceFinish, { position: state.position, field: fieldSize, time: lapTime(raceMs) }));
  };

  events.on('overtake', (event) => {
    const id = RIVALS[event.rival].chapter.id;
    if (progress.chapters.has(id)) return;
    progress.chapters.add(id);
    t.dirty = true;
  });
  const pagehide = () => {
    if (t.dirty) persist();
  };
  addEventListener('pagehide', pagehide);
  let shownCamera = ui.get().camera;
  const unsubscribe = ui.subscribe(() => {
    // the integration writes ui.camera; race:v2 keeps it for the next visit
    const { camera } = ui.get();
    if (camera === shownCamera) return;
    shownCamera = camera;
    progress.camera = camera;
    t.dirty = true;
  });

  setAssistMode(saved.assist);
  status.calm = progress.calm ?? reducedMotion;
  confetti.setCalm(status.calm);
  showBest();
  field.grid(1);
  presenter.phase();

  const game: IGame = {
    state,
    car,
    prev,
    field: field.state,
    reference: reference.race,
    input,
    view: confetti.root,
    jobs() {
      const slices: IBuildJob[] = Array.from({ length: REFERENCE_SLICES }, () => ({ label: 'game: reference race', weight: 1, run: () => void reference.slice() }));
      return [
        ...slices,
        {
          label: 'game: reference race',
          weight: 1,
          run() {
            if (!reference.slice()) throw new Error('[race] the reference race did not finish in its jobs');
          },
        },
        { label: 'game: map', weight: 1, run: () => void debrief.map() },
      ];
    },
    step(dt) {
      switch (state.phase) {
        case 'grid':
          return gridStep(dt);
        case 'lights':
          return lightsStep(dt);
        case 'running':
          return runStep(dt);
        case 'paused':
          return pausedStep(dt);
        case 'finish':
        case 'summary':
          return afterStep(dt);
      }
    },
    frame(_camera, frameDt) {
      confetti.frame(frameDt);
    },
    publishHud() {
      presenter.publish();
      if (t.dirty) persist();
    },
    audioFrame(out) {
      out.rpm01 = Math.min(1, Math.max(0, (car.rpm - RPM_IDLE) / (RPM_TOP - RPM_IDLE)));
      out.throttle = car.throttle;
      out.speed01 = car.speed / SPEED_FULL;
      out.slip01 = car.slip;
      out.kerb = car.onKerb;
      out.boost01 = Math.min(1, Math.max(0, 1 - (status.clockMs - t.boostAtMs) / BOOST_FADE_MS));
      const half = track.length / 2;
      let nearest = NEAR_M;
      for (let id = 1; id < field.cars.length; id++) {
        if (field.traffic.active[id] === 0) continue;
        let ds = field.cars[id].s - car.s;
        if (ds > half) ds -= track.length;
        else if (ds < -half) ds += track.length;
        const dd = field.cars[id].d - car.d;
        nearest = Math.min(nearest, Math.sqrt(ds * ds + dd * dd));
      }
      out.near01 = 1 - nearest / NEAR_M;
      return out;
    },
    on: events.on,
    enter() {
      if (state.phase !== 'intro') return;
      toGrid();
      input.setEnabled(true);
      setPhase('grid');
    },
    go() {
      if (state.phase === 'grid') startLights('full');
    },
    pause(reason) {
      if (state.phase === 'paused') {
        status.pauseReason = reason;
        status.ready = false;
        presenter.phase();
        return;
      }
      if (state.phase !== 'grid' && state.phase !== 'lights' && state.phase !== 'running') return;
      t.resumePhase = state.phase;
      status.pauseReason = reason;
      input.setEnabled(false);
      input.releaseAll();
      if (t.dirty) persist();
      setPhase('paused');
    },
    resume() {
      if (state.phase !== 'paused' || status.ready) return;
      status.pauseReason = null;
      status.ready = true;
      t.readyS = READY_S;
      presenter.phase();
    },
    restart() {
      if (state.phase === 'intro') return;
      toGrid();
      input.setEnabled(true);
      startLights('quick');
    },
    endCelebration() {
      if (state.phase !== 'finish') return;
      ui.set({ debrief: debriefView });
      setPhase('summary');
    },
    setCalibrating(on) {
      t.calibrating = on;
    },
    setAssist(mode) {
      if (state.phase === 'lights' || state.phase === 'running') return;
      setAssistMode(mode);
      driver.reset();
      t.dirty = true;
      presenter.phase();
    },
    setAutodrive(on) {
      if (state.autodrive === on) return;
      state.autodrive = on;
      status.autodrive = on;
      driver.autodrive = on;
      // mid race the rivals' driver plans from where the car is now; off, the visitor's target starts there too
      if (on && state.phase !== 'grid' && state.phase !== 'lights') field.drivers[PLAYER].reset(1, 0);
      if (!on) driver.reset();
      presenter.phase();
    },
    setCalm(on) {
      progress.calm = on;
      status.calm = on;
      t.dirty = true;
      confetti.setCalm(on);
      presenter.phase();
    },
    setEffects(share) {
      confetti.setEffects(share);
    },
    setField(on) {
      field.setEnabled(on);
    },
    clearProgress() {
      clearSave();
      progress.races = 0;
      progress.best = null;
      progress.fastest = null;
      progress.history = [];
      progress.chapters.clear();
      progress.bestReactionMs = NaN;
      t.dirty = false;
      rules.fresh.fill(1);
      showBest();
      presenter.phase();
    },
    seek(s, speedKmh) {
      const at = track.wrap(s);
      field.seek(at, lineD(at), speedKmh / 3.6);
      // a seeked race finishes like any other but is never saved as a best
      t.seeked = true;
      driver.reset();
      rules.reset();
      state.raceMs = 0;
      status.goMs = status.clockMs;
    },
    result() {
      return lastResult;
    },
    stats(out) {
      out.phase = state.phase;
      out.assist = state.assist;
      out.s = car.s;
      out.d = car.d;
      out.speedKmh = car.speed * 3.6;
      out.charge = car.charge;
      out.brake = car.brake;
      out.slip = car.slip;
      out.gear = car.gear;
      out.rpm = car.rpm;
      out.trauma = car.trauma;
      out.raceMs = state.raceMs;
      out.position = state.position;
      out.points = state.points;
      out.overtakes = state.overtakes;
      out.contacts = state.contacts;
      out.energy01 = car.energy01;
      out.tow01 = car.tow01;
      out.aero01 = car.aero01;
      return out;
    },
    dispose() {
      if (t.dirty) persist();
      removeEventListener('pagehide', pagehide);
      unsubscribe();
      input.dispose();
      confetti.dispose();
    },
  };
  return game;
};
