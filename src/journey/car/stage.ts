// The car's take-apart stage: the game's own RB22 on a dark studio floor, split into its components, with the engine it
// hides. Scroll alone moves it. It draws only when something changed, and leaves the GPU when the section is far away.
import { CircleGeometry, Color, DirectionalLight, DoubleSide, HemisphereLight, MathUtils, Mesh, MeshBasicMaterial, PerspectiveCamera, PlaneGeometry, PMREMGenerator, Scene, ShaderMaterial, SRGBColorSpace, ACESFilmicToneMapping, Vector3, WebGLRenderer, type Material } from 'three';
import { createCar } from '../../race/car';
import type { ICarRigProps, ITrack } from '../../race/contracts';
import { fontsReady } from '../../race/engine/fonts';
import { runJobs } from '../../race/engine/jobs';
import { LOADS, TIERS } from '../../race/engine/quality';
import { guessTier, probeWebgl2 } from '../../race/probe';
import { createCarState } from '../../race/sim/vehicle';
import { createCallouts, type ICallout } from '../apart/callouts';
import { createInternals, type TInternal } from './internals';
import { AWAY, AWAY_INSIDE, carShotAt, HELMET_AWAY, INSIDE_ORDER, ORDER, type ICarShot } from './moves';
import { COMPONENTS, splitCar } from './split';

export interface ICarStage {
  apart(p: number): void;
  dispose(): void;
}

interface IOptions {
  readonly host: HTMLElement;
  readonly callouts: readonly ICallout[];
  /** How far the scroll has come by now: the first frame opens there, not on a closed car. */
  readonly share: () => number;
}

const BUILD_SLICE_MS = 5; // the page keeps scrolling smoothly while the car builds
const FOV = 26;
const EASE = 9; // per second: the drawn share glides after the scroll, so a wheel notch never steps it

// where each callout points, car space, and the component or internal it rides on
const PLACES: Readonly<Record<string, readonly [part: string, x: number, y: number, z: number]>> = {
  frontWing: ['frontWing', 0.55, 0.16, -2.5],
  nose: ['nose', 0, 0.36, -2.2],
  rearWing: ['rearWing', 0, 0.92, 2.1],
  halo: ['halo', 0, 0.98, -0.45],
  helmet: ['helmet', 0, 0.88, -0.06],
  chassis: ['chassis', 0.18, 0.56, -1.2],
  engine: ['engine', 0.12, 0.5, 0.86],
  turbo: ['turbo', 0, 0.52, 1.36],
  battery: ['cell', 0, 0.62, 0.36],
  gearbox: ['gearbox', 0, 0.38, 1.6],
  radiator: ['radiatorLeft', -0.5, 0.52, 0.0],
  tyreFL: ['wheelFL', -0.78, 0.68, -1.7],
  tyreFR: ['wheelFR', 0.78, 0.68, -1.7],
  tyreRL: ['wheelRL', -0.8, 0.69, 1.7],
  tyreRR: ['wheelRR', 0.8, 0.69, 1.7],
  floor: ['floor', -0.6, 0.06, 0.5],
};

/** Softboxes over a dark room: long strips the gloss paint can draw its lines with. */
const studioLight = (renderer: WebGLRenderer) => {
  const room = new Scene();
  room.background = new Color(0x05070d);
  const card = (hex: number, power: number, w: number, h: number, x: number, y: number, z: number) => {
    const mesh = new Mesh(new PlaneGeometry(w, h), new MeshBasicMaterial({ color: new Color(hex).multiplyScalar(power), side: DoubleSide }));
    mesh.position.set(x, y, z);
    mesh.lookAt(0, 0.4, 0);
    room.add(mesh);
  };
  card(0xffffff, 9, 1.4, 12, -3.2, 6, 0);
  card(0xffffff, 9, 1.4, 12, 3.2, 6, 0);
  card(0xffe2bd, 7, 8, 1.6, 0, 3.2, -9);
  card(0x86a8ff, 6, 8, 1.8, 0, 3, 9);
  card(0x4c6cff, 2.5, 1, 5, -9, 1.6, 2);
  card(0xffb347, 2.2, 1, 5, 9, 1.6, -2);
  const pmrem = new PMREMGenerator(renderer);
  const target = pmrem.fromScene(room, 0.02);
  room.traverse((o) => {
    if (!(o instanceof Mesh)) return;
    o.geometry.dispose();
    (o.material as Material).dispose();
  });
  pmrem.dispose();
  return target;
};

