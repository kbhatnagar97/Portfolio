import {
  BoxGeometry,
  CircleGeometry,
  Color,
  CubeCamera,
  CylinderGeometry,
  DirectionalLight,
  Fog,
  Group,
  HalfFloatType,
  HemisphereLight,
  InstancedMesh,
  type Material,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  Object3D,
  PerspectiveCamera,
  PlaneGeometry,
  PMREMGenerator,
  Quaternion,
  Scene,
  SphereGeometry,
  Vector3,
  WebGLCubeRenderTarget,
  type WebGLRenderTarget,
} from 'three';
import { Sky } from 'three/examples/jsm/objects/Sky.js';
import { seeded } from '../audio/util';
import type {
  ICameraRig,
  ICarSnapshot,
  ICarState,
  ICorner,
  IGameState,
  IGhostPose,
  IInput,
  IInputFrame,
  ITrackSample,
  TCreateCameraRig,
  TCreateCar,
  TCreateGame,
  TCreateGhostCar,
  TCreateTrack,
  TCreateWorld,
  TGameEvent,
  TGameEventOf,
  TGameEventType,
  TPauseReason,
  TPhase,
  TSectorIndex,
} from '../contracts';

// Trivial parts behind the real contracts (version 2): the engine lab runs on them, and app/mount.tsx uses each one
// until the owner's entry file lands (gdd 22.5). A straight track along -Z, a test world, a box car, an autopilot game.

const LENGTH = 3327.1;
const SUN = new Vector3(-0.894, 0.434, -0.116).normalize();
const UP = new Vector3(0, 1, 0);
const TUNNEL = { from: 1500, to: 1800, ease: 20 };
const TOP_SPEED = 83; // m/s, 300 km/h: enough for the full speed blur
const BOXES = 220;

const disposeTree = (root: Object3D) =>
  root.traverse((object) => {
    if (!(object instanceof Mesh)) return;
    object.geometry.dispose();
    (object.material as Material).dispose();
  });

const tunnelAt = (s: number) => Math.min(1, Math.max(0, Math.min(s - TUNNEL.from, TUNNEL.to - s) / TUNNEL.ease));

export const createTrack: TCreateTrack = () => {
  const count = Math.ceil(LENGTH);
  const filled = (value: number) => new Float32Array(count).fill(value);
  const z = new Float32Array(count).map((_, i) => -i);
  const corner: ICorner = {
    id: 'stand-in',
    label: 'T1 Stand in',
    name: 'Stand in',
    turns: [1],
    markerS: 200,
    apexS: 230,
    apexKmh: 100,
    brakeS: 150,
    zoneFrom: 150,
    zoneTo: 290,
    kissFrom: 230,
    kissTo: 310,
    graded: false,
    sector: 0,
  };
  const wrap = (s: number) => ((s % LENGTH) + LENGTH) % LENGTH;
  return {
    length: LENGTH,
    tables: {
      count,
      x: filled(0),
      y: filled(0),
      z,
      heading: filled(0),
      curvature: filled(0),
      grade: filled(0),
      edgeLeft: filled(5),
      edgeRight: filled(5),
      wallLeft: filled(5.6),
      wallRight: filled(5.6),
      kerbLeft: new Uint8Array(count),
      kerbRight: new Uint8Array(count),
      line: filled(0),
      grip: filled(1),
    },
    sectors: [
      { index: 0, name: 'Career', from: 0, to: 1048 },
      { index: 1, name: 'Projects', from: 1048, to: 2463 },
      { index: 2, name: 'Proof', from: 2463, to: LENGTH },
    ],
    corners: [corner],
    sections: [],
    wrap,
    delta: (from, to) => {
      const ahead = wrap(to - from);
      return ahead > LENGTH / 2 ? ahead - LENGTH : ahead;
    },
    sample(s, out) {
      out.s = wrap(s);
      out.position.set(0, 0, -out.s);
      out.tangent.set(0, 0, -1);
      out.left.set(-1, 0, 0);
      out.up.copy(UP);
      out.heading = 0;
      out.curvature = 0;
      out.grade = 0;
      out.edgeLeft = 5;
      out.edgeRight = 5;
      out.wallLeft = 5.6;
      out.wallRight = 5.6;
      out.line = 0;
      out.grip = 1;
      out.sector = out.s < 1048 ? 0 : out.s < 2463 ? 1 : 2;
      return out;
    },
    toWorld: (s, d, out) => out.set(-d, 0, -wrap(s)),
    project(p, _hintS, out) {
      out.s = wrap(-p.z);
      out.d = -p.x;
      out.height = p.y;
      return out;
    },
    cornerAt: () => null,
    nextCorner: () => corner,
  };
};

