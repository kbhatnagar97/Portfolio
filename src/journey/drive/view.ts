// The journey lap in 3D: the Las Vegas world with one tier lighter effects than the game at the game's own sharpness,
// the RB22, four rivals to pass and the skills and gold coins as pickups, all placed from the drive model's progress
// and lane every frame. The camera rises from low behind the
// car on the grid into the chase camera as the car leaves the lights, and orbits the car once it crosses the line. The race modules do
// the drawing through their public APIs; this file builds them in small slices, runs the frame loop while the lap is
// on screen, steps the tier down on slow frames and hands the stage back to the 2D lap whenever the GPU goes away.
import { MathUtils, Vector3 } from 'three';
import { createCameraRig, createCar, createRivals } from '../../race/car';
import type { ICarRigProps, ICarSnapshot, ILightProbe, ITier, ITrackCoord, TPanelSignal, TTierName } from '../../race/contracts';
import { fontsReady } from '../../race/engine/fonts';
import { createGpu } from '../../race/engine/gpu';
import { runJobs } from '../../race/engine/jobs';
import { createPost, type IPostFrame } from '../../race/engine/post';
import { createGovernor, LOADS, TIERS } from '../../race/engine/quality';
import { createSurface } from '../../race/engine/renderer';
import { emitMoment } from '../../race/game/moments';
import { advanceTime } from '../../race/game/time';
import { guessTier } from '../../race/probe';
import vegas from '../../race/venues/vegas';
import { FINISH, type IDriveMoment, type IDriveStage } from '../drive-stage';
import { tokenColor } from '../lap/groups';
import { createFlag } from './flag';
import { createPickups } from './pickups';
import { createRaceScript, homeRivals, LANE_M } from './script';

const LIGHTER: Readonly<Record<TTierName, TTierName>> = { high: 'medium', medium: 'low', low: 'low' };
const HEAVIER: Readonly<Record<TTierName, TTierName>> = { low: 'medium', medium: 'high', high: 'high' };
const BUILD_SLICE_MS = 4; // the page keeps scrolling smoothly while the lap builds
const SETTLE_MS = 1500;
const MAX_FRAME_S = 0.1;
const DIVE_S = 1.6; // from the low shot behind the car on the grid up into the chase camera
const ROLL_M = 0.5; // the car has left its box
const GREEN_M = 400; // the marshal panels show green from lights out to the first corners
// the lap's cards stack down the left of a wide stage and along the bottom of a narrow one once the car rolls; the lens
// shifts the scene (as fractions of the frame) into the room they leave and a wide stage pulls back a little, so the
// car never drives behind them
const LENS = { wide: { x: -0.12, y: 0, zoom: 0.88 }, narrow: { x: 0, y: 0.09, zoom: 1 } } as const;
const NARROW_PX = 900;
// the chase camera sits at this share of the car's metres across the road, a beat behind it, so the car stays in that
// room in any lane and while it changes lanes (the game's rig keeps 0.6 with a 0.3 s lag, which swings it out of frame)
const TRUCK = { share: 0.9, lagS: 0.1 };

export interface IGpuInfo {
  readonly renderer: string;
  readonly floatBuffers: boolean;
}

