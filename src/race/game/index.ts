// createGame (contracts IGame): the phases of a lap (gdd 8), the fixed step that runs input, driver, car and rules, the
// ghost, the saved progress (race:v1) and the presenter. The integration calls step at 120 Hz, frame every frame and
// publishHud at 10 Hz. Numbers a step needs live on preallocated objects; text and objects are built at 10 Hz or at
// the finish, never per step.
import { Euler, Quaternion, Vector3 } from 'three';
import type {
  IBuildJob,
  IGame,
  IGameStats,
  IGhostPose,
  IInputFrame,
  IMinimapData,
  IReferenceLap,
  ISavedLap,
  TCreateGame,
  TMedal,
  TPhase,
} from '../contracts';
import { BOARDS, CHIPS, COPY, fill, OWNER_LAP, TRAILS } from '../content';
import { markDossier } from '../content/dossier-marks';
import { createInput } from '../input';
import { ASSIST_FACTORS, AUTODRIVE_FACTOR, createDriver } from '../sim/driver';
import { RPM_IDLE } from '../sim/gearbox';
import { createLine, type ILinePoint } from '../sim/line';
import { createTrackSample, createVehicle } from '../sim/vehicle';
import { createEvents } from './events';
import { lapTime } from './format';
import { copyGhostLap, createGhostLap, decodeGhost, encodeGhost, ghostAt, GHOST_MAX_MS, recordGhost, type IGhostLap, type IStepClock } from './ghost';
import { createLayout, type ILayout } from './layout';
import { medalFor, medalRank, medalThresholds } from './medals';
import { createPickups } from './pickups';
import { createPresenter, type IStatus } from './presenter';
import { createReference } from './reference';
import { createRules, type TGameStateWritable } from './rules';
import { clearSave, EMPTY_SAVE, loadSave, writeSave } from './save';
import { createSession, note, NOTE, resetLap } from './session';
import { buildSummary } from './summary';
import { createGameView } from './view';

const LIGHTS = {
  full: { lamps: 5, gapS: 0.3, holdS: [0.4, 1.0] }, // gdd 8.2
  quick: { lamps: 3, gapS: 0.2, holdS: [0.3, 0.3] }, // restart and Drive another lap
  test: { lamps: 5, gapS: 0.04, holdS: [0, 0] }, // ?test: 0.2 s in all
} as const;
const CALIBRATION_WAIT_S = 1.0;
const REV_LIMIT = 0.75; // the limiter holds the rev charge inside the Perfect band (gdd 8.2)
const PERFECT_LAUNCH = 0.6;
const SLOW_LAUNCH = 0.15;
const SLOW_DRIVE = 0.7;
const SLOW_MS = 400;
const LAUNCH_POINTS = 250;
const LAP_POINTS = 1000;
const MEDAL_POINTS: Readonly<Record<TMedal, number>> = { none: 0, bronze: 500, silver: 1000, gold: 2000, author: 3000 };
const REACTION_MIN_MS = 100;
const LAUNCH_SHOW_MS = 2000;
const READY_S = 0.8;
const AFTER_SPEED = 80 / 3.6; // the car on autopilot behind the summary
const CALM_BRAKE = 0.35;
const RPM_TOP = 12000;
const REFERENCE_JOBS = 16; // about 13 slices of 700 steps run the lap; the spare jobs return at once
const RECORD_LIMIT = 1.02; // ?record refuses a lap slower than T_A × 1.02 (gdd 6.5)
const MAP_EVERY_M = 10;
const MAP_MARGIN = 0.04;

type TWritable<T> = { -readonly [K in keyof T]: T[K] };

