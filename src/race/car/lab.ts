// The car lab (?lab=car): the car, its ghost and the camera rig in the real world, through the real post pipeline.
// With ?test it installs window.__race. seek(n) shows preset n for n from 0 to 9 (the gdd 21.6 views and studio
// angles); any other n puts the car at s = n metres in the current camera mode, with the ghost 12 m ahead.
// stats() adds the car's triangles, draw calls and build times, and how many programs switching camera and tier
// compiled (it must be 0). ?tier=medium or low builds at that load tier; ?neutral takes the pipeline's canvas path
// with Neutral in place of ACES tone mapping, for the owner to compare the two (gdd 13.3, open question 16).
import { InstancedMesh, LineSegments, Matrix4, Mesh, NeutralToneMapping, Quaternion, Sprite, Vector3 } from 'three';
import type { Object3D } from 'three';
import type {
  ICarRigProps,
  ICarState,
  IGhostPose,
  ILightProbe,
  IRaceStats,
  ITier,
  ITrackSample,
  TCameraMode,
  TCameraShot,
  TTierName,
} from '../contracts';
import { fontsReady } from '../engine/fonts';
import { createPost } from '../engine/post';
import type { IPostFrame } from '../engine/post';
import { LOADS, TIERS } from '../engine/quality';
import { createSurface } from '../engine/renderer';
import { restStats } from '../testing';
import { createTrack } from '../track';
import { createWorld } from '../world';
import { createCameraRig, createCar, createGhostCar } from '.';
import { DEG, FRONT_AXLE, REAR_AXLE, STEERING_RATIO } from './spec';

type TVec = readonly [number, number, number];

/** A lab view: where the car stands, how fast it runs in place, and the camera that looks at it. */
interface IPreset {
  readonly s: number;
  readonly kmh: number;
  readonly camera: TCameraMode;
  readonly shot?: TCameraShot;
  readonly studio?: { readonly eye: TVec; readonly aim: TVec; readonly fov: number }; // car frame
  readonly steerDeg?: number; // road wheel, positive to the left
  readonly gear?: number;
  readonly rpm?: number;
  readonly throttle?: number;
  readonly brake?: number;
  readonly ghost?: boolean;
}

const TAU = Math.PI * 2;
const BACKLIT_HEADING = 82.6 * DEG; // driving straight into the low sun (world/sun.ts SUN_DIRECTION)
const GHOST_AHEAD = 12;

const studio = (eye: TVec, aim: TVec, fov: number) => ({ eye, aim, fov });

/** The straight whose heading points closest into the sun, outside the tunnel. */
const backlitStraight = (heading: Float32Array, curvature: Float32Array) => {
  let best = 0;
  for (let s = 0; s < heading.length; s++) {
    if (Math.abs(curvature[s]) > 0.002 || (s > 1450 && s < 2010)) continue;
    const miss = Math.abs(Math.atan2(Math.sin(heading[s] - BACKLIT_HEADING), Math.cos(heading[s] - BACKLIT_HEADING)));
    const was = Math.abs(Math.atan2(Math.sin(heading[best] - BACKLIT_HEADING), Math.cos(heading[best] - BACKLIT_HEADING)));
    if (miss < was) best = s;
  }
  return best;
};

/** Draw calls and triangles under root: every mesh, or only what the current view draws. */
const count = (root: Object3D, visibleOnly: boolean) => {
  let calls = 0;
  let triangles = 0;
  const visit = (object: Object3D) => {
    if (!(object instanceof Mesh || object instanceof LineSegments || object instanceof Sprite)) return;
    calls++;
    if (object instanceof Mesh) {
      const geometry = object.geometry;
      const instances = object instanceof InstancedMesh ? object.count : 1;
      triangles += ((geometry.index ? geometry.index.count : geometry.getAttribute('position').count) / 3) * instances;
    }
  };
  if (visibleOnly) root.traverseVisible(visit);
  else root.traverse(visit);
  return { calls, triangles: Math.round(triangles) };
};

