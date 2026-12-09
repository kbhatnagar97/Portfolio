// The world builder's lab: Monaco as the integration draws it, world.scene once a frame, around a stand in car on the
// racing line, seen from the chase camera or from the roof or cockpit as the track lab places them. ?lab=world mounts
// it. Before it reports ready it times every build job, loses and restores the context, checks that crossing the tunnel
// portals compiles nothing, and measures draw calls and triangles at the named positions on every tier. window.__race
// then drives it for the screenshot and flash scripts.
import {
  ACESFilmicToneMapping,
  BoxGeometry,
  Frustum,
  InstancedMesh,
  Material,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  PCFSoftShadowMap,
  PerspectiveCamera,
  Quaternion,
  Vector3,
  WebGLRenderer,
} from 'three';
import type { ICarSnapshot, ILightProbe, IRaceStats, ITrackSample, TCameraMode, TTierName } from '../contracts';
import { runJobs } from '../engine/jobs';
import { LOADS, TIERS } from '../engine/quality';
import { createTrack, trackData } from '../track';
import { createWorld } from '.';
import { WORLD_LIGHT, worldLight } from './sun';

const NAMED = [0, 207, 600, 900, 1266, 1700, 1975, 2250, 2600, 2910]; // GDD 21.6 item 39
const TIER_NAMES: readonly TTierName[] = ['high', 'medium', 'low'];
// GDD 15.3 main pass totals less the car's chase view (13.6); what is left over is the game's, for pickups and boards
const BUDGET: Readonly<Record<TTierName, { calls: number; triangles: number }>> = {
  high: { calls: 230, triangles: 1_375_000 },
  medium: { calls: 130, triangles: 725_000 },
  low: { calls: 72, triangles: 355_000 },
};
const JOB_MS = 4; // GDD 18: about 4 ms on a mid phone, which the headless gate imitates with 4 times CPU throttling
const SLICE_MS = 8; // per frame behind the loading cover
const EXPOSURE = 0.8; // GDD 15.1: easing to 1.28 inside the tunnel over about 0.6 s
const TUNNEL_EXPOSURE = 1.28;
const ADAPT_S = 0.2;
const CAR = { width: 2, height: 0.95, length: 5.6 };
const CAR_DRAWN = { calls: 1, triangles: 12 }; // the stand in car's share of the main pass
const RESTORE_TOLERANCE = 4; // mean difference per 8 bit channel between the frames before and after a context loss
const FRAME_SAMPLES = 6;