/** Null where WebGL 2 is missing or drawn in software: the still under the stage then stays. */
export const mountCar = async ({ host, callouts, share }: IOptions): Promise<ICarStage | null> => {
  const probe = probeWebgl2();
  if (!probe.ok || probe.software) return null;
  const coarse = matchMedia('(pointer: coarse)').matches;
  const tierName = guessTier(probe.renderer, coarse);
  const tier = TIERS[tierName];
  const renderer = new WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, tierName === 'low' ? 1.25 : 2));
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.setClearColor(0x000000, 0);
  const canvas = renderer.domElement;
  canvas.setAttribute('aria-hidden', 'true');
  host.append(canvas);

  const scene = new Scene();
  const light = studioLight(renderer);
  scene.environment = light.texture;
  scene.environmentIntensity = 1.5;
  const key = new DirectionalLight(0xfff1df, 3.6);
  key.position.set(3.5, 6, -4);
  const rim = new DirectionalLight(0x8fb0ff, 3);
  rim.position.set(-4, 3.5, 5);
  scene.add(key, rim, new HemisphereLight(0x5a6a98, 0x14100c, 0.9));
  // a pool of light on the floor, fading into the page
  const floor = new Mesh(
    new CircleGeometry(7, 64).rotateX(-Math.PI / 2),
    new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { uColour: { value: new Color(0x4a66b8) } },
      vertexShader: 'varying vec2 vAt; void main() { vAt = position.xz / 7.0; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }',
      fragmentShader: 'uniform vec3 uColour; varying vec2 vAt; void main() { float d = length( vAt * vec2( 1.5, 1.0 ) ); gl_FragColor = vec4( uColour, pow( max( 0.0, 1.0 - d ), 1.8 ) * 0.5 ); }',
    }),
  );
  floor.position.y = -0.002;
  scene.add(floor);

  // the car asks its track only for the road's grade: a flat floor
  const flat = { tables: { grade: new Float32Array(16), count: 16 }, wrap: (s: number) => s, delta: (a: number, b: number) => b - a } as unknown as ITrack;
  const car = createCar({ track: flat, renderer, load: LOADS[tierName], reducedMotion: false, fontsReady: fontsReady() });
  const internals = createInternals();
  internals.root.visible = false;
  scene.add(car.root, internals.root);
  let gone = false;
  const release = () => {
    car.dispose();
    internals.dispose();
    light.dispose();
    floor.geometry.dispose();
    floor.material.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
    canvas.remove();
  };
  await runJobs(car.jobs(), BUILD_SLICE_MS, () => undefined);
  car.setTier(tier);
  const split = splitCar(car.root);
  const state = createCarState();
  const props: ICarRigProps = { sunVisibility: 1, skyVisibility: 1, tunnel: 0, camera: 'cockpit', calm: true, effects: false };
  car.sync(state, state, 0);
  car.update(state, props, 0);
  const helmetY = split.helmet?.position.y ?? 0;
  if (split.helmet) split.helmet.visible = true;
  // the driver rises out of the car: no gloves stay behind on the wheel
  for (const name of ['driver hands', 'driver arms']) car.root.getObjectByName(name)?.traverse((o) => (o.visible = false));

  const camera = new PerspectiveCamera(FOV, 1, 0.1, 60);
  const shot: ICarShot = { open: 0, turn: 0, rise: 0, span: 6, tall: 6, y: 0, z: 0 };
  const aim = new Vector3();
  const ride = new Vector3();
  let w = 1;
  let h = 1;
  let want = 0;
  let shown = 0;
  let raf = 0;
  let last = 0;
  let seen = false;

  const place = (name: string, out: Vector3) => {
    const spot = PLACES[name];
    if (!spot) return out.set(0, 0, 0);
    const [part, x, y, z] = spot;
    const component = COMPONENTS.indexOf(part as (typeof COMPONENTS)[number]);
    if (component >= 0) ride.copy(split.offsets[component]);
    else if (part === 'helmet') ride.set(0, (split.helmet?.position.y ?? helmetY) - helmetY, 0);
    else ride.copy(internals.parts[part as TInternal].position);
    return out.set(x, y, z).add(ride);
  };
  const moveCallouts = createCallouts(callouts, place, new Vector3());

  const pose = () => {
    carShotAt(shown, shot);
    COMPONENTS.forEach((name, i) => {
      const [from, to] = ORDER[name];
      const k = MathUtils.smootherstep(shot.open, from, to);
      const [x, y, z] = AWAY[name];
      split.offsets[i].set(x * k, y * k, z * k);
    });
    const inside = MathUtils.smootherstep(shot.open, INSIDE_ORDER[0], INSIDE_ORDER[1]);
    // the skin still wraps the engine until the sidepods leave
    internals.root.visible = shot.open > 0.24;
    for (const name of Object.keys(AWAY_INSIDE) as TInternal[]) {
      const [x, y, z] = AWAY_INSIDE[name];
      internals.parts[name].position.set(x * inside, y * inside, z * inside);
    }
    if (split.helmet) split.helmet.position.y = helmetY + HELMET_AWAY * MathUtils.smootherstep(shot.open, 0.36, 0.9);
    // the shadow belongs to a car that stands on the floor
    for (const shadow of split.shadows) shadow.visible = shot.open < 0.25;
    floor.position.y = -0.002 - 0.44 * MathUtils.smootherstep(shot.open, 0.3, 0.9);

    // the frame spans shot.span metres across the room the panel leaves
    const tall = w < h * 1.05;
    const across = tall ? w * 0.96 : w * 0.66;
    const span = tall ? shot.tall : shot.span;
    const perPx = span / across;
    const distance = (h * perPx) / (2 * Math.tan(MathUtils.degToRad(FOV) / 2));
    const turn = MathUtils.degToRad(shot.turn);
    const rise = MathUtils.degToRad(shot.rise + (tall ? 9 : 0));
    aim.set(0, shot.y, shot.z);
    camera.position.set(-Math.sin(turn) * Math.cos(rise), Math.sin(rise), -Math.cos(turn) * Math.cos(rise)).multiplyScalar(distance).add(aim);
    camera.lookAt(aim);
    camera.aspect = w / h;
    // the car stands beside the panel on a wide screen and above it on a tall one
    const cx = tall ? 0 : -0.15;
    const cy = tall ? 0.045 : -0.02;
    camera.setViewOffset(w, h, cx * w, cy * h, w, h);
    camera.updateMatrixWorld();
  };

  const tick = (now: number) => {
    raf = 0;
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    shown += (want - shown) * (1 - Math.exp(-dt * EASE));
    if (Math.abs(want - shown) < 2e-4) shown = want;
    pose();
    renderer.render(scene, camera);
    moveCallouts(camera, w, h);
    if (shown !== want) wake();
  };
  const wake = () => {
    if (raf || gone || !seen || document.hidden) return;
    last = performance.now();
    raf = requestAnimationFrame(tick);
  };

  const resize = () => {
    w = Math.max(1, host.clientWidth);
    h = Math.max(1, host.clientHeight);
    renderer.setSize(w, h, false);
    wake();
  };
  resize();
  pose();
  await renderer.compileAsync(scene, camera);
  if (gone) return null;
  const watch = new ResizeObserver(resize);
  watch.observe(host);
  const sight = new IntersectionObserver(([entry]) => {
    seen = entry.isIntersecting;
    wake();
  });
  sight.observe(host);
  document.addEventListener('visibilitychange', wake);
  const onLost = () => {
    gone = true;
    delete host.dataset.live;
  };
  canvas.addEventListener('webglcontextlost', onLost);
  // the marks load over the network after the first draw
  const late = window.setTimeout(wake, 1200);
  seen = true;
  want = shown = share();
  tick(performance.now());
  host.dataset.live = '';

  return {
    apart(p) {
      want = p;
      wake();
    },
    dispose() {
      gone = true;
      clearTimeout(late);
      cancelAnimationFrame(raf);
      watch.disconnect();
      sight.disconnect();
      document.removeEventListener('visibilitychange', wake);
      canvas.removeEventListener('webglcontextlost', onLost);
      delete host.dataset.live;
      release();
    },
  };
};
