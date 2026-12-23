// The world builder's lab (?lab=world): Las Vegas at night as the race draws it, world.scene through the real post
// pipeline around stand in cars lit by lightAt. Before it reports ready it times every build job, loses and restores
// the context, and counts the main pass per tier at every named view; window.__worldLab then drives it for the shoot
// script, at a pinned game time when asked and with a race moment set off, so a still can catch the fireworks.
import { BoxGeometry, InstancedMesh, Matrix4, MeshStandardMaterial, PerspectiveCamera, Quaternion, Vector3 } from 'three';
import type { ICarSnapshot, ILightProbe, ITier, ITrackSample, TSectionId, TTierName } from '../contracts';
import { runJobs } from '../engine/jobs';
import { emitMoment, type TMomentKind } from '../game/moments';
import { layTokens } from '../game/tokens';
import { createPost, type IPostFrame } from '../engine/post';
import { LOADS, TIERS } from '../engine/quality';
import { createSurface } from '../engine/renderer';
import { probeWebgl2 } from '../probe';
import { createTrack } from '../track';
import { createWorld } from '.';
import { WORLD_LIGHT, worldLight } from './sun';

const TIER_NAMES: readonly TTierName[] = ['high', 'medium', 'low'];
const VIEWS = ['hero', 'hero-wide', 'grid', 't1', 'sphere-approach', 'sphere-pass', 'sphere-wide', 'fountains', 'strip', 'strip-high', 'final-corner', 'finish', 'aerial'] as const;
type TView = (typeof VIEWS)[number];

const JOB_MS = 4; // the brief's ceiling for one build job
const SLICE_MS = 8; // per frame behind the loading cover
const RESTORE_TOLERANCE = 4; // mean difference per 8 bit channel between the frames before and after a context loss
const FRAME_SAMPLES = 6;
const CARS = 12;
const CAR = { width: 1.9, height: 0.95, length: 5.6 };
const CAR_TRIANGLES = 12;
const CAR_PASSES = 2; // the stand in cars draw in the shadow pass and the main pass, one instanced call each
// the camera rig's landscape framings (car/camera.ts)
const CHASE = { back: 6.4, up: 2.05, ahead: 14, aimUp: 0.7, fov: 46, widen: 8, fullKmh: 300 };
const HERO = { behind: 22, up: 17, side: 3.5, past: 46, aimUp: -6, aimSide: -1.5, fov: 52 };
const AERIAL = { up: 2300, back: 1500, fov: 50, far: 9000 };

/** Where the camera and the cars stand for one view. */
interface IShot {
  readonly eye: Vector3;
  readonly aim: Vector3;
  fov: number;
  far: number | null; // null: the tier's own far plane
  kmh: number;
  grid: boolean; // the twelve cars on their slots, else one car on the racing line at s
  s: number;
  d: number;
}

interface ICount {
  readonly calls: number;
  readonly triangles: number;
}