export const createGame: TCreateGame = ({ track, root, stage, hud, ui, reducedMotion, fontsReady }) => {
  const params = new URLSearchParams(location.search);
  const lightsTest = params.has('test');
  const recording = import.meta.env.DEV && params.has('record');
  const tuning = import.meta.env.DEV && params.has('tune');
  const chipIds = new Set(CHIPS.map((chip) => chip.id));
  const trailIds = new Set(TRAILS.map((trail) => trail.id));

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
    forward: false,
    steerTouched: false,
    source: 'wheel',
  };
  const line = createLine(track);
  const vehicle = createVehicle(track);
  const { car, prev } = vehicle;
  const driver = createDriver(track, line, vehicle);
  const events = createEvents();
  const { of } = events;
  const session = createSession(CHIPS.length, TRAILS.length);
  const state: TGameStateWritable = {
    phase: 'intro',
    assist: 'cruise',
    autodrive: false,
    lap: 0,
    lapMs: 0,
    lightsLit: 0,
    sectorMs: new Float64Array([NaN, NaN, NaN]),
    score: 0,
    chain: 0,
    multiplier: 1,
    pending: 0,
    sparks: 0,
    sparksTotal: 0,
    chips: 0,
    chipsTotal: CHIPS.length,
    collected: new Uint8Array(CHIPS.length),
    set: new Uint8Array(CHIPS.length),
    tools: 0,
    bestMs: NaN,
    reactionMs: NaN,
  };
  const reference = createReference(track, line);
  const referenceLap: TWritable<IReferenceLap> = {
    lapMs: NaN,
    sectorsMs: [NaN, NaN, NaN],
    medalsMs: [NaN, NaN, NaN, NaN],
    ownerMs: OWNER_LAP?.ms ?? null,
    ownerSectorsMs: OWNER_LAP?.sectorsMs ?? null,
    targetLabel: OWNER_LAP ? "Kshitij's lap" : 'the reference lap',
  };
  const ownerGhost = OWNER_LAP ? decodeGhost(OWNER_LAP.ghost, track.length, createGhostLap()) : null;
  const sectorTotals: [number, number, number] = [0, 0, 0];
  const lapMaxima = [0, 0, 0];
  CHIPS.forEach((chip, i) => {
    sectorTotals[chip.sector]++;
    // one chip of each fork pair fits a lap
    if (chip.fork === null || CHIPS.findIndex((other) => other.fork === chip.fork) === i) lapMaxima[chip.sector]++;
  });

  const rules = createRules({
    track,
    line,
    chips: CHIPS,
    trails: TRAILS,
    state,
    session,
    events,
    car,
    prev,
    carEvents: vehicle.events,
    reference: referenceLap,
    vRef: reference.vRef,
  });
  const status: IStatus = {
    phase: 'intro',
    pauseReason: null,
    lap: 0,
    lights: 0,
    assist: 'cruise',
    autodrive: false,
    ghost: 'off',
    ghostOwnerReady: false,
    calm: reducedMotion,
    clockMs: 0,
    revved: false,
    goMs: 0,
    steered: false,
    launch: null,
    launchUntilMs: 0,
    reactionMs: NaN,
    ready: false,
    stoppedS: 0,
    deltaLap: null,
    deltaReference: false,
    deltaPurple: false,
    ghostS: NaN,
    medalsMs: referenceLap.medalsMs,
  };
  const presenter = createPresenter({
    hud,
    ui,
    track,
    chips: CHIPS,
    trails: TRAILS,
    boards: BOARDS,
    state,
    session,
    car,
    input,
    reference: referenceLap,
    refAtMs: reference.atMs,
    sectorTotals,
    lapMaxima,
    status,
  });
  const view = createGameView({
    track,
    chips: CHIPS,
    trails: TRAILS,
    boards: BOARDS,
    state,
    session,
    sparkCaught: rules.sparkCaught,
    toolCaught: rules.toolCaught,
    reducedMotion,
  });
  const ghost: IGhostPose = { visible: false, position: new Vector3(), quaternion: new Quaternion(), opacity: 0.35, label: COPY.hud.ghostBest };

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
    recording: true, // the lap's ghost still fits
    seeked: false,
  };
  const clock: IStepClock = { fromMs: 0, toMs: 0 };
  const ghostClock: IStepClock = { fromMs: 0, toMs: 0 };
  const ghostPoint = { s: 0, d: 0 };
  const ghostSample = createTrackSample();
  const euler = new Euler(0, 0, 0, 'YXZ');
  const linePoint: ILinePoint = { s: 0, d: 0, slope: 0, bend: 0 };
  let activeGhost: Readonly<IGhostLap> | null = null;
  let summaryId = 1;

  const lineD = (s: number) => {
    linePoint.s = s;
    return line.sample(linePoint).d;
  };
  const pace = () => (driver.autodrive ? AUTODRIVE_FACTOR : (ASSIST_FACTORS[state.assist]?.[1] ?? 1));

  // progress (race:v1)

  const setIds = () => CHIPS.filter((_, i) => state.set[i] === 1).map((chip) => chip.id);
  const anyProgress = () => session.laps > 0 || state.set.includes(1);
  const nullable = (ms: number) => (Number.isNaN(ms) ? null : ms);

  const save = () => {
    session.dirty = false;
    writeSave({
      v: 1,
      set: setIds(),
      trails: TRAILS.filter((_, i) => session.trailsDone[i] === 1).map((trail) => trail.id),
      laps: session.laps,
      best: session.best,
      bestSectorsMs: [nullable(session.bestSectorsMs[0]), nullable(session.bestSectorsMs[1]), nullable(session.bestSectorsMs[2])],
      bestReactionMs: nullable(session.bestReactionMs),
      medal: session.medal,
      finaleSeen: session.finaleSeen,
      assist: state.assist,
      camera: ui.get().camera,
      ghost: session.ghostPicked ? session.ghost : 'off',
      calm: session.calm,
    });
    markDossier(anyProgress() ? new Set(setIds()) : null);
  };

  /** The saved set, read again: a test or another tab may have written it. */
  const readSet = () => {
    if (session.dirty) save();
    const saved = loadSave(chipIds, trailIds);
    if (saved === EMPTY_SAVE) return;
    const ids = new Set(saved.set);
    CHIPS.forEach((chip, i) => (state.set[i] = ids.has(chip.id) ? 1 : 0));
  };

  const load = () => {
    const saved = loadSave(chipIds, trailIds);
    const set = new Set(saved.set);
    const done = new Set(saved.trails);
    CHIPS.forEach((chip, i) => (state.set[i] = set.has(chip.id) ? 1 : 0));
    TRAILS.forEach((trail, i) => (session.trailsDone[i] = done.has(trail.id) ? 1 : 0));
    session.laps = saved.laps;
    session.best = saved.best;
    session.bestGhost.count = 0;
    if (saved.best) decodeGhost(saved.best.ghost, track.length, session.bestGhost);
    state.bestMs = saved.best?.ms ?? NaN;
    saved.bestSectorsMs.forEach((ms, i) => (session.bestSectorsMs[i] = ms ?? NaN));
    session.bestReactionMs = saved.bestReactionMs ?? NaN;
    session.medal = saved.medal;
    session.finaleSeen = saved.finaleSeen;
    session.ghost = saved.ghost;
    session.ghostPicked = saved.ghost !== 'off';
    session.calm = saved.calm;
    setAssistMode(saved.assist);
    status.calm = saved.calm ?? reducedMotion;
    status.ghostOwnerReady = session.laps > 0;
    view.setCalm(status.calm);
    markDossier(anyProgress() ? set : null);
  };

  // phases

  const setAssistMode = (mode: typeof state.assist) => {
    state.assist = mode;
    status.assist = mode;
    driver.mode = mode;
    rules.setPace(pace());
    input.setTouchBrake(mode === 'pro');
  };

  /** gdd 8.6: lap 1 none, lap 2 your best, then Kshitij's lap (or the reference), unless the visitor picked. */
  const chooseGhost = () => {
    if (!session.ghostPicked) {
      const lap = state.lap + 1;
      session.ghost = lap === 1 ? 'off' : lap === 2 ? 'best' : 'owner';
    }
    status.ghost = session.ghost;
    const owner = session.ghost === 'owner';
    activeGhost = session.ghost === 'best' ? (session.bestGhost.count >= 2 ? session.bestGhost : null) : owner ? (ownerGhost ?? reference.ghost) : null;
    status.deltaLap = owner && !ownerGhost ? null : activeGhost;
    status.deltaReference = owner && !ownerGhost;
    status.deltaPurple = owner;
    ghost.label = !owner ? COPY.hud.ghostBest : ownerGhost ? COPY.hud.ghostOwner : COPY.hud.ghostReference;
  };

  const setPhase = (phase: TPhase) => {
    state.phase = phase;
    status.phase = phase;
    presenter.phase();
  };

  const toGrid = () => {
    readSet();
    vehicle.place(0, lineD(0), 0);
    car.distance = 0;
    car.gear = 0;
    car.rpm = RPM_IDLE;
    car.charge = 0;
    driver.autodrive = state.autodrive;
    driver.reset();
    resetLap(session);
    rules.resetLap();
    state.lapMs = 0;
    state.lightsLit = 0;
    state.reactionMs = NaN;
    session.autodriveLap = false;
    status.lights = 0;
    status.revved = false;
    status.steered = false;
    status.launch = null;
    status.reactionMs = NaN;
    status.stoppedS = 0;
    status.ready = false;
    status.pauseReason = null;
    t.waitReaction = false;
    t.slowUntilMs = 0;
    t.recording = true;
    t.seeked = false;
    chooseGhost();
    presenter.reset();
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
    state.lap++;
    status.lap = state.lap;
    state.lapMs = 0;
    car.distance = 0;
    status.goMs = status.clockMs;
    session.autodriveLap = driver.autodrive;
    const rev = car.charge;
    if (rev >= PERFECT_LAUNCH) {
      state.score += LAUNCH_POINTS;
      status.launch = 'perfect';
      status.launchUntilMs = status.clockMs + LAUNCH_SHOW_MS;
    } else if (rev >= SLOW_LAUNCH) t.slowUntilMs = status.clockMs + SLOW_MS;
    else t.waitReaction = true;
    if (rev >= SLOW_LAUNCH) {
      of.launch.perfect = rev >= PERFECT_LAUNCH;
      events.emit('launch');
    }
    // the reaction is not known yet at lights out; the launch line shows it once measured
    of.go.reactionMs = NaN;
    events.emit('go');
    note(session, NOTE.go, 0, 0);
    setPhase('running');
  };

  const revs = () => {
    car.charge = frame.charge < REV_LIMIT ? frame.charge : REV_LIMIT;
    car.throttle = car.charge;
    car.rpm = RPM_IDLE + (RPM_TOP - RPM_IDLE) * car.charge;
    if (frame.forward) status.revved = true;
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
      note(session, NOTE.light, lit, 0);
      presenter.phase();
    }
    // the governor may still be measuring: lights out waits for it, by at most a second
    if (t.lightsS >= t.outS && (!t.calibrating || t.lightsS >= t.outS + CALIBRATION_WAIT_S)) lightsOut();
  };

  const runStep = (dt: number) => {
    input.sample(frame, dt);
    status.clockMs += dt * 1000;
    if (t.waitReaction && frame.forward) {
      t.waitReaction = false;
      const ms = status.clockMs - status.goMs;
      if (ms >= REACTION_MIN_MS) {
        state.reactionMs = ms;
        status.reactionMs = ms;
        status.launch = 'reaction';
        status.launchUntilMs = status.clockMs + LAUNCH_SHOW_MS;
        if (!(session.bestReactionMs <= ms)) {
          session.bestReactionMs = ms;
          session.dirty = true;
        }
      }
    }
    if (frame.steerTouched) status.steered = true;
    if (driver.autodrive) session.autodriveLap = true;
    vehicle.step(driver.drive(frame, status.clockMs < t.slowUntilMs ? SLOW_DRIVE : 1, dt), dt);
    car.charge = frame.charge;
    car.pushing = driver.status.pushing;
    status.stoppedS = driver.status.stoppedS;
    clock.fromMs = state.lapMs;
    state.lapMs += dt * 1000;
    clock.toMs = state.lapMs;
    if (t.recording) t.recording = recordGhost(session.lapGhost, track, clock, prev, car);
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

  /** Behind the finish and the summary the car laps on at 80 km/h; calm brakes it to a stop (gdd 8.4). */
  const afterStep = (dt: number) => {
    status.clockMs += dt * 1000;
    const pedals = driver.autopilot(AUTODRIVE_FACTOR, 1, AFTER_SPEED);
    if (status.calm) {
      pedals.throttle = 0;
      pedals.brake = CALM_BRAKE;
    }
    vehicle.step(pedals, dt);
    car.charge = 0;
    car.pushing = false;
  };

  /** The line is crossed: the time is frozen first, then progress is saved, then the finish is announced (gdd 8.4). */
  const finish = () => {
    const lapMs = rules.lineMs.value;
    state.lapMs = lapMs;
    rules.bank();
    const autodrive = session.autodriveLap;
    const medal = autodrive || t.seeked ? 'none' : medalFor(lapMs, referenceLap.medalsMs);
    state.score += LAP_POINTS + MEDAL_POINTS[medal];
    const upgrade = medalRank(medal) > medalRank(session.medal);
    if (upgrade) session.medal = medal;
    const best = !autodrive && !t.seeked && !(session.best !== null && session.best.ms <= lapMs);
    const keepGhost = t.recording && lapMs <= GHOST_MAX_MS;
    const lap: ISavedLap = {
      ms: lapMs,
      assist: state.assist,
      sectorsMs: [state.sectorMs[0], state.sectorMs[1], state.sectorMs[2]],
      ghost: keepGhost ? encodeGhost(session.lapGhost, track.length) : '',
    };
    if (best) {
      session.best = lap;
      state.bestMs = lapMs;
      if (keepGhost) copyGhostLap(session.lapGhost, session.bestGhost);
      else session.bestGhost.count = 0;
    }
    session.laps++;
    status.ghostOwnerReady = true;
    const ownerLap =
      recording && keepGhost && !autodrive && state.assist === 'pro' && lapMs <= referenceLap.lapMs * RECORD_LIMIT ? JSON.stringify(lap) : null;
    ui.set({
      summary: buildSummary({
        id: summaryId++,
        chips: CHIPS,
        sectorNames: track.sectors.map((sector) => sector.name),
        sectorTotals,
        lapMaxima,
        lapMs,
        medal,
        medalsMs: referenceLap.medalsMs,
        reference: referenceLap,
        autodrive,
        assist: state.assist,
        isBest: best,
        bestMs: session.best?.ms ?? null,
        full: best || upgrade,
        sectorMs: state.sectorMs,
        splitStates: session.splitStates,
        lapBySector: session.lapBySector,
        collected: state.collected,
        set: state.set,
        order: session.order,
        orderCount: session.orderCount,
        tools: state.tools,
        toolsTotal: TRAILS.length * 8,
        sparks: state.sparks,
        sparksTotal: state.sparksTotal,
        perfect: session.perfect,
        good: session.good,
        reactionMs: state.reactionMs,
        bestSectorsMs: session.bestSectorsMs,
        score: state.score,
        fullSet: session.fullSetLap && !session.finaleSeen,
        devOwnerLap: ownerLap,
      }),
    });
    input.setEnabled(false);
    input.releaseAll();
    setPhase('finish');
    save();
    of.finish.timeMs = lapMs;
    of.finish.full = best || upgrade;
    of.finish.best = best;
    of.finish.medal = medal;
    of.finish.upgrade = upgrade;
    of.finish.autodrive = autodrive;
    events.emit('finish');
    presenter.announce('lap', fill(COPY.hud.announceLap, { time: lapTime(lapMs), medal: COPY.summary.medals[medal] }));
  };

  // the reference lap at load, then everything placed from it

  const referenceDone = () => {
    if (!reference.slice()) throw new Error('[race] the reference lap did not finish in its jobs');
    referenceLap.lapMs = reference.lapMs;
    referenceLap.sectorsMs = [reference.sectorsMs[0], reference.sectorsMs[1], reference.sectorsMs[2]];
    referenceLap.medalsMs = medalThresholds(reference.lapMs);
    status.medalsMs = referenceLap.medalsMs;
    if (tuning) void import('./tune').then(({ measureTuning, printTuning }) => printTuning(measureTuning(track, line)));
  };

  /** gdd 11.3 minimap: north up (world -z), fitted into a unit box with 4 percent margins. */
  const minimap = (placed: ILayout): IMinimapData => {
    const count = Math.floor(track.length / MAP_EVERY_M) + 1;
    const raw = new Float32Array(count * 2);
    const p = new Vector3();
    for (let i = 0; i < count; i++) {
      track.toWorld(Math.min(i * MAP_EVERY_M, track.length - 0.01), 0, p);
      raw[i * 2] = p.x;
      raw[i * 2 + 1] = p.z;
    }
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (let i = 0; i < count; i++) {
      minX = Math.min(minX, raw[i * 2]);
      maxX = Math.max(maxX, raw[i * 2]);
      minY = Math.min(minY, raw[i * 2 + 1]);
      maxY = Math.max(maxY, raw[i * 2 + 1]);
    }
    const box = 1 - 2 * MAP_MARGIN;
    const scale = box / Math.max(maxX - minX, maxY - minY);
    const offsetX = MAP_MARGIN + (box - (maxX - minX) * scale) / 2;
    const offsetY = MAP_MARGIN + (box - (maxY - minY) * scale) / 2;
    const fit = (x: number, y: number): [number, number] => [offsetX + (x - minX) * scale, offsetY + (y - minY) * scale];
    const points = new Float32Array(count * 2);
    for (let i = 0; i < count; i++) [points[i * 2], points[i * 2 + 1]] = fit(raw[i * 2], raw[i * 2 + 1]);
    const at = (s: number) => Math.round(s / MAP_EVERY_M);
    return {
      points,
      sectorStarts: [0, at(track.sectors[1].from), at(track.sectors[2].from)],
      chips: CHIPS.map((chip, index) => {
        track.toWorld(chip.s, placed.chipD[index], p);
        const [x, y] = fit(p.x, p.z);
        return { index, x, y, gold: chip.gold };
      }),
    };
  };

  const pagehide = () => {
    if (session.dirty) save();
  };
  addEventListener('pagehide', pagehide);
  let camera = ui.get().camera;
  const unsubscribe = ui.subscribe(() => {
    // the integration writes ui.camera; race:v1 keeps it for the next visit
    if (ui.get().camera === camera) return;
    camera = ui.get().camera;
    session.dirty = true;
  });

  load();
  vehicle.place(0, lineD(0), 0);
  car.gear = 0;
  chooseGhost();
  presenter.phase();

  const game: IGame = {
    state,
    car,
    prev,
    ghost,
    reference: referenceLap,
    input,
    view: view.root,
    jobs() {
      const slices: IBuildJob[] = Array.from({ length: REFERENCE_JOBS - 1 }, () => ({
        label: 'game: reference lap',
        weight: 1,
        run: () => void reference.slice(),
      }));
      return [
        ...slices,
        { label: 'game: reference lap', weight: 1, run: referenceDone },
        {
          label: 'game: pickups',
          weight: 3,
          run() {
            const layout = createLayout(track, line, CHIPS, TRAILS, reference.atMs, reference.lapMs);
            rules.attach(createPickups(layout, Float32Array.from(CHIPS, (chip) => chip.s), track.length), layout.sparkS.length);
            rules.rewind();
            view.build(layout);
            ui.set({ map: minimap(layout) });
          },
        },
        {
          label: 'game: boards and labels',
          weight: 2,
          run: () => fontsReady.then(() => view.draw()),
        },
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
        case 'finale':
          return afterStep(dt);
      }
    },
    frame(camera, frameDt) {
      view.frame(camera, frameDt);
      ghostClock.toMs = state.lapMs;
      const shown = activeGhost !== null && (state.phase === 'running' || state.phase === 'paused') && state.lap > 0;
      ghost.visible = shown && ghostAt(activeGhost as IGhostLap, track, ghostClock, ghostPoint);
      status.ghostS = ghost.visible ? ghostPoint.s : NaN;
      if (!ghost.visible) return;
      track.toWorld(ghostPoint.s, ghostPoint.d, ghost.position);
      track.sample(ghostPoint.s, ghostSample);
      euler.set(Math.atan(ghostSample.grade), ghostSample.heading, 0);
      ghost.quaternion.setFromEuler(euler);
    },
    publishHud() {
      presenter.publish();
      if (session.dirty) save();
    },
    audioFrame(out) {
      out.rpm01 = (car.rpm - RPM_IDLE) / (RPM_TOP - RPM_IDLE);
      out.throttle = car.throttle;
      out.speed01 = car.speed / 85;
      out.slip01 = car.slip;
      out.kerb = car.onKerb;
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
      if (session.dirty) save();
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
      if (state.phase === 'finish') setPhase('summary');
    },
    finale(on) {
      if (on && (state.phase === 'summary' || state.phase === 'finish')) {
        ui.set({ finale: { title: fill(COPY.finale.title, { total: CHIPS.length }), body: COPY.finale.body, tiles: CHIPS.map((chip) => chip.title) } });
        view.fireworks();
        session.finaleSeen = true;
        save();
        setPhase('finale');
      } else if (!on && state.phase === 'finale') setPhase('summary');
    },
    setCalibrating(on) {
      t.calibrating = on;
    },
    setAssist(mode) {
      if (state.phase === 'lights' || state.phase === 'running') return;
      setAssistMode(mode);
      driver.reset();
      session.dirty = true;
      presenter.phase();
    },
    setAutodrive(on) {
      state.autodrive = on;
      status.autodrive = on;
      driver.autodrive = on;
      rules.setPace(pace());
      presenter.phase();
    },
    setGhost(choice) {
      session.ghost = choice;
      session.ghostPicked = true;
      session.dirty = true;
      chooseGhost();
      presenter.phase();
    },
    setCalm(on) {
      session.calm = on;
      status.calm = on;
      session.dirty = true;
      view.setCalm(on);
      presenter.phase();
    },
    setEffects(share) {
      view.setEffects(share);
    },
    clearProgress() {
      clearSave();
      state.set.fill(0);
      state.bestMs = NaN;
      session.trailsDone.fill(0);
      session.laps = 0;
      session.best = null;
      session.bestGhost.count = 0;
      session.bestSectorsMs.fill(NaN);
      session.bestReactionMs = NaN;
      session.medal = 'none';
      session.finaleSeen = false;
      session.dirty = false;
      status.ghostOwnerReady = false;
      chooseGhost();
      markDossier(null);
      presenter.phase();
    },
    seek(s, speedKmh) {
      const at = track.wrap(s);
      vehicle.place(at, lineD(at), speedKmh / 3.6);
      // as if driven from the line, so crossing it ends the lap; such a lap earns no medal and no best
      car.distance = at;
      t.seeked = true;
      t.recording = false;
      driver.reset();
      rules.rewind();
    },
    stats(out: IGameStats) {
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
      out.lapMs = state.lapMs;
      out.chips = state.chips;
      out.sparks = state.sparks;
      out.score = state.score;
      out.chain = state.chain;
      return out;
    },
    dispose() {
      if (session.dirty) save();
      removeEventListener('pagehide', pagehide);
      unsubscribe();
      input.dispose();
      view.dispose();
    },
  };
  return game;
};
