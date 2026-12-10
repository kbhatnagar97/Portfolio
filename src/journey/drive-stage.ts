// The journey's lap in plain TypeScript, no React and no WebGL: where the car is, how fast it goes, which lane it holds,
// the five start lights, the skills and gold coins it catches, its points and place, and the telemetry of the visitor's
// lap. Scroll drives it; keys, buttons and swipes steer it. The 2D map, the HUD, the cards, the debrief and a 3D view
// all read this one state, so the page works whether or not a 3D view ever mounts.
import profile from '../content/profile.json';
import { VEGAS } from '../race/track/data';
import { clearAt, PLAN, positionAt } from './drive/plan';
import { createScore, HEAT, POINTS, type IScore } from './drive/score';
import { createTimeline, TOP_MS, type ITimeline } from './drive/timeline';
import { isJumping, isLocked, reducedMotion } from './scroll';

// #region Track

export interface ITrackPoint {
  /** Map units, y down. */
  x: number;
  y: number;
  /** Direction of travel in radians, 0 along +x, clockwise positive (y down). */
  heading: number;
}

export interface ITrack {
  /** Lap length in metres. */
  readonly length: number;
  /** The map's size in map units; every point lies inside it. */
  readonly box: { readonly w: number; readonly h: number };
  /** The centreline as SVG path data in map units, starting and ending on the start line. */
  readonly path: string;
  /** The start line on the map, facing the way the cars run. */
  readonly line: Readonly<ITrackPoint>;
  /** Map units between the centre of the middle lane and an outer lane. */
  readonly laneGap: number;
  /** The race pace the map and the 3D view share: drive progress to race time, metres and lap s. */
  readonly pace: ITimeline;
  /** Writes the car's point at drive progress p (0 to 1) into out, without allocating. */
  at(p: number, out: ITrackPoint): ITrackPoint;
  /** As at, shifted sideways into a lane: -1 the left lane, 1 the right, as the driver sees it; fractions in between. */
  atLane(p: number, lane: number, out: ITrackPoint): ITrackPoint;
  /** The share of the path, from the start line, the car has driven at progress p: 0 to 1. */
  driven(p: number): number;
  /** The pace's speed at progress p, m/s. */
  speedAt(p: number): number;
}

// the Las Vegas lap the 3D view and the games drive, from above: world x to the right and world z down, as in the
// games' own map
const MAP_LONG = 1000; // map units along the lap's longer side
const MAP_PAD = 24;
const LANE_GAP = 7;

const buildTrack = (): ITrack => {
  const { length, points, corners, grid } = VEGAS;
  const wrap = (s: number) => ((s % length) + length) % length;
  // the player starts from the last slot on the grid, as in the 3D view
  const pace = createTimeline({ length, corners, wrap }, wrap(grid.poleS - (grid.slots - 1) * grid.spacing), FINISH);
  const toLine = pace.finishM - length; // metres from the grid slot to the start line

  const xs = points.map((p) => p[0]);
  const zs = points.map((p) => p[1]);
  const minX = Math.min(...xs);
  const minZ = Math.min(...zs);
  const k = (MAP_LONG - 2 * MAP_PAD) / Math.max(Math.max(...xs) - minX, Math.max(...zs) - minZ);
  const mx = Float64Array.from(xs, (x) => (x - minX) * k + MAP_PAD);
  const my = Float64Array.from(zs, (z) => (z - minZ) * k + MAP_PAD);
  const n = points.length;
  const step = length / n; // the design's points sit at equal steps of s
  const fixed = (v: number) => Math.round(v * 10) / 10;
  const path = `M${Array.from(mx, (x, i) => `${fixed(x)} ${fixed(my[i])}`).join('L')}Z`;

  const atS = (s: number, out: ITrackPoint) => {
    const f = wrap(s) / step;
    const i = Math.floor(f) % n;
    const j = (i + 1) % n;
    const t = f - Math.floor(f);
    out.x = mx[i] + (mx[j] - mx[i]) * t;
    out.y = my[i] + (my[j] - my[i]) * t;
    out.heading = Math.atan2(my[j] - my[i], mx[j] - mx[i]);
    return out;
  };
  const metresAt = (p: number) => pace.metres(pace.time(p));

  return {
    length,
    box: { w: Math.ceil(Math.max(...mx) + MAP_PAD), h: Math.ceil(Math.max(...my) + MAP_PAD) },
    path,
    line: atS(0, { x: 0, y: 0, heading: 0 }),
    laneGap: LANE_GAP,
    pace,
    at: (p, out) => atS(pace.s(metresAt(p)), out),
    atLane(p, lane, out) {
      atS(pace.s(metresAt(p)), out);
      // y runs down the map, so the driver's left is (sin, -cos) of the heading
      out.x -= lane * LANE_GAP * Math.sin(out.heading);
      out.y += lane * LANE_GAP * Math.cos(out.heading);
      return out;
    },
    driven: (p) => Math.min(1, Math.max(0, (metresAt(p) - toLine) / length)),
    speedAt: (p) => pace.speed(pace.time(p)),
  };
};
// #endregion

