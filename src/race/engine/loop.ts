import { Quaternion, Vector3, type WebGLRenderer } from 'three';
import type { ICameraRig, ICarRigProps, ICarView, IGame, IGovernor, ILightProbe, IRivalViews, ITier, IWorld } from '../contracts';
import type { IRaceAudio, ISoundFrame } from '../audio';
import { advanceTime } from '../game/time';
import type { IGhostView } from '../car/ghost';
import type { IFx } from '../fx';
import { SURFACE_UNIFORMS } from '../world/surface';
import type { IPost, IPostFrame } from './post';

export interface ILoopParts {
  readonly renderer: WebGLRenderer;
  readonly game: IGame;
  readonly car: ICarView;
  readonly rivals: IRivalViews;
  readonly rig: ICameraRig;
  readonly world: IWorld;
  readonly audio: IRaceAudio;
  readonly fx: IFx;
  readonly ghost: IGhostView | null; // only where the player drives alone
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
  hold(reason: THold, on: boolean): void;
  intro(t01: number, snap: boolean): void; // the dive's target; the drawn camera eases toward it unless snapped or calm
  renderOnce(): void; // a still frame after a resize, a seek or a restore; skipped while loading or lost
  warm(): void; // a frame under the cover that also runs the passes the tier skips, so they compile now
  frameStats(out: IFrameStats): IFrameStats;
}

const STEP = 1 / 120;
const MAX_STEPS = 8; // the 15 fps floor: below it the game slows down instead of spiralling
const MAX_FRAME = 0.1; // a longer jump at 90 m/s would move the car 9 m in one frame
const TELEPORT_SQ = 100; // more than 10 m in one frame is a seek or a restart, never driving
const STEADY_S = 10;
// a wheel notch jumps the scroll 100 px: the camera glides after it instead of stepping
const INTRO_EASE_S = 0.12;
const RING = 240;

const quantile = (values: Float32Array, count: number, q: number) => {
  const sorted = Array.from(values.subarray(0, count)).sort((a, b) => a - b);
  return count ? sorted[Math.min(count - 1, Math.floor(q * count))] : 0;
};

/** The only owner of requestAnimationFrame (renderer.setAnimationLoop): fixed steps, then the views, the camera, the world, sound and the post pipeline. */
export const createLoop = (parts: ILoopParts, tier: ITier): ILoop => {
  const { renderer, game, car: view, rivals, rig, world, audio, fx, ghost, post, governor } = parts;
  const holds = new Set<THold>(['loading']);
  const probe: ILightProbe = { sun: 1, sky: 1, tunnel: 0 };
  const props: ICarRigProps = { sunVisibility: 1, skyVisibility: 1, tunnel: 0, camera: rig.mode, calm: false, effects: true };
  const sound: ISoundFrame = { rpm01: 0, throttle: 0, speed01: 0, slip01: 0, kerb: false, enclosed: false, boost01: 0, near01: 0, tow01: 0 };
  const frame: IPostFrame = { speedKmh: 0, exhaust: new Vector3(), ground: new Vector3(), turned: new Quaternion(), dt: 0, timeS: 0, calm: false };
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
  let gameS = 0; // game time: slow motion stretches it against the wall clock
  let introTarget = 0;
  let introShown = 0;

  const loop: ILoop = {
    tier,
    calm: false,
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
    intro(t01, snap) {
      introTarget = t01;
      if (snap) introShown = t01;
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

  const present = (now: number, dt: number, warm: boolean) => {
    const car = game.car;
    if (car.position.distanceToSquared(lastPosition) > TELEPORT_SQ) rig.snap();
    lastPosition.copy(car.position);
    const alpha = acc / STEP;
    view.sync(game.prev, car, alpha);
    rivals.sync(game.field, alpha);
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
    introShown = loop.calm || dt === 0 ? introTarget : introShown + (introTarget - introShown) * (1 - Math.exp(-dt / INTRO_EASE_S));
    rig.setIntro(introShown);
    rig.update(view, car, dt);
    rivals.update(game.field, props, rig.camera, dt);
    game.frame(rig.camera, dt);
    world.update(rig.camera, pose, gameS);
    fx.update(view, car, game.field, rig.camera, 0.35 + 0.65 * Math.max(probe.sun, probe.sky * 0.5) * (1 - 0.6 * probe.tunnel), dt);
    ghost?.update(game.ghost);
    SURFACE_UNIFORMS.uSurfaceTime.value = gameS;
    if (now >= nextAudio) {
      nextAudio = now + 33;
      game.audioFrame(sound);
      sound.enclosed = probe.tunnel > 0.5;
      sound.tow01 = car.tow01;
      audio.update(sound);
    }
    frame.speedKmh = car.speed * 3.6;
    view.anchors.exhaust.getWorldPosition(frame.exhaust);
    frame.ground.copy(pose.position);
    frame.turned.copy(pose.quaternion);
    frame.dt = dt;
    frame.timeS = gameS;
    frame.calm = loop.calm;
    post.render(frame, warm);
  };

  const tick = (now: number) => {
    const start = performance.now();
    const realDt = last < 0 ? 0 : Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    // one clock for the fixed steps, the views, the cameras and the world: a slow motion moment slows them together
    const dt = advanceTime(realDt);
    gameS += dt;
    acc += dt;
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
    if (realDt === 0) return;
    governor.frame(now, realDt * 1000);
    frameMs[samples % RING] = realDt * 1000;
    cpuMs[samples % RING] = performance.now() - start;
    samples++;
    if (drawnS < STEADY_S && (drawnS += realDt) >= STEADY_S) parts.onSteady();
  };

  return loop;
};
