// The car lab (?lab=car): the player's car on grid slot 12 and the 11 rivals on a stand in night road (lab-stage.ts),
// through the real post pipeline. window.__carLab.seek(n) shows preset n: the hero dive, the chase camera on the grid,
// studio angles and close ups with the flaps shut and open, the tyres and the helmet, traffic with tags, the onboard
// cameras, contact, the crash camera and the finish orbit. Cars stand still while their wheels, lights and flaps live as if moving. stats() counts draw calls and
// triangles of the player's car, of the rivals and of the whole frame. ?tier=medium or low builds at that load tier.
import { InstancedMesh, LineSegments, Mesh, Quaternion, Vector3 } from 'three';
import type { Object3D } from 'three';
import type { ICarRigProps, ICarState, IFieldState, IRivalState, ITier, TCameraMode, TCameraShot, TTierName } from '../contracts';
import { fontsReady } from '../engine/fonts';
import { createPost } from '../engine/post';
import type { IPostFrame } from '../engine/post';
import { LOADS, TIERS } from '../engine/quality';
import { createSurface } from '../engine/renderer';
import { VEGAS_RIVALS as RIVALS } from '../venues/vegas/rivals';
import { createCameraRig, createCar, createRivals } from '.';
import { createLabStage, POLE_S } from './lab-stage';
import { DEG, FRONT_AXLE, HELMET_CENTRE, REAR_AXLE } from './spec';

type TVec = readonly [number, number, number];
const TAU = Math.PI * 2;
const PLAYER_SLOT = 11;
const TRAFFIC_S = POLE_S - 70; // the player's s in traffic, inside the floodlit stretch

/** One rival's place in traffic, relative to the player. */
interface IPlace {
  readonly ds: number;
  readonly d: number;
  readonly aero?: number;
  readonly harvesting?: boolean;
  readonly spin?: number;
  readonly impact?: number;
  readonly impactSide?: number;
}

// by rival index: the car directly ahead in race order is rival 10 at 32 m; rival 9 runs alongside, just behind
const TRAFFIC: readonly IPlace[] = [
  { ds: 520, d: 1 },
  { ds: 450, d: 0 },
  { ds: 380, d: -2 },
  { ds: 300, d: 2 },
  { ds: 240, d: -1 },
  { ds: 190, d: 1 },
  { ds: 150, d: -2 },
  { ds: 105, d: 2, spin: 0.8 },
  { ds: 68, d: -1.5, aero: 1 },
  { ds: -3, d: -3.4, aero: 1 },
  { ds: 32, d: 1.2, harvesting: true },
];

interface IPreset {
  readonly name: string;
  readonly traffic: boolean;
  readonly kmh: number;
  readonly camera: TCameraMode;
  readonly shot?: TCameraShot;
  readonly intro?: number;
  readonly studio?: { readonly car: number; readonly eye: TVec; readonly aim: TVec; readonly fov: number }; // car -1 is the player; car frame
  readonly aero?: number;
  readonly steerDeg?: number;
  readonly impact?: number;
  readonly impactSide?: number;
  readonly harvesting?: boolean;
  readonly crash?: number; // the other car's id: the game's crash request for the cinematic camera
}

const studio = (car: number, eye: TVec, aim: TVec, fov: number) => ({ car, eye, aim, fov });

