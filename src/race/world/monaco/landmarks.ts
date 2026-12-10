// The places a viewer recognises (monaco.md 5): hero buildings, grandstands, the pool, the harbour with its yachts,
// the palace on the Rock, and the planting and street furniture along the lap. Layout jobs place everything and
// reserve its ground so the generic city keeps off; finish jobs bake sunlight into every vertex and instance once
// the shade grid exists, then build one merged mesh per material plus a far copy of the facades.
import { Color, Group, Mesh, MeshStandardMaterial, Vector3, type BufferGeometry } from 'three';
import type { IBuildJob, ITrack } from '../../contracts';
import type { ICanvasTexture } from '../canvas';
import type { IChunkSet } from './chunks';
import { facadeStyle, PLASTER_LINEAR, type IFacades } from './facade';
import type { IFarBand } from '../far';
import { counterClockwise, createBuilder, type IBuilder, type IPaint, type TPoint } from './geometry';
import { HARBOUR } from './harbour';
import { slicedJobs } from '../jobs';
import { HEROES } from './heroes';
import { PLANTING } from './planting';
import { RETAINING } from './retaining';
import { createProps, type IProps } from './props';
import { createRandom, type TRandom } from '../random';
import type { IShade } from './shade';
import { CITY_BOUNDS, rasterize, type IGrid, type ISite } from './site';
import { withSunVisibility } from './sun';

export type TSide = 1 | -1; // 1 the driver's left, -1 the right

/** What the placement modules (heroes, harbour, planting) build with. */
export interface IKit {
  readonly track: ITrack;
  readonly site: ISite;
  readonly shade: IShade;
  readonly props: IProps;
  readonly random: TRandom;
  readonly facade: IBuilder; // walls and roofs in the facade atlas
  readonly matte: IBuilder; // vertex coloured stone, grass, seats, steel
  readonly gloss: IBuilder; // pool water and glass
  point(s: number, d: number): Vector3; // a new road surface point
  heading(s: number): number;
  wall(s: number, side: TSide): number; // barrier face, metres from the centreline
  faceTrack(s: number, side: TSide): number; // yaw that turns local +Z toward the track
  /** Outline following the track from s0 to s1 between |d| near and far on one side, counter clockwise. */
  strip(s0: number, s1: number, side: TSide, near: number, far: number): TPoint[];
  /** Starts a landmark: the facade vertices from here to the next start share one far copy bounding sphere. */
  begin(): void;
  reserve(outline: readonly TPoint[]): void; // keeps the generic city off this ground
  occupied(x: number, z: number): boolean; // reserved by a landmark placed earlier
  garden(outline: readonly TPoint[]): void; // the terrain under it is painted as planted ground
  wallPaint(upper: number, street: number, hex: string): IPaint;
  paint(hex: string): IPaint;
}

export interface ILandmarksDeps {
  readonly track: ITrack;
  readonly site: ISite;
  readonly shade: IShade;
  readonly facades: IFacades;
  readonly chunks: IChunkSet;
  readonly reach: { value: number };
  readonly band: IFarBand;
  readonly anisotropy: number;
}

export interface ILandmarks {
  readonly root: Group; // main scene: merged meshes, their far copy in the band, and the props
  isReserved(x: number, z: number): boolean;
  isGarden(x: number, z: number): boolean;
  layoutJobs(): IBuildJob[];
  finishJobs(): IBuildJob[];
  show(visible: Uint8Array, density: number): void;
  readonly canvases: readonly ICanvasTexture[];
  dispose(): void;
}

const MASK_CELL = 4;
const SUN_PROBE_OFFSET = 0.3; // metres off the surface, so a wall does not shade itself