// #region Tokens

export type TLane = -1 | 0 | 1;

/**
 * Something to catch at its point of the lap: a pit stop skill, in the pit stop's order, or a gold bonus coin. The car
 * catches every skill it drives past, in any lane; a coin only from its own lane.
 */
export interface IDriveToken {
  /** The skill's name; null for a gold coin. */
  readonly skill: string | null;
  /** Index into profile.json skills, the pit stop group; -1 for a gold coin. */
  readonly group: number;
  readonly at: number;
  /** -1 left, 0 middle, 1 right, as the driver sees it. */
  readonly lane: TLane;
  /** Points before the combo. */
  readonly points: number;
  caught: boolean;
}

// runs of skills on the racing line, like a line of coins
const RUNS: readonly number[] = [3, 3, 2, 3, 2, 3, 3, 2, 2, 3, 3, 3];
const FIRST_TOKEN = 0.06;
const LAST_TOKEN = 0.93;
const IN_RUN = 0.022;
// gold coins fill every other gap between two runs of skills, in an outer lane, the side alternating: one steer from
// the middle reaches them, and nobody who skips them loses a skill
const COIN_GAPS: readonly number[] = [1, 3, 5, 7, 9];
const COIN_RUN = 3;
const IN_COIN_RUN = 0.008;

/** The skills first, in the pit stop's order, then the coins. */
const buildTokens = (): IDriveToken[] => {
  const skills = profile.skills.flatMap((s, group) => s.tools.map((skill) => ({ skill, group })));
  const inRuns = (skills.length - RUNS.length) * IN_RUN;
  const gap = (LAST_TOKEN - FIRST_TOKEN - inRuns) / (RUNS.length - 1);
  const tokens: IDriveToken[] = [];
  const coins: IDriveToken[] = [];
  let at = FIRST_TOKEN;
  RUNS.forEach((size, run) => {
    for (let k = 0; k < size && tokens.length < skills.length; k++) {
      tokens.push({ ...skills[tokens.length], at, lane: 0, points: POINTS.skill, caught: false });
      at += k < size - 1 ? IN_RUN : 0;
    }
    const side = COIN_GAPS.indexOf(run);
    for (let k = 0; side >= 0 && k < COIN_RUN; k++) {
      const off = (k - (COIN_RUN - 1) / 2) * IN_COIN_RUN;
      coins.push({ skill: null, group: -1, at: at + gap / 2 + off, lane: side % 2 ? -1 : 1, points: POINTS.coin, caught: false });
    }
    at += gap;
  });
  return [...tokens, ...coins];
};
// #endregion

// #region State

/** Telemetry bins across the lap. */
export const BINS = 120;
/** The HUD's speed range, km/h: the pace's slowest apex reads as the low end and flat out on the Strip as the top. */
export const HUD_KMH = { low: 120, top: 330 } as const;
/** The lap clock stops here; the checkered flag waits just beyond. */
export const FINISH = 0.97;

export type TLights = 'idle' | 'armed' | 'out' | 'done' | 'jump';

