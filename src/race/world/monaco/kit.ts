// What the placement modules (heroes, harbour, retaining, planting) build with: points and outlines in the track's
// frame, the mesh builders, and the ground they reserve. The lap folds back on itself (the hairpin's legs, the Tabac
// arc inside Sainte Devote), so an outline is cut back wherever another pass of the road comes near. No DOM here: the
// build's clearance audit lays the same landmarks out through this kit.
import { Color, Vector3 } from 'three';
import type { ITrack } from '../../contracts';
import { createCorridor } from '../../clearance/corridor';
import { createRandom, type TRandom } from '../random';
import { facadeStyle, PLASTER_LINEAR } from './facade';
import { counterClockwise, createBuilder, type IBuilder, type IPaint, type TPoint } from './geometry';
import type { IPropPlacer } from './props';
import type { IShade } from './shade';
import { CITY_BOUNDS, rasterize, type IGrid, type ISite } from './site';
import { MASONRY } from './masonry';

export type TSide = 1 | -1; // 1 the driver's left, -1 the right

export const PAVEMENT_WIDTH = 3; // metres of pavement behind every barrier face (notes/track.md)

export interface IKit {
  readonly track: ITrack;
  readonly site: ISite;
  readonly shade: IShade;
  readonly props: IPropPlacer;
  readonly random: TRandom;
  readonly facade: IBuilder; // walls and roofs in the facade atlas
  readonly matte: IBuilder; // vertex coloured stone, grass, seats, steel
  readonly gloss: IBuilder; // pool water and glass
  point(s: number, d: number): Vector3; // a new road surface point
  heading(s: number): number;
  wall(s: number, side: TSide): number; // barrier face, metres from the centreline
  faceTrack(s: number, side: TSide): number; // yaw that turns local +Z toward the track
  /** Metres from (x, z) to the barrier face of any pass of the lap other than the one at ownS; Infinity when none is near. */
  clearance(x: number, z: number, ownS: number): number;
  /** The farthest |d| from near out to far on one side of s that still keeps room metres from every other pass. */
  reach(s: number, side: TSide, near: number, far: number, room: number): number;
  /** Outline to build or plant on: along the track from s0 to s1 between |d| near and far on one side, counter
   * clockwise, its far edge pulled in to leave another pass of the lap its pavement. */
  strip(s0: number, s1: number, side: TSide, near: number, far: number): TPoint[];
  /** The same outline whole, across any other pass: ground to reserve, never to build on. */
  zone(s0: number, s1: number, side: TSide, near: number, far: number): TPoint[];
  /** Starts a landmark: the facade vertices from here to the next start share one far copy bounding sphere. */
  begin(): void;
  reserve(outline: readonly TPoint[]): void; // keeps the generic city off this ground
  occupied(x: number, z: number): boolean; // reserved by a landmark placed earlier
  garden(outline: readonly TPoint[]): void; // the terrain under it is painted as planted ground
  wallPaint(upper: number, street: number, hex: string): IPaint;
  paint(hex: string): IPaint;
}

export interface IKitDeps {
  readonly track: ITrack;
  readonly site: ISite;
  readonly shade: IShade;
  readonly props: IPropPlacer;
}

export interface IKitSet {
  readonly kit: IKit;
  readonly builders: { readonly facade: IBuilder; readonly matte: IBuilder; readonly gloss: IBuilder };
  readonly starts: readonly number[]; // first facade vertex of each landmark, in placement order
  isReserved(x: number, z: number): boolean;
  isGarden(x: number, z: number): boolean;
}

/** A placement under a name of its own: a load job made in a loop or inline has none, and the build's clearance audit
 * reports a structure by the name of the placement that built it. */
export const named = (name: string, place: (kit: IKit) => void) => Object.defineProperty(place, 'name', { value: name });

const MASK_CELL = 4;
const STATION = 4; // metres of track between an outline's points
const REACH_STEP = 0.5;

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

export const createKit = (deps: IKitDeps): IKitSet => {
  const { track } = deps;
  const { tables } = track;
  const corridor = createCorridor(track);
  const reserved = createMask();
  const gardens = createMask();
  const builders = {
    facade: createBuilder([
      { name: 'aFacade', size: 4 },
      { name: 'aBounds', size: 4 },
    ]),
    matte: createBuilder([{ name: 'sunVisibility', size: 1 }, MASONRY]),
    gloss: createBuilder([{ name: 'sunVisibility', size: 1 }]),
  };
  const starts: number[] = [];
  const random = createRandom(2718);

  const point = (s: number, d: number) => track.toWorld(track.wrap(s), d, new Vector3());
  const row = (s: number) => Math.min(tables.count - 1, Math.floor(track.wrap(s)));
  const heading = (s: number) => tables.heading[row(s)];
  const clearance = (x: number, z: number, ownS: number) => corridor.otherPass(x, z, track.wrap(ownS));
  const probe = new Vector3();
  const reach = (s: number, side: TSide, near: number, far: number, room: number) => {
    let clear = near;
    for (let d = Math.min(near + REACH_STEP, far); ; d = Math.min(d + REACH_STEP, far)) {
      track.toWorld(track.wrap(s), side * d, probe);
      if (clearance(probe.x, probe.z, s) < room) return clear;
      clear = d;
      if (d === far) return far;
    }
  };
  const outline = (s0: number, s1: number, side: TSide, near: number, farAt: (s: number) => number) => {
    const steps = Math.max(1, Math.ceil(Math.abs(s1 - s0) / STATION));
    const inner: TPoint[] = [];
    const outer: TPoint[] = [];
    for (let k = 0; k <= steps; k++) {
      const s = s0 + ((s1 - s0) * k) / steps;
      const a = point(s, side * near);
      const b = point(s, side * farAt(s));
      inner.push([a.x, a.z]);
      outer.push([b.x, b.z]);
    }
    return counterClockwise([...inner, ...outer.reverse()]);
  };

  const kit: IKit = {
    track,
    site: deps.site,
    shade: deps.shade,
    props: deps.props,
    random,
    ...builders,
    point,
    heading,
    wall: (s, side) => (side === 1 ? tables.wallLeft[row(s)] : tables.wallRight[row(s)]),
    faceTrack(s, side) {
      const h = heading(s);
      return Math.atan2(side * Math.cos(h), -side * Math.sin(h));
    },
    clearance,
    reach,
    strip: (s0, s1, side, near, far) => outline(s0, s1, side, near, (s) => reach(s, side, near, far, PAVEMENT_WIDTH)),
    zone: (s0, s1, side, near, far) => outline(s0, s1, side, near, () => far),
    begin: () => starts.push(builders.facade.vertexCount),
    reserve: (shape) => reserved.fill(shape),
    occupied: (x, z) => reserved.has(x, z),
    garden: (shape) => gardens.fill(shape),
    wallPaint: (upper, street, hex) => ({
      colour: new Color(hex).multiplyScalar(1 / PLASTER_LINEAR),
      extras: [facadeStyle(upper, street), random(), 1, 0, 0, 0, 0, 0],
    }),
    paint: (hex) => ({ colour: new Color(hex), extras: [1] }),
  };
  return { kit, builders, starts, isReserved: reserved.has, isGarden: gardens.has };
};
