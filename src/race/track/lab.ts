// The track builder's lab: the road alone under the world's sky and sun, the camera riding the racing line.
// ?lab=track mounts it; with ?test it installs window.__race (seek, cameras, autopilot at a set speed, stats). Every
// seek measures the road's draw calls and triangles at all three tiers and flags any over its share of the budget.
import {
  ACESFilmicToneMapping,
  BufferAttribute,
  BufferGeometry,
  FogExp2,
  Mesh,
  MeshStandardMaterial,
  PCFSoftShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  Vector3,
  WebGLRenderer,
} from 'three';
import type { IRaceStats, ITier, ITrackSample, TCameraMode, TTierName } from '../contracts';
import { LOADS, TIERS } from '../engine/quality';
import { HAZE } from '../world/backdrop';
import { createRoad } from '../world/road';
import { createSky } from '../world/sky';
import { createSun } from '../world/sun';
import { TUNNEL, WATER_Y } from './data';
import { createTrack } from './track';

const BACKDROP_FAR = 9000;
const EXPOSURE = 0.8; // the post pipeline's, adapting toward 1.28 in the tunnel
const TUNNEL_EXPOSURE = 1.28;
const ROAD_DRAW_BUDGET = 14; // 3 ribbons in 2 runs, 6 prop kinds, the lamps and the panels
// the road's share of each tier's main pass triangles (GDD 15.3: 1.5 M, 0.8 M, 0.4 M): 10, 15 and 20 percent
const ROAD_TRIANGLE_BUDGET: Readonly<Record<TTierName, number>> = { high: 150_000, medium: 120_000, low: 80_000 };
const TIER_NAMES: readonly TTierName[] = ['high', 'medium', 'low'];
const LAB_MAIN_DRAWS = 1; // the stand in ground
const BAND_M = 16; // half width of the stand in ground
type TView = TCameraMode | 'map';