export default async (stage: HTMLElement) => {
  const floatBuffers = probeWebgl2().floatBuffers;
  let tier: ITier = TIERS.high;
  const surface = createSurface(stage, tier, !floatBuffers);
  const { renderer } = surface;
  // ?checks=0 times the jobs as a production build runs them, without reading every shader's log back
  if (new URLSearchParams(location.search).get('checks') === '0') renderer.debug.checkShaderErrors = false;
  const camera = new PerspectiveCamera(CHASE.fov, 1, 0.1, tier.far);
  const track = createTrack();
  const world = createWorld({ track, renderer, load: LOADS.high, tier });
  const post = createPost(renderer, world.scene, camera, floatBuffers);
  const resize = () => {
    camera.aspect = surface.width / surface.height;
    camera.updateProjectionMatrix();
    post.setSize(surface.width, surface.height);
  };
  surface.onResize(resize);

  // Dark boxes lit through the world light patch from lightAt, as the car's own patch lights the car.
  const carLight = { sun: { value: 1 }, sky: { value: 1 } };
  const carMaterial = new MeshStandardMaterial({ color: 0x14161b, roughness: 0.35, metalness: 0.2 });
  carMaterial.onBeforeCompile = (shader) => {
    shader.uniforms.labCarSun = carLight.sun;
    shader.uniforms.labCarSky = carLight.sky;
    const pars = shader.fragmentShader.replace('#include <common>', '#include <common>\nuniform float labCarSun;\nuniform float labCarSky;');
    shader.fragmentShader = worldLight(pars, 'labCarSun', 'labCarSky');
  };
  carMaterial.customProgramCacheKey = () => `${WORLD_LIGHT}/lab-car`;
  const cars = new InstancedMesh(new BoxGeometry(CAR.width, CAR.height, CAR.length), carMaterial, CARS);
  cars.castShadow = true;
  cars.frustumCulled = false;
  world.scene.add(cars);

  const sample: ITrackSample = {
    s: 0, position: new Vector3(), tangent: new Vector3(), left: new Vector3(), up: new Vector3(), heading: 0, curvature: 0,
    grade: 0, edgeLeft: 0, edgeRight: 0, wallLeft: 0, wallRight: 0, line: 0, grip: 1, sector: 0,
  };
  const pose: ICarSnapshot = { position: new Vector3(), quaternion: new Quaternion(), steer: 0, wheelSpin: new Float32Array(4), s: 0, d: 0, speed: 0 };
  const shot: IShot = { eye: new Vector3(), aim: new Vector3(), fov: CHASE.fov, far: null, kmh: 0, grid: true, s: 0, d: 0 };
  const yAxis = new Vector3(0, 1, 0);
  const matrix = new Matrix4();
  const turn = new Quaternion();
  const at = new Vector3();
  const scale = new Vector3(1, 1, 1);

  const lift = (s: number, d: number, up: number, out: Vector3) => track.toWorld(track.wrap(s), d, out).setY(out.y + up);
  const lineAt = (s: number) => track.sample(track.wrap(s), sample).line;
  const sectionAt = (id: TSectionId, share: number) => {
    const span = track.sections.find((one) => one.id === id);
    return span ? track.wrap(span.from + track.wrap(span.to - span.from) * share) : 0;
  };
  const cornerS = (label: string) => {
    const corner = track.corners.find((one) => one.label === label);
    return corner ? (corner.brakeS ?? corner.markerS) : 0;
  };
  const landmarkS = (id: string) => track.landmarks.find((one) => one.id === id)?.s ?? 0;
  const lastCorner = track.corners[track.corners.length - 1];
  const pole = track.grid[0];
  const last = track.grid[CARS - 1];

  const chase = (s: number, d: number, kmh: number) => {
    Object.assign(shot, { s: track.wrap(s), d, kmh, grid: false, far: null, fov: CHASE.fov + CHASE.widen * Math.min(1, kmh / CHASE.fullKmh) });
    lift(s - CHASE.back, d, CHASE.up, shot.eye);
    lift(s + CHASE.ahead, d, CHASE.aimUp, shot.aim);
  };
  const onGrid = (fov: number) => Object.assign(shot, { s: last, d: track.gridD[CARS - 1], kmh: 0, grid: true, far: null, fov });

  const FRAMES: Readonly<Record<TView, () => void>> = {
    hero: () => {
      onGrid(HERO.fov);
      lift(last - HERO.behind, HERO.side, HERO.up, shot.eye);
      lift(pole + HERO.past, HERO.aimSide, HERO.aimUp, shot.aim);
    },
    'hero-wide': () => {
      onGrid(56);
      lift(last - 150, -50, 75, shot.eye);
      lift(pole + 260, 0, 0, shot.aim);
    },
    grid: () => {
      chase(last, track.gridD[CARS - 1], 0);
      shot.grid = true;
    },
    t1: () => chase(cornerS('T1'), lineAt(cornerS('T1')), 320),
    'sphere-approach': () => {
      // the driver's glance: halfway between the road ahead and the ball as it starts its show
      const s = landmarkS('sphere') - 300;
      chase(s, lineAt(s), 300);
      const ball = world.sphere();
      if (!ball) return;
      at.subVectors(shot.aim, shot.eye).normalize();
      shot.aim.copy(ball).setY(ball.y * 0.6).sub(shot.eye).normalize().add(at).normalize().multiplyScalar(100).add(shot.eye);
    },
    'sphere-pass': () => {
      const s = landmarkS('sphere') - 60;
      chase(s, lineAt(s), 160);
      const ball = world.sphere();
      if (ball) shot.aim.copy(ball).setY(ball.y * 0.7);
      shot.fov = 64;
    },
    'sphere-wide': () => {
      // from the T-Mobile Zone's stand across the track, as the race photographs show it
      const s = landmarkS('sphere') - 150;
      chase(s, lineAt(s), 0);
      const ball = world.sphere();
      const side = track.landmarks.find((one) => one.id === 'sphere')?.side === 'left' ? -1 : 1;
      lift(s, side * 22, 14, shot.eye);
      if (ball) shot.aim.set(ball.x, ball.y * 0.55, ball.z);
      shot.fov = 70;
    },
    fountains: () => {
      const s = landmarkS('bellagio-fountains') - 110;
      chase(s, lineAt(s), 0);
      const lake = track.landmarks.find((one) => one.id === 'bellagio-fountains');
      lift(s, 0, 9, shot.eye);
      if (lake) shot.aim.set(lake.x, 40, lake.z);
      shot.fov = 64;
    },
    strip: () => chase(sectionAt('boulevard', 0.3), lineAt(sectionAt('boulevard', 0.3)), 330),
    'strip-high': () => {
      chase(sectionAt('boulevard', 0.1), 0, 0);
      lift(sectionAt('boulevard', 0.1), 0, 40, shot.eye);
      lift(sectionAt('boulevard', 0.9), 0, 25, shot.aim);
      shot.fov = 58;
    },
    'final-corner': () => {
      const s = (lastCorner.apexS ?? lastCorner.markerS) - 110;
      chase(s, lineAt(s), 280);
    },
    finish: () => {
      chase(track.length - 140, lineAt(track.length - 140), 300);
      lift(track.length - 150, 0, 6, shot.eye);
      lift(track.length + 120, 0, 40, shot.aim);
      shot.fov = 66;
    },
    aerial: () => {
      let minX = Infinity;
      let maxX = -Infinity;
      let minZ = Infinity;
      let maxZ = -Infinity;
      for (let i = 0; i < track.tables.count; i++) {
        minX = Math.min(minX, track.tables.x[i]);
        maxX = Math.max(maxX, track.tables.x[i]);
        minZ = Math.min(minZ, track.tables.z[i]);
        maxZ = Math.max(maxZ, track.tables.z[i]);
      }
      onGrid(AERIAL.fov);
      shot.far = AERIAL.far;
      shot.aim.set((minX + maxX) / 2, 0, (minZ + maxZ) / 2);
      shot.eye.set(shot.aim.x, AERIAL.up, shot.aim.z + AERIAL.back);
    },
  };

  /** Stand in cars: on their slots, or one on the racing line at the shot's s. */
  const placeCars = () => {
    const slots = shot.grid ? CARS : 1;
    for (let i = 0; i < slots; i++) {
      const s = shot.grid ? track.grid[i] : shot.s;
      const d = shot.grid ? track.gridD[i] : shot.d;
      track.sample(track.wrap(s), sample);
      turn.setFromAxisAngle(yAxis, sample.heading); // heading 0 runs toward -Z, the car's forward
      lift(s, d, CAR.height / 2, at);
      cars.setMatrixAt(i, matrix.compose(at, turn, scale));
    }
    cars.count = slots;
    cars.instanceMatrix.needsUpdate = true;
    // the player's car is the last slot on the grid
    lift(shot.s, shot.d, 0, pose.position);
    pose.quaternion.copy(turn);
    pose.s = track.wrap(shot.s);
    pose.d = shot.d;
    pose.speed = shot.kmh / 3.6;
  };

  const frame: IPostFrame = { speedKmh: 0, exhaust: new Vector3(), ground: new Vector3(), turned: new Quaternion(), dt: 0, timeS: 0, calm: false };
  const probe: ILightProbe = { sun: 1, sky: 1, tunnel: 0 };
  const render = (timeS: number, dt: number, warm = false) => {
    world.update(camera, pose, timeS);
    world.lightAt(pose.s, pose.d, probe);
    carLight.sun.value = probe.sun;
    carLight.sky.value = probe.sky;
    frame.speedKmh = shot.kmh;
    frame.exhaust.set(0, 0.5, CAR.length / 2).applyQuaternion(pose.quaternion).add(pose.position);
    frame.dt = dt;
    frame.timeS = timeS;
    post.render(frame, warm);
  };

  const setTier = (next: ITier) => {
    tier = next;
    surface.setTier(next);
    post.setTier(next);
    world.setTier(next);
    resize();
  };

  let view: TView = 'hero';
  const aim = () => {
    FRAMES[view]();
    if (shot.far !== null) world.setTier({ ...tier, far: shot.far });
    else world.setTier(tier);
    camera.far = shot.far ?? tier.far;
    camera.fov = shot.fov;
    camera.position.copy(shot.eye);
    camera.lookAt(shot.aim);
    camera.updateProjectionMatrix();
    placeCars();
  };

  const programs = () => renderer.info.programs?.length ?? 0;
  let compiled = 0;
  const checkPrograms = (where: string) => {
    if (programs() !== compiled) console.error(`[world lab] programs went from ${compiled} to ${programs()} ${where}`);
  };

  /** The main pass per tier at the current view, without the stand in cars. */
  const survey = (timeS: number): Record<TTierName, ICount> => {
    const current = tier;
    const counts = {} as Record<TTierName, ICount>;
    for (const name of TIER_NAMES) {
      setTier(TIERS[name]);
      aim();
      render(timeS, 0);
      counts[name] = { calls: post.calls - CAR_PASSES, triangles: post.triangles - CAR_PASSES * CAR_TRIANGLES * cars.count };
    }
    setTier(current);
    aim();
    return counts;
  };

  // A grid of pixels read straight after a render, while the drawing buffer still holds it.
  const pixel = new Uint8Array(4);
  const readFrame = (timeS: number) => {
    render(timeS, 0);
    const gl = renderer.getContext();
    const values: number[] = [];
    for (let j = 1; j < FRAME_SAMPLES; j++) {
      for (let i = 1; i < FRAME_SAMPLES; i++) {
        gl.readPixels(Math.floor((gl.drawingBufferWidth * i) / FRAME_SAMPLES), Math.floor((gl.drawingBufferHeight * j) / FRAME_SAMPLES), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
        values.push(pixel[0], pixel[1], pixel[2]);
      }
    }
    return values;
  };

  let contextLost = false;
  let gpuReady: Promise<void> = Promise.resolve();
  renderer.domElement.addEventListener('webglcontextlost', () => (contextLost = true));
  renderer.domElement.addEventListener('webglcontextrestored', () => {
    gpuReady = (async () => {
      await world.rebuildGpu(renderer);
      await post.compile();
      post.upload();
      contextLost = false;
    })();
  });
  const loseAndRestore = () =>
    new Promise<void>((resolve) => {
      // restoring inside the lost event is refused: the browser allows it only once the event has been handled
      renderer.domElement.addEventListener('webglcontextlost', () => setTimeout(() => renderer.forceContextRestore(), 0), { once: true });
      // after the listener above has started the rebuild
      renderer.domElement.addEventListener('webglcontextrestored', () => void gpuReady.then(resolve), { once: true });
      renderer.forceContextLoss();
    });
  const compileAndWarm = async () => {
    aim();
    world.update(camera, pose, 0);
    await post.compile();
    post.upload();
    for (const name of TIER_NAMES) {
      setTier(TIERS[name]);
      aim();
      render(0, 0, true);
    }
    setTier(TIERS.high);
    aim();
    compiled = programs();
  };

  // 1. Build jobs, timed one by one inside 8 ms slices as the loader runs them. A job's time is its share of the main
  // thread; a driver compile it waits on runs elsewhere, so the wait is listed apart.
  const timings: { label: string; ms: number; waitMs: number }[] = [];
  const jobs = world.jobs().map((job, index) => ({
    ...job,
    run: async () => {
      const t0 = performance.now();
      const pending = job.run();
      const ms = performance.now() - t0;
      await pending;
      timings.push({ label: `${job.label} ${index}`, ms, waitMs: performance.now() - t0 - ms });
    },
  }));
  const buildStart = performance.now();
  await runJobs(jobs, SLICE_MS, () => {});
  const buildMs = performance.now() - buildStart;
  const workMs = timings.reduce((sum, { ms }) => sum + ms, 0);
  const waits = timings.filter(({ waitMs }) => waitMs > 1).map(({ label, waitMs }) => `${label} ${waitMs.toFixed(0)} ms`);
  const slowest = [...timings].sort((a, b) => b.ms - a.ms);
  const overJobs = slowest.filter(({ ms }) => ms > JOB_MS).map(({ label, ms }) => `${label} ${ms.toFixed(1)} ms`);
  console.info(`[world lab] ${timings.length} jobs, ${workMs.toFixed(0)} ms of work over ${buildMs.toFixed(0)} ms; slowest ${slowest.slice(0, 8).map(({ label, ms }) => `${label} ${ms.toFixed(1)} ms`).join(', ')}; waits ${waits.join(', ') || 'none'}`);
  if (overJobs.length > 0) console.error(`[world lab] ${overJobs.length} jobs over ${JOB_MS} ms: ${overJobs.join(', ')}`);
  // every token gate standing, as a race's start hands them over
  const tokens = layTokens(track);
  world.showTokens({ tokens, taken: new Uint8Array(tokens.length) });

  // 2. Compile at the hero view and warm every tier, then lose and restore the context and compare the frames.
  await compileAndWarm();
  const before = readFrame(0);
  const memoryBefore = `${renderer.info.memory.geometries} geometries, ${renderer.info.memory.textures} textures`;
  await loseAndRestore();
  await compileAndWarm();
  const after = readFrame(0);
  const restoreDiff = before.reduce((sum, value, i) => sum + Math.abs(value - after[i]), 0) / before.length;
  const restore = `frame differs by ${restoreDiff.toFixed(1)} per channel; ${memoryBefore} before, ${renderer.info.memory.geometries} geometries, ${renderer.info.memory.textures} textures after`;
  if (restoreDiff > RESTORE_TOLERANCE) console.error(`[world lab] context restore: ${restore}`);
  else console.info(`[world lab] context restore: ${restore}`);

  // 3. Draw calls and triangles at every view on every tier; moving between them must compile nothing.
  const counts = {} as Record<TView, Record<TTierName, ICount>>;
  for (const name of VIEWS) {
    view = name;
    counts[name] = survey(0);
    checkPrograms(`at the ${name} view`);
  }
  console.info(`[world lab] main pass per tier\n${VIEWS.map((name) => `${name}: ${TIER_NAMES.map((t) => `${t} ${counts[name][t].calls} calls ${Math.round(counts[name][t].triangles / 1000)}K`).join(', ')}`).join('\n')}`);
  view = 'hero';
  aim();

  let last60 = performance.now();
  let frameMs = 16.7;
  let pinned: number | null = null; // a game time the shoot script holds, so a still shows one moment
  const loop = (now: number) => {
    const dt = Math.min(0.1, (now - last60) / 1000);
    last60 = now;
    frameMs += (dt * 1000 - frameMs) * 0.05;
    if (!contextLost) render(pinned ?? now / 1000, dt);
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);

  const hooks = {
    ready: true,
    views: VIEWS,
    /** A view on a tier; at pins the game time, and a moment goes off that many seconds before it. */
    show(name: TView, tierName: TTierName = tier.name, at?: number, moment?: TMomentKind) {
      view = name;
      setTier(TIERS[tierName]);
      aim();
      const now = performance.now() / 1000;
      if (moment) {
        render(now, 0);
        emitMoment(moment, pose.s);
      }
      pinned = moment ? now + (at ?? 1.8) : (at ?? null);
      render(pinned ?? now, 0);
      checkPrograms(`showing ${name} on ${tierName}`);
    },
    report: () => ({
      jobs: timings.length,
      workMs: Math.round(workMs),
      buildMs: Math.round(buildMs),
      slowest: slowest.slice(0, 12).map(({ label, ms }) => `${label} ${ms.toFixed(1)} ms`),
      heavy: timings.filter(({ ms }) => ms > 2).map(({ label, ms }) => `${label} ${ms.toFixed(1)} ms`),
      timings: timings.map(({ label, ms }) => ({ label, ms: Number(ms.toFixed(2)) })),
      overJobs,
      waits,
      restore,
      counts,
      programs: programs(),
      geometries: renderer.info.memory.geometries,
      textures: renderer.info.memory.textures,
      frameMs: Number(frameMs.toFixed(1)),
      floatBuffers,
      drawingBuffer: [surface.width, surface.height],
    }),
  };
  Object.assign(window, { __worldLab: hooks });
};
