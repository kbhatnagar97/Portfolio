// The track builder's lab (?lab=track): the road alone at night, named shots round the lap, the lap report and budgets.
import { ACESFilmicToneMapping, Color, FogExp2, Mesh, MeshStandardMaterial, PCFSoftShadowMap, PerspectiveCamera, PlaneGeometry, Scene, Vector3, WebGLRenderer } from 'three';
import type { ITier, ITrack, ITrackSample, TPanelSignal, TTierName } from '../contracts';
import { LOADS, TIERS } from '../engine/quality';
import { createRoad } from '../world/road';
import { createSun } from '../world/sun';
import { createTrack } from './track';

const ROAD_DRAW_BUDGET = 14;
// the road's share of each tier's main pass triangles
const ROAD_TRIANGLE_BUDGET: Readonly<Record<TTierName, number>> = { high: 150_000, medium: 120_000, low: 80_000 };
const TIER_NAMES: readonly TTierName[] = ['high', 'medium', 'low'];
const GROUND_Y = -0.4; // where the world lays its ground for this lap
const LAB_DRAWS = 1; // the stand in ground
const LAB_TRIANGLES = 2;
const LINE_MARGIN = 1.4; // v2's racing line margin to the edge lines, at the car's centre
const CAR_HALF_WIDTH = 0.95; // the sim's car is 1.9 m across
const CHECK_STEP_M = 0.25;
const MAST_STEP = 46; // stand in for the world's floodlights: one mast every 46 m, sides alternating
const POOL = { along: 12, across: 13, aim: 2, floor: 0.45, gain: 0.62 } as const;

type TPoint = readonly [number, number, number]; // s, d, height above the road

interface IShot {
  readonly name: string;
  readonly from: TPoint;
  readonly to: TPoint;
}

interface ITrackLabHooks {
  ready: boolean;
  readonly shots: readonly string[];
  readonly report: readonly string[];
  readonly errors: string[];
  shot(name: string): string; // frames a shot, measures the road at every tier, returns the counts
  look(from: TPoint, to: TPoint): string;
  setTier(name: TTierName): void;
  lights(lit: number): void;
  panels(kind: TPanelSignal): void;
}

const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

const newSample = (): ITrackSample => ({
  s: 0, position: new Vector3(), tangent: new Vector3(), left: new Vector3(), up: new Vector3(), heading: 0, curvature: 0,
  grade: 0, edgeLeft: 0, edgeRight: 0, wallLeft: 0, wallRight: 0, line: 0, grip: 1, sector: 0,
});

/** Pool visibility like the world's floodlights give it, so the road's baked light reads as it will in the race. */
const standInSunAt = (s: number, d: number, height: number) => {
  let sum = 0;
  const nearest = Math.round(s / MAST_STEP);
  for (let k = nearest - 2; k <= nearest + 2; k++) {
    const side = k % 2 === 0 ? 1 : -1;
    sum += Math.exp(-0.5 * (((s - k * MAST_STEP) / POOL.along) ** 2 + ((d - side * POOL.aim) / POOL.across) ** 2));
  }
  return Math.min(1, POOL.floor + POOL.gain * sum) * (1 - smoothstep(14, 24, height));
};

/** The shots the brief asks for, found through the track's own corners, sections, straights and grid. */
const shotsOf = (track: ITrack): IShot[] => {
  const sample = newSample();
  const lineAt = (s: number) => track.sample(s, sample).line;
  const find = <T extends { readonly id: string }>(list: readonly T[], id: string) => {
    const found = list.find((one) => one.id === id);
    if (!found) throw new Error(`track lab: no ${id}`);
    return found;
  };
  // eye height on the racing line 80 m before the apex, looking at it
  const approach = (label: string): IShot => {
    const corner = track.corners.find((one) => one.label === label);
    if (!corner) throw new Error(`track lab: no ${label}`);
    const apex = corner.apexS ?? corner.markerS;
    return { name: label, from: [apex - 80, lineAt(apex - 80), 2.4], to: [apex, lineAt(apex), 0.6] };
  };
  const onLine = (name: string, s: number): IShot => ({ name, from: [s, lineAt(s), 1.2], to: [s + 100, lineAt(s + 100), 0.9] });
  const orb = find(track.sections, 'orb-section');
  const pit = find(track.sections, 'pit-straight');
  return [
    { name: 'grid', from: [track.grid[track.grid.length - 1] - 30, 0, 7], to: [track.grid[0] + 30, 0, 0.5] },
    approach('T1'),
    approach('T5'),
    { name: 'orb section', from: [orb.from + 20, 0, 14], to: [orb.from + 160, 0, 0] },
    onLine('back straight', find(track.straights, 'back-straight').from + 150),
    approach('T12'),
    approach('T13'),
    approach('T14'),
    approach('T15'),
    approach('T16'),
    onLine('boulevard', find(track.straights, 'boulevard').from + 600),
    approach('T17'),
    { name: 'pit straight', from: [pit.from - 80, -2, 6], to: [pit.from + 40, 9, 0] },
  ];
};