export default async (stage: HTMLElement) => {
  const params = new URLSearchParams(location.search);
  const asked = params.get('tier') ?? 'high';
  const tierName: TTierName = asked === 'medium' || asked === 'low' ? asked : 'high';
  const neutral = params.has('neutral');
  let tier = TIERS[tierName];
  const load = LOADS[tierName];

  // the canvas path has no multisampled target, so its canvas anti aliases instead
  const surface = createSurface(stage, tier, neutral);
  const { renderer } = surface;
  const track = createTrack();
  const world = createWorld({ track, renderer, load, tier });
  const deps = { track, renderer, load, reducedMotion: false, fontsReady: fontsReady() };
  const car = createCar(deps);
  const ghostStart = performance.now();
  const ghost = createGhostCar(deps);
  const ghostMs = performance.now() - ghostStart;
  const rig = createCameraRig({ track, reducedMotion: false });
  const camera = rig.camera;
  world.scene.add(car.root, ghost.root);

  const worldStart = performance.now();
  for (const job of world.jobs()) await job.run();
  const worldMs = performance.now() - worldStart;
  const timings: [number, string][] = [];
  let waitMs = 0;
  for (const job of car.jobs()) {
    const start = performance.now();
    // an async job's own work ends where it first waits; the rest is the GPU compiling shaders while the page runs on
    const running = job.run();
    const busy = performance.now() - start;
    await running;
    waitMs += performance.now() - start - busy;
    timings.push([busy, job.label]);
  }
  const buildMs = timings.reduce((sum, [ms]) => sum + ms, 0);
  const slowJobs = [...timings]
    .sort((a, b) => b[0] - a[0])
    .slice(0, 5)
    .map(([ms, label]) => `${label} ${ms.toFixed(1)} ms`)
    .join(', ');
  console.info(
    `[car lab] car build ${buildMs.toFixed(1)} ms plus ${waitMs.toFixed(1)} ms waiting on shaders (${slowJobs}); ghost ${ghostMs.toFixed(1)} ms; world ${worldMs.toFixed(0)} ms`,
  );

  // the car's state, held in place: wheels turn and the body, lights and steering wheel live as if it were moving
  const state: ICarState = {
    position: new Vector3(), quaternion: new Quaternion(), steer: 0, wheelSpin: new Float32Array(4), s: 0, d: 0, speed: 0,
    vd: 0, yaw: 0, accelLong: 0, accelLat: 0, rpm: 4000, gear: 0, throttle: 0, brake: 0, charge: 0, slip: 0, pushing: false,
    onKerb: false, kerbSide: 0, wallContact: false, wallGap: 2, trauma: 0, distance: 0,
  };
  const ghostPose: IGhostPose = { visible: false, position: new Vector3(), quaternion: new Quaternion(), opacity: 0.35, label: 'Best' };
  const probe: ILightProbe = { sun: 1, sky: 1, tunnel: 0 };
  const props: ICarRigProps = { sunVisibility: 1, skyVisibility: 1, tunnel: 0, camera: 'chase', calm: false, effects: true };
  const postFrame: IPostFrame = { speedKmh: 0, tunnel: 0, exhaust: new Vector3(), dt: 0, timeS: 0, calm: false };
  const sample: ITrackSample = {
    s: 0, position: new Vector3(), tangent: new Vector3(), left: new Vector3(), up: new Vector3(), heading: 0, curvature: 0,
    grade: 0, edgeLeft: 0, edgeRight: 0, wallLeft: 0, wallRight: 0, line: 0, grip: 1, sector: 0,
  };
  const basis = new Matrix4();
  const right = new Vector3();
  const back = new Vector3();
  const point = new Vector3();

  /** Sets a pose on the road at (s, d), level with its surface and facing along it. */
  const orient = (s: number, d: number, position: Vector3, quaternion: Quaternion) => {
    track.sample(s, sample);
    track.toWorld(s, d, position);
    right.copy(sample.left).negate();
    back.copy(sample.tangent).negate();
    quaternion.setFromRotationMatrix(basis.makeBasis(right, sample.up, back));
  };

  const { heading, curvature, line } = track.tables;
  const hairpin = Math.sign(curvature[1266]) || 1;
  const PRESETS: readonly IPreset[] = [
    { s: 0, kmh: 0, camera: 'chase' }, // 21.6 #36: the grid in the chase camera
    { s: 0, kmh: 0, camera: 'chase', shot: 'intro' },
    { s: 0, kmh: 0, camera: 'chase', studio: studio([-7.5, 0.9, 0], [0, 0.45, 0], 32) }, // side
    { s: 0, kmh: 0, camera: 'chase', studio: studio([5, 1.5, 6.5], [0, 0.5, 0.4], 35) }, // rear three quarter
    { s: 0, kmh: 0, camera: 'chase', studio: studio([0, 10, 1.5], [0, 0, 0.2], 38) }, // top
    { s: 0, kmh: 0, camera: 'chase', studio: studio([-1.6, 0.28, -5.2], [0, 0.35, -1.2], 40) }, // low front
    { s: 0, kmh: 0, camera: 'chase', studio: studio([-2.1, 0.55, -3.3], [-0.8, 0.35, -1.7], 30), steerDeg: 18 }, // front wheel on lock
    // 21.6 #37: the hairpin apex with the steering wheel near 150 degrees
    { s: 1266, kmh: 44, camera: 'cockpit', steerDeg: (hairpin * 150) / STEERING_RATIO, gear: 1, rpm: 11300, throttle: 0.5 },
    { s: 1400, kmh: 150, camera: 'tcam', gear: 3, rpm: 10800, brake: 0.8 }, // 21.6 #38
    { s: backlitStraight(heading, curvature), kmh: 270, camera: 'chase', gear: 7, rpm: 11600, throttle: 1 },
  ];

  let preset = PRESETS[0];
  let freeCamera: TCameraMode = 'chase';
  let autopilot = false;

  const show = (next: IPreset) => {
    preset = next;
    const moving = next.kmh > 0;
    const s = track.wrap(next.s);
    const d = moving ? line[Math.floor(s)] : 0;
    orient(s, d, state.position, state.quaternion);
    state.s = s;
    state.d = d;
    state.speed = next.kmh / 3.6;
    state.steer = (next.steerDeg ?? 0) * DEG;
    state.gear = next.gear ?? 0;
    state.rpm = next.rpm ?? 4000;
    state.throttle = next.throttle ?? 0;
    state.brake = next.brake ?? 0;
    state.accelLat = state.speed * state.speed * curvature[Math.floor(s)];
    state.accelLong = state.brake > 0 ? -40 * state.brake : 4 * state.throttle;
    ghostPose.visible = next.ghost === true;
    orient(track.wrap(s + GHOST_AHEAD), line[Math.floor(track.wrap(s + GHOST_AHEAD))], ghostPose.position, ghostPose.quaternion);
    rig.mode = next.camera;
    rig.shot = next.shot ?? 'race';
    rig.snap();
  };

  /** One frame in the order of engine/loop.ts; a studio preset places the camera itself instead of the rig. */
  const draw = (dt: number, timeS: number) => {
    car.sync(state, state, 1);
    world.lightAt(car.pose.s, car.pose.d, probe);
    props.sunVisibility = probe.sun;
    props.skyVisibility = probe.sky;
    props.tunnel = probe.tunnel;
    props.camera = rig.mode;
    props.effects = tier.name !== 'low';
    car.update(state, props, dt);
    if (preset.studio) {
      const { eye, aim, fov } = preset.studio;
      camera.position.fromArray(eye).applyQuaternion(car.pose.quaternion).add(car.pose.position);
      camera.lookAt(point.fromArray(aim).applyQuaternion(car.pose.quaternion).add(car.pose.position));
      camera.fov = fov;
      camera.near = 0.1;
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld();
    } else rig.update(car, state, dt);
    ghost.update(ghostPose, camera);
    world.update(camera, car.pose, timeS);
    postFrame.speedKmh = state.speed * 3.6;
    postFrame.tunnel = probe.tunnel;
    car.anchors.exhaust.getWorldPosition(postFrame.exhaust);
    postFrame.dt = dt;
    postFrame.timeS = timeS;
    post.render(postFrame);
  };

  const post = createPost(renderer, world.scene, camera, !neutral);
  // the canvas path tone maps in three's own output, set once when it is created
  if (neutral) renderer.toneMapping = NeutralToneMapping;
  const applyTier = (next: ITier) => {
    tier = next;
    surface.setTier(tier);
    post.setTier(tier);
    world.setTier(tier);
    car.setTier(tier);
    camera.far = tier.far;
    camera.updateProjectionMatrix();
  };
  const resize = () => {
    rig.resize(surface.width, surface.height);
    post.setSize(surface.width, surface.height);
  };
  surface.onResize(resize);
  resize();
  applyTier(tier);
  show(PRESETS[0]);
  await post.compile();
  post.upload();
  draw(0, performance.now() / 1000);

  // switching camera or tier must compile nothing (gdd 13.6): try every pair once and count new programs
  const programs = () => renderer.info.programs?.length ?? 0;
  const before = programs();
  for (const name of ['low', 'medium', 'high'] as const) {
    applyTier(TIERS[name]);
    for (const mode of ['chase', 'tcam', 'cockpit'] as const) {
      show({ ...PRESETS[7], camera: mode });
      draw(1 / 60, performance.now() / 1000);
    }
  }
  const switchPrograms = programs() - before;
  applyTier(TIERS[tierName]);
  show(PRESETS[0]);

  renderer.domElement.addEventListener('webglcontextrestored', () => {
    const restore = async () => {
      await world.rebuildGpu(renderer);
      await car.rebuildGpu(renderer);
      await ghost.rebuildGpu(renderer);
      await post.compile();
      post.upload();
    };
    void restore();
  });

  let last = performance.now();
  let fps = 60;
  const frame = (now: number) => {
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    fps += (1 / Math.max(dt, 1e-3) - fps) * 0.05;
    if (autopilot) {
      state.s = track.wrap(state.s + state.speed * dt);
      state.d = line[Math.floor(state.s)];
      orient(state.s, state.d, state.position, state.quaternion);
    }
    for (let k = 0; k < 4; k++) {
      const spin = state.wheelSpin[k] + (state.speed / (k < 2 ? FRONT_AXLE : REAR_AXLE).radius) * dt;
      state.wheelSpin[k] = spin - TAU * Math.floor(spin / TAU);
    }
    draw(dt, now / 1000);
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);

  window.__race = {
    ready: true,
    mode: '3d',
    start: () => {},
    seek: (n, kmh = 0) => {
      const known = Number.isInteger(n) && n >= 0 && n < PRESETS.length;
      show(known ? PRESETS[n] : { s: n, kmh, camera: freeCamera, ghost: true });
      draw(0, performance.now() / 1000);
    },
    setCamera: (mode) => {
      freeCamera = mode;
      if (!preset.studio) show({ ...preset, camera: mode });
    },
    setTier: (name) => applyTier(TIERS[name]),
    setAssist: () => {},
    setSet: () => {},
    autopilot: (on) => {
      autopilot = on;
    },
    loseContext: () => renderer.forceContextLoss(),
    restoreContext: () => renderer.forceContextRestore(),
    stats: () => {
      const all = count(car.root, false);
      const drawn = count(car.root, true);
      const stats: IRaceStats = Object.assign(restStats('3d', false), {
        phase: 'running' as const,
        s: state.s,
        d: state.d,
        speedKmh: state.speed * 3.6,
        gear: state.gear,
        rpm: state.rpm,
        tier: tier.name,
        camera: rig.mode,
        fovDeg: camera.fov,
        dpr: surface.dpr,
        renderPixels: surface.width * surface.height,
        fps: Math.round(fps),
        calls: post.calls,
        triangles: post.triangles,
        geometries: renderer.info.memory.geometries,
        textures: renderer.info.memory.textures,
        programs: programs(),
        renderer: 'car lab',
      });
      return Object.assign(stats, {
        carTriangles: all.triangles,
        carDrawnTriangles: drawn.triangles,
        carCalls: drawn.calls,
        ghostTriangles: count(ghost.root, false).triangles,
        buildMs: Math.round(buildMs * 10) / 10,
        buildWaitMs: Math.round(waitMs * 10) / 10,
        ghostMs: Math.round(ghostMs * 10) / 10,
        slowJobs,
        switchPrograms,
      });
    },
  };
};