export interface IDriveState extends IScore {
  /** 0 at the start line to 1 at the finish. */
  progress: number;
  /** Progress per second, smoothed; negative when reversing. */
  velocity: number;
  /** km/h for the HUD: the pace's speed where the car is, while it moves. */
  speed: number;
  topSpeed: number;
  /** The car's lateral position, -1 (left lane) to 1 (right lane), easing toward steer. */
  lane: number;
  /** The lane the controls ask for. */
  steer: TLane;
  /** The visitor's place in the race, from last on the grid to 1. */
  position: number;
  /** The running lap clock in ms; 0 before the lap starts. */
  clockMs: number;
  /** The lap time, stamped once at FINISH when most of the lap was driven; null until then. */
  lapMs: number | null;
  /** The best lap on this device, ms. */
  bestLapMs: number | null;
  /** The lap just stamped against the best before it, ms: negative is a new best; null without an earlier lap. */
  lapDeltaMs: number | null;
  /** This run's reaction to lights out, ms. */
  reactionMs: number | null;
  /** The best reaction on this device, ms. */
  bestMs: number | null;
  lights: TLights;
  /** Red lamps lit, 0 to 5. */
  lit: number;
  /** The lap is on screen. Renderers may sleep while false. */
  visible: boolean;
}

/** The visitor's lap: speed (km/h) and lane per bin, and whether the car drove through the bin. */
export interface ITelemetry {
  readonly speed: Float32Array;
  readonly lane: Float32Array;
  readonly seen: Uint8Array;
}

export type TMoment = 'lights' | 'go' | 'jump' | 'launch' | 'catch' | 'combo' | 'pass' | 'nearMiss' | 'lap' | 'reset';

export interface IDriveMoment {
  readonly kind: TMoment;
  /** The token caught, for 'catch'; -1 otherwise. */
  readonly token: number;
  /** The points the moment scored, combo included; 0 for a moment that scores nothing. */
  readonly points: number;
}

export interface IDriveElements {
  /** The tall section the lap scrolls through; its visibility starts and stops the loop. */
  readonly section: HTMLElement;
  /** The scroll distance of the lap: progress runs 0 to 1 from the section's top across this element's height. */
  readonly road: HTMLElement;
  /** The pinned stage: taps and swipes on it steer and react to the lights. */
  readonly stage: HTMLElement;
}

export interface IDriveStage {
  readonly track: ITrack;
  readonly tokens: readonly Readonly<IDriveToken>[];
  /** One object, updated in place. */
  readonly state: Readonly<IDriveState>;
  readonly telemetry: ITelemetry;
  /** Runs after every frame while the lap is on screen and after every moment; returns the unsubscribe. */
  subscribe(listener: () => void): () => void;
  /** Runs on discrete moments; the moment object is reused, read it inside the listener. */
  onMoment(listener: (m: IDriveMoment) => void): () => void;
  /** Ties the lap to the page (scroll, keys, taps, the frame loop); returns the detach. Browser only. */
  attach(elements: IDriveElements): () => void;
  /** Lights the five red lamps, one every 700 ms; they go out 4 to 6 s after arming. */
  arm(): void;
  /** The visitor's reaction at an event timestamp (performance.now() time base); early is a jump start. */
  react(at: number): void;
  /** Steers one lane left (-1) or right (1). */
  nudge(dir: -1 | 1): void;
  /** Scores a rival going by within a hand's width; only a view that draws the rivals can tell. */
  nearMiss(): void;
  /** Clears the lap, the catches, the points and the lights for another go; the best start and the best lap stay. */
  reset(): void;
}
// #endregion

const LAMP_MS = 700;
const OUT_MIN_MS = 4000;
const OUT_SPREAD_MS = 2000;
const SMOOTH_S = 0.08; // the car eases toward the scroll position over about this long
const SPEED_S = 0.15;
const MOVING = 0.004; // progress per second from which the HUD shows the full pace; a parked car reads 0
const LANE_OMEGA = 11; // steering spring, critically damped: a lane change takes about 0.3 s
const COIN_REACH = 0.6; // lanes: a coin is caught once the car is most of the way into its lane
const KEY_FWD = 0.2; // progress per second at full throttle on the keys
const KEY_BACK = 0.1;
const KEY_ACCEL = 0.35;
const LAUNCH_SPAN = 0.045;
const LAUNCH_HOLD_MS = 900;
const LAUNCH_MS = 1400;
const MIN_SEEN = 0.6; // the share of bins a lap must cover to count
const BEST_START_KEY = 'kb-best-start';
const BEST_LAP_KEY = 'kb-best-lap';

