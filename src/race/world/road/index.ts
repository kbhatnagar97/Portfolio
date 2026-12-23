// Three lap long ribbons, each drawn as at most two runs of visible chunks, plus the lamps and panels: 8 draws at most.
import { Frustum, Group, Matrix4, Mesh, Sphere, Vector3, type BufferAttribute, type Material, type Object3D, type PerspectiveCamera } from 'three';
import type { IBuildJob, IGpuResident, ITier, IWorldDeps, TPanelSignal } from '../../contracts';
import { VIEW_LAYER } from '../surface';
import { createLayout, FENCE_LAYOUT, PIECE_M, ROAD_LAYOUT, SOLID_LAYOUT, type IPieceBuild } from './layout';
import { createRoadMaterials } from './materials';
import { startJoin, type IJoin, type IJoined } from './part';
import { shadeJobs, type TSunAt } from './shade';
import { createSignals } from './signals';
import { timedJobs } from './slices';
import { createRoadTextures } from './textures';

export interface IRoad extends IGpuResident {
  readonly root: Object3D; // createWorld adds it to world.scene
  jobs(): IBuildJob[]; // pieces nearest the grid first, each under about 4 ms on a mid phone
  /** Bakes every vertex's floodlight pool visibility (0..1) from the world's sunAt; run after the road's own jobs. */
  shadeJobs(sunAt: TSunAt): IBuildJob[];
  update(camera: PerspectiveCamera, timeS: number): void; // the camera's own speed (kerb stripes, sheen), then chunk visibility; no allocation
  setTier(tier: ITier): void; // never compiles a shader
  setStartLights(lit: number): void; // 0..5 red lamps lit on the gantry, -1 all dark after lights out
  signal(kind: TPanelSignal): void; // marshal light panels
}

const CHUNK_M = 150;
const SPEED_RESPONSE_S = 0.25;
const TELEPORT_M = 50; // a camera cut, not driving: the speed estimate starts again from rest
const MAX_RUNS = 2;
const PIECES_PER_CHUNK = CHUNK_M / PIECE_M;
const JOIN_JOBS = 6; // the three ribbons fill over this many load jobs
// each ribbon's piece part and vertex layout; its megabytes of arrays are allocated one ribbon per load job
const RIBBONS = [['road', ROAD_LAYOUT], ['solid', SOLID_LAYOUT], ['fence', FENCE_LAYOUT]] as const;
const TEXTURE_SLOTS = 24; // timed jobs for the asphalt and fence maps: about 6 on a desktop, the rest on slow phones

interface IGroup {
  start: number;
  count: number;
  materialIndex: number;
}

interface IRibbon {
  readonly mesh: Mesh;
  readonly ground: boolean; // the asphalt ribbon, whose points all lie on the ground
  readonly from: Int32Array; // first index of each chunk
  readonly to: Int32Array; // end of each chunk's indices
  readonly slots: readonly [IGroup, IGroup];
  readonly lists: readonly [IGroup[], IGroup[], IGroup[]]; // the groups to draw with 0, 1 or 2 runs
}