/** Length, corners, straights, and the racing line against v2's margins sampled every 0.25 m round the lap. */
const reportOf = (track: ITrack) => {
  const lines: string[] = [];
  const errors: string[] = [];
  const m = (v: number) => v.toFixed(2);
  lines.push(`length ${track.length} m, ${track.corners.length} corners, ${track.straights.length} straights, ${track.sections.length} sections`);
  for (const c of track.corners) {
    const brake = c.brakeS === null ? 'no brake' : `brake ${c.brakeS}`;
    lines.push(`${c.label} ${c.name}: marker ${c.markerS}, apex ${c.apexS} at ${c.apexKmh} km/h, ${brake}, zone ${c.zoneFrom} to ${c.zoneTo}, sector ${c.sector + 1}`);
  }
  for (const st of track.straights) lines.push(`${st.name}: ${st.from} to ${st.to}, ${Math.round(track.wrap(st.to - st.from))} m, overtake ${st.overtake}`);
  lines.push(`sectors ${track.sectors.map((one) => one.from).join(', ')}; grid ${track.grid.map((s, i) => `${Math.round(s)}${track.gridD[i] > 0 ? 'L' : 'R'}`).join(' ')}`);

  const sample = newSample();
  let edge = { m: Infinity, s: 0 };
  let wall = { m: Infinity, s: 0 };
  for (let s = 0; s < track.length; s += CHECK_STEP_M) {
    track.sample(s, sample);
    const toEdge = Math.min(sample.edgeLeft - sample.line, sample.edgeRight + sample.line);
    const toWall = Math.min(sample.wallLeft - sample.line, sample.wallRight + sample.line) - CAR_HALF_WIDTH;
    if (toEdge < edge.m) edge = { m: toEdge, s };
    if (toWall < wall.m) wall = { m: toWall, s };
  }
  lines.push(`racing line to the edge lines: min ${m(edge.m)} m at s ${edge.s} (v2 margin ${LINE_MARGIN}), the car's side ${m(edge.m - CAR_HALF_WIDTH)} m inside`);
  lines.push(`the car's side on the racing line to the wall faces: min ${m(wall.m)} m at s ${wall.s}`);
  if (edge.m < LINE_MARGIN - 0.01) errors.push(`racing line ${m(edge.m)} m from an edge line at s ${edge.s}, under the margin ${LINE_MARGIN}`);
  if (wall.m <= 0) errors.push(`racing line puts the car into a wall at s ${wall.s}`);
  track.grid.forEach((s, i) => {
    track.sample(s, sample);
    const d = track.gridD[i];
    if (d + CAR_HALF_WIDTH > sample.edgeLeft || CAR_HALF_WIDTH - d > sample.edgeRight) errors.push(`grid slot ${i + 1} crosses an edge line`);
  });
  return { lines, errors };
};

