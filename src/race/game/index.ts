// createGame (contracts IGame, v4): the phases of a race and the fixed step that runs the input, the player's driver,
// the field and the rules; rewind, the crash slow motion, the saved progress (race:v3:<venue>), the presenter and the
// confetti. The integration calls step at 120 Hz of game time, frame every frame and publishHud at 10 Hz. Per step
// numbers live on preallocated objects; text and objects are built at 10 Hz or at the finish, never per step.
import type { IFinishView, IGame, IInputFrame, ISavedRace, TAssistMode, TCreateGame, TPhase } from '../contracts';
import { setWeather, weather } from '../fx/weather';
import { createInput } from '../input';
import { createAutopilot } from '../sim/autopilot';
import { createDriver } from '../sim/driver';
import { createField, PLAYER } from '../sim/field';
import { setSurfaceGrip } from '../sim/limits';
import { RPM_IDLE } from '../sim/gearbox';
import { createLine, type ILinePoint } from '../sim/line';
import { PLAYER_CAR } from '../venues';
import { GAME_COPY as C } from './copy';
import { createEvents } from './events';
import { finishView } from './finish';
import { lapTime } from './format';
import { emitMoment } from './moments';
import { createLapClock } from './laps';
import { createReplay } from './replay';
import { clearNotes, createNotes, note, NOTE } from './notes';
import { createPresenter, type IStatus } from './presenter';
import { createRewind } from './rewind';
import { createRules, type TGameStateWritable } from './rules';
import { ASSISTS, betterRace, clearSave, contest, HISTORY, loadSave, writeSave } from './save';
import { resetTime, setSlowMo } from './time';
import { createTokens, TOKEN_POINTS } from './tokens';
import { createConfetti } from './view';

const LIGHTS = {
  full: { lamps: 5, gapS: 0.3, holdS: [0.4, 1.0] },
  quick: { lamps: 3, gapS: 0.2, holdS: [0.3, 0.3] }, // Race again
  test: { lamps: 5, gapS: 0.04, holdS: [0, 0] }, // ?test: 0.2 s in all
} as const;
const CALIBRATION_WAIT_S = 1.0;
const REV_LIMIT = 0.75; // the limiter holds the rev charge inside the Perfect band
const PERFECT_LAUNCH = 0.6;
const SLOW_LAUNCH = 0.15;
const SLOW_DRIVE = 0.7;
const SLOW_MS = 400;
const REACTION_MIN_MS = 100;
const LAUNCH_SHOW_MS = 2000;
const READY_S = 0.8;
const REWINDS = 3;
const CRASH_SLOW = { seconds: 1.2, scale: 0.25 } as const;
const RUN_HOME_M = 320; // on the last run to the flag nothing takes the road from the driver's eyes
const FINISH_SHOT_S = 3;
const RPM_TOP = 12000;
const SPEED_FULL = 95; // m/s that reads as speed01 1
const BOOST_FADE_MS = 300;
// a ring driven through deploys the battery for this long, and tops it up a little; the car's own rule still ends a
// boost where the straight ends
const RING_BOOST_MS = 1400;
const RING_CHARGE = 0.12;
const RING_KICK = 4; // times the boost of a ring on the line: the pink ones off it take a turn of the wheel, and pay for it in speed
const NEAR_M = 30;
const PARK_FACTOR = 0.9;
const PARK_STOP_M = 110; // past the flag the car brakes to a stop this far on, framed by the finish camera with the bursts
const PARK_DECEL_MIN = 8; // m/s², the gentlest stop
const PARK_SHIFT = 2; // m/s toward the side of the road, out of the finishing rivals' way
const PARK_WIDE = 30; // past any reach: the autopilot clamps the target to the road
const PARK_LOOK_M = 150;

const pad2 = (value: number) => String(value).padStart(2, '0');

/** The local date, YYYY-MM-DD. */
const today = () => {
  const now = new Date();
  return `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`;
};