/** A boolean raster over the city grid, filled from polygons, for constant time lookups. */
const createMask = () => {
  const cols = Math.ceil((CITY_BOUNDS.maxX - CITY_BOUNDS.minX) / MASK_CELL);
  const rows = Math.ceil((CITY_BOUNDS.maxZ - CITY_BOUNDS.minZ) / MASK_CELL);
  const grid: IGrid = { minX: CITY_BOUNDS.minX, minZ: CITY_BOUNDS.minZ, cell: MASK_CELL, cols, rows };
  const cells = new Uint8Array(cols * rows);
  const mark = (k: number) => {
    cells[k] = 1;
  };
  return {
    fill(outline: readonly TPoint[]) {
      let minZ = Infinity;
      let maxZ = -Infinity;
      for (const [, z] of outline) {
        minZ = Math.min(minZ, z);
        maxZ = Math.max(maxZ, z);
      }
      rasterize(outline, grid, Math.floor((minZ - grid.minZ) / MASK_CELL), Math.ceil((maxZ - grid.minZ) / MASK_CELL), mark);
    },
    has(x: number, z: number) {
      const i = Math.floor((x - CITY_BOUNDS.minX) / MASK_CELL);
      const j = Math.floor((z - CITY_BOUNDS.minZ) / MASK_CELL);
      return i >= 0 && j >= 0 && i < cols && j < rows && cells[j * cols + i] === 1;
    },
  };
};