/** Glossy spheres and facade boxes along a straight road under the spike's environment, a tunnel at 1500 to 1800 m and HDR light strips. */
export const createWorld: TCreateWorld = ({ renderer, load }) => {
  const scene = new Scene();
  const fog = new Fog('#b9c2cb', 300, 900);
  scene.fog = fog;
  const scenery = new Group();
  scene.add(scenery);
  const sun = new DirectionalLight('#ffe2c0', 3);
  sun.castShadow = true;
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 200;
  sun.shadow.normalBias = 0.02;
  scene.add(sun, sun.target, new HemisphereLight('#a9c4e8', '#6b5a48', 0.6));

  const random = seeded(7);
  const matrix = new Matrix4();
  const place = (x: number, y: number, z: number, sx = 1, sy = 1, sz = 1) => matrix.makeScale(sx, sy, sz).setPosition(x, y, z);
  const add = <T extends Mesh>(mesh: T, x = 0, y = 0, z = 0) => {
    mesh.position.set(x, y, z);
    mesh.receiveShadow = true;
    scenery.add(mesh);
    return mesh;
  };
  const flat = (width: number, depth: number) => new PlaneGeometry(width, depth).rotateX(-Math.PI / 2);
  // painted layers sit on the ground by polygon offset, never by coplanar fighting
  const paint = (color: string, roughness: number, offset: number) =>
    new MeshStandardMaterial({ color, roughness, polygonOffset: true, polygonOffsetFactor: offset, polygonOffsetUnits: offset });

  add(new Mesh(flat(400, 4000), new MeshStandardMaterial({ color: '#3b3d40', roughness: 0.95 })), 0, 0, -1600);
  add(new Mesh(flat(12, 3600), paint('#222428', 0.75, -1)), 0, 0, -1600);
  const line = paint('#d9d9d6', 0.6, -2);
  add(new Mesh(flat(0.15, 3600), line), -5.2, 0, -1600);
  add(new Mesh(flat(0.15, 3600), line.clone()), 5.2, 0, -1600);

  const spheres = add(
    new InstancedMesh(new SphereGeometry(1.2, 48, 24), new MeshPhysicalMaterial({ roughness: 0.32, metalness: 0.45, clearcoat: 1, clearcoatRoughness: 0.03 }), 110),
  );
  for (let i = 0; i < spheres.count; i++) {
    spheres.setMatrixAt(i, place(i % 2 ? 9 : -9, 1.2, -40 - 30 * i));
    spheres.setColorAt(i, new Color(i % 3 ? '#14213d' : '#a3161c'));
  }
  const boxes = add(new InstancedMesh(new BoxGeometry(1, 1, 1), new MeshStandardMaterial({ roughness: 0.55 }), BOXES));
  for (let i = 0; i < BOXES; i++) {
    boxes.setMatrixAt(i, place(i % 2 ? 22 : -22, 0, -20 - 15 * i, 10 + 6 * random(), 16 + 40 * random(), 12).multiply(new Matrix4().makeTranslation(0, 0.5, 0)));
    boxes.setColorAt(i, new Color(random() < 0.5 ? '#d8c7a8' : '#c9ab7f'));
  }
  spheres.computeBoundingSphere();
  boxes.computeBoundingSphere();
  add(new Mesh(new BoxGeometry(0.3, 0.15, 400), new MeshBasicMaterial({ color: new Color(6, 5, 4) })), -6.5, 0.6, -400);

  const concrete = new MeshStandardMaterial({ color: '#4a4844', roughness: 0.9 });
  const span = TUNNEL.to - TUNNEL.from;
  const middle = -(TUNNEL.from + TUNNEL.to) / 2;
  add(new Mesh(new BoxGeometry(1, 8, span), concrete), -7, 4, middle);
  add(new Mesh(new BoxGeometry(1, 8, span), concrete), 7, 4, middle);
  add(new Mesh(new BoxGeometry(15, 1, span), concrete), 0, 8, middle);
  const lamps = add(new InstancedMesh(new BoxGeometry(0.6, 0.08, 2.5), new MeshBasicMaterial({ color: new Color(5, 4.6, 3.8) }), 50));
  for (let i = 0; i < lamps.count; i++) lamps.setMatrixAt(i, place(0, 7.45, -TUNNEL.from - 3 - 6 * i));
  lamps.computeBoundingSphere();

  add(new Mesh(new BoxGeometry(14, 0.5, 0.6), new MeshStandardMaterial({ color: '#2b2d31', roughness: 0.6 })), 0, 6.8, -20);
  const lampOff = new MeshStandardMaterial({ color: '#2a0606', roughness: 0.3 });
  const lampOn = new MeshBasicMaterial({ color: new Color(8, 0.25, 0.15) });
  const startLamps = [0, 1, 2, 3, 4].map((i) => add(new Mesh<SphereGeometry, Material>(new SphereGeometry(0.22, 24, 12), lampOff), -1.2 + 0.6 * i, 6.3, -19.6));

  const sky = new Sky();
  sky.scale.setScalar(1000);
  const su = sky.material.uniforms;
  su.sunPosition.value.copy(SUN);
  su.turbidity.value = 6;
  su.rayleigh.value = 1.6;
  su.mieCoefficient.value = 0.004;
  su.mieDirectionalG.value = 0.85;
  // the spike's recipe for real gloss: the sky alone washes the paint out, a dark ground and a facade ring give it a horizon
  const ring = new InstancedMesh(new BoxGeometry(1, 1, 1), new MeshBasicMaterial(), 28);
  for (let i = 0; i < 28; i++) {
    const angle = (i / 28) * Math.PI * 2;
    ring.setMatrixAt(i, place(Math.cos(angle) * 300, 0, Math.sin(angle) * 300, 40, 30 + 30 * random(), 40).multiply(new Matrix4().makeTranslation(0, 0.5, 0)));
    ring.setColorAt(i, new Color(i % 2 ? '#8f8068' : '#a49377'));
  }
  const ground = new Mesh(new CircleGeometry(900, 48).rotateX(-Math.PI / 2), new MeshBasicMaterial({ color: '#2a2622' }));
  ground.position.y = -1;
  let environment: WebGLRenderTarget | null = null;
  let background: WebGLCubeRenderTarget | null = null;

  const buildSky = () => {
    environment?.dispose();
    background?.dispose();
    background = new WebGLCubeRenderTarget(load.backgroundSize, { type: HalfFloatType });
    // an object has one parent: the sky renders alone into the background before it joins the environment scene
    new CubeCamera(0.5, 2000, background).update(renderer, new Scene().add(sky));
    const pmrem = new PMREMGenerator(renderer);
    environment = pmrem.fromScene(new Scene().add(sky, ring, ground), 0.02, 0.1, 2000, { size: load.envSize });
    pmrem.dispose();
    scene.environment = environment.texture;
    scene.background = background.texture;
  };

  return {
    scene,
    jobs: () => [{ label: 'stand-in sky and environment', weight: 1, run: buildSky }],
    update(_camera, pose) {
      const tunnel = tunnelAt(pose.s);
      sun.intensity = 3 * (1 - tunnel);
      scene.environmentIntensity = 1 - 0.85 * tunnel;
      sun.target.position.copy(pose.position);
      sun.position.copy(pose.position).addScaledVector(SUN, 80);
    },
    setTier(tier) {
      fog.near = tier.far * 0.35;
      fog.far = tier.far;
      if (sun.shadow.mapSize.x !== tier.shadowMapSize) {
        sun.shadow.mapSize.set(tier.shadowMapSize, tier.shadowMapSize);
        sun.shadow.map?.dispose();
        sun.shadow.map = null;
      }
      const box = sun.shadow.camera;
      box.left = box.bottom = -tier.shadowBox;
      box.right = box.top = tier.shadowBox;
      box.updateProjectionMatrix();
      boxes.count = Math.ceil(BOXES * tier.density);
    },
    lightAt(s, _d, out) {
      out.tunnel = tunnelAt(s);
      out.sun = 1 - out.tunnel;
      out.sky = 1 - 0.88 * out.tunnel;
      return out;
    },
    setStartLights(lit) {
      startLamps.forEach((lamp, i) => (lamp.material = i < lit ? lampOn : lampOff));
    },
    signal: () => {},
    rebuildGpu: buildSky,
    dispose() {
      disposeTree(scenery);
      lampOn.dispose();
      lampOff.dispose();
      sky.geometry.dispose();
      sky.material.dispose();
      disposeTree(ring);
      disposeTree(ground);
      environment?.dispose();
      background?.dispose();
    },
  };
};

