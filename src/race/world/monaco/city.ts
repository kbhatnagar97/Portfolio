// The generic city: street walls along every section, the packed hillsides behind them, and a low detail blanket over
// the hills beyond. Layout runs in load jobs, one per chunk of track, and registers every building with the shade so
// facades, the road and the car share one set of building shadows.
import {
  BoxGeometry,
  Color,
  Group,
  Matrix4,
  MeshStandardMaterial,
  Quaternion,
  Vector3,
  type Object3D,
} from 'three';
import type { IBuildJob, ITrack, TSectionId } from '../../contracts';
import { CASINO_S } from '../../track/monaco/data';
import { createChunkedMesh, createPackedMesh, packLoose, type IChunkSet, type IExtra } from './chunks';
import { createBuildingGeometry, facadeHeight, facadeStyle, PLASTER_LINEAR, STOREY, STYLE, type IFacades } from './facade';
import type { IFarBand } from '../far';
import { slicedJobs } from '../jobs';
import { fbm2 } from './noise';
import { createRandom, type TRandom } from '../random';
import type { IShade } from './shade';
import { CITY_BOUNDS, ROCK, pointInPolygon, type ISite, type ITrackNear } from './site';
import { SUN_DIRECTION, withSunVisibility } from './sun';

const OCCUPANCY_CELL = 2;
const GAP = 1.2; // the narrowest gap kept between two buildings that are not one terrace
const FILL_SPACING = 23;
const CASINO_PLATEAU_M = 130; // the ornate blocks round Casino Square
const FRONT_CLEARANCE = 14; // the fill keeps this far from any barrier, which belongs to the street walls
const BLANKET_CENTRE = new Vector3(250, 0, -300);
const BLANKET_RADIUS = 3600;
const BLANKET_SPACING = 40;

// GDD 14.4 facade colours, plus the paler variants seen across the hillsides (linear after conversion below). The
// post war towers are mostly white and pale cream; the ochres and terracottas belong to the older blocks.
const PALETTE = ['#e9dcc0', '#d9b36c', '#e3a58e', '#c46b4b', '#f1efe9', '#eadfb4', '#efd2c0', '#dcc9a6', '#d8d4cc', '#e6c48a'];
const TOWER_PALETTE = ['#f1efe9', '#e9dcc0', '#eadfb4', '#efd2c0', '#d8d4cc', '#e6dccb'];

type TSide = 1 | -1; // 1 the driver's left, -1 the right

interface IStreet {
  readonly setback: number; // barrier face to building face
  readonly floors: readonly [number, number];
  readonly upper: readonly number[]; // facade styles, repeated for weight
  readonly gap: number; // chance of an opening between two buildings
}

const CLASSIC = STYLE.classic;
const MODERN = STYLE.modern;
const ORNATE = STYLE.ornate;
const TERRACE = STYLE.terrace;

// Street walls per section and side (monaco.md 5). Missing sides are open: water, pits, pool or landmarks.
const STREETS: Partial<Record<TSectionId, { left?: IStreet; right?: IStreet }>> = {
  'start-straight': { left: { setback: 24, floors: [6, 9], upper: [CLASSIC, CLASSIC, MODERN], gap: 0.08 } },
  'sainte-devote': {
    left: { setback: 6, floors: [7, 11], upper: [MODERN, CLASSIC], gap: 0.1 },
    right: { setback: 7, floors: [5, 8], upper: [CLASSIC, MODERN], gap: 0.15 },
  },
  'beau-rivage-climb': {
    left: { setback: 4, floors: [8, 13], upper: [MODERN, CLASSIC, MODERN, TERRACE], gap: 0.05 },
    right: { setback: 5, floors: [3, 7], upper: [CLASSIC, MODERN], gap: 0.35 },
  },
  'massenet-casino': {
    left: { setback: 6, floors: [4, 6], upper: [ORNATE, CLASSIC], gap: 0.2 },
    right: { setback: 7, floors: [4, 7], upper: [ORNATE, ORNATE, CLASSIC], gap: 0.15 },
  },
  'descent-to-mirabeau': {
    left: { setback: 4, floors: [7, 12], upper: [MODERN, TERRACE, CLASSIC], gap: 0.1 },
    right: { setback: 4, floors: [6, 11], upper: [MODERN, CLASSIC], gap: 0.12 },
  },
  'hairpin-lower-mirabeau': {
    left: { setback: 6, floors: [5, 10], upper: [MODERN, TERRACE], gap: 0.15 },
    right: { setback: 7, floors: [5, 9], upper: [MODERN, CLASSIC], gap: 0.2 },
  },
  portier: { right: { setback: 6, floors: [10, 17], upper: [MODERN, TERRACE], gap: 0.12 } },
  'harbour-tabac': { right: { setback: 12, floors: [6, 10], upper: [CLASSIC, MODERN, CLASSIC], gap: 0.1 } },
  'rascasse-noghes': { right: { setback: 9, floors: [4, 7], upper: [CLASSIC, CLASSIC, MODERN], gap: 0.15 } },
};