export const createLandmarks = (deps: ILandmarksDeps): ILandmarks => {
  const { track, site, shade, facades, chunks, reach, band } = deps;
  const { tables } = track;
  const root = new Group();
  const props = createProps({ site, shade, chunks, reach, anisotropy: deps.anisotropy });
  root.add(props.root);
  const reserved = createMask();
  const gardens = createMask();
  const facadeExtras = [
    { name: 'aFacade', size: 4 },
    { name: 'aBounds', size: 4 },
  ];
  const sunExtra = [{ name: 'sunVisibility', size: 1 }];
  const builders = { facade: createBuilder(facadeExtras), matte: createBuilder(sunExtra), gloss: createBuilder(sunExtra) };
  const starts: number[] = [];
  const random = createRandom(2718);

  const point = (s: number, d: number) => track.toWorld(track.wrap(s), d, new Vector3());
  const row = (s: number) => Math.min(tables.count - 1, Math.floor(track.wrap(s)));
  const heading = (s: number) => tables.heading[row(s)];
  const kit: IKit = {
    track,
    site,
    shade,
    props,
    random,
    ...builders,
    point,
    heading,
    wall: (s, side) => (side === 1 ? tables.wallLeft[row(s)] : tables.wallRight[row(s)]),
    faceTrack(s, side) {
      const h = heading(s);
      return Math.atan2(side * Math.cos(h), -side * Math.sin(h));
    },
    strip(s0, s1, side, near, far) {
      const steps = Math.max(1, Math.ceil(Math.abs(s1 - s0) / 4));
      const inner: TPoint[] = [];
      const outer: TPoint[] = [];
      for (let k = 0; k <= steps; k++) {
        const s = s0 + ((s1 - s0) * k) / steps;
        const a = point(s, side * near);
        const b = point(s, side * far);
        inner.push([a.x, a.z]);
        outer.push([b.x, b.z]);
      }
      return counterClockwise([...inner, ...outer.reverse()]);
    },
    begin: () => starts.push(builders.facade.vertexCount),
    reserve: (outline) => reserved.fill(outline),
    occupied: (x, z) => reserved.has(x, z),
    garden: (outline) => gardens.fill(outline),
    wallPaint: (upper, street, hex) => ({
      colour: new Color(hex).multiplyScalar(1 / PLASTER_LINEAR),
      extras: [facadeStyle(upper, street), random(), 1, 0, 0, 0, 0, 0],
    }),
    paint: (hex) => ({ colour: new Color(hex), extras: [1] }),
  };

  // finished geometry and meshes
  const materials = {
    matte: withSunVisibility(new MeshStandardMaterial({ vertexColors: true, roughness: 0.82, metalness: 0 }), 'landmark-matte', { reach }),
    gloss: withSunVisibility(new MeshStandardMaterial({ vertexColors: true, roughness: 0.12, metalness: 0 }), 'landmark-gloss', { reach }),
  };
  type TPart = keyof typeof builders;
  const geometries: Partial<Record<TPart, BufferGeometry>> = {};
  const part = (name: TPart) => geometries[name]!;

  // sunlight at every vertex, a little off the surface along its normal
  const probe = new Vector3();
  const bake = (geometry: BufferGeometry, name: string, component: number, from: number, to: number) => {
    const position = geometry.getAttribute('position');
    const normal = geometry.getAttribute('normal');
    const target = geometry.getAttribute(name);
    const values = target.array as Float32Array;
    for (let i = from; i < to; i++) {
      probe.set(position.getX(i), position.getY(i), position.getZ(i));
      probe.x += normal.getX(i) * SUN_PROBE_OFFSET;
      probe.y += normal.getY(i) * SUN_PROBE_OFFSET + 0.05;
      probe.z += normal.getZ(i) * SUN_PROBE_OFFSET;
      values[i * target.itemSize + component] = shade.visibility(probe.x, probe.y, probe.z);
    }
  };
  const bakeJobs = (pick: () => BufferGeometry, name: string, component: number, slices: number): IBuildJob[] =>
    slicedJobs('landmarks', slices, () => pick().getAttribute('position').count, (from, to) => bake(pick(), name, component, from, to));

  // each landmark's bounding sphere, so its far copy collapses as a whole
  const bounds = () => {
    const geometry = part('facade');
    const position = geometry.getAttribute('position');
    const values = geometry.getAttribute('aBounds').array as Float32Array;
    const ends = [...starts.slice(1), position.count];
    starts.forEach((from, k) => {
      const to = ends[k];
      const min = new Vector3(Infinity, Infinity, Infinity);
      const max = new Vector3(-Infinity, -Infinity, -Infinity);
      for (let i = from; i < to; i++) {
        probe.set(position.getX(i), position.getY(i), position.getZ(i));
        min.min(probe);
        max.max(probe);
      }
      const centre = min.clone().add(max).multiplyScalar(0.5);
      const radius = centre.distanceTo(max);
      for (let i = from; i < to; i++) values.set([centre.x, centre.y, centre.z, radius], i * 4);
    });
  };

  const assemble = () => {
    const g = { facade: part('facade'), matte: part('matte'), gloss: part('gloss') };
    const near = new Mesh(g.facade, facades.near);
    const far = new Mesh(g.facade, facades.far);
    band.add(far);
    const matte = new Mesh(g.matte, materials.matte);
    const gloss = new Mesh(g.gloss, materials.gloss);
    for (const mesh of [near, matte, gloss]) mesh.frustumCulled = false; // one mesh spans the whole city
    root.add(near, far, matte, gloss);
  };

  return {
    root,
    isReserved: reserved.has,
    isGarden: gardens.has,
    layoutJobs: () => [
      ...HEROES.map((place) => ({ label: 'landmarks', weight: 1, run: () => place(kit) })),
      ...HARBOUR.map((place) => ({ label: 'harbour', weight: 1, run: () => place(kit) })),
      ...RETAINING.map((place) => ({ label: 'retaining walls', weight: 1, run: () => place(kit) })),
      ...PLANTING.map((place) => ({ label: 'trees', weight: 1, run: () => place(kit) })),
    ],
    finishJobs: () => [
      ...builders.facade.buildJobs('landmarks', 4, (geometry) => (geometries.facade = geometry)),
      ...builders.matte.buildJobs('landmarks', 8, (geometry) => (geometries.matte = geometry)),
      ...builders.gloss.buildJobs('landmarks', 1, (geometry) => (geometries.gloss = geometry)),
      ...bakeJobs(() => part('facade'), 'aFacade', 2, 48),
      ...bakeJobs(() => part('matte'), 'sunVisibility', 0, 192), // about 50,000 vertices
      ...bakeJobs(() => part('gloss'), 'sunVisibility', 0, 12),
      { label: 'landmarks', weight: 1, run: bounds },
      { label: 'landmarks', weight: 1, run: assemble },
      ...props.finishJobs(),
    ],
    show: (visible, density) => props.show(visible, density),
    canvases: props.canvases,
    dispose() {
      props.dispose();
      for (const geometry of Object.values(geometries)) geometry.dispose();
      materials.matte.dispose();
      materials.gloss.dispose();
    },
  };
};