export const createCar: TCreateCar = ({ track }) => {
  const root = new Group();
  const pose: ICarSnapshot = { position: new Vector3(), quaternion: new Quaternion(), steer: 0, wheelSpin: new Float32Array(4), s: 0, d: 0, speed: 0 };
  const body = new MeshPhysicalMaterial({ color: '#14213d', metalness: 0.45, roughness: 0.32, clearcoat: 1, clearcoatRoughness: 0.03 });
  const carbon = new MeshStandardMaterial({ color: '#16171a', roughness: 0.5, metalness: 0.2 });
  const rubber = new MeshStandardMaterial({ color: '#0c0c0d', roughness: 0.92 });
  const part = (width: number, height: number, depth: number, material: Material, x: number, y: number, z: number) => {
    const mesh = new Mesh(new BoxGeometry(width, height, depth), material);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    root.add(mesh);
  };
  part(0.95, 0.5, 3.6, body, 0, 0.5, 0.2);
  part(0.45, 0.28, 1.6, body, 0, 0.38, -2.3);
  part(1.9, 0.06, 0.5, carbon, 0, 0.14, -3.05);
  part(1, 0.06, 0.45, carbon, 0, 0.95, 2.3);
  part(1.45, 0.05, 3.4, carbon, 0, 0.06, 0.3);
  const tyre = new CylinderGeometry(0.36, 0.36, 0.38, 32).rotateZ(Math.PI / 2);
  // FL FR RL RR; car right is +X
  const wheels = [
    [-0.85, -1.75],
    [0.85, -1.75],
    [-0.85, 1.55],
    [0.85, 1.55],
  ].map(([x, z]) => {
    const wheel = new Mesh(tyre, rubber);
    wheel.position.set(x, 0.36, z);
    // steer about the upright first, then spin about the axle
    wheel.rotation.order = 'YXZ';
    wheel.castShadow = true;
    root.add(wheel);
    return wheel;
  });
  const anchor = (x: number, y: number, z: number) => {
    const point = new Object3D();
    point.position.set(x, y, z);
    root.add(point);
    return point;
  };
  return {
    root,
    anchors: { tcam: anchor(0, 1.2, 0.3), cockpit: anchor(0, 0.92, -0.35), exhaust: anchor(0, 0.55, 2.25) },
    pose,
    jobs: () => [],
    sync(prev, curr, alpha) {
      pose.s = track.wrap(prev.s + track.delta(prev.s, curr.s) * alpha);
      pose.d = prev.d + (curr.d - prev.d) * alpha;
      pose.speed = prev.speed + (curr.speed - prev.speed) * alpha;
      pose.steer = prev.steer + (curr.steer - prev.steer) * alpha;
      pose.position.lerpVectors(prev.position, curr.position, alpha);
      pose.quaternion.slerpQuaternions(prev.quaternion, curr.quaternion, alpha);
      for (let i = 0; i < 4; i++) {
        // spins are wrapped and a step turns less than π, so the short way round is the real one
        const turn = ((curr.wheelSpin[i] - prev.wheelSpin[i] + 3 * Math.PI) % (2 * Math.PI)) - Math.PI;
        pose.wheelSpin[i] = prev.wheelSpin[i] + turn * alpha;
        wheels[i].rotation.x = -pose.wheelSpin[i];
      }
      wheels[0].rotation.y = wheels[1].rotation.y = pose.steer;
      root.position.copy(pose.position);
      root.quaternion.copy(pose.quaternion);
      root.updateMatrixWorld();
    },
    update: () => {},
    setTier: () => {},
    rebuildGpu: () => {},
    dispose: () => disposeTree(root),
  };
};