// Sides where nothing generic stands near the track: the pits and pool block, the seafront, the harbour quays.
const OPEN: readonly { readonly id: TSectionId; readonly side: TSide; readonly reach: number }[] = [
  { id: 'start-straight', side: -1, reach: 140 },
  { id: 'swimming-pool', side: -1, reach: 140 },
  { id: 'swimming-pool', side: 1, reach: 140 },
  { id: 'harbour-tabac', side: 1, reach: 200 },
  { id: 'tunnel', side: 1, reach: 80 },
  { id: 'portier', side: 1, reach: 120 },
  { id: 'rascasse-noghes', side: 1, reach: 60 },
];

export interface IBuilding {
  readonly x: number;
  readonly z: number;
  readonly yaw: number; // the street face is local +Z
  readonly width: number;
  readonly depth: number;
  readonly base: number;
  readonly height: number; // walls only
  readonly roof: number; // hip roof height, 0 for flat
  readonly upper: number;
  readonly street: number;
  readonly seed: number;
  readonly colour: Color;
  readonly chunk: number;
  readonly priority: number; // metres from the nearest barrier
  readonly front: boolean; // a street wall building, which gets awnings and balconies
  shade: number; // height above base below which the sunny walls are in shade
}

export interface ICityDeps {
  readonly track: ITrack;
  readonly site: ISite;
  readonly shade: IShade;
  readonly facades: IFacades;
  readonly chunks: IChunkSet;
  readonly reach: { value: number }; // fade uniform shared by the detail materials
  readonly isReserved: (x: number, z: number) => boolean; // landmark ground
  readonly band: IFarBand;
}

export interface ICity {
  readonly near: Object3D; // main scene
  readonly far: Object3D; // far band: the far copy of the city and the hillside blanket
  readonly buildings: readonly IBuilding[]; // every building laid out so far
  layoutJobs(): IBuildJob[]; // street walls and hillsides, registering shade boxes
  finishJobs(): IBuildJob[]; // after the shade grid: shade lines, details and GPU arrays
  show(visible: Uint8Array, density: number): void;
  dispose(): void;
}

const linearColour = (hex: string, random: TRandom) => {
  const colour = new Color(hex);
  const vary = 0.94 + random() * 0.1;
  return colour.multiplyScalar(vary / PLASTER_LINEAR);
};

const pick = <T>(random: TRandom, items: readonly T[]) => items[Math.floor(random() * items.length)];

const colourFor = (upper: number, random: TRandom) => linearColour(pick(random, upper === MODERN || upper === TERRACE ? TOWER_PALETTE : PALETTE), random);

