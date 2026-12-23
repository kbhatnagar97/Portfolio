// The road and everything bolted to it, built by the track builder and composed into IWorld by world/index.ts.
// Three lap long ribbons (road and pavements; rails, walls, the tunnel shell and structures; debris fences) are each
// drawn as at most two runs of visible chunks, beside one instanced mesh per prop kind, the signal lamps and the
// trackside boards: at most 15 draws.
import { Frustum, Group, Matrix4, Mesh, Sphere, Vector3, type BufferAttribute, type Material, type Object3D, type PerspectiveCamera } from 'three';
import type { IBuildJob, IGpuResident, ITier, IWorldDeps, TPanelSignal } from '../../../contracts';
import { CHUNK, createChunkSet } from '../chunks';
import { VIEW_LAYER } from '../../surface';
import { createBoards } from './boards';
import { createLayout, FENCE_LAYOUT, PIECE_M, ROAD_LAYOUT, SOLID_LAYOUT, type IPieceBuild } from './layout';
import { createRoadMaterials } from './materials';
import { startJoin, type IJoin, type IJoined } from '../../road/part';
import { createRoadProps, createSignals } from './props';
import { createRoadShade, type IShadeTarget } from './shade';
import { timedJobs } from '../../road/slices';
import { createRoadTextures } from '../../road/textures';

export interface IRoad extends IGpuResident {
  readonly root: Object3D; // createWorld adds it to world.scene
  jobs(): IBuildJob[]; // chunks nearest the grid first, each under about 4 ms on a mid phone
  /** bakes and uploads the ground shade texture, then the per vertex or per instance sun visibility (0..1) of everything else: the world's sunAt (buildings, palms) times the road's own casters; createWorld runs these jobs after its city layout exists */
  shadeJobs(sunAt: (s: number, d: number, height: number) => number): IBuildJob[];
  update(camera: PerspectiveCamera, timeS: number): void; // the camera's own speed (stripe, pool and shade fades), then chunk visibility by distance and frustum; no allocation
  setTier(tier: ITier): void; // never compiles a shader
  setStartLights(lit: number): void; // 0..5 red lamps lit on the gantry, -1 all dark after lights out
  signal(kind: TPanelSignal): void; // marshal light panels
}

const SPEED_RESPONSE_S = 0.25;
const TELEPORT_M = 50; // a camera cut, not driving: the speed estimate starts again from rest
const MAX_RUNS = 2;
const PROPS_REACH_M = 400; // or half the tier's far plane: props dissolve over the last 60 m, and chunks beyond skip them
const PIECES_PER_CHUNK = CHUNK / PIECE_M;
const JOIN_JOBS = 6; // the three ribbons fill over this many load jobs
const TEXTURE_SLOTS = 24; // timed jobs for the asphalt and fence maps: about 6 on a desktop, the rest on slow phones

interface IGroup {
  start: number;
  count: number;
  materialIndex: number;
}

interface IRibbon {
  readonly mesh: Mesh;
  readonly ground: boolean; // the road ribbon, whose sun mostly comes from the ground texture
  readonly from: Int32Array; // first index of each chunk
  readonly to: Int32Array; // end of each chunk's indices
  readonly slots: readonly [IGroup, IGroup];
  readonly lists: readonly [IGroup[], IGroup[], IGroup[]]; // the groups to draw with 0, 1 or 2 runs
}