export const createGame: TCreateGame = ({ venue, mode, rivals, track, root, stage, hud, ui, reducedMotion }) => {
  const lightsTest = new URLSearchParams(location.search).has('test');
  const input = createInput({ root, stage });
  const frame: IInputFrame = {
    charge: 0,
    brake: 0,
    steady: false,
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
  const field = createField(track, line, mode === 'compete' ? rivals : [], PLAYER_CAR.team);
  const fieldSize = field.cars.length;
  const vehicle = field.vehicles[PLAYER];
  const { car, prev } = vehicle;
  const driver = createDriver(track, line, vehicle, field.drivers[PLAYER], field.traffic, PLAYER);
  const park = createAutopilot(track, line, vehicle);
  park.factor = PARK_FACTOR;
  const events = createEvents();
  const { of } = events;
  const notes = createNotes();
  const tokens = createTokens(track);
  const state: TGameStateWritable = {
    phase: 'intro',
    assist: 'assisted',
    laps: 1,
    weather: 'dry',
    lap: 1,
    lapMs: 0,
    bestLapMs: NaN,
    autodrive: false,
    races: 0,
    raceMs: 0,
    lightsLit: 0,
    points: 0,
    position: fieldSize,
    startPosition: fieldSize,
    overtakes: 0,
    collected: 0,
    combo: 1,
    bestCombo: 1,
    rewinds: REWINDS,
    contacts: 0,
    reactionMs: NaN,
  };
  const status: IStatus = {
    phase: 'intro',
    pauseReason: null,
    races: 0,
    lights: 0,
    assist: 'assisted',
    laps: 1,
    weather: 'dry',
    replay: false,
    autodrive: false,
    calm: reducedMotion,
    clockMs: 0,
    goMs: 0,
    steered: false,
    boosted: false,
    setback: false,
    launch: null,
    launchUntilMs: 0,
    reactionMs: NaN,
    ready: false,
    stoppedS: 0,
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
    raceAssist: 'assisted' as TAssistMode, // the most help this race had
    boostAtMs: -Infinity,
    rings: 0, // tokens counted so far, to see a new one
    ringBoostUntilMs: -Infinity,
    ringKickUntilMs: -Infinity,
    parkCap: 0,
    parkDecel: PARK_DECEL_MIN,
    parkOffset: 0,
    parkWanted: 0,
    dirty: false,
    lapRecord: false,
    viewId: 1,
    shotId: 1,
  };

  /** A hard hit: slow motion and the cinematic camera's shot, the car always racing on; calm keeps it all plain, and in Real
   * and on the run to the flag the view and the clock stay the driver's. */
  const crash = (other: number) => {
    note(notes, NOTE.crash, 0, 0);
    emitMoment('crash', car.s, other);
    if (status.calm || state.assist === 'real' || track.length * state.laps - field.state.playerProgress < RUN_HOME_M) return;
    setSlowMo(CRASH_SLOW.seconds, CRASH_SLOW.scale);
    ui.set({ shot: { id: t.shotId++, kind: 'crash', car: PLAYER, other, seconds: CRASH_SLOW.seconds } });
  };

  const rules = createRules({ track, field, tokens, state, events, notes, crash });
  const rewinder = createRewind(track, field, rules);
  const laps = createLapClock(track, line, field.cars[PLAYER], venue, mode === 'collect');
  const replay = createReplay(track, field);
  const presenter = createPresenter({ laps, venue, mode, track, hud, ui, field, info: field.state.info, state, rules, tokens, notes, input, status });
  const confetti = createConfetti(car);
  const linePoint: ILinePoint = { s: 0, d: 0, slope: 0, bend: 0 };

  // the visitor's progress, written to race:v3:<venue> at the finish, on a pause, at 10 Hz when it changed, on pagehide
  const saved = loadSave(venue);
  const progress = {
    races: saved.races,
    bests: { ...saved.bests } as Record<string, ISavedRace | undefined>,
    history: [...saved.history],
    calm: saved.calm,
    camera: saved.camera,
    laps: saved.laps,
    weather: saved.weather,
  };
  let shownFinish: IFinishView | null = null;

  const lineD = (s: number) => {
    linePoint.s = s;
    return line.sample(linePoint).d;
  };

  const persist = () => {
    t.dirty = false;
    writeSave({
      v: 3,
      venue,
      races: progress.races,
      bests: progress.bests as Record<string, ISavedRace>,
      history: progress.history,
      assist: state.assist,
      camera: progress.camera,
      calm: progress.calm,
      laps: progress.laps,
      weather: progress.weather,
    });
  };

  const setPhase = (phase: TPhase) => {
    state.phase = phase;
    status.phase = phase;
    presenter.phase();
  };

  const setAssistMode = (assist: TAssistMode) => {
    state.assist = assist;
    status.assist = assist;
    driver.mode = assist;
    input.setTouchBrake(assist === 'real' ? 'pedals' : assist === 'pro' ? 'brake' : 'off');
  };

  /** The race the visitor chose, from here on: its length, and the road and grip its weather leaves. */
  const applyRace = () => {
    state.laps = progress.laps;
    field.laps = progress.laps;
    tokens.laps = progress.laps;
    if (state.weather !== progress.weather || weather.kind !== progress.weather) {
      state.weather = progress.weather;
      setWeather(progress.weather);
      setSurfaceGrip(weather.grip);
      line.regrip();
    }
  };

  /** Every car on the grid for a new race, with a new seed for the rivals' reactions and corner variation. */
  const toGrid = () => {
    if (replay.playing) replay.stop();
    replay.clear();
    status.replay = false;
    applyRace();
    field.grid(lightsTest ? 1 + state.races : 1 + Math.floor(Math.random() * 0x7ffffffe));
    driver.autodrive = state.autodrive;
    driver.launch = 1;
    driver.reset();
    rules.reset();
    laps.reset(state.weather, state.laps, state.assist);
    state.lap = 1;
    state.lapMs = 0;
    state.bestLapMs = NaN;
    t.lapRecord = false;
    rewinder.clear();
    resetTime();
    car.charge = 0;
    car.pushing = false;
    state.raceMs = 0;
    state.lightsLit = 0;
    state.reactionMs = NaN;
    state.rewinds = REWINDS;
    state.startPosition = state.position;
    Object.assign(status, { lights: 0, steered: false, boosted: false, setback: false, launch: null, reactionMs: NaN, stoppedS: 0, ready: false, pauseReason: null });
    t.waitReaction = false;
    t.slowUntilMs = 0;
    t.seeked = false;
    t.autodriveRace = false;
    t.raceAssist = state.assist;
    t.boostAtMs = -Infinity;
    t.rings = 0;
    t.ringBoostUntilMs = -Infinity;
    t.ringKickUntilMs = -Infinity;
    clearNotes(notes);
    presenter.reset();
    confetti.clear();
    ui.set({ shot: null, result: null });
  };

  const startLights = (kind: keyof typeof LIGHTS) => {
    const lights = LIGHTS[lightsTest ? 'test' : kind];
    t.lightsS = 0;
    t.lamps = lights.lamps;
    t.gapS = lights.gapS;
    t.outS = lights.lamps * lights.gapS + lights.holdS[0] + Math.random() * (lights.holdS[1] - lights.holdS[0]);
    setPhase('lights');
  };

  /** The rev charge at lights out decides the launch; without revs the reaction is timed. */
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
    emitMoment('start', car.s);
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
  };

  const runStep = (dt: number) => {
    input.sample(frame, dt);
    status.clockMs += dt * 1000;
    if (rewinder.playing) {
      if (!rewinder.play(dt)) return;
      driver.reset();
      state.raceMs = field.clock.raceS * 1000;
      laps.rewind(field.clock.raceS);
      replay.cut(field.clock.raceS);
      return;
    }
    if (t.waitReaction && frame.forward) reaction();
    if (frame.steerTouched) status.steered = true;
    if (driver.autodrive && !t.autodriveRace) {
      t.autodriveRace = true;
      laps.aided();
    }
    driver.launch = 1 - (1 - SLOW_DRIVE) * (status.clockMs < t.slowUntilMs ? 1 : 0);
    // a rewind can take tokens back, so only a count above the last one is a new ring
    if (state.collected > t.rings) {
      if (rules.log.ring > TOKEN_POINTS.line) t.ringKickUntilMs = status.clockMs + RING_BOOST_MS;
      t.ringBoostUntilMs = status.clockMs + RING_BOOST_MS;
      car.energy01 = Math.min(1, car.energy01 + RING_CHARGE * (state.collected - t.rings));
    }
    t.rings = state.collected;
    frame.boost = frame.boost || status.clockMs < t.ringBoostUntilMs;
    driver.kick = status.clockMs < t.ringKickUntilMs ? RING_KICK : 1;
    field.step(driver.drive(frame, dt), dt);
    car.charge = frame.charge;
    car.pushing = driver.status.pushing;
    status.stoppedS = driver.status.stoppedS;
    state.raceMs = field.clock.raceS * 1000;
    if (car.boosting) {
      status.boosted = true;
      t.boostAtMs = status.clockMs;
    }
    replay.record(field.clock.raceS);
    const lapped = laps.step(field.clock.raceS, dt);
    state.lap = laps.lap;
    state.lapMs = laps.lapS * 1000;
    if (lapped) {
      state.bestLapMs = laps.bestS * 1000;
      if (lapped.record) t.lapRecord = true;
      of.lap.lap = lapped.lap;
      of.lap.ms = lapped.s * 1000;
      of.lap.best = lapped.record;
      events.emit('lap');
      if (state.laps > 1) note(notes, lapped.lap === state.laps - 1 ? NOTE.lastLap : NOTE.lap, lapped.lap, lapped.s * 1000);
    }
    if (rules.step(dt)) finish();
    else rewinder.record(field.clock);
  };

  const pausedStep = (dt: number) => {
    if (!status.ready) return;
    t.readyS -= dt;
    if (t.readyS > 0) return;
    status.ready = false;
    setPhase(t.resumePhase);
  };

  /** Past the flag the car rolls to a stop at the side of the road while the rivals finish and cool down. */
  const afterStep = (dt: number) => {
    status.clockMs += dt * 1000;
    if (replay.playing) return replay.play(dt);
    // the field drives on past the flag for a moment, so a replay ends with the car rolling out
    if (state.phase === 'finish') replay.record(field.clock.raceS);
    t.parkCap = Math.max(0, t.parkCap - t.parkDecel * dt);
    const most = PARK_SHIFT * dt;
    t.parkOffset += Math.min(most, Math.max(-most, t.parkWanted - t.parkOffset));
    park.cap = t.parkCap;
    park.throttle = Math.min(1, t.parkCap);
    park.offset = t.parkOffset;
    field.step(park.drive(), dt);
    car.charge = 0;
    car.pushing = false;
  };

  /** The line is crossed: the time is exact first, then the points are banked, the progress saved, the finish built. */
  const finish = () => {
    const raceMs = field.finishS[PLAYER] * 1000;
    state.raceMs = raceMs;
    const finishPoints = rules.bank();
    const autodrive = t.autodriveRace;
    const counted = !autodrive && !t.seeked;
    const race: ISavedRace = {
      ms: raceMs,
      position: state.position,
      points: state.points,
      overtakes: state.overtakes,
      collected: state.collected,
      bestCombo: state.bestCombo,
      topKmh: Math.round(rules.log.topSpeed * 3.6),
      day: today(),
    };
    const name = contest(t.raceAssist, state.weather, state.laps);
    const bestPoints = progress.bests[name]?.points ?? null;
    const isBest = counted && betterRace(race, progress.bests[name]);
    if (!t.seeked) progress.races++;
    if (counted) {
      if (isBest) progress.bests[name] = race;
      progress.history = [race, ...progress.history].slice(0, HISTORY);
    }
    persist();
    const shownField = field.state.enabled ? fieldSize : 1;
    shownFinish = finishView({
      id: t.viewId++,
      venue,
      mode,
      position: state.position,
      fieldSize: shownField,
      startPosition: state.startPosition,
      raceMs,
      points: state.points,
      best: isBest,
      bestPoints,
      overtakes: state.overtakes,
      collected: state.collected,
      tokens: tokens.tokens.length * state.laps,
      bestCombo: state.bestCombo,
      topKmh: race.topKmh,
      laps: state.laps,
      weather: state.weather,
      bestLapMs: laps.bestS * 1000,
      lapRecord: t.lapRecord && counted,
      autodrive,
    });
    input.setEnabled(false);
    input.releaseAll();
    const { line: racing, wallLeft, wallRight, count } = track.tables;
    const cell = Math.min(count - 1, Math.floor(track.wrap(car.s + PARK_LOOK_M)));
    t.parkWanted = (wallLeft[cell] - racing[cell] > wallRight[cell] + racing[cell] ? 1 : -1) * PARK_WIDE;
    t.parkOffset = car.d - lineD(car.s);
    t.parkCap = car.speed;
    t.parkDecel = Math.max(PARK_DECEL_MIN, (car.speed * car.speed) / (2 * PARK_STOP_M));
    field.park();
    confetti.fire();
    setPhase('finish');
    of.finish.timeMs = raceMs;
    of.finish.position = state.position;
    of.finish.points = state.points;
    of.finish.best = isBest;
    of.finish.autodrive = autodrive;
    events.emit('finish');
    emitMoment('finish', car.s, -1, finishPoints);
    if (!status.calm) ui.set({ shot: { id: t.shotId++, kind: 'finish', car: PLAYER, other: -1, seconds: FINISH_SHOT_S } });
    const place = mode === 'compete' && shownField > 1 ? C.place(state.position, shownField) : 'Finished';
    presenter.announce('finish', C.announceFinish(place, lapTime(raceMs), state.points));
  };

  const pagehide = () => {
    if (t.dirty) persist();
  };
  addEventListener('pagehide', pagehide);
  let shownCamera = ui.get().camera;
  const unsubscribe = ui.subscribe(() => {
    // the integration writes ui.camera; the save keeps it for the next visit
    const { camera } = ui.get();
    if (camera === shownCamera) return;
    shownCamera = camera;
    progress.camera = camera;
    t.dirty = true;
  });

  setAssistMode(saved.assist);
  status.laps = progress.laps;
  status.weather = progress.weather;
  applyRace();
  status.calm = progress.calm ?? reducedMotion;
  confetti.setCalm(status.calm);
  field.grid(1);
  rules.reset();
  presenter.phase();

  const game: IGame = {
    state,
    car,
    prev,
    field: field.state,
    tokens,
    ghost: laps.pose,
    get replaying() {
      return replay.playing;
    },
    input,
    view: confetti.root,
    jobs: () => [],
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
      out.slip01 = Math.max(car.slip, car.tyres[0], car.tyres[1], car.tyres[2], car.tyres[3]);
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
        input.setEnabled(false);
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
      // a press during the ready beat holds on into the race
      input.setEnabled(true);
      t.readyS = READY_S;
      presenter.phase();
    },
    restart() {
      if (state.phase === 'intro') return;
      toGrid();
      input.setEnabled(true);
      startLights('quick');
    },
    rewind() {
      if (state.phase !== 'running' || state.rewinds <= 0 || !rewinder.start()) return false;
      state.rewinds--;
      resetTime();
      emitMoment('rewind', car.s);
      note(notes, NOTE.rewind, state.rewinds, 0);
      return true;
    },
    endCelebration() {
      if (state.phase !== 'finish') return;
      ui.set({ result: shownFinish });
      setPhase('summary');
    },
    setCalibrating(on) {
      t.calibrating = on;
    },
    setAssist(assist) {
      if (state.phase === 'lights' || state.phase === 'running') return;
      setAssistMode(assist);
      driver.reset();
      if (state.phase === 'intro' || state.phase === 'grid') {
        t.raceAssist = assist;
        laps.reset(state.weather, state.laps, assist);
      } else if (ASSISTS.indexOf(assist) < ASSISTS.indexOf(t.raceAssist)) {
        // changed on the way, a race counts as driven with the most help it had
        t.raceAssist = assist;
        laps.helped(assist);
      }
      t.dirty = true;
      presenter.phase();
    },
    setRace(lapCount, kind) {
      progress.laps = lapCount;
      progress.weather = kind;
      status.laps = lapCount;
      status.weather = kind;
      t.dirty = true;
      if (state.phase === 'intro' || state.phase === 'grid') {
        applyRace();
        laps.reset(state.weather, state.laps, state.assist);
        rules.reset();
      }
      presenter.phase();
    },
    setReplay(on) {
      if (state.phase !== 'summary' || on === replay.playing) return replay.playing;
      if (on) replay.start();
      else replay.stop();
      status.replay = replay.playing;
      presenter.phase();
      return replay.playing;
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
      clearSave(venue);
      laps.clear();
      progress.races = 0;
      progress.bests = {};
      progress.history = [];
      t.dirty = false;
      presenter.phase();
    },
    seek(s, speedKmh) {
      const at = track.wrap(s);
      field.seek(at, lineD(at), speedKmh / 3.6);
      // a seeked race finishes like any other but is never saved as a best
      t.seeked = true;
      laps.reset(state.weather, state.laps, state.assist);
      laps.aided();
      driver.reset();
      rules.reset();
      rewinder.clear();
      resetTime();
      state.raceMs = 0;
      status.goMs = status.clockMs;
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
      out.collected = state.collected;
      out.combo = state.combo;
      out.rewinds = state.rewinds;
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