export const createRoad = (deps: IWorldDeps): IRoad => {
  const { track, renderer, load } = deps;
  let tier = deps.tier;
  const layout = createLayout(track);
  const chunkCount = Math.ceil(track.length / CHUNK_M);
  const pieceCount = Math.ceil(track.length / PIECE_M);
  const pieces: (IPieceBuild | null)[] = new Array<IPieceBuild | null>(pieceCount).fill(null);
  const textures = createRoadTextures(load.anisotropy);
  const materials = createRoadMaterials(textures, track.length);
  const signals = createSignals(layout, materials.glow);
  const root = new Group();
  root.name = 'road';
  root.add(signals.root);
  const ribbons: IRibbon[] = [];
  const spheres = new Float32Array(chunkCount * 4);
  const lap = new Sphere(); // every ribbon's bounds; the ribbons are culled by chunk here, so it only spares a scan
  let joins: IJoin[] = [];

  const built = () =>
    pieces.map((piece) => {
      if (!piece) throw new Error('road piece missing');
      return piece;
    });

  /** A bounding sphere of some pieces, as centre x, y, z and radius. */
  const around = (some: readonly IPieceBuild[]) => {
    const lo = [0, 1, 2].map((k) => Math.min(...some.map((piece) => piece.min[k])));
    const hi = [0, 1, 2].map((k) => Math.max(...some.map((piece) => piece.max[k])));
    return [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2, Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 2 + 1];
  };

  const bound = () => {
    const all = built();
    for (let c = 0; c < chunkCount; c++) spheres.set(around(all.slice(c * PIECES_PER_CHUNK, (c + 1) * PIECES_PER_CHUNK)), c * 4);
    const [x, y, z, r] = around(all);
    lap.center.set(x, y, z);
    lap.radius = r;
  };

  const addRibbon = (joined: IJoined, material: Material, ground: boolean) => {
    joined.geometry.boundingSphere = lap.clone();
    const from = new Int32Array(chunkCount);
    const to = new Int32Array(chunkCount);
    for (let c = 0; c < chunkCount; c++) {
      const last = Math.min(pieceCount, (c + 1) * PIECES_PER_CHUNK) - 1;
      from[c] = joined.starts[c * PIECES_PER_CHUNK];
      to[c] = joined.starts[last] + joined.counts[last];
    }
    joined.geometry.groups = [];
    const mesh = new Mesh(joined.geometry, [material]);
    mesh.frustumCulled = false; // chunk runs are culled here
    mesh.receiveShadow = true;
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
  const seen = new Uint8Array(chunkCount);
  const runFrom = new Int32Array(chunkCount);
  const runTo = new Int32Array(chunkCount);

  // nearest the grid first: pieces from both ends of the lap toward its middle
  const order = Array.from({ length: pieceCount }, (_, k) => (k % 2 === 0 ? k / 2 : pieceCount - (k + 1) / 2));

  return {
    root,
    jobs: () => [
      ...timedJobs('road', TEXTURE_SLOTS, 0.2, () => textures.tasks(renderer)),
      ...order.map((p) => ({
        label: 'road',
        weight: 0.5,
        run: () => {
          pieces[p] = layout.buildPiece(p * PIECE_M, Math.min(track.length, (p + 1) * PIECE_M));
        },
      })),
      ...RIBBONS.map(([part, vertexLayout], r) => ({
        label: 'road',
        weight: 1,
        run: () => {
          if (r === 0) bound();
          joins[r] = startJoin(built().map((piece) => piece[part]), vertexLayout);
        },
      })),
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
          addRibbon(road.joined, materials.road, true);
          addRibbon(solid.joined, materials.solid, false);
          addRibbon(fence.joined, materials.fence, false);
          pieces.fill(null);
          joins = [];
        },
      },
    ],
    shadeJobs: (sunAt) =>
      shadeJobs(sunAt, () =>
        ribbons.map((ribbon) => ({
          points: ribbon.mesh.geometry.getAttribute('aTrack') as BufferAttribute,
          out: ribbon.mesh.geometry.getAttribute('aSun') as BufferAttribute,
          ground: ribbon.ground,
        })),
      ),
    update(camera, timeS) {
      // the camera's own speed, so kerb stripes and the sheen settle at speed without a seam change
      const dt = timeS - clock;
      if (dt > 0) {
        const moved = camera.position.distanceTo(eye);
        speed = moved > TELEPORT_M ? 0 : speed + (moved / dt - speed) * Math.min(1, dt / SPEED_RESPONSE_S);
      }
      clock = timeS;
      eye.copy(camera.position);
      materials.uniforms.uSpeed.value = speed;
      if (ribbons.length < 3) return;

      camera.updateMatrixWorld();
      frustum.setFromProjectionMatrix(viewProjection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
      for (let c = 0; c < chunkCount; c++) {
        sphere.center.set(spheres[c * 4], spheres[c * 4 + 1], spheres[c * 4 + 2]);
        sphere.radius = spheres[c * 4 + 3];
        seen[c] = sphere.distanceToPoint(camera.position) < tier.far && frustum.intersectsSphere(sphere) ? 1 : 0;
      }
      let runs = 0;
      for (let c = 0; c < chunkCount; c++) {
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
    },
    setStartLights: (lit) => signals.setStartLights(lit),
    signal: (kind) => signals.signal(kind),
    rebuildGpu(next) {
      textures.rebuildGpu(next);
    },
    dispose() {
      for (const ribbon of ribbons) ribbon.mesh.geometry.dispose();
      signals.dispose();
      materials.dispose();
      textures.dispose();
      root.clear();
    },
  };
};