export default async (stage: HTMLElement) => {
  const renderer = new WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(TIERS.high.dprCap, window.devicePixelRatio));
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFSoftShadowMap;
  stage.appendChild(renderer.domElement);
  const camera = new PerspectiveCamera(55, 1, 0.1, TIERS.high.far);
  // the initial containing block: on phones innerWidth follows the layout viewport, which grows with an oversized canvas
  const size = () => [document.documentElement.clientWidth, document.documentElement.clientHeight] as const;
  const resize = () => {
    const [w, h] = size();
    renderer.setSize(w, h);
    camera.aspect = w / h;
    camera.fov = w < h ? 72 : 55;
    camera.updateProjectionMatrix();
  };
  resize();
  window.addEventListener('resize', resize);

  const track = createTrack();
  let tier = TIERS.high;
  const world = createWorld({ track, renderer, load: LOADS.high, tier });

  // A dark box lit through the world light patch from lightAt, as the car's own patch will light the car.
  const carLight = { sun: { value: 1 }, sky: { value: 1 } };
  const carMaterial = new MeshStandardMaterial({ color: 0x14161b, roughness: 0.35, metalness: 0.2 });
  carMaterial.onBeforeCompile = (shader) => {
    shader.uniforms.labCarSun = carLight.sun;
    shader.uniforms.labCarSky = carLight.sky;
    const pars = shader.fragmentShader.replace('#include <common>', '#include <common>\nuniform float labCarSun;\nuniform float labCarSky;');
    shader.fragmentShader = worldLight(pars, 'labCarSun', 'labCarSky');
  };
  carMaterial.customProgramCacheKey = () => `${WORLD_LIGHT}/lab-car`;
  const car = new Mesh(new BoxGeometry(CAR.width, CAR.height, CAR.length), carMaterial);
  car.castShadow = true;
  world.scene.add(car);

  const sample: ITrackSample = {
    s: 0, position: new Vector3(), tangent: new Vector3(), left: new Vector3(), up: new Vector3(), heading: 0, curvature: 0,
    grade: 0, edgeLeft: 0, edgeRight: 0, wallLeft: 0, wallRight: 0, line: 0, grip: 1, sector: 0,
  };
  const pose: ICarSnapshot = { position: new Vector3(), quaternion: new Quaternion(), steer: 0, wheelSpin: new Float32Array(4), s: 0, d: 0, speed: 0 };
  const up = new Vector3(0, 1, 0);
  const target = new Vector3();
  const onLine = (s: number, height: number, out: Vector3) => {
    track.sample(s, sample);
    return track.toWorld(s, sample.line, out).setY(out.y + height);
  };
  let view: TCameraMode = 'chase';
  /** Car on the racing line at s; the chase camera 6 m behind and 1.6 m up. */
  const place = (s: number) => {
    if (view === 'chase') {
      onLine(s - 6, 1.6, camera.position);
      camera.lookAt(onLine(s + 12, 0.9, target));
    } else if (view === 'tcam') {
      onLine(s + 0.2, 1.15, camera.position);
      camera.lookAt(onLine(s + 25, 0.9, target));
    } else {
      onLine(s + 0.6, 0.72, camera.position);
      camera.lookAt(onLine(s + 20, 0.6, target));
    }
    onLine(s, 0, pose.position);
    pose.s = track.wrap(s);
    pose.d = sample.line;
    pose.quaternion.setFromAxisAngle(up, sample.heading); // heading 0 runs toward -Z, the car's forward
    car.position.copy(pose.position).setY(pose.position.y + CAR.height / 2);
    car.quaternion.copy(pose.quaternion);
  };

  const probe: ILightProbe = { sun: 1, sky: 1, tunnel: 0 };
  let exposure = EXPOSURE;
  const render = (timeS: number, adaptS: number) => {
    world.update(camera, pose, timeS);
    world.lightAt(pose.s, pose.d, probe);
    carLight.sun.value = probe.sun;
    carLight.sky.value = probe.sky;
    const goal = EXPOSURE + (TUNNEL_EXPOSURE - EXPOSURE) * probe.tunnel;
    exposure += (goal - exposure) * (1 - Math.exp(-adaptS / ADAPT_S));
    renderer.toneMappingExposure = exposure;
    renderer.render(world.scene, camera);
  };

  const setTier = (name: TTierName) => {
    tier = TIERS[name];
    world.setTier(tier);
    camera.far = tier.far;
    camera.updateProjectionMatrix();
  };

  const programs = () => renderer.info.programs?.length ?? 0;
  let compiled = 0;
  const checkPrograms = (where: string) => {
    if (programs() !== compiled) console.error(`[world lab] programs went from ${compiled} to ${programs()} ${where}`);
  };

  /** Triangles per program in view, heaviest first, to say what to trim when a tier runs over. */
  const frustum = new Frustum();
  const heaviest = () => {
    frustum.setFromProjectionMatrix(new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    const sums = new Map<string, number>();
    world.scene.traverseVisible((object) => {
      if (!(object instanceof Mesh) || object === car || (object.frustumCulled && !frustum.intersectsObject(object))) return;
      const { drawRange, index, attributes } = object.geometry;
      const vertices = Math.min(drawRange.count, (index ?? attributes.position).count);
      const material = [object.material].flat()[0] as Material;
      const custom = material.customProgramCacheKey !== Material.prototype.customProgramCacheKey;
      const name = custom ? material.customProgramCacheKey() : material.type;
      sums.set(name, (sums.get(name) ?? 0) + (vertices / 3) * (object instanceof InstancedMesh ? object.count : 1));
    });
    return [...sums].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([name, triangles]) => `${name} ${Math.round(triangles / 1000)}K`).join(', ');
  };

  // Main pass draws as GDD 15.3 counts them, without the shadow pass and the stand in car.
  let tierCounts = '';
  let worldCalls = 0;
  let worldTriangles = 0;
  const survey = (timeS: number) => {
    const current = tier.name;
    tierCounts = TIER_NAMES.map((name) => {
      setTier(name);
      renderer.shadowMap.autoUpdate = false;
      render(timeS, Infinity);
      renderer.shadowMap.autoUpdate = true;
      const calls = renderer.info.render.calls - CAR_DRAWN.calls;
      const triangles = renderer.info.render.triangles - CAR_DRAWN.triangles;
      const budget = BUDGET[name];
      if (calls > budget.calls || triangles > budget.triangles) {
        console.error(`[world lab] ${name} at s ${Math.round(pose.s)}: ${calls} calls and ${triangles} triangles, over ${budget.calls} or ${budget.triangles}; heaviest ${heaviest()}`);
      }
      if (name === current) {
        worldCalls = calls;
        worldTriangles = triangles;
      }
      return `${name} ${calls} calls ${Math.round(triangles / 1000)}K tris`;
    }).join(', ');
    setTier(current);
  };

  let s = 0;
  let speed = 0;
  let autopilot = false;
  const seek = (metres: number, speedKmh = 0) => {
    s = track.wrap(metres);
    speed = speedKmh / 3.6;
    pose.speed = speed;
    const now = performance.now() / 1000;
    // the road estimates speed from camera motion: replay the last second so it starts warm
    for (let k = 30; k >= 1; k--) {
      place(s - (speed * k) / 30);
      world.update(camera, pose, now - k / 30);
    }
    place(s);
    survey(now);
    checkPrograms(`at s ${Math.round(s)}`);
    console.info(`[world lab] s ${Math.round(s)}: ${tierCounts}`);
    render(now, Infinity);
  };

  // A grid of pixels read straight after a render, while the drawing buffer still holds it.
  const pixel = new Uint8Array(4);
  const readFrame = (timeS: number) => {
    render(timeS, Infinity);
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

  let gpuReady: Promise<void> = Promise.resolve();
  let contextLost = false;
  renderer.domElement.addEventListener('webglcontextlost', () => (contextLost = true));
  renderer.domElement.addEventListener('webglcontextrestored', () => {
    gpuReady = Promise.resolve(world.rebuildGpu(renderer)).then(() => {
      contextLost = false;
    });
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
    place(0);
    world.update(camera, pose, 0);
    await renderer.compileAsync(world.scene, camera);
    for (const name of TIER_NAMES) {
      setTier(name);
      render(0, Infinity);
    }
    setTier('high');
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
  timings.sort((a, b) => b.ms - a.ms);
  const slowJobs = timings.slice(0, 8).map(({ label, ms }) => `${label} ${ms.toFixed(1)} ms`).join(', ');
  console.info(`[world lab] ${timings.length} jobs, ${workMs.toFixed(0)} ms of work over ${buildMs.toFixed(0)} ms; slowest ${slowJobs}; waits ${waits.join(', ') || 'none'}`);
  const overJobs = timings.filter(({ ms }) => ms > JOB_MS);
  if (overJobs.length > 0) {
    console.error(`[world lab] ${overJobs.length} jobs over ${JOB_MS} ms: ${overJobs.map(({ label, ms }) => `${label} ${ms.toFixed(1)}`).join(', ')}`);
  }

  // 2. Compile at the grid and warm every tier, then lose and restore the context and compare the frames.
  await compileAndWarm();
  const before = readFrame(0);
  const memoryBefore = `${renderer.info.memory.geometries} geometries, ${renderer.info.memory.textures} textures`;
  await loseAndRestore();
  await compileAndWarm();
  const after = readFrame(0);
  const restoreDiff = before.reduce((sum, value, i) => sum + Math.abs(value - after[i]), 0) / before.length;
  const memoryAfter = `${renderer.info.memory.geometries} geometries, ${renderer.info.memory.textures} textures`;
  const restore = `frame differs by ${restoreDiff.toFixed(1)} per channel; ${memoryBefore} before, ${memoryAfter} after`;
  if (restoreDiff > RESTORE_TOLERANCE) console.error(`[world lab] context restore: ${restore}`);
  else console.info(`[world lab] context restore: ${restore}`);

  // 3. Through both tunnel portals: the tunnel environment map must reuse the open air programs.
  for (const at of [trackData.TUNNEL.from - 40, trackData.TUNNEL.from + 40, trackData.TUNNEL.to - 40, trackData.TUNNEL.to + 40]) {
    place(at);
    render(0, Infinity);
  }
  checkPrograms('across the tunnel portals');

  // 4. Draw calls and triangles at the named positions on every tier.
  const table: string[] = [];
  for (const at of NAMED) {
    seek(at);
    table.push(`s ${at}: ${tierCounts}`);
  }
  console.info(`[world lab] main pass per tier\n${table.join('\n')}`);
  seek(0);

  let last = performance.now();
  let fps = 0;
  const frame = (now: number) => {
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    fps += (1 / Math.max(dt, 1e-3) - fps) * 0.05;
    if (autopilot) s = track.wrap(s + speed * dt);
    if (!contextLost) {
      place(s);
      render(now / 1000, dt);
    }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);

  window.__race = {
    ready: true,
    mode: '3d',
    start: () => {},
    seek,
    setCamera: (mode) => {
      view = mode;
      seek(s, speed * 3.6);
    },
    setTier: (name) => setTier(name),
    setAssist: () => {},
    setSet: () => {},
    autopilot: (on) => {
      autopilot = on;
    },
    loseContext: () => renderer.forceContextLoss(),
    restoreContext: () => renderer.forceContextRestore(),
    stats: (): IRaceStats & { tierCounts: string; slowJobs: string; jobsOver: number; restore: string } => {
      const [w, h] = size();
      const pixelRatio = renderer.getPixelRatio();
      return {
        phase: 'running', assist: 'cruise', s, d: pose.d, speedKmh: speed * 3.6, charge: 0, brake: 0, slip: 0, gear: 0, rpm: 0,
        trauma: 0, lapMs: 0, chips: 0, sparks: 0, score: 0, chain: 0, mode: '3d', tier: tier.name, camera: view,
        fovDeg: camera.fov, dpr: pixelRatio, renderPixels: w * h * pixelRatio * pixelRatio, fps: Math.round(fps), frameMsP50: 0,
        frameMsP95: 0, frameMsP99: 0, cpuMsP50: 0, calls: worldCalls, triangles: worldTriangles,
        geometries: renderer.info.memory.geometries, textures: renderer.info.memory.textures, programs: programs(),
        renderer: 'world lab', capped30: false, contextLost, reducedMotion: false, calm: false, tierCounts, slowJobs,
        jobsOver: overJobs.length, restore,
      };
    },
  };
};