/** Builds the view inside host; resolves its stop, or null when it could not build (the 2D lap then stays). */
export const createDriveView = async (host: HTMLElement, stage: IDriveStage, gpuInfo: IGpuInfo): Promise<(() => void) | null> => {
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const guessed = guessTier(gpuInfo.renderer, matchMedia('(pointer: coarse)').matches);
  const tierName = LIGHTER[guessed];
  const governor = createGovernor(TIERS[tierName]);
  const load = LOADS[tierName];
  const lapStage = host.closest<HTMLElement>('.lap__stage');
  // The drawing buffer is one tier sharper than the effects, so the lap is as crisp as the game the device was guessed
  // for; the governor still steps both down together on slow frames. A device guessed low stays low.
  const sharp = (tier: ITier): ITier => {
    if (guessed === 'low') return tier;
    const { dprCap, pixelBudget } = TIERS[HEAVIER[tier.name]];
    return { ...tier, dprCap, pixelBudget };
  };
  const surface = createSurface(host, sharp(governor.tier), !gpuInfo.floatBuffers);
  const { renderer } = surface;
  const canvas = renderer.domElement;
  canvas.setAttribute('aria-hidden', 'true');
  Object.assign(canvas.style, { opacity: '0', transition: 'opacity 0.8s ease-out' });
  const gpu = createGpu(renderer);
  const unsubscribe: (() => void)[] = [];
  let stopped = false;
  let running = false;
  let shown = false;
  let lost = false;

  const reveal = (on: boolean) => {
    canvas.style.opacity = on ? '1' : '0';
    if (!lapStage) return;
    if (on) lapStage.dataset.view = '3d';
    else delete lapStage.dataset.view;
  };
  const stop = () => {
    if (stopped) return;
    stopped = true;
    renderer.setAnimationLoop(null);
    for (const off of unsubscribe) off();
    reveal(false);
    surface.dispose();
    gpu.disposeAll();
  };

  try {
    const track = vegas.track();
    const carDeps = { track, renderer, load, reducedMotion, fontsReady: fontsReady() };
    const info = homeRivals(vegas.rivals);
    const world = gpu.own(vegas.buildWorld({ track, renderer, load, tier: governor.tier }));
    const car = gpu.own(createCar(carDeps));
    const rivals = gpu.own(createRivals(carDeps, info));
    const rig = createCameraRig({ track, reducedMotion, hero: 'car' });
    const timeline = stage.track.pace; // the map's pace, so the map's car and this one share every metre
    const script = createRaceScript(track, timeline, info, !reducedMotion, stage.nearMiss);
    const pickups = gpu.own(
      createPickups(
        track,
        stage.tokens,
        (token, out) => {
          out.s = timeline.s(timeline.metres(timeline.time(token.at)));
          out.d = -token.lane * LANE_M;
        },
        tokenColor,
      ),
    );
    const flag = gpu.own(createFlag(load.anisotropy));
    world.scene.add(car.root, rivals.root, pickups.root, flag.root);
    await runJobs([...world.jobs(), ...car.jobs(), ...rivals.jobs()], BUILD_SLICE_MS, () => undefined);
    if (stopped) return null;
    const post = gpu.own(createPost(renderer, world.scene, rig.camera, gpuInfo.floatBuffers));

    // #region Frame
    const probe: ILightProbe = { sun: 1, sky: 1, tunnel: 0 };
    const props: ICarRigProps = { sunVisibility: 1, skyVisibility: 1, tunnel: 0, camera: 'chase', calm: reducedMotion, effects: true };
    const frame: IPostFrame = { speedKmh: 0, exhaust: new Vector3(), dt: 0, timeS: 0, calm: reducedMotion };
    let gameS = 0;
    let dive = 0;
    let lens: (typeof LENS)[keyof typeof LENS] = LENS.wide;
    let lensK = Number.NaN;
    let truckD = 0;
    const eyeOnRoad: ITrackCoord = { s: 0, d: 0, height: 0 };
    const roadCentre = new Vector3();
    const roadLeft = new Vector3();
    const flagEl = host.closest('.lap')?.querySelector<HTMLElement>('.flag') ?? null;
    let flagShown = -1;
    let lamps = Number.NaN;
    let panels: TPanelSignal | null = null;
    let last = -1;

    /** Makes share k of the cards' room: none over the grid, all of it once the chase camera has landed. */
    const shiftLens = (k: number) => {
      if (k === lensK) return;
      lensK = k;
      rig.camera.zoom = 1 + (lens.zoom - 1) * k;
      rig.camera.setViewOffset(1, 1, lens.x * k, lens.y * k, 1, 1);
    };

    /** Moves the rig's camera sideways after the car; never the orbit or the calm camera, which eases on from the last frame. */
    const truck = (pose: Readonly<ICarSnapshot>, dt: number) => {
      truckD = dt > 0 && !script.cut ? truckD + (pose.d - truckD) * (1 - Math.exp(-dt / TRUCK.lagS)) : pose.d;
      if (reducedMotion || rig.shot === 'finish') return;
      const eye = rig.camera.position;
      track.project(eye, pose.s, eyeOnRoad);
      track.toWorld(eyeOnRoad.s, 0, roadCentre);
      track.toWorld(eyeOnRoad.s, 1, roadLeft).sub(roadCentre);
      eye.addScaledVector(roadLeft, (TRUCK.share * truckD - eyeOnRoad.d) * lensK);
      rig.camera.updateMatrixWorld();
    };

    /** Everything moves to the model's state; dt is game seconds, 0 for a still frame. */
    const place = (dt: number) => {
      const { state } = stage;
      script.frame(state.progress, state.lane, dt);
      if (script.cut) rig.snap();
      const rolling = state.lights === 'done' || script.metres > ROLL_M;
      dive = reducedMotion ? Number(rolling) : MathUtils.clamp(dive + (rolling ? dt : -dt) / DIVE_S, 0, 1);
      rig.shot = dive < 1 ? 'intro' : state.progress >= FINISH ? 'finish' : 'race';
      rig.setIntro(dive);
      shiftLens(MathUtils.smootherstep(dive, 0, 1));

      const lit = state.lights === 'armed' ? state.lit : state.lights === 'idle' ? 0 : -1;
      if (lit !== lamps) {
        lamps = lit;
        world.setStartLights(lit);
      }
      const signal: TPanelSignal =
        state.progress >= FINISH ? 'purple' : (rolling || state.lights === 'out') && script.metres < GREEN_M ? 'green' : 'none';
      if (signal !== panels) {
        panels = signal;
        world.signal(signal);
      }

      car.sync(script.car, script.car, 1);
      rivals.sync(script.field, 1);
      const { pose } = car;
      world.lightAt(pose.s, pose.d, probe);
      props.sunVisibility = probe.sun;
      props.skyVisibility = probe.sky;
      props.tunnel = probe.tunnel;
      props.effects = governor.tier.name !== 'low';
      car.update(script.car, props, dt);
      rig.update(car, script.car, dt);
      truck(pose, dt);
      // the flag rises with its own block of the page, and the HUD, the map, the steer row and the cards give way to it
      const rise = flagEl ? MathUtils.clamp(1 - flagEl.getBoundingClientRect().top / innerHeight, 0, 1) : 0;
      flag.update(rig.camera, rise, reducedMotion ? 0 : gameS);
      if (Math.abs(rise - flagShown) > 0.004 && lapStage) {
        flagShown = rise;
        lapStage.style.setProperty('--flag', rise.toFixed(3));
      }
      rivals.update(script.field, props, rig.camera, dt);
      pickups.update(gameS);
      world.update(rig.camera, pose, gameS);
    };
    const draw = (dt: number, warm: boolean) => {
      frame.speedKmh = car.pose.speed * 3.6;
      car.anchors.exhaust.getWorldPosition(frame.exhaust);
      frame.dt = dt;
      frame.timeS = gameS;
      post.render(frame, warm);
    };
    const tick = (now: number) => {
      const realDt = last < 0 ? 0 : Math.min((now - last) / 1000, MAX_FRAME_S);
      last = now;
      const dt = advanceTime(realDt);
      gameS += dt;
      place(dt);
      draw(dt, false);
      if (realDt > 0) governor.frame(now, realDt * 1000);
    };
    // #endregion

    // the loop runs only while the lap is on screen, the tab is visible and the GPU is there
    const run = () => {
      const on = shown && !lost && !stopped && stage.state.visible && !document.hidden;
      if (on === running) return;
      running = on;
      last = -1;
      renderer.setAnimationLoop(on ? tick : null);
    };
    const still = () => {
      if (shown && !lost && !running) {
        place(0);
        draw(0, false);
      }
    };
    const fit = () => {
      rig.resize(surface.width, surface.height);
      lens = host.clientWidth < NARROW_PX ? LENS.narrow : LENS.wide;
      lensK = Number.NaN;
      shiftLens(MathUtils.smootherstep(dive, 0, 1));
    };
    const applyTier = (tier: ITier) => {
      surface.setTier(sharp(tier));
      post.setTier(tier);
      world.setTier(tier);
      car.setTier(tier);
      rivals.setTier(tier);
      rig.camera.far = tier.far;
      rig.camera.updateProjectionMatrix();
    };
    const onMoment = (m: IDriveMoment) => {
      if (m.kind === 'catch') pickups.burst(m.token, script.car.position);
      else if (m.kind === 'reset') {
        pickups.reset();
        script.reset();
        emitMoment('rewind', 0);
      }
    };

    applyTier(governor.tier);
    unsubscribe.push(
      governor.onChange((tier, reason) => {
        if (reason !== 'slow') applyTier(tier);
      }),
      stage.subscribe(run),
      stage.onMoment(onMoment),
    );
    surface.onResize((settled) => {
      fit();
      if (settled) post.setSize(surface.width, surface.height);
      governor.settle(SETTLE_MS);
      still();
    });
    document.addEventListener('visibilitychange', run);
    unsubscribe.push(() => document.removeEventListener('visibilitychange', run));
    gpu.watch({
      lost: () => {
        lost = true;
        run();
        reveal(false);
      },
      restored: () => {
        const restore = async () => {
          await gpu.rebuild();
          await post.compile();
          post.upload();
          lost = false;
          still();
          reveal(true);
          run();
        };
        restore().catch(stop);
      },
      failed: stop,
    });

    fit();
    post.setSize(surface.width, surface.height);
    place(0);
    await post.compile();
    if (stopped) return null;
    post.upload();
    // two frames before the reveal, which also run the passes the tier skips, so nothing compiles mid lap
    place(0);
    draw(0, true);
    draw(0, true);
    shown = true;
    reveal(true);
    run();
    return stop;
  } catch {
    stop();
    return null;
  }
};