export default async (stage: HTMLElement) => {
  const renderer = new WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFSoftShadowMap;
  renderer.info.autoReset = false;
  stage.appendChild(renderer.domElement);
  const caption = document.createElement('pre');
  Object.assign(caption.style, { position: 'absolute', left: '8px', top: '8px', margin: '0', padding: '6px 8px', font: '12px/1.4 monospace', color: '#dfe6ff', background: 'rgba(0, 0, 0, 0.55)' });
  stage.appendChild(caption);

  const track = createTrack();
  let tier: ITier = TIERS.high;
  const scene = new Scene();
  scene.background = new Color(0x04060c);
  scene.fog = new FogExp2(0x070a12, 0.0012);
  const sun = createSun(tier);
  const road = createRoad({ track, renderer, load: LOADS.high, tier });
  const ground = new Mesh(new PlaneGeometry(9000, 9000).rotateX(-Math.PI / 2), new MeshStandardMaterial({ color: 0x141518, roughness: 1 }));
  ground.position.y = GROUND_Y;
  scene.add(sun.root, road.root, ground);

  const { lines, errors } = reportOf(track);
  for (const line of lines) console.info(`[track lab] ${line}`);
  for (const error of errors) console.error(`[track lab] ${error}`);

  // the slowest load jobs, against the budget of about 4 ms each on a mid phone
  const timings: [number, string][] = [];
  for (const [index, job] of [...road.jobs(), ...road.shadeJobs(standInSunAt)].entries()) {
    const t0 = performance.now();
    await job.run();
    timings.push([performance.now() - t0, `${job.label} ${index}`]);
  }
  timings.sort((a, b) => b[0] - a[0]);
  console.info(`[track lab] ${timings.length} load jobs, slowest: ${timings.slice(0, 5).map(([ms, label]) => `${label} ${ms.toFixed(1)} ms`).join(', ')}`);

  const camera = new PerspectiveCamera(55, 1, 0.1, tier.far);
  const resize = () => {
    const [w, h] = [stage.clientWidth, stage.clientHeight];
    renderer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };
  resize();
  window.addEventListener('resize', resize);

  const target = new Vector3();
  const toPoint = ([s, d, h]: TPoint, out: Vector3) => track.toWorld(s, d, out).setY(out.y + h);
  const render = () => {
    camera.far = tier.far;
    camera.updateProjectionMatrix();
    renderer.info.reset();
    road.update(camera, performance.now() / 1000);
    renderer.render(scene, camera);
    return { draws: renderer.info.render.calls - LAB_DRAWS, triangles: renderer.info.render.triangles - LAB_TRIANGLES };
  };
  const setTier = (next: ITier) => {
    tier = next;
    road.setTier(tier);
    sun.setTier(tier);
  };

  const look = (from: TPoint, to: TPoint, name = 'view') => {
    toPoint(from, camera.position);
    camera.lookAt(toPoint(to, target));
    sun.follow(target);
    const current = tier;
    const counts = TIER_NAMES.map((tierName) => {
      setTier(TIERS[tierName]);
      const { draws, triangles } = render();
      if (draws > ROAD_DRAW_BUDGET || triangles > ROAD_TRIANGLE_BUDGET[tierName]) {
        const over = `${name} at s ${Math.round(track.wrap(from[0]))}, ${tierName}: ${draws} road draws, ${triangles} triangles`;
        errors.push(over);
        console.error(`[track lab] over budget: ${over}`);
      }
      return `${tierName} ${draws} draws ${(triangles / 1000).toFixed(1)}K tris`;
    });
    setTier(current);
    const line = `${name}, s ${Math.round(track.wrap(from[0]))}: ${counts.join(', ')}`;
    caption.textContent = line;
    console.info(`[track lab] ${line}`);
    return line;
  };

  const shots = shotsOf(track);
  const frame = () => {
    render();
    requestAnimationFrame(frame);
  };
  look(shots[0].from, shots[0].to, shots[0].name);
  requestAnimationFrame(frame);

  const hooks: ITrackLabHooks = {
    ready: true,
    shots: shots.map((one) => one.name),
    report: lines,
    errors,
    shot(name) {
      const found = shots.find((one) => one.name === name);
      if (!found) throw new Error(`track lab: no shot ${name}`);
      return look(found.from, found.to, found.name);
    },
    look: (from, to) => look(from, to),
    setTier(name) {
      setTier(TIERS[name]);
    },
    lights: (lit) => road.setStartLights(lit),
    panels: (kind) => road.signal(kind),
  };
  (window as Window & { __trackLab?: ITrackLabHooks }).__trackLab = hooks;
};