const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export default async (stage: HTMLElement) => {
  const renderer = new WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = EXPOSURE;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFSoftShadowMap;
  renderer.autoClear = false;
  renderer.info.autoReset = false;
  stage.appendChild(renderer.domElement);
  // the initial containing block: on phones innerWidth follows the layout viewport, which grows with an oversized canvas
  const size = () => [document.documentElement.clientWidth, document.documentElement.clientHeight] as const;

  const track = createTrack();
  let tier = TIERS.high;
  const load = LOADS.high;
  const scene = new Scene();
  const backdrop = new Scene();
  const sky = createSky({ renderer, load, scene });
  const sun = createSun(tier);
  const road = createRoad({ track, renderer, load, tier });
  scene.fog = new FogExp2(0xffffff, HAZE);
  scene.fog.color.copy(sky.horizon);
  backdrop.fog = new FogExp2(0xffffff, HAZE);
  backdrop.fog.color.copy(sky.horizon);
  scene.add(sun.root, road.root);

  // stand ins for the world's ground and sea: a plain band under the road, and the harbour plane
  const band = new BufferGeometry();
  const rows = Math.ceil(track.length / 4) + 1;
  const ground = new Float32Array(rows * 2 * 3);
  const point = new Vector3();
  for (let k = 0; k < rows; k++) {
    const at = (k / (rows - 1)) * track.length;
    const curvature = track.tables.curvature[Math.min(track.tables.count - 1, Math.floor(at))];
    for (const [c, d] of [[0, BAND_M], [1, -BAND_M]] as const) {
      // inside a tight corner the band stops short of the centre of curvature instead of folding over
      track.toWorld(at, d * curvature > 0.85 ? 0.85 / curvature : d, point);
      ground.set([point.x, point.y - 0.32, point.z], (k * 2 + c) * 3);
    }
  }
  band.setAttribute('position', new BufferAttribute(ground, 3));
  band.setIndex(Array.from({ length: rows - 1 }, (_, k) => [k * 2, k * 2 + 1, k * 2 + 2, k * 2 + 1, k * 2 + 3, k * 2 + 2]).flat());
  const bandTriangles = (rows - 1) * 2;
  band.computeVertexNormals();
  const bandMesh = new Mesh(band, new MeshStandardMaterial({ color: 0x8a8274, roughness: 0.95 }));
  bandMesh.receiveShadow = true;
  scene.add(bandMesh);
  const sea = new Mesh(new PlaneGeometry(8000, 8000).rotateX(-Math.PI / 2), new MeshStandardMaterial({ color: 0x1c4757, roughness: 0.12 }));
  sea.position.y = WATER_Y;
  backdrop.add(sea);

  // the sky paints the main scene's background; here it goes behind the sea, in the far pass
  const skyBehind = () => {
    backdrop.background = scene.background;
    scene.background = null;
  };
  // the slowest load jobs, against the budget of about 4 ms each on a mid phone
  const timings: [number, string][] = [];
  for (const [index, job] of [...sky.jobs(), ...road.jobs(), ...road.shadeJobs(() => 1)].entries()) {
    const t0 = performance.now();
    await job.run();
    timings.push([performance.now() - t0, `${job.label} ${index}`]);
  }
  timings.sort((a, b) => b[0] - a[0]);
  const slowJobs = timings.slice(0, 6).map(([ms, label]) => `${label} ${ms.toFixed(1)} ms`).join(', ');
  console.info(`[track lab] slowest jobs: ${slowJobs}`);
  skyBehind();

  const camera = new PerspectiveCamera(55, 1, 0.1, BACKDROP_FAR);
  const resize = () => {
    const [w, h] = size();
    renderer.setSize(w, h);
    camera.aspect = w / h;
    camera.fov = w < h ? 72 : 55;
    camera.updateProjectionMatrix();
  };
  resize();
  window.addEventListener('resize', resize);

  const sample: ITrackSample = {
    s: 0, position: new Vector3(), tangent: new Vector3(), left: new Vector3(), up: new Vector3(), heading: 0, curvature: 0,
    grade: 0, edgeLeft: 0, edgeRight: 0, wallLeft: 0, wallRight: 0, line: 0, grip: 1, sector: 0,
  };
  const onLine = (s: number, height: number, out: Vector3) => {
    track.sample(s, sample);
    return track.toWorld(s, sample.line, out).setY(out.y + height);
  };
  let s = 0;
  let speed = 0;
  let view: TView = 'chase';
  let autopilot = false;
  const car = new Vector3();
  const target = new Vector3();
  const place = (at: number) => {
    onLine(at, 0, car);
    camera.up.set(0, 1, 0);
    if (view === 'map') {
      track.toWorld(at, 0, target);
      camera.position.copy(target).setY(target.y + 260);
      camera.up.set(0, 0, -1);
    } else if (view === 'chase') {
      onLine(at - 6, 1.6, camera.position);
      onLine(at + 12, 0.9, target);
    } else if (view === 'tcam') {
      onLine(at + 0.2, 1.15, camera.position);
      onLine(at + 25, 0.9, target);
    } else {
      onLine(at + 0.6, 0.72, camera.position);
      onLine(at + 20, 0.6, target);
    }
    camera.lookAt(target);
  };

  let mainDraws = 0;
  let roadDraws = 0;
  let triangles = 0;
  let roadTriangles = 0;
  let tierCounts = '';
  const render = (timeS: number) => {
    const w = track.wrap(s);
    const tunnel = smoothstep(TUNNEL.from - 10, TUNNEL.from + 10, w) * (1 - smoothstep(TUNNEL.to - 10, TUNNEL.to + 10, w));
    sun.follow(car);
    sky.setTunnel(tunnel, track.tables.heading[Math.min(track.tables.count - 1, Math.floor(w))], w);
    renderer.toneMappingExposure = EXPOSURE + (TUNNEL_EXPOSURE - EXPOSURE) * tunnel;
    renderer.info.reset();
    renderer.clear();
    camera.far = BACKDROP_FAR;
    camera.updateProjectionMatrix();
    renderer.render(backdrop, camera);
    const before = renderer.info.render.calls;
    renderer.clearDepth();
    camera.far = tier.far;
    camera.updateProjectionMatrix();
    road.update(camera, timeS);
    renderer.render(scene, camera);
    mainDraws = renderer.info.render.calls - before;
    roadDraws = mainDraws - LAB_MAIN_DRAWS;
    triangles = renderer.info.render.triangles;
    roadTriangles = triangles - bandTriangles;
  };

  const setRoadTier = (next: ITier) => {
    tier = next;
    road.setTier(tier);
    sun.setTier(tier);
  };

  /** The road estimates speed from camera motion: replay the last second at the seek speed so it starts warm. */
  const seek = (metres: number, speedKmh: number) => {
    s = track.wrap(metres);
    speed = speedKmh / 3.6;
    const now = performance.now() / 1000;
    for (let k = 30; k >= 1; k--) {
      place(s - (speed * k) / 30);
      road.update(camera, now - k / 30);
    }
    place(s);
    const current = tier;
    const counts = TIER_NAMES.map((name) => {
      setRoadTier(TIERS[name]);
      render(now);
      const over = roadDraws > ROAD_DRAW_BUDGET || roadTriangles > ROAD_TRIANGLE_BUDGET[name];
      if (over) console.error(`[track lab] ${name} at s ${Math.round(s)}: ${roadDraws} road draws, ${roadTriangles} triangles, over ${ROAD_DRAW_BUDGET} or ${ROAD_TRIANGLE_BUDGET[name]}`);
      return `${name} ${roadDraws} draws ${Math.round(roadTriangles / 1000)}K tris`;
    });
    tierCounts = counts.join(', ');
    console.info(`[track lab] s ${Math.round(s)}: ${tierCounts}`);
    setRoadTier(current);
    render(now);
  };

  renderer.domElement.addEventListener('webglcontextrestored', () => {
    void sky.rebuildGpu(renderer);
    skyBehind();
    void road.rebuildGpu(renderer);
  });

  let last = performance.now();
  let fps = 0;
  const frame = (now: number) => {
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    fps += (1 / Math.max(dt, 1e-3) - fps) * 0.05;
    if (autopilot) s = track.wrap(s + speed * dt);
    place(s);
    render(now / 1000);
    requestAnimationFrame(frame);
  };
  seek(0, 0);
  requestAnimationFrame(frame);

  window.__race = {
    ready: true,
    mode: '3d',
    start: () => {},
    seek: (metres, speedKmh = 0) => seek(metres, speedKmh),
    setCamera: (mode) => {
      view = mode;
      seek(s, speed * 3.6);
    },
    setTier: (name) => setRoadTier(TIERS[name]),
    setAssist: () => {},
    setSet: () => {},
    autopilot: (on) => {
      autopilot = on;
    },
    loseContext: () => renderer.forceContextLoss(),
    restoreContext: () => renderer.forceContextRestore(),
    stats: (): IRaceStats & { roadDraws: number; roadTriangles: number; tierCounts: string; slowJobs: string } => {
      const [w, h] = size();
      const pixelRatio = renderer.getPixelRatio();
      return {
        phase: 'running', assist: 'cruise', s, d: sample.line, speedKmh: speed * 3.6, charge: 0, brake: 0, slip: 0, gear: 0, rpm: 0,
        trauma: 0, lapMs: 0, chips: 0, sparks: 0, score: 0, chain: 0, mode: '3d', tier: tier.name, camera: view === 'map' ? 'chase' : view,
        fovDeg: camera.fov, dpr: pixelRatio, renderPixels: w * h * pixelRatio * pixelRatio, fps: Math.round(fps), frameMsP50: 0,
        frameMsP95: 0, frameMsP99: 0, cpuMsP50: 0, calls: mainDraws, triangles, geometries: renderer.info.memory.geometries,
        textures: renderer.info.memory.textures, programs: renderer.info.programs?.length ?? 0, renderer: 'track lab',
        capped30: false, contextLost: false, reducedMotion: false, calm: false, roadDraws, roadTriangles, tierCounts, slowJobs,
      };
    },
  };
};