export const createRoad = (deps: IWorldDeps): IRoad => {
  const { track, renderer, load } = deps;
  let tier = deps.tier;
  const propsReach = (next: ITier) => Math.min(PROPS_REACH_M, next.far / 2);
  const layout = createLayout(track);
  const chunks = createChunkSet(track.length);
  const pieceCount = Math.ceil(track.length / PIECE_M);
  const pieces: (IPieceBuild | null)[] = new Array<IPieceBuild | null>(pieceCount).fill(null);
  const textures = createRoadTextures(load.anisotropy);
  const shade = createRoadShade(track, layout, load.anisotropy);
  const materials = createRoadMaterials(textures, shade.texture, track.length);
  const props = createRoadProps(propsReach(tier));
  const signals = createSignals(layout, materials.glow);
  const boards = createBoards(track, load, layout.kindAt);
  const root = new Group();
  root.name = 'road';
  root.add(props.root, signals.root, boards.mesh);
  const ribbons: IRibbon[] = [];
  const spheres = new Float32Array(chunks.count * 4);
  const lap = new Sphere(); // every ribbon's bounds; the ribbons are culled by chunk here, so it only spares a scan
  let joins: IJoin[] = [];

  const built = () =>
    pieces.map((piece) => {
      if (!piece) throw new Error('road piece missing');
      return piece;
    });

  /** The sphere around some pieces, as centre x, y, z and radius. */
  const around = (some: readonly IPieceBuild[]) => {
    const lo = [0, 1, 2].map((k) => Math.min(...some.map((piece) => piece.min[k])));
    const hi = [0, 1, 2].map((k) => Math.max(...some.map((piece) => piece.max[k])));
    return [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2, Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 2 + 1];
  };

  /** Bounds each chunk by its pieces, for the distance test of the chunk set and the frustum test here. */
  const bound = () => {
    const all = built();
    for (let c = 0; c < chunks.count; c++) {
      spheres.set(around(all.slice(c * PIECES_PER_CHUNK, (c + 1) * PIECES_PER_CHUNK)), c * 4);
      chunks.include(c, spheres[c * 4], spheres[c * 4 + 1], spheres[c * 4 + 2], spheres[c * 4 + 3]);
    }
    const [x, y, z, r] = around(all);
    lap.center.set(x, y, z);
    lap.radius = r;
  };

  const addRibbon = (joined: IJoined, material: Material, ground: boolean, shadows: boolean) => {
    joined.geometry.boundingSphere = lap.clone();
    const from = new Int32Array(chunks.count);
    const to = new Int32Array(chunks.count);
    for (let c = 0; c < chunks.count; c++) {
      const last = Math.min(pieceCount, (c + 1) * PIECES_PER_CHUNK) - 1;
      from[c] = joined.starts[c * PIECES_PER_CHUNK];
      to[c] = joined.starts[last] + joined.counts[last];
    }
    joined.geometry.groups = [];
    const mesh = new Mesh(joined.geometry, [material]);
    mesh.frustumCulled = false; // chunk runs are culled here
    mesh.receiveShadow = shadows;
    mesh.matrixAutoUpdate = false;
    if (ground) mesh.layers.set(VIEW_LAYER);
    root.add(mesh);
    const slots: [IGroup, IGroup] = [{ start: 0, count: 0, materialIndex: 0 }, { start: 0, count: 0, materialIndex: 0 }];
    ribbons.push({ mesh, ground, from, to, slots, lists: [[], [slots[0]], [slots[0], slots[1]]] });
  };

  // per frame state, allocated once
  const eye = new Vector3();
  let clock = 0;
  let speed = 0;
  const frustum = new Frustum();
  const viewProjection = new Matrix4();
  const sphere = new Sphere();
  const seen = new Uint8Array(chunks.count); // in reach and in the frustum
  const near = new Uint8Array(chunks.count); // seen, and within the props' reach
  const shown = new Uint8Array(chunks.count); // what the props last showed
  const runFrom = new Int32Array(chunks.count);
  const runTo = new Int32Array(chunks.count);

  const order = Array.from({ length: pieceCount }, (_, k) => (k % 2 === 0 ? k / 2 : pieceCount - (k + 1) / 2));

  return {
    root,
    jobs: () => [
      ...timedJobs('road', TEXTURE_SLOTS, 0.2, () => textures.tasks(renderer)),
      ...order.map((p) => ({
        label: 'road',
        weight: 1,
        run: () => {
          pieces[p] = layout.buildPiece(p * PIECE_M, Math.min(track.length, (p + 1) * PIECE_M));
        },
      })),
      {
        label: 'road',
        weight: 1,
        run: () => {
          bound();
          const all = built();
          joins = [
            startJoin(all.map((piece) => piece.road), ROAD_LAYOUT),
            startJoin(all.map((piece) => piece.solid), SOLID_LAYOUT),
            startJoin(all.map((piece) => piece.fence), FENCE_LAYOUT),
          ];
        },
      },
      ...Array.from({ length: JOIN_JOBS }, (_, k) => ({
        label: 'road',
        weight: 1,
        run: () => {
          for (const one of joins) one.copy(Math.floor((pieceCount * k) / JOIN_JOBS), Math.floor((pieceCount * (k + 1)) / JOIN_JOBS));
        },
      })),
      {
        label: 'road',
        weight: 1,
        run: () => {
          const [road, solid, fence] = joins;
          addRibbon(road.joined, materials.road, true, true);
          addRibbon(solid.joined, materials.solid, false, true);
          addRibbon(fence.joined, materials.fence, false, false);
          props.finish(built().map((piece, p) => ({ chunk: Math.floor(p / PIECES_PER_CHUNK), props: piece.props })));
          pieces.fill(null);
          joins = [];
        },
      },
      ...boards.jobs(renderer),
    ],
    shadeJobs: (sunAt) =>
      shade.jobs(sunAt, renderer, (): IShadeTarget[] => [
        ...ribbons.map((ribbon) => ({
          points: ribbon.mesh.geometry.getAttribute('aTrack') as BufferAttribute,
          out: ribbon.mesh.geometry.getAttribute('aSun') as BufferAttribute,
          ground: ribbon.ground,
          done: () => {},
        })),
        ...props.targets,
        boards.shadeTarget(),
      ]),
    update(camera, timeS) {
      // the camera's own speed, so stripes and lamp pools fade at speed without a seam change
      const dt = timeS - clock;
      if (dt > 0) {
        const moved = camera.position.distanceTo(eye);
        speed = moved > TELEPORT_M ? 0 : speed + (moved / dt - speed) * Math.min(1, dt / SPEED_RESPONSE_S);
      }
      clock = timeS;
      eye.copy(camera.position);
      materials.uniforms.uSpeed.value = speed;
      if (ribbons.length < 3) return;

      chunks.update(camera.position, tier.far);
      camera.updateMatrixWorld();
      frustum.setFromProjectionMatrix(viewProjection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
      let changed = false;
      for (let c = 0; c < chunks.count; c++) {
        sphere.center.set(spheres[c * 4], spheres[c * 4 + 1], spheres[c * 4 + 2]);
        sphere.radius = spheres[c * 4 + 3];
        seen[c] = chunks.visible[c] && frustum.intersectsSphere(sphere) ? 1 : 0;
        near[c] = seen[c] && sphere.distanceToPoint(camera.position) < props.reach.value ? 1 : 0;
        changed ||= near[c] !== shown[c];
      }
      if (changed) {
        shown.set(near);
        props.show(shown);
      }
      let runs = 0;
      for (let c = 0; c < chunks.count; c++) {
        if (!seen[c]) continue;
        if (runs > 0 && runTo[runs - 1] === c - 1) runTo[runs - 1] = c;
        else {
          runFrom[runs] = runTo[runs] = c;
          runs++;
        }
      }
      // more runs than draws: join the two closest, drawing the few hidden chunks between them
      while (runs > MAX_RUNS) {
        let best = 0;
        for (let k = 1; k < runs - 1; k++) if (runFrom[k + 1] - runTo[k] < runFrom[best + 1] - runTo[best]) best = k;
        runTo[best] = runTo[best + 1];
        for (let k = best + 1; k < runs - 1; k++) {
          runFrom[k] = runFrom[k + 1];
          runTo[k] = runTo[k + 1];
        }
        runs--;
      }
      for (const ribbon of ribbons) {
        let n = 0;
        for (let r = 0; r < runs; r++) {
          const start = ribbon.from[runFrom[r]];
          const end = ribbon.to[runTo[r]];
          if (end <= start) continue;
          ribbon.slots[n].start = start;
          ribbon.slots[n].count = end - start;
          n++;
        }
        ribbon.mesh.geometry.groups = ribbon.lists[n];
      }
    },
    setTier(next) {
      tier = next;
      props.reach.value = propsReach(next);
    },
    setStartLights: (lit) => signals.setStartLights(lit),
    signal: (kind) => signals.signal(kind),
    rebuildGpu(next) {
      textures.rebuildGpu(next);
      shade.texture.needsUpdate = true;
      boards.rebuildGpu(next);
    },
    dispose() {
      for (const ribbon of ribbons) ribbon.mesh.geometry.dispose();
      props.dispose();
      signals.dispose();
      boards.dispose();
      materials.dispose();
      textures.dispose();
      shade.dispose();
      root.clear();
    },
  };
};
