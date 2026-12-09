import { Vector3, type WebGLRenderer } from 'three';
import type {
  IAudio,
  IAudioFrame,
  ICameraRig,
  ICarRigProps,
  ICarView,
  IGame,
  IGhostView,
  IGovernor,
  ILightProbe,
  ITier,
  IWorld,
} from '../contracts';
import type { IPost, IPostFrame } from './post';

export interface ILoopParts {
  readonly renderer: WebGLRenderer;
  readonly root: HTMLElement; // #race: [data-gauges] lives inside it
  readonly game: IGame;
  readonly car: ICarView;
  readonly ghost: IGhostView;
  readonly rig: ICameraRig;
  readonly world: IWorld;
  readonly audio: IAudio;
  readonly post: IPost;
  readonly governor: IGovernor;
  readonly onSteady: () => void; // once, after 10 s of drawn frames
}

/** Stops end the animation loop; idle keeps the fixed steps and the HUD publish running but draws nothing. */
export type THold = 'loading' | 'offscreen' | 'hidden' | 'lost' | 'paused' | 'still';
const STOPS: readonly THold[] = ['loading', 'offscreen', 'hidden', 'lost'];

export interface IFrameStats {
  fps: number;
  frameMsP50: number;
  frameMsP95: number;
  frameMsP99: number;
  cpuMsP50: number;
}

export interface ILoop {
  tier: ITier;
  calm: boolean;
  timeScale: number; // 1, or 0.35 in the slow motion of a full finish celebration (gdd 8.4)
  hold(reason: THold, on: boolean): void;
  renderOnce(): void; // a still frame after a resize, a seek or a restore; skipped while loading or lost
  warm(): void; // a frame under the cover that also runs the passes the tier skips, so they compile now
  frameStats(out: IFrameStats): IFrameStats;
}

const STEP = 1 / 120;
const MAX_STEPS = 8; // the 15 fps floor: below it the game slows down instead of spiralling
const MAX_FRAME = 0.1; // a longer jump at 80 m/s would move the car 8 m in one frame
const TELEPORT_SQ = 100; // more than 10 m in one frame is a seek or a restart, never driving
const STEADY_S = 10;
const RPM_MAX = 12000; // gdd 5.8: rpm = max(4000, 12000 × v / top(gear))
const RPM_DIVISIONS = 200;
const RPM_STEPS = Array.from({ length: RPM_DIVISIONS + 1 }, (_, i) => String(i / RPM_DIVISIONS));
const RING = 240;

const quantile = (values: Float32Array, count: number, q: number) => {
  const sorted = Array.from(values.subarray(0, count)).sort((a, b) => a - b);
  return count ? sorted[Math.min(count - 1, Math.floor(q * count))] : 0;
};