const PRESETS: readonly IPreset[] = [
  { name: 'hero', traffic: false, kmh: 0, camera: 'chase', shot: 'intro', intro: 0 },
  { name: 'dive', traffic: false, kmh: 0, camera: 'chase', shot: 'intro', intro: 0.5 },
  { name: 'grid chase', traffic: false, kmh: 0, camera: 'chase', shot: 'intro', intro: 1 },
  { name: 'side', traffic: false, kmh: 0, camera: 'chase', studio: studio(-1, [-7.5, 0.9, 0], [0, 0.45, 0], 32) },
  { name: 'rear three quarter, flaps shut', traffic: false, kmh: 0, camera: 'chase', studio: studio(-1, [4.6, 1.6, 6.6], [0, 0.55, 0.6], 34) },
  { name: 'rear three quarter, flaps open', traffic: false, kmh: 0, camera: 'chase', aero: 1, studio: studio(-1, [4.6, 1.6, 6.6], [0, 0.55, 0.6], 34) },
  { name: 'top', traffic: false, kmh: 0, camera: 'chase', studio: studio(-1, [0, 10, 1.2], [0, 0, 0.2], 38) },
  { name: 'low front', traffic: false, kmh: 0, camera: 'chase', studio: studio(-1, [-1.7, 0.3, -5.6], [0, 0.35, -1.2], 40) },
  { name: 'front wheel on lock', traffic: false, kmh: 0, camera: 'chase', steerDeg: 18, studio: studio(-1, [-2.2, 0.55, -3.4], [-0.8, 0.35, -1.7], 30) },
  { name: 'traffic chase', traffic: true, kmh: 250, camera: 'chase', aero: 1 },
  { name: 'traffic roof camera', traffic: true, kmh: 250, camera: 'tcam', aero: 1 },
  { name: 'traffic cockpit', traffic: true, kmh: 250, camera: 'cockpit', aero: 1 },
  { name: 'tag close up', traffic: true, kmh: 250, camera: 'chase', studio: studio(10, [0.8, 1.6, 9.5], [0, 1.1, 0], 30) },
  { name: 'rival side', traffic: false, kmh: 0, camera: 'chase', studio: studio(10, [7.5, 1.0, 0], [0, 0.5, 0], 32) },
  { name: 'rival nose and fin', traffic: false, kmh: 0, camera: 'chase', studio: studio(10, [-2.6, 2.4, -4.4], [0, 0.5, -0.8], 38) },
  { name: 'contact', traffic: true, kmh: 200, camera: 'chase', impact: 6, impactSide: -1 },
  { name: 'finish orbit', traffic: false, kmh: 0, camera: 'chase', shot: 'finish' },
  { name: 'field from behind', traffic: false, kmh: 0, camera: 'chase', studio: studio(-1, [6, 6, 60], [0, 0.5, -40], 30) },
  { name: 'rear wing from above, flaps shut', traffic: false, kmh: 0, camera: 'chase', studio: studio(-1, [0.9, 2.1, 3.4], [0, 0.78, 2.1], 26) },
  { name: 'rear wing from above, flaps open', traffic: false, kmh: 0, camera: 'chase', aero: 1, studio: studio(-1, [0.9, 2.1, 3.4], [0, 0.78, 2.1], 26) },
  { name: 'front wing from above, flaps shut', traffic: false, kmh: 0, camera: 'chase', studio: studio(-1, [-1.2, 1.4, -4.6], [-0.3, 0.2, -2.5], 30) },
  { name: 'front wing from above, flaps open', traffic: false, kmh: 0, camera: 'chase', aero: 1, studio: studio(-1, [-1.2, 1.4, -4.6], [-0.3, 0.2, -2.5], 30) },
  { name: 'rear wing from behind', traffic: false, kmh: 0, camera: 'chase', studio: studio(-1, [0.6, 1.3, 5.2], [0, 0.7, 2], 30) },
  { name: 'rival alongside, from the player', traffic: true, kmh: 250, camera: 'chase', studio: studio(9, [-1.6, 1.3, 5], [0, 0.3, 0], 40) },
  { name: 'far mesh through a long lens', traffic: false, kmh: 0, camera: 'chase', studio: studio(1, [9, 4, -95], [0, 0.4, 0], 3.2) },
  { name: 'hero three quarter front', traffic: false, kmh: 0, camera: 'chase', studio: studio(-1, [-3.4, 1.25, -4.6], [0, 0.42, -0.7], 30) },
  { name: 'nose close', traffic: false, kmh: 0, camera: 'chase', studio: studio(-1, [-1.25, 0.8, -3.9], [0, 0.28, -2.45], 30) },
  { name: 'cover and pod close', traffic: false, kmh: 0, camera: 'chase', studio: studio(-1, [-2.9, 1.45, 0.9], [0, 0.62, 0.5], 28) },
  { name: 'rear close', traffic: false, kmh: 0, camera: 'chase', studio: studio(-1, [1.9, 1.25, 4.6], [0, 0.62, 1.7], 30) },
  { name: 'rival near mesh close', traffic: false, kmh: 0, camera: 'chase', studio: studio(10, [-3.0, 1.2, -3.8], [0, 0.42, -0.5], 30) },
  { name: 'pack from behind, close', traffic: true, kmh: 250, camera: 'chase', studio: studio(-1, [0.4, 2.2, 9.5], [0, 0.6, -20], 34) },
  { name: 'cockpit on the grid', traffic: false, kmh: 0, camera: 'cockpit' },
  { name: 'helmet close', traffic: false, kmh: 0, camera: 'chase', studio: studio(-1, [-1.15, 1.2, 0.75], [...HELMET_CENTRE], 20) },
  { name: 'front tyre, left', traffic: false, kmh: 0, camera: 'chase', studio: studio(-1, [-2.4, 0.42, -1.7], [-0.78, 0.34, -1.7], 24) },
  { name: 'rear tyre, right', traffic: false, kmh: 0, camera: 'chase', studio: studio(-1, [2.5, 0.42, 1.7], [0.74, 0.34, 1.7], 24) },
  { name: 'crash camera', traffic: true, kmh: 200, camera: 'chase', impact: 6, impactSide: 1, crash: 10 },
  { name: 'crash camera from the cockpit', traffic: true, kmh: 200, camera: 'cockpit', impact: 6, impactSide: 1, crash: 10 },
  { name: 'three quarter front, right', traffic: false, kmh: 0, camera: 'chase', studio: studio(-1, [3.4, 1.25, -4.6], [0, 0.42, -0.7], 30) },
];