export const createGhostCar: TCreateGhostCar = () => ({ root: new Group(), update: () => {}, rebuildGpu: () => {}, dispose: () => {} });

export const createCameraRig: TCreateCameraRig = ({ reducedMotion }) => {
  const camera = new PerspectiveCamera(55, 1, 0.25, 1500);
  const eye = new Vector3();
  const look = new Vector3();
  let calm = reducedMotion;
  let snapNext = true;
  let introS = 0;
  let fovDeg = 55;
  const rig: ICameraRig = {
    camera,
    mode: 'chase',
    shot: 'intro',
    get fovDeg() {
      return fovDeg;
    },
    update(view, car, dt) {
      const { pose, anchors } = view;
      if (rig.mode === 'chase' || rig.shot !== 'race') {
        introS = rig.shot === 'intro' ? introS + dt : 0;
        // the intro orbits 2 degrees a second for 5 s, then holds; calm never moves it
        const orbit = rig.shot === 'intro' && !calm ? (Math.min(introS, 5) * 2 * Math.PI) / 180 : 0;
        eye.set(Math.sin(orbit) * 7.5, 2.1, Math.cos(orbit) * 7.5).applyQuaternion(pose.quaternion).add(pose.position);
        look.set(0, 0.9, -5).applyQuaternion(pose.quaternion).add(pose.position);
      } else {
        (rig.mode === 'tcam' ? anchors.tcam : anchors.cockpit).getWorldPosition(eye);
        look.set(0, 0, -30).applyQuaternion(pose.quaternion).add(eye);
      }
      const follow = snapNext || rig.mode !== 'chase' ? 1 : 1 - Math.exp(-dt * (calm ? 4 : 9));
      camera.position.lerp(eye, follow);
      camera.lookAt(look);
      fovDeg += (55 + (calm ? 0 : 7 * Math.min(1, car.speed / TOP_SPEED)) - fovDeg) * follow;
      if (camera.fov !== fovDeg) {
        camera.fov = fovDeg;
        camera.updateProjectionMatrix();
      }
      snapNext = false;
    },
    snap() {
      snapNext = true;
    },
    resize(width, height) {
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
    },
    setCalm(on) {
      calm = on;
    },
  };
  return rig;
};