/** The only owner of requestAnimationFrame (renderer.setAnimationLoop), in the frame order of gdd 20.2. */
export const createLoop = (parts: ILoopParts, tier: ITier): ILoop => {
  const { renderer, root, game, car: view, ghost, rig, world, audio, post, governor } = parts;
  const holds = new Set<THold>(['loading']);
  const probe: ILightProbe = { sun: 1, sky: 1, tunnel: 0 };
  const props: ICarRigProps = { sunVisibility: 1, skyVisibility: 1, tunnel: 0, camera: rig.mode, calm: false, effects: true };
  const sound: IAudioFrame = { rpm01: 0, throttle: 0, speed01: 0, slip01: 0, kerb: false, enclosed: false };
  const frame: IPostFrame = { speedKmh: 0, tunnel: 0, exhaust: new Vector3(), dt: 0, timeS: 0, calm: false };
  const lastPosition = new Vector3();
  const frameMs = new Float32Array(RING);
  const cpuMs = new Float32Array(RING);
  let samples = 0;
  let running = false;
  let idle = false;
  let last = -1;
  let acc = 0;
  let nextHud = 0;
  let nextAudio = 0;
  let drawnS = 0;
  let gauges: HTMLElement | null = null;
  let nextGaugeQuery = 0;
  let rpmStep = -1;
  let blink = -1;

  const loop: ILoop = {
    tier,
    calm: false,
    timeScale: 1,
    hold(reason, on) {
      if (on) holds.add(reason);
      else holds.delete(reason);
      idle = holds.has('paused') || holds.has('still');
      const stop = STOPS.some((stopReason) => holds.has(stopReason));
      if (stop === !running) return;
      running = !stop;
      last = -1;
      acc = 0;
      renderer.setAnimationLoop(running ? tick : null);
    },
    renderOnce() {
      if (!holds.has('loading') && !holds.has('lost')) present(performance.now(), 0, false);
    },
    warm() {
      present(performance.now(), 0, true);
    },
    frameStats(out) {
      const count = Math.min(samples, RING);
      let total = 0;
      for (let i = 0; i < count; i++) total += frameMs[i];
      out.fps = total ? Math.round((count * 1000) / total) : 0;
      out.frameMsP50 = quantile(frameMs, count, 0.5);
      out.frameMsP95 = quantile(frameMs, count, 0.95);
      out.frameMsP99 = quantile(frameMs, count, 0.99);
      out.cpuMsP50 = quantile(cpuMs, count, 0.5);
      return out;
    },
  };

  /** gdd 11.3: --rpm in steps of 1/200 and --blink on the HUD's rev strip, written only when they change. */
  const writeGauges = (now: number) => {
    if (!gauges?.isConnected) {
      if (now < nextGaugeQuery) return;
      nextGaugeQuery = now + 500;
      gauges = root.querySelector<HTMLElement>('[data-gauges]');
      rpmStep = -1;
      blink = -1;
      if (!gauges) return;
    }
    const { phase } = game.state;
    // on the grid and in the lights the strip shows the rev charge, so the Perfect launch band is LEDs 10 to 13
    const level = phase === 'grid' || phase === 'lights' ? 0.82 + 0.16 * game.car.charge : game.car.rpm / RPM_MAX;
    const nextStep = Math.round(Math.min(1, Math.max(0, level)) * RPM_DIVISIONS);
    if (nextStep !== rpmStep) {
      rpmStep = nextStep;
      gauges.style.setProperty('--rpm', RPM_STEPS[nextStep]);
    }
    // 2.5 Hz stays under three flashes a second; Calm keeps the strip steady
    const on = level >= 0.98 && !loop.calm && Math.floor(now / 200) % 2 === 0 ? 1 : 0;
    if (on !== blink) {
      blink = on;
      gauges.style.setProperty('--blink', on ? '1' : '0');
    }
  };

  const present = (now: number, dt: number, warm: boolean) => {
    const car = game.car;
    if (car.position.distanceToSquared(lastPosition) > TELEPORT_SQ) rig.snap();
    lastPosition.copy(car.position);
    view.sync(game.prev, car, acc / STEP);
    // the drawn pose, not the latest step: lighting and culling match what is on screen
    const { pose } = view;
    world.lightAt(pose.s, pose.d, probe);
    props.sunVisibility = probe.sun;
    props.skyVisibility = probe.sky;
    props.tunnel = probe.tunnel;
    props.camera = rig.mode;
    props.calm = loop.calm;
    props.effects = loop.tier.name !== 'low';
    view.update(car, props, dt);
    rig.update(view, car, dt);
    game.frame(rig.camera, dt);
    ghost.update(game.ghost, rig.camera);
    world.update(rig.camera, pose, now / 1000);
    if (now >= nextAudio) {
      nextAudio = now + 33;
      game.audioFrame(sound);
      sound.enclosed = probe.tunnel > 0.5;
      audio.update(sound);
    }
    writeGauges(now);
    frame.speedKmh = car.speed * 3.6;
    frame.tunnel = probe.tunnel;
    view.anchors.exhaust.getWorldPosition(frame.exhaust);
    frame.dt = dt;
    frame.timeS = now / 1000;
    frame.calm = loop.calm;
    post.render(frame, warm);
  };

  const tick = (now: number) => {
    const start = performance.now();
    const dt = last < 0 ? 0 : Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    acc += dt * loop.timeScale;
    let steps = 0;
    while (acc >= STEP && steps < MAX_STEPS) {
      game.step(STEP);
      acc -= STEP;
      steps++;
    }
    if (steps === MAX_STEPS) acc = 0;
    if (now >= nextHud) {
      nextHud = now + 100;
      game.publishHud();
    }
    if (idle) return;
    present(now, dt, false);
    if (dt === 0) return;
    governor.frame(now, dt * 1000);
    frameMs[samples % RING] = dt * 1000;
    cpuMs[samples % RING] = performance.now() - start;
    samples++;
    if (drawnS < STEADY_S && (drawnS += dt) >= STEADY_S) parts.onSteady();
  };

  return loop;
};