/** A state with every field the views read, at rest. */
const carState = (): ICarState => ({
  position: new Vector3(),
  quaternion: new Quaternion(),
  steer: 0,
  wheelSpin: new Float32Array(4),
  s: 0,
  d: 0,
  speed: 0,
  vd: 0,
  yaw: 0,
  accelLong: 0,
  accelLat: 0,
  rpm: 4000,
  gear: 0,
  throttle: 0,
  brake: 0,
  charge: 0,
  tyres: new Float32Array(4),
  slip: 0,
  pushing: false,
  onKerb: false,
  kerbSide: 0,
  wallContact: false,
  wallGap: 2,
  trauma: 0,
  distance: 0,
  energy01: 1,
  boosting: false,
  overtakeMode: false,
  tow01: 0,
  aero01: 0,
  harvesting: false,
  impact: 0,
  impactSide: 0,
  spin01: 0,
});

/** Draw calls and triangles under root: every mesh and line set that draws, instances counted. */
const measure = (root: Object3D) => {
  let calls = 0;
  let triangles = 0;
  root.traverseVisible((object) => {
    if (object instanceof LineSegments) calls++;
    if (!(object instanceof Mesh)) return;
    const instances = object instanceof InstancedMesh ? object.count : 1;
    if (instances === 0) return;
    calls++;
    const geometry = object.geometry;
    triangles += ((geometry.index ? geometry.index.count : geometry.getAttribute('position').count) / 3) * instances;
  });
  return { calls, triangles: Math.round(triangles) };
};

const trianglesOf = (object: Object3D | undefined) => {
  if (!(object instanceof Mesh)) return 0;
  const index = object.geometry.index;
  return index ? index.count / 3 : 0;
};