/** The wheel and the drive keys as the stand-in game reads them: forward input on the grid starts the lights, as in the real game. */
const createInput = (root: HTMLElement): IInput => {
  let enabled = false;
  let forward = false;
  const onWheel = (event: WheelEvent) => {
    // non passive: the page must not scroll while the lap runs
    event.preventDefault();
    if (event.deltaY > 0) forward = true;
  };
  return {
    device: 'desktop',
    lastSource: 'wheel',
    setEnabled(on) {
      if (on === enabled) return;
      enabled = on;
      if (on) root.addEventListener('wheel', onWheel, { passive: false });
      else root.removeEventListener('wheel', onWheel);
    },
    key(key, down) {
      if (down && enabled && key === 'throttle') forward = true;
    },
    sample(out) {
      out.forward = forward;
      forward = false;
      return out;
    },
    releaseAll() {
      forward = false;
    },
    dispose() {
      root.removeEventListener('wheel', onWheel);
    },
  };
};

/** Lights, then an autopilot that runs to 300 km/h and finishes at the line, then 80 km/h behind the summary; no chips. */
export const createGame: TCreateGame = ({ track, root, hud, ui }) => {
  // ?test runs the lights in 0.2 s, as the real game does
  const quick = new URLSearchParams(location.search).has('test');
  const input = createInput(root);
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
  const listeners = new Map<TGameEventType, Set<(event: TGameEvent) => void>>();
  const emit = (event: TGameEvent) => listeners.get(event.type)?.forEach((listener) => listener(event));
  // one object per type, mutated then emitted
  const lightEvent: TGameEventOf<'light'> = { type: 'light', lit: 0 };
  const goEvent: TGameEventOf<'go'> = { type: 'go', reactionMs: NaN };
  const shiftEvent: TGameEventOf<'shift'> = { type: 'shift', gear: 0 };
  const sectorEvent: TGameEventOf<'sector'> = { type: 'sector', index: 0, timeMs: 0, state: 'green' };
  const finishEvent: TGameEventOf<'finish'> = { type: 'finish', timeMs: 0, full: false, best: false, medal: 'none', upgrade: false, autodrive: false };
  const point: ITrackSample = {
    s: 0,
    position: new Vector3(),
    tangent: new Vector3(),
    left: new Vector3(),
    up: new Vector3(),
    heading: 0,
    curvature: 0,
    grade: 0,
    edgeLeft: 0,
    edgeRight: 0,
    wallLeft: 0,
    wallRight: 0,
    line: 0,
    grip: 1,
    sector: 0,
  };
  const car: ICarState = {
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
    slip: 0,
    pushing: false,
    onKerb: false,
    kerbSide: 0,
    wallContact: false,
    wallGap: 4,
    trauma: 0,
    distance: 0,
  };
  const prev: ICarSnapshot = { position: new Vector3(), quaternion: new Quaternion(), steer: 0, wheelSpin: new Float32Array(4), s: 0, d: 0, speed: 0 };
  const state: IGameState = {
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
    chipsTotal: 50,
    collected: new Uint8Array(50),
    set: new Uint8Array(50),
    tools: 0,
    bestMs: NaN,
    reactionMs: NaN,
  };
  const ghost: IGhostPose = { visible: false, position: new Vector3(), quaternion: new Quaternion(), opacity: 0.35, label: 'Best' };
  let phaseS = 0;
  let lampGap = 0.3;
  let holdS = 0.7;
  let sectorStartMs = 0;
  let resumeTo: TPhase = 'running';
  let readyBeat = false;

  const place = () => {
    track.sample(car.s, point);
    car.position.copy(point.position);
    car.quaternion.setFromAxisAngle(UP, point.heading);
  };
  const keepPose = () => {
    prev.position.copy(car.position);
    prev.quaternion.copy(car.quaternion);
    prev.steer = car.steer;
    prev.wheelSpin.set(car.wheelSpin);
    prev.s = car.s;
    prev.d = car.d;
    prev.speed = car.speed;
  };
  const setPhase = (phase: TPhase, pauseReason: TPauseReason | null = null) => {
    state.phase = phase;
    ui.set({ phase, pauseReason });
  };
  const lights = (gap: number, hold: number) => {
    lampGap = gap;
    holdS = hold;
    phaseS = 0;
    state.lightsLit = 0;
    setPhase('lights');
  };
  const park = (s: number, speed: number) => {
    car.s = track.wrap(s);
    car.speed = speed;
    place();
    keepPose();
  };
  const toGrid = () => {
    park(0, 0);
    car.gear = 0;
    car.rpm = 4000;
    state.lapMs = 0;
    sectorStartMs = 0;
    state.sectorMs.fill(NaN);
    input.setEnabled(true);
  };
  const split = (index: TSectorIndex) => {
    sectorEvent.index = index;
    sectorEvent.timeMs = state.lapMs - sectorStartMs;
    sectorStartMs = state.lapMs;
    state.sectorMs[index] = sectorEvent.timeMs;
    emit(sectorEvent);
  };
  const finishLap = () => {
    split(2);
    // NaN compares false: the first finish is a best
    const best = !(state.bestMs <= state.lapMs);
    if (best) state.bestMs = state.lapMs;
    finishEvent.timeMs = state.lapMs;
    finishEvent.full = best;
    finishEvent.best = best;
    finishEvent.autodrive = state.autodrive;
    input.setEnabled(false);
    setPhase('finish');
    emit(finishEvent);
  };
  const drive = (dt: number) => {
    const racing = state.phase === 'running';
    car.accelLong = Math.min(9, Math.max(-30, ((racing ? TOP_SPEED : 22) - car.speed) * 2));
    car.throttle = car.accelLong > 0 ? 1 : 0;
    car.speed = Math.max(0, car.speed + car.accelLong * dt);
    car.distance += car.speed * dt;
    const next = car.s + car.speed * dt;
    if (racing) {
      state.lapMs += dt * 1000;
      if (car.s < track.sectors[1].from && next >= track.sectors[1].from) split(0);
      if (car.s < track.sectors[2].from && next >= track.sectors[2].from) split(1);
      if (next >= track.length) finishLap();
    }
    car.s = track.wrap(next);
    place();
    const gear = Math.min(8, 1 + Math.floor(car.speed / 11));
    if (gear !== car.gear) {
      car.gear = gear;
      shiftEvent.gear = gear;
      emit(shiftEvent);
    }
    car.rpm = 4000 + 8000 * (0.45 + 0.55 * Math.min(1, (car.speed - (gear - 1) * 11) / 11));
    for (let i = 0; i < 4; i++) car.wheelSpin[i] = (car.wheelSpin[i] + (car.speed * dt) / 0.36) % (2 * Math.PI);
  };

  place();
  keepPose();

  return {
    state,
    car,
    prev,
    ghost,
    reference: {
      lapMs: 80000,
      sectorsMs: [26000, 34000, 20000],
      medalsMs: [100000, 92000, 86000, 80000],
      ownerMs: null,
      ownerSectorsMs: null,
      targetLabel: 'the reference lap',
    },
    input,
    view: new Group(),
    jobs: () => [],
    step(dt) {
      keepPose();
      if (state.phase === 'grid') {
        if (input.sample(frame, dt).forward) lights(quick ? 0.04 : 0.3, quick ? 0 : 0.4 + Math.random() * 0.6);
      } else if (state.phase === 'lights') {
        phaseS += dt;
        const lit = Math.min(5, Math.floor(phaseS / lampGap));
        if (lit > state.lightsLit) {
          state.lightsLit = lit;
          ui.set({ lights: lit });
          lightEvent.lit = lit;
          emit(lightEvent);
        }
        if (phaseS < 5 * lampGap + holdS) return;
        state.lightsLit = -1;
        state.lap++;
        ui.set({ lights: -1, lap: state.lap });
        setPhase('running');
        emit(goEvent);
      } else if (state.phase === 'paused' && readyBeat) {
        phaseS -= dt;
        if (phaseS > 0) return;
        readyBeat = false;
        input.setEnabled(true);
        setPhase(resumeTo);
      } else if (state.phase === 'running' || state.phase === 'finish' || state.phase === 'summary') drive(dt);
    },
    frame: () => {},
    publishHud() {
      hud.set({
        speedKmh: Math.round(car.speed * 3.6),
        gear: car.gear,
        lapMs: Math.floor(state.lapMs / 100) * 100,
        progress: Math.round((car.s / track.length) * 1000) / 1000,
      });
    },
    audioFrame(out) {
      out.rpm01 = (car.rpm - 4000) / 8000;
      out.throttle = car.throttle;
      out.speed01 = car.speed / 85;
      out.slip01 = 0;
      out.kerb = false;
      return out;
    },
    on(type, listener) {
      const set = listeners.get(type) ?? new Set();
      listeners.set(type, set);
      // the map holds every type, so each listener is stored as one for the union it is called with
      const call = listener as (event: TGameEvent) => void;
      set.add(call);
      return () => {
        set.delete(call);
      };
    },
    enter() {
      if (state.phase !== 'intro' && state.phase !== 'summary') return;
      toGrid();
      setPhase('grid');
    },
    go() {
      if (state.phase === 'grid') lights(quick ? 0.04 : 0.3, quick ? 0 : 0.4 + Math.random() * 0.6);
    },
    pause(reason) {
      if (state.phase === 'paused') {
        ui.set({ pauseReason: reason });
        return;
      }
      if (state.phase !== 'grid' && state.phase !== 'lights' && state.phase !== 'running') return;
      resumeTo = state.phase;
      readyBeat = false;
      input.setEnabled(false);
      input.releaseAll();
      setPhase('paused', reason);
    },
    resume() {
      if (state.phase !== 'paused' || readyBeat) return;
      readyBeat = true;
      phaseS = 0.8;
      ui.set({ pauseReason: null });
    },
    restart() {
      toGrid();
      lights(quick ? 0.04 : 0.2, quick ? 0 : 0.3);
    },
    endCelebration() {
      if (state.phase === 'finish') setPhase('summary');
    },
    finale(on) {
      if (on && state.phase === 'summary') setPhase('finale');
      else if (!on && state.phase === 'finale') setPhase('summary');
    },
    setCalibrating: () => {},
    setAssist(mode) {
      state.assist = mode;
      ui.set({ assist: mode });
    },
    setAutodrive(on) {
      state.autodrive = on;
      ui.set({ autodrive: on });
    },
    setGhost: (choice) => ui.set({ ghost: choice }),
    setCalm: (on) => ui.set({ calm: on }),
    setEffects: () => {},
    clearProgress: () => {},
    seek: (s, speedKmh) => park(s, speedKmh / 3.6),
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
      out.lapMs = state.lapMs;
      out.chips = state.chips;
      out.sparks = state.sparks;
      out.score = state.score;
      out.chain = state.chain;
      return out;
    },
    dispose() {
      input.dispose();
      listeners.clear();
    },
  };
};