const approach = (v: number, target: number, step: number) => (v < target ? Math.min(target, v + step) : Math.max(target, v - step));
const typing = (t: EventTarget | null) => t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));
const easeOut = (t: number) => 1 - (1 - t) ** 3;

export const createDriveStage = (): IDriveStage => {
  const track = buildTrack();
  const tokens = buildTokens();
  const telemetry: ITelemetry = { speed: new Float32Array(BINS), lane: new Float32Array(BINS), seen: new Uint8Array(BINS) };
  const state: IDriveState = {
    progress: 0,
    velocity: 0,
    speed: 0,
    topSpeed: 0,
    lane: 0,
    steer: 0,
    points: 0,
    combo: 1,
    chain: 0,
    bestCombo: 1,
    position: PLAN.length + 1,
    clockMs: 0,
    lapMs: null,
    bestLapMs: null,
    lapDeltaMs: null,
    reactionMs: null,
    bestMs: null,
    lights: 'idle',
    lit: 0,
    visible: false,
  };
  const listeners = new Set<() => void>();
  const momentListeners = new Set<(m: IDriveMoment) => void>();
  const moments = new Map<TMoment, { kind: TMoment; token: number; points: number }>();
  const timers: number[] = [];
  const score = createScore(state);
  const passed = new Uint8Array(PLAN.length);
  let laneVel = 0;
  let started: number | null = null;
  let goAt = 0;

  const notify = () => {
    for (const l of listeners) l();
  };
  const emit = (kind: TMoment, token = -1, points = 0) => {
    let m = moments.get(kind);
    if (!m) moments.set(kind, (m = { kind, token, points }));
    m.token = token;
    m.points = points;
    for (const l of momentListeners) l(m);
    notify();
  };
  /** Scores value at the combo and tells the listeners: the moment itself, then the combo when it rose. */
  const award = (kind: TMoment, value: number, heat: number, token = -1) => {
    const combo = state.combo;
    emit(kind, token, score.add(value, heat, state.progress));
    if (state.combo > combo) emit('combo');
  };
  const clearTimers = () => {
    for (const t of timers) clearTimeout(t);
    timers.length = 0;
  };
  const startClock = (now: number) => {
    if (started === null && state.lapMs === null) started = now;
  };
  const saveBest = (key: string, ms: number) => {
    try {
      localStorage.setItem(key, String(Math.round(ms)));
    } catch {
      // private modes may refuse storage; the best then lives for this visit only
    }
  };
  /** The best saved under key, when it beats the one of this visit. */
  const savedBest = (key: string, current: number | null) => {
    try {
      const saved = Number(localStorage.getItem(key));
      return saved > 0 && (current === null || saved < current) ? saved : current;
    } catch {
      return current; // storage blocked: no saved best
    }
  };

  // #region Lap step: progress, speed, lane, catches, passes, telemetry, clock
  const record = (from: number, to: number) => {
    const a = Math.min(BINS - 1, Math.floor(from * BINS));
    const b = Math.min(BINS - 1, Math.floor(to * BINS));
    // a jump of more than a few bins in one frame is the scrollbar, not driving: only the landing bin counts
    const lo = Math.abs(b - a) > 3 ? b : Math.min(a, b);
    const hi = Math.abs(b - a) > 3 ? b : Math.max(a, b);
    for (let i = lo; i <= hi; i++) {
      telemetry.seen[i] = 1;
      telemetry.speed[i] = state.speed;
      telemetry.lane[i] = state.lane;
    }
  };

  const catchBetween = (from: number, to: number) => {
    if (to <= from) return;
    for (let i = 0; i < tokens.length; i++) {
      const t = tokens[i];
      if (t.caught || t.at <= from || t.at > to) continue;
      if (t.skill === null && Math.abs(state.lane - t.lane) > COIN_REACH) continue;
      t.caught = true;
      award('catch', t.points, HEAT.catch, i);
    }
  };

  const passBetween = (from: number, to: number) => {
    for (let k = 0; k < PLAN.length; k++) {
      if (passed[k] || clearAt(k) <= from || clearAt(k) > to) continue;
      passed[k] = 1;
      award('pass', state.position === 1 ? POINTS.lead : POINTS.overtake, HEAT.overtake);
    }
  };

  const stampLap = (now: number) => {
    if (state.lapMs !== null || started === null || state.progress < FINISH) return;
    let seen = 0;
    for (let i = 0; i < BINS; i++) seen += telemetry.seen[i];
    if (seen < BINS * MIN_SEEN) return;
    const lapMs = now - started;
    const best = state.bestLapMs;
    state.lapMs = lapMs;
    state.clockMs = lapMs;
    state.lapDeltaMs = best === null ? null : lapMs - best;
    if (best === null || lapMs < best) {
      state.bestLapMs = lapMs;
      saveBest(BEST_LAP_KEY, lapMs);
    }
    started = null;
    emit('lap');
  };

  /** One frame: target is where the scroll puts the car; towing moves it without driving (a jump through the lap). */
  const step = (target: number, dt: number, now: number, towing: boolean) => {
    const from = state.progress;
    const next = towing ? target : target + (from - target) * Math.exp(-dt / SMOOTH_S);
    state.progress = Math.abs(next - target) < 1e-5 ? target : next;
    const v = dt > 0 && !towing ? (state.progress - from) / dt : 0;
    state.velocity = towing ? 0 : state.velocity + (v - state.velocity) * (1 - Math.exp(-dt / SPEED_S));
    const pace = HUD_KMH.low + (HUD_KMH.top - HUD_KMH.low) * Math.min(1, track.speedAt(state.progress) / TOP_MS);
    state.speed = pace * Math.min(1, Math.abs(state.velocity) / MOVING);
    if (state.speed < 0.5) state.speed = 0;
    if (started !== null) state.clockMs = now - started;

    // critically damped, so a lane change eases in and settles without overshoot
    laneVel += (-2 * LANE_OMEGA * laneVel - LANE_OMEGA * LANE_OMEGA * (state.lane - state.steer)) * dt;
    state.lane += laneVel * dt;
    if (Math.abs(state.lane - state.steer) < 1e-3 && Math.abs(laneVel) < 1e-3) {
      state.lane = state.steer;
      laneVel = 0;
    }

    state.position = positionAt(state.progress);
    score.step(state.progress);
    if (towing || state.progress === from) return;
    // scrolling off the line is a reaction once the lights are out, and a jump start before
    if (state.progress > 0.004 && state.progress > from) {
      if (state.lights === 'armed') api.react(-Infinity);
      else if (state.lights === 'out') api.react(now);
      startClock(now);
    }
    if (state.speed > state.topSpeed) state.topSpeed = state.speed;
    catchBetween(from, state.progress);
    passBetween(from, state.progress);
    record(from, state.progress);
    stampLap(now);
  };
  // #endregion

  const api: IDriveStage = {
    track,
    tokens,
    state,
    telemetry,

    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },

    onMoment(listener) {
      momentListeners.add(listener);
      return () => momentListeners.delete(listener);
    },

    arm() {
      if (state.lights === 'armed' || state.lights === 'out') return;
      clearTimers();
      state.lights = 'armed';
      state.lit = 0;
      state.reactionMs = null;
      // a new start restarts an unfinished lap's clock; a finished lap keeps its time
      if (state.lapMs === null) {
        started = null;
        state.clockMs = 0;
      }
      for (let i = 1; i <= 5; i++)
        timers.push(
          window.setTimeout(() => {
            state.lit = i;
            emit('lights');
          }, (i - 1) * LAMP_MS),
        );
      timers.push(
        window.setTimeout(() => {
          state.lit = 0;
          state.lights = 'out';
          goAt = performance.now();
          emit('go');
        }, OUT_MIN_MS + Math.random() * OUT_SPREAD_MS),
      );
      emit('lights');
    },

    react(at) {
      if (state.lights === 'armed') {
        clearTimers();
        state.lights = 'jump';
        state.lit = 0;
        emit('jump');
        return;
      }
      if (state.lights !== 'out') return;
      const ms = Math.max(1, at - goAt);
      state.lights = 'done';
      state.reactionMs = ms;
      if (state.bestMs === null || ms < state.bestMs) {
        state.bestMs = ms;
        saveBest(BEST_START_KEY, ms);
      }
      startClock(performance.now());
      emit('launch');
    },

    nudge(dir) {
      const lane = Math.max(-1, Math.min(1, state.steer + dir)) as TLane;
      if (lane === state.steer) return;
      state.steer = lane;
      notify();
    },

    nearMiss() {
      award('nearMiss', POINTS.nearMiss, HEAT.nearMiss);
    },

    reset() {
      clearTimers();
      for (const t of tokens) t.caught = false;
      passed.fill(0);
      score.reset();
      telemetry.speed.fill(0);
      telemetry.lane.fill(0);
      telemetry.seen.fill(0);
      Object.assign(state, { clockMs: 0, lapMs: null, lapDeltaMs: null, reactionMs: null, topSpeed: 0, lights: 'idle', lit: 0, steer: 0 });
      started = null;
      emit('reset');
    },

    attach({ section, road, stage }) {
      let top = 0;
      let length = 1;
      let raf = 0;
      let last = 0;
      let first = true;
      let throttle = 0; // 1 forward, -1 back, 0 off
      let keyVel = 0;
      let carry = 0; // sub pixel scroll the keys still owe
      let glide: { start: number; from: number; px: number } | null = null;
      let swipe: { x: number; y: number; t: number; id: number } | null = null;

      state.bestMs = savedBest(BEST_START_KEY, state.bestMs);
      state.bestLapMs = savedBest(BEST_LAP_KEY, state.bestLapMs);
      emit('lights');

      const measure = () => {
        top = section.getBoundingClientRect().top + scrollY;
        length = Math.max(1, road.offsetHeight);
      };
      const target = () => Math.min(1, Math.max(0, (scrollY - top) / length));
      // the lap plus the flag after it: inside it, the drive keys belong to the car
      const engaged = () => scrollY >= top - 2 && scrollY <= top + length + innerHeight;

      const frame = (now: number) => {
        raf = requestAnimationFrame(frame);
        const dt = first ? 0 : Math.min(0.05, (now - last) / 1000);
        last = now;
        keyVel = approach(keyVel, throttle > 0 ? KEY_FWD : throttle < 0 ? -KEY_BACK : 0, KEY_ACCEL * dt * (throttle ? 1 : 2));
        if (glide) {
          const k = (now - glide.start) / LAUNCH_MS;
          if (k > 0) scrollTo(0, glide.from + glide.px * easeOut(Math.min(1, k)));
          if (k >= 1) glide = null;
        } else if (keyVel !== 0) {
          carry += keyVel * length * dt;
          const whole = Math.trunc(carry);
          if (whole !== 0) {
            scrollBy(0, whole);
            carry -= whole;
          }
        }
        // the first frame lands where the page already is (a reload or a deep link), so it never counts as driving
        step(target(), dt, now, first || isJumping());
        first = false;
        notify();
      };
      const run = (on: boolean) => {
        if (on === !!raf) return;
        if (on) {
          first = true;
          raf = requestAnimationFrame(frame);
        } else {
          cancelAnimationFrame(raf);
          raf = 0;
          throttle = 0;
          keyVel = 0;
        }
      };

      const sight = new IntersectionObserver(([entry]) => {
        state.visible = entry.isIntersecting;
        run(state.visible && !document.hidden);
        notify();
      });
      const onVisibility = () => run(state.visible && !document.hidden);
      const resize = new ResizeObserver(measure);

      const cancelGlide = () => {
        glide = null;
      };
      // the car holds on the line long enough to read the reaction time, then pulls away
      const onLaunch = (m: IDriveMoment) => {
        if (m.kind !== 'launch' || reducedMotion() || !engaged()) return;
        glide = { start: performance.now() + LAUNCH_HOLD_MS, from: scrollY, px: LAUNCH_SPAN * length };
      };
      const unLaunch = api.onMoment(onLaunch);

      const onKey = (e: KeyboardEvent) => {
        const down = e.type === 'keydown';
        const fwd = e.code === 'ArrowUp' || e.code === 'KeyW';
        const back = e.code === 'ArrowDown' || e.code === 'KeyS';
        // a held throttle stays the car's until it is released, even past the end of the lap
        if (!down && ((fwd && throttle > 0) || (back && throttle < 0))) {
          throttle = 0;
          return;
        }
        if (!down || e.metaKey || e.ctrlKey || e.altKey || typing(e.target) || isLocked()) return;
        if ((fwd || back) && throttle !== 0 && e.repeat) {
          e.preventDefault();
          return;
        }
        if (!engaged()) return;
        if (e.code === 'Space' && (state.lights === 'armed' || state.lights === 'out')) {
          e.preventDefault();
          api.react(e.timeStamp);
        } else if (fwd || back) {
          e.preventDefault();
          glide = null;
          throttle = fwd ? 1 : -1;
        } else if (!e.repeat && (e.code === 'ArrowLeft' || e.code === 'KeyA' || e.code === 'ArrowRight' || e.code === 'KeyD')) {
          e.preventDefault();
          api.nudge(e.code === 'ArrowLeft' || e.code === 'KeyA' ? -1 : 1);
        }
      };

      const interactive = (t: EventTarget | null) => t instanceof Element && !!t.closest('a, button, [data-no-steer]');
      const onDown = (e: PointerEvent) => {
        if (state.lights === 'armed' || state.lights === 'out') {
          if (!interactive(e.target)) api.react(e.timeStamp);
          return;
        }
        if (interactive(e.target) || (e.pointerType === 'mouse' && e.button !== 0)) return;
        swipe = { x: e.clientX, y: e.clientY, t: e.timeStamp, id: e.pointerId };
      };
      const onUp = (e: PointerEvent) => {
        if (!swipe || swipe.id !== e.pointerId) return;
        const dx = e.clientX - swipe.x;
        const dy = e.clientY - swipe.y;
        const quick = e.timeStamp - swipe.t < 450;
        swipe = null;
        // a sideways swipe steers that way; a tap steers toward its side of the stage
        if (Math.abs(dx) > 28 && Math.abs(dx) > Math.abs(dy) * 1.2) api.nudge(dx < 0 ? -1 : 1);
        else if (quick && Math.abs(dx) < 10 && Math.abs(dy) < 10) {
          const r = stage.getBoundingClientRect();
          api.nudge(e.clientX < r.left + r.width / 2 ? -1 : 1);
        }
      };
      const onCancel = () => {
        swipe = null;
      };

      measure();
      resize.observe(section);
      resize.observe(document.documentElement);
      sight.observe(section);
      addEventListener('load', measure);
      addEventListener('keydown', onKey);
      addEventListener('keyup', onKey);
      addEventListener('wheel', cancelGlide, { passive: true });
      // a moving finger takes the page over; a tap is only the reaction that started the glide
      addEventListener('touchmove', cancelGlide, { passive: true });
      document.addEventListener('visibilitychange', onVisibility);
      stage.addEventListener('pointerdown', onDown);
      stage.addEventListener('pointerup', onUp);
      stage.addEventListener('pointercancel', onCancel);

      return () => {
        run(false);
        unLaunch();
        sight.disconnect();
        resize.disconnect();
        removeEventListener('load', measure);
        removeEventListener('keydown', onKey);
        removeEventListener('keyup', onKey);
        removeEventListener('wheel', cancelGlide);
        removeEventListener('touchmove', cancelGlide);
        document.removeEventListener('visibilitychange', onVisibility);
        stage.removeEventListener('pointerdown', onDown);
        stage.removeEventListener('pointerup', onUp);
        stage.removeEventListener('pointercancel', onCancel);
        clearTimers();
        state.visible = false;
      };
    },
  };
  return api;
};

/** The one lap of the race page. */
export const drive: IDriveStage = createDriveStage();