export default async (stage: HTMLElement) => {
  const params = new URLSearchParams(location.search);
  const asked = params.get('tier') ?? 'high';
  const tierName: TTierName = asked === 'medium' || asked === 'low' ? asked : 'high';
  let tier: ITier = TIERS[tierName];
  const load = LOADS[tierName];

  const surface = createSurface(stage, tier, false);
  const { renderer } = surface;
  const lab = createLabStage(renderer);
  const { track, scene } = lab;
  const deps = { track, renderer, load, reducedMotion: false, fontsReady: fontsReady() };
  const car = createCar(deps);
  const rivals = createRivals(deps, RIVALS);
  const rig = createCameraRig({ track, reducedMotion: false });
  const camera = rig.camera;
  scene.add(car.root, rivals.root);

  const timings: [number, string][] = [];
  for (const job of [...car.jobs(), ...rivals.jobs()]) {
    const start = performance.now();
    await job.run();
    timings.push([performance.now() - start, job.label]);
  }
  const buildMs = (prefix: string, rival: boolean) =>
    Math.round(timings.filter(([, label]) => label.startsWith(prefix) === rival).reduce((sum, [ms]) => sum + ms, 0));
  const slowJobs = [...timings]
    .sort((a, b) => b[0] - a[0])
    .slice(0, 6)
    .map(([ms, label]) => `${label} ${ms.toFixed(1)} ms`);

  const player = carState();
  const states: IRivalState[] = RIVALS.map((info) => ({ ...carState(), index: info.index, place: 0, progress: 0, finished: false, finishMs: NaN, passed: false }));
  const field: IFieldState = { info: RIVALS, rivals: states, prev: states, order: new Uint8Array(12), playerProgress: 0, enabled: true };
  // place: the race position the wheel's display shows, until ICarRigProps carries it
  const props: ICarRigProps & { place: number } = { sunVisibility: 1, skyVisibility: 1, tunnel: 0, camera: 'chase', calm: false, effects: true, place: 0 };
  const postFrame: IPostFrame = { speedKmh: 0, exhaust: new Vector3(), ground: new Vector3(), turned: new Quaternion(), dt: 0, timeS: 0, calm: false };
  const point = new Vector3();

  const place = (state: ICarState, s: number, d: number, kmh: number) => {
    state.s = s;
    state.d = d;
    state.speed = kmh / 3.6;
    track.toWorld(s, d, state.position);
    state.quaternion.identity();
  };

  /** Race order by progress, leader first; the player is car 0. */
  const order = () => {
    const ids = [0, ...states.map((_, k) => k + 1)];
    const progress = (id: number) => (id === 0 ? field.playerProgress : states[id - 1].progress);
    ids.sort((a, b) => progress(b) - progress(a));
    field.order.set(ids);
    ids.forEach((id, i) => {
      if (id > 0) states[id - 1].place = i + 1;
      else props.place = i + 1;
    });
  };

  let crashId = 0;

  let preset = PRESETS[0];
  const show = (next: IPreset) => {
    preset = next;
    const playerS = next.traffic ? TRAFFIC_S : track.grid[PLAYER_SLOT];
    place(player, playerS, next.traffic ? 0 : track.gridD[PLAYER_SLOT], next.kmh);
    player.aero01 = next.aero ?? 0;
    player.steer = (next.steerDeg ?? 0) * DEG;
    player.impact = next.impact ?? 0;
    player.impactSide = next.impactSide ?? 0;
    player.harvesting = next.harvesting ?? false;
    player.gear = next.kmh > 0 ? 7 : 0;
    player.rpm = next.kmh > 0 ? 11200 : 4000;
    player.throttle = next.kmh > 0 ? 1 : 0;
    field.playerProgress = playerS - POLE_S;
    states.forEach((state, k) => {
      const traffic = TRAFFIC[k];
      if (next.traffic) place(state, playerS + traffic.ds, traffic.d, next.kmh);
      else place(state, track.grid[k], track.gridD[k], 0);
      state.progress = state.s - POLE_S;
      state.aero01 = next.traffic ? (traffic.aero ?? 0) : 0;
      state.harvesting = next.traffic && traffic.harvesting === true;
      state.spin01 = next.traffic ? (traffic.spin ?? 0) : 0;
      state.impact = next.traffic && next.impact && k === 9 ? next.impact : 0;
      state.impactSide = -(next.impactSide ?? 0);
    });
    order();
    rig.mode = next.camera;
    rig.shot = next.shot ?? 'race';
    if (next.intro !== undefined) rig.setIntro(next.intro);
    rig.snap();
    if (next.crash !== undefined) rig.cue({ id: ++crashId, kind: 'crash', car: 0, other: next.crash, seconds: 1.2 }, field);
  };

  const post = createPost(renderer, scene, camera, true);

  /** One frame in the order of engine/loop.ts; a studio preset places the camera itself instead of the rig. */
  const draw = (dt: number, timeS: number) => {
    for (const state of [player, ...states]) {
      for (let k = 0; k < 4; k++) {
        const spin = state.wheelSpin[k] + (state.speed / (k < 2 ? FRONT_AXLE : REAR_AXLE).radius) * dt;
        state.wheelSpin[k] = spin - TAU * Math.floor(spin / TAU);
      }
    }
    car.sync(player, player, 1);
    rivals.sync(field, 1);
    props.camera = rig.framing;
    props.effects = tier.name !== 'low';
    car.update(player, props, dt);
    const target = preset.studio;
    if (target) {
      const pose = target.car < 0 ? car.pose : states[target.car];
      camera.position.fromArray(target.eye).applyQuaternion(pose.quaternion).add(pose.position);
      camera.lookAt(point.fromArray(target.aim).applyQuaternion(pose.quaternion).add(pose.position));
      camera.fov = target.fov;
      camera.near = 0.1;
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld();
    } else rig.update(car, player, dt);
    rivals.update(field, props, camera, dt);
    postFrame.speedKmh = player.speed * 3.6;
    car.anchors.exhaust.getWorldPosition(postFrame.exhaust);
    postFrame.dt = dt;
    postFrame.timeS = timeS;
    post.render(postFrame);
  };

  const applyTier = (next: ITier) => {
    tier = next;
    surface.setTier(tier);
    post.setTier(tier);
    car.setTier(tier);
    rivals.setTier(tier);
    camera.far = 1500;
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

  /** Runs n frames of 1/60 s at once, so fades and springs settle before a screenshot. */
  const settle = (frames: number) => {
    for (let i = 0; i < frames; i++) draw(1 / 60, performance.now() / 1000);
  };

  let paused = false;
  let last = performance.now();
  const frame = (now: number) => {
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    if (!paused) draw(dt, now / 1000);
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);

  const hooks = {
    ready: true,
    presets: PRESETS.map((p) => p.name),
    seek(n: number) {
      show(PRESETS[n]);
      settle(40);
    },
    setTier(name: TTierName) {
      applyTier(TIERS[name]);
    },
    pause(on: boolean) {
      paused = on;
    },
    stats() {
      const near = rivals.root.getObjectByName('rivals near');
      const far = rivals.root.getObjectByName('rivals far');
      return {
        preset: preset.name,
        tier: tier.name,
        frame: { calls: post.calls, triangles: post.triangles },
        car: measure(car.root),
        rivals: measure(rivals.root),
        rivalNearCars: near instanceof InstancedMesh ? near.count : 0,
        rivalFarCars: far instanceof InstancedMesh ? far.count : 0,
        rivalNearTriangles: trianglesOf(near),
        rivalFarTriangles: trianglesOf(far),
        programs: renderer.info.programs?.length ?? 0,
        buildMs: { car: buildMs('rival', false), rivals: buildMs('rival', true) },
        slowJobs,
      };
    },
  };
  Object.assign(window, { __carLab: hooks });
};