export const createCity = (deps: ICityDeps): ICity => {
  const { track, site, shade, facades, chunks, isReserved } = deps;
  const { tables } = track;
  const casino = track.toWorld(CASINO_S, 0, new Vector3());
  const random = createRandom(1931);
  const buildings: IBuilding[] = [];
  const blanket: { matrix: Matrix4; colour: Color; extras: number[] }[] = [];

  // occupancy of the detailed grid, 2 m cells
  const cols = Math.ceil((CITY_BOUNDS.maxX - CITY_BOUNDS.minX) / OCCUPANCY_CELL);
  const rows = Math.ceil((CITY_BOUNDS.maxZ - CITY_BOUNDS.minZ) / OCCUPANCY_CELL);
  const taken = new Uint8Array(cols * rows);

  const sectionOf = (s: number): TSectionId => {
    for (const section of track.sections) {
      const span = (section.to - section.from + track.length) % track.length;
      if ((s - section.from + track.length) % track.length < span) return section.id;
    }
    return 'start-straight';
  };

  const near: ITrackNear = { s: 0, d: 0, clearance: 0 };
  const isOpen = (probe: ITrackNear) => {
    const id = sectionOf(probe.s);
    const side = probe.d > 0 ? 1 : -1;
    return OPEN.some((open) => open.id === id && open.side === side && probe.clearance < open.reach);
  };

  // Walks a footprint's cells (grown by half the gap); mark false only tests.
  const footprint = (x: number, z: number, yaw: number, width: number, depth: number, mark: boolean) => {
    const c = Math.cos(yaw);
    const s = Math.sin(yaw);
    const hw = width / 2 + GAP / 2;
    const hd = depth / 2 + GAP / 2;
    const extent = Math.hypot(hw, hd);
    const i0 = Math.max(0, Math.floor((x - extent - CITY_BOUNDS.minX) / OCCUPANCY_CELL));
    const i1 = Math.min(cols - 1, Math.floor((x + extent - CITY_BOUNDS.minX) / OCCUPANCY_CELL));
    const j0 = Math.max(0, Math.floor((z - extent - CITY_BOUNDS.minZ) / OCCUPANCY_CELL));
    const j1 = Math.min(rows - 1, Math.floor((z + extent - CITY_BOUNDS.minZ) / OCCUPANCY_CELL));
    for (let j = j0; j <= j1; j++) {
      const pz = CITY_BOUNDS.minZ + (j + 0.5) * OCCUPANCY_CELL - z;
      for (let i = i0; i <= i1; i++) {
        const px = CITY_BOUNDS.minX + (i + 0.5) * OCCUPANCY_CELL - x;
        if (Math.abs(px * c - pz * s) > hw || Math.abs(px * s + pz * c) > hd) continue;
        if (mark) taken[j * cols + i] = 1;
        else if (taken[j * cols + i]) return false;
      }
    }
    return true;
  };

  // Every probe point of the footprint must be dry, unreserved, off the street and inside the grid.
  const fits = (x: number, z: number, yaw: number, width: number, depth: number, minClearance: number) => {
    const c = Math.cos(yaw);
    const s = Math.sin(yaw);
    const stepsX = Math.max(2, Math.ceil(width / 6));
    const stepsZ = Math.max(2, Math.ceil(depth / 6));
    for (let a = 0; a <= stepsX; a++) {
      for (let b = 0; b <= stepsZ; b++) {
        const lx = (a / stepsX - 0.5) * width;
        const lz = (b / stepsZ - 0.5) * depth;
        const px = x + lx * c + lz * s;
        const pz = z - lx * s + lz * c;
        if (!site.inCity(px, pz) || site.isWater(px, pz) || isReserved(px, pz)) return false;
        site.near(px, pz, near);
        if (near.clearance < minClearance || isOpen(near)) return false;
      }
    }
    return footprint(x, z, yaw, width, depth, false);
  };

  const groundRange = (x: number, z: number, yaw: number, width: number, depth: number) => {
    const c = Math.cos(yaw);
    const s = Math.sin(yaw);
    let low = Infinity;
    let high = -Infinity;
    for (const [lx, lz] of [[-0.5, -0.5], [0.5, -0.5], [-0.5, 0.5], [0.5, 0.5], [0, 0]]) {
      const g = site.ground(x + lx * width * c + lz * depth * s, z - lx * width * s + lz * depth * c);
      low = Math.min(low, g);
      high = Math.max(high, g);
    }
    return [low, high] as const;
  };

  const place = (b: Omit<IBuilding, 'shade'>) => {
    footprint(b.x, b.z, b.yaw, b.width, b.depth, true);
    buildings.push({ ...b, shade: 0 });
    shade.addBox(b.x, b.z, b.yaw, b.width, b.depth, b.base, b.base + b.height + b.roof * 0.6);
    chunks.include(b.chunk, b.x, b.base + b.height / 2, b.z, Math.hypot(b.width, b.depth, b.height) / 2);
  };

  // Hip roofs on lower classic and ornate buildings, as on the older streets.
  const roofFor = (upper: number, floors: number, width: number, depth: number) =>
    (upper === CLASSIC || upper === ORNATE) && floors <= 7 && random() < 0.45 ? Math.min(width, depth) * 0.26 : 0;

  // Street walls along both sides of one chunk of track.
  const frontage = (chunk: number) => {
    const from = chunk * 150;
    const to = Math.min(track.length, from + 150);
    for (const side of [1, -1] as const) {
      let s = from;
      while (s < to) {
        const id = sectionOf(s);
        const street = STREETS[id]?.[side === 1 ? 'left' : 'right'];
        if (!street || id === 'tunnel') {
          s += 8;
          continue;
        }
        if (random() < street.gap) {
          s += 5 + random() * 10;
          continue;
        }
        let width = 16 + random() * 14;
        let placed = false;
        for (let attempt = 0; attempt < 2 && !placed; attempt++) {
          const centreS = track.wrap(s + width / 2);
          const i = Math.floor(centreS);
          const heading = tables.heading[i];
          const depth = 14 + random() * 9;
          const setback = street.setback + random() * 2;
          const offset = (side === 1 ? tables.wallLeft[i] : tables.wallRight[i]) + setback + depth / 2;
          const x = tables.x[i] - side * offset * Math.cos(heading);
          const z = tables.z[i] + side * offset * Math.sin(heading);
          const yaw = Math.atan2(side * Math.cos(heading), -side * Math.sin(heading));
          if (fits(x, z, yaw, width, depth, setback - 1.5)) {
            const floors = street.floors[0] + Math.floor(random() * (street.floors[1] - street.floors[0] + 1));
            const upper = pick(random, street.upper);
            const [low] = groundRange(x, z, yaw, width, depth);
            const front = Math.min(low, site.ground(x + Math.sin(yaw) * depth * 0.5, z + Math.cos(yaw) * depth * 0.5));
            place({
              x,
              z,
              yaw,
              width,
              depth,
              base: front - 0.3,
              height: facadeHeight(floors),
              roof: roofFor(upper, floors, width, depth),
              upper,
              street: random() < 0.75 ? STYLE.shops : STYLE.lobby,
              seed: random(),
              colour: colourFor(upper, random),
              chunk,
              priority: setback,
              front: true,
            });
            placed = true;
          } else {
            width *= 0.6;
          }
        }
        s += placed ? width + 0.4 + random() * 1.2 : 6;
      }
    }
  };

  // The hillsides: a jittered grid of blocks turned to the nearest street, or along the slope far from it.
  const floorsAt = (x: number, z: number) => {
    if (pointInPolygon(x, z, ROCK)) return [2, 4, CLASSIC] as const; // the old town on the Rock
    if (Math.hypot(x - casino.x, z - casino.z) < CASINO_PLATEAU_M) return [4, 7, ORNATE] as const;
    if (x > 720) return [9, 20, MODERN] as const; // the eastern towers
    if (z < -250 && x > 200) return [6, 12, MODERN] as const; // Monte Carlo
    if (x < -250) return [4, 8, CLASSIC] as const; // the western slopes
    return [5, 10, CLASSIC] as const; // La Condamine
  };

  const fillRows = Math.ceil((CITY_BOUNDS.maxZ - CITY_BOUNDS.minZ) / FILL_SPACING);
  const fillCols = Math.ceil((CITY_BOUNDS.maxX - CITY_BOUNDS.minX) / FILL_SPACING);
  const fill = (fromRow: number, toRow: number) => {
    for (let row = fromRow; row < toRow; row++) {
      for (let col = 0; col < fillCols; col++) {
        const x = CITY_BOUNDS.minX + (col + 0.2 + random() * 0.6) * FILL_SPACING;
        const z = CITY_BOUNDS.minZ + (row + 0.2 + random() * 0.6) * FILL_SPACING;
        if (x < -200 && z > 470) continue; // Fontvieille, behind the Rock: drawn by the far blanket
        if (z > 600 || !site.inCity(x, z) || site.isWater(x, z)) continue;
        site.near(x, z, near);
        if (near.clearance < FRONT_CLEARANCE + 4) continue;
        if (random() < 0.12) continue; // gardens and squares
        const nearS = near.s;
        const clearance = near.clearance;
        let yaw: number;
        if (clearance < 160) {
          const heading = tables.heading[Math.floor(nearS)];
          yaw = Math.atan2(Math.cos(heading), -Math.sin(heading)) + (near.d > 0 ? 0 : Math.PI);
        } else {
          // along the contour: the street face looks down the slope
          const gx = site.ground(x + 4, z) - site.ground(x - 4, z);
          const gz = site.ground(x, z + 4) - site.ground(x, z - 4);
          yaw = Math.hypot(gx, gz) > 0.4 ? Math.atan2(-gx, -gz) : random() * Math.PI;
        }
        const [minFloors, maxFloors, style] = floorsAt(x, z);
        const tall = style === MODERN && random() < 0.15;
        const width = (tall ? 18 : 13) + random() * 11;
        const depth = (tall ? 16 : 11) + random() * 9;
        if (!fits(x, z, yaw, width, depth, FRONT_CLEARANCE)) continue;
        const floors = minFloors + Math.floor(random() * (maxFloors - minFloors + 1)) + (tall ? 5 : 0);
        const upper = style === CLASSIC && random() < 0.3 ? MODERN : style === MODERN && random() < 0.25 ? TERRACE : style;
        const [low, high] = groundRange(x, z, yaw, width, depth);
        place({
          x,
          z,
          yaw,
          width,
          depth,
          base: low - 0.5,
          height: facadeHeight(floors) + Math.min(12, high - low),
          roof: pointInPolygon(x, z, ROCK) ? Math.min(width, depth) * 0.26 : roofFor(upper, floors, width, depth),
          upper,
          street: random() < 0.5 ? STYLE.lobby : random() < 0.6 ? STYLE.shops : STYLE.plain,
          seed: random(),
          colour: colourFor(upper, random),
          chunk: chunks.chunkOf(nearS),
          priority: clearance,
          front: false,
        });
      }
    }
  };

  // Low detail blocks over the hills beyond the grid, thinning with distance (monaco.md 6.4).
  const blanketCols = Math.ceil((2 * BLANKET_RADIUS) / BLANKET_SPACING);
  const blanketRows = blanketCols;
  const matrix = new Matrix4();
  const rotation = new Quaternion();
  const position = new Vector3();
  const scale = new Vector3();
  const up = new Vector3(0, 1, 0);
  const spreadBlanket = (fromRow: number, toRow: number) => {
    for (let row = fromRow; row < toRow; row++) {
      for (let col = 0; col < blanketCols; col++) {
        const x = BLANKET_CENTRE.x - BLANKET_RADIUS + (col + random()) * BLANKET_SPACING;
        const z = BLANKET_CENTRE.z - BLANKET_RADIUS + (row + random()) * BLANKET_SPACING;
        const distance = Math.hypot(x - BLANKET_CENTRE.x, z - BLANKET_CENTRE.z);
        if (distance > BLANKET_RADIUS || random() > Math.exp(-distance / 1700) * 1.4) continue;
        const fontvieille = x < -200 && z > 470 && !pointInPolygon(x, z, ROCK);
        if (site.inCity(x, z) && !fontvieille) continue;
        if (fbm2(x / 300, z / 300, 2) < 0.38 || site.coast(x, z) < 15) continue; // the coast is negative over water
        const ground = site.ground(x, z);
        const slope = 2 * (Math.abs(site.ground(x + 6, z) - ground) + Math.abs(site.ground(x, z + 6) - ground));
        if (ground > 480 || slope > 9) continue;
        const floors = 2 + Math.floor(random() * (fontvieille ? 12 : 6));
        const width = 10 + random() * 14;
        const depth = 9 + random() * 10;
        const height = facadeHeight(floors);
        rotation.setFromAxisAngle(up, random() * Math.PI);
        position.set(x, ground - 2, z);
        scale.set(width, height + 2, depth);
        matrix.compose(position, rotation, scale);
        blanket.push({
          matrix: matrix.clone(),
          colour: linearColour(pick(random, PALETTE), random),
          extras: [facadeStyle(random() < 0.6 ? CLASSIC : MODERN, STYLE.lobby), random(), 0, random() < 0.3 ? Math.min(width, depth) * 0.25 : 0],
        });
      }
    }
  };

  // After the shade grid exists: the height of each building's sunny walls that the street's shadow covers.
  const shadeLines = (from: number, to: number) => {
    for (let n = from; n < to; n++) {
      const b = buildings[n];
      const c = Math.cos(b.yaw);
      const s = Math.sin(b.yaw);
      let best = -1;
      let line = 0;
      // the four walls' outward normals: local +Z, -Z, +X, -X
      for (const [nx, nz, half, along] of [[s, c, b.depth, b.width], [-s, -c, b.depth, b.width], [c, -s, b.width, b.depth], [-c, s, b.width, b.depth]]) {
        const facing = nx * SUN_DIRECTION.x + nz * SUN_DIRECTION.z;
        if (facing <= best) continue;
        best = facing;
        const wx = b.x + (nx * half) / 2;
        const wz = b.z + (nz * half) / 2;
        const tx = -nz;
        const tz = nx;
        const samples = [-0.3, 0, 0.3].map((k) => shade.shadeLine(wx + tx * along * k, wz + tz * along * k, nx, nz, b.base, b.base + b.height));
        samples.sort((m, k) => m - k);
        line = samples[1];
      }
      b.shade = line;
    }
  };

  // Near meshes: buildings plus details, both compacted by chunk.
  const facadeExtras: readonly IExtra[] = [{ name: 'aFacade', size: 4 }];
  const buildingsNear = createChunkedMesh(createBuildingGeometry(), facades.near, facadeExtras);
  const detailMaterial = withSunVisibility(new MeshStandardMaterial({ roughness: 0.7, metalness: 0 }), 'city-detail', { reach: deps.reach });
  const detailGeometry = new BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
  // a detail on a wall never shows its face against the wall: a sixth of the city's most numerous triangles
  const wallGeometry = detailGeometry.clone().setIndex(Array.from(detailGeometry.getIndex()!.array.subarray(0, 30)));
  const details = createChunkedMesh(wallGeometry, detailMaterial, [{ name: 'sunVisibility', size: 1 }]);
  const roofDetails = createChunkedMesh(detailGeometry, detailMaterial, [{ name: 'sunVisibility', size: 1 }]);
  const nearGroup = new Group();
  nearGroup.add(buildingsNear.mesh, details.mesh, roofDetails.mesh);
  const farGroup = new Group();
  let farMesh: ReturnType<typeof createPackedMesh> | null = null;
  let farFixed = 0; // the far copy's instances that stay on every tier: the near buildings, collapsed when in reach
  let farDensity = 1;
  // Below Medium's share the details thin faster than their buildings (balcony slabs are the city's most numerous
  // triangles) and the blanket beyond the hills, one packed mesh, gives up its far half.
  const thinned = (density: number) => density * Math.min(1, density / 0.6);
  const showFar = () => {
    if (farMesh) farMesh.count = farFixed + Math.ceil((farMesh.instanceMatrix.count - farFixed) * (farDensity < 0.5 ? 0.5 : 1));
  };

  const detail = (b: IBuilding, lx: number, ly: number, lz: number, w: number, h: number, d: number, colour: Color, priority: number) => {
    const c = Math.cos(b.yaw);
    const s = Math.sin(b.yaw);
    position.set(b.x + lx * c + lz * s, b.base + ly, b.z - lx * s + lz * c);
    rotation.setFromAxisAngle(up, b.yaw);
    scale.set(w, h, d);
    matrix.compose(position, rotation, scale);
    const sun = shade.visibility(position.x, position.y + h, position.z);
    // anything standing on the roof is seen from every side, so it keeps the closed box
    (ly >= b.height ? roofDetails : details).add(b.chunk, priority, matrix, colour, [sun]);
  };

  const AWNINGS = ['#2d6fb6', '#e07b2d', '#e9e4d8', '#3d7f6e', '#2d6fb6', '#9b2f2f'].map((hex) => new Color(hex));
  const WHITE = new Color('#f2f0ea');
  const STONE = new Color('#e2dccd');
  const PLANT = new Color('#b9b6ae');
  const addDetails = (from: number, to: number) => {
    for (let n = from; n < to; n++) {
      const b = buildings[n];
      const random2 = createRandom(Math.floor(b.seed * 1e6));
      const front = b.depth / 2;
      const floors = Math.round((b.height - facadeHeight(0)) / STOREY);
      if (b.front && (b.upper === CLASSIC || b.upper === ORNATE)) {
        detail(b, 0, b.height - 0.95, front + 0.2, b.width + 0.5, 0.32, 0.5, STONE, b.priority); // cornice
        detail(b, 0, 4.2, front + 0.1, b.width + 0.2, 0.22, 0.25, STONE, b.priority + 1); // first floor string course
      }
      if (b.upper === MODERN || b.upper === TERRACE) {
        const deep = b.upper === TERRACE ? 2.2 : 1.3;
        for (let f = 0; f < floors; f++) {
          const y = facadeHeight(0) - 0.9 + f * STOREY + 0.05;
          detail(b, 0, y, front + deep / 2, b.width - 0.6, 0.2, deep, WHITE, b.priority + f * 0.1);
          if (b.front || f % 2 === 0) detail(b, 0, y + 0.2, front + deep - 0.03, b.width - 0.6, 1.0, 0.06, b.upper === TERRACE ? WHITE : PLANT, b.priority + 2);
        }
      }
      if (b.front && b.street === STYLE.shops) {
        const count = Math.max(1, Math.floor(b.width / 7));
        for (let k = 0; k < count; k++) {
          if (random2() < 0.35) continue;
          const lx = (k + 0.5) / count * b.width - b.width / 2;
          const colour = AWNINGS[Math.floor(random2() * AWNINGS.length)];
          detail(b, lx, 3.1, front + 0.8, Math.min(5.5, b.width / count - 0.6), 0.18, 1.6, colour, b.priority + 3);
        }
      }
      if (b.roof === 0 && random2() < 0.7) {
        detail(b, (random2() - 0.5) * b.width * 0.4, b.height, (random2() - 0.5) * b.depth * 0.4, 3 + random2() * 3, 2.4, 3 + random2() * 2, PLANT, b.priority + 50);
      }
    }
  };

  const addNear = (from: number, to: number) => {
    for (let n = from; n < to; n++) {
      const b = buildings[n];
      position.set(b.x, b.base, b.z);
      rotation.setFromAxisAngle(up, b.yaw);
      scale.set(b.width, b.height, b.depth);
      matrix.compose(position, rotation, scale);
      buildingsNear.add(b.chunk, b.priority, matrix, b.colour, [facadeStyle(b.upper, b.street), b.seed, b.shade, b.roof]);
    }
  };
  const buildFar = () => {
    // nearest the city first, so a tier that draws fewer gives up the far end of the blanket
    const distance = (item: { matrix: Matrix4 }) => Math.hypot(item.matrix.elements[12] - BLANKET_CENTRE.x, item.matrix.elements[14] - BLANKET_CENTRE.z);
    blanket.sort((a, b) => distance(a) - distance(b));
    const loose = packLoose(blanket, facadeExtras, 2);
    farFixed = buildingsNear.packed!.count;
    farMesh = createPackedMesh(createBuildingGeometry(), facades.far, [buildingsNear.packed!, loose], facadeExtras);
    deps.band.add(farMesh);
    farGroup.add(farMesh);
    showFar();
  };

  return {
    near: nearGroup,
    far: farGroup,
    buildings,
    layoutJobs: () => [
      ...Array.from({ length: chunks.count }, (_, chunk) => ({ label: 'streets', weight: 2, run: () => frontage(chunk) })),
      ...slicedJobs('hillsides', 64, fillRows, fill),
      ...slicedJobs('hillsides', 80, blanketRows, spreadBlanket),
    ],
    finishJobs: () => [
      ...slicedJobs('facades', 64, () => buildings.length, shadeLines),
      ...slicedJobs('facades', 32, () => buildings.length, addDetails),
      ...slicedJobs('facades', 16, () => buildings.length, addNear),
      ...buildingsNear.sealJobs('facades', 2),
      ...details.sealJobs('facades', 8),
      ...roofDetails.sealJobs('facades', 1),
      { label: 'facades', weight: 1, run: buildFar },
    ],
    show(visible, density) {
      buildingsNear.show(visible, density);
      details.show(visible, thinned(density));
      roofDetails.show(visible, thinned(density));
      if (density !== farDensity) {
        farDensity = density;
        showFar();
      }
    },
    dispose() {
      buildingsNear.mesh.geometry.dispose();
      buildingsNear.dispose();
      details.dispose();
      roofDetails.dispose();
      wallGeometry.dispose();
      detailGeometry.dispose();
      detailMaterial.dispose();
      farMesh?.geometry.dispose();
      farMesh?.dispose();
    },
  };
};
