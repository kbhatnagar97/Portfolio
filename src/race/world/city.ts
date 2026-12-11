// The city around the circuit as one mesh in the far band, so it stays in view out to the mountains on every tier, and
// a depth twin of it so the track world never draws through a tower. It holds the floodlight masts with their lamp
// heads, the venue's landmarks where its track puts them and the skyline beyond (landmarks.ts), generic resorts along
// the boulevard (podiums, towers, crown lights) and a fill of lower blocks that thins out away from the strip.
// Everything is anchored to the track at run time through the place; the fill is drawn in a shuffled order after
// everything else, so the tier's density is just a draw range.
import { BufferGeometry, Color, Mesh, Vector3 } from 'three';
import type { IBuildJob } from '../contracts';
import { createFacadeMaterial, FACADE, FACADE_EXTRAS, facadePaint as paint } from './facade';
import type { IFarBand } from './far';
import type { IMast } from './floodlights';
import { cap, createBuilder, grow, localPoint as local, quad, rectangle, walls, type TPoint, type TVec3 } from './geometry';
import { slicedJobs } from './jobs';
import { LANDMARK_RECIPES, SKYLINE, skylineSpot, type ILandmarkKit, type IRecipe } from './landmarks';
import type { INear, IPlace, ISpan, TSide } from './place';
import { createRandom, hash2, pick, range } from './random';

/** A podium face toward the track, where neon and screens go. */
export interface IFront {
  readonly x: number; // the middle of the face at ground level
  readonly z: number;
  readonly yaw: number; // local +Z out of the face, toward the track
  readonly width: number;
  readonly top: number; // height of the podium's roof, world y
}

export interface ICity {
  readonly mesh: Mesh; // in the far band
  readonly twin: Mesh; // depth only, through the camera's own projection
  readonly fronts: readonly IFront[]; // filled by the layout jobs
  jobs(): IBuildJob[];
  setDensity(density: number): void;
  dispose(): void;
}

export interface ICityDeps {
  readonly place: IPlace;
  readonly band: IFarBand;
  readonly masts: readonly IMast[];
  readonly groundY: number;
  readonly time: { value: number };
}

const SEED = 2026;
const BAY = 3.2; // the facade shader's bay: walls stretch to whole bays
const FOOTING = 1; // walls start this far under the ground
const LOT = 75; // the fill's lattice
const LOT_JITTER = 14;
const FILL_CLEAR = 12; // metres beyond the barrier faces before a block stands
const RESORT_CLEAR = 14;
const SAMPLE_M = 30; // footprints are checked against the track at points this far apart
const SLICES = 8;
const MAST_SLICES = 6;
const LANDMARK_SLICES = 4;
const TIER_TOPS = [[1], [0.72, 1], [0.6, 0.85, 1]] as const; // setbacks as shares of a tower's height
const CROWN_DEPTH = 6;
const GLOW = { crown: 2.2, podium: 2.4, lamp: 7 };
const SPOT = { push: 200, step: 20, slide: [0, 60, -60, 120, -120] }; // how far a landmark may move to keep clear

// linear colours
const GLASS = [new Color(0.018, 0.026, 0.036), new Color(0.034, 0.024, 0.012), new Color(0.022, 0.022, 0.026), new Color(0.045, 0.032, 0.01), new Color(0.012, 0.022, 0.03)];
const CROWNS = [new Color(1, 0.97, 0.9), new Color(0.25, 0.85, 1), new Color(1, 0.3, 0.75), new Color(1, 0.7, 0.3), new Color(0.6, 0.35, 1)];
const NEON = [new Color(1, 0.12, 0.6), new Color(0.1, 0.75, 1), new Color(1, 0.62, 0.18), new Color(0.55, 0.25, 1), new Color(1, 0.95, 0.85), new Color(1, 0.2, 0.15)];
const ROOF = new Color(0.03, 0.03, 0.032);
const STEEL = new Color(0.05, 0.052, 0.056);
const LAMP = new Color(1, 1, 1.06);
const LAMP_BANK = [[0, 2], [6, 2], [6, 0], [0, 0]] as const; // a head's lamp face in lamps: six across, two rows

interface ITower {
  readonly width: number;
  readonly depth: number;
  readonly height: number;
  readonly tiers: 1 | 2 | 3;
  readonly glass: Color;
  readonly lit: number; // share of windows lit
  readonly crown: Color | null;
}

interface ILot extends ITower {
  readonly x: number;
  readonly z: number;
  readonly yaw: number;
  readonly seed: number;
}

export const createCity = (deps: ICityDeps): ICity => {
  const { place, band, masts, groundY, time } = deps;
  const { track, bounds } = place;
  const random = createRandom(SEED);
  const builder = createBuilder(FACADE_EXTRAS);
  const material = createFacadeMaterial(band, time);
  const mesh = new Mesh(new BufferGeometry(), material);
  mesh.name = 'city';
  band.add(mesh);
  const twin = band.depthTwin(mesh.geometry);
  twin.name = 'city depth';
  const fronts: IFront[] = [];
  const lots: ILot[] = [];
  const stripPoints: TPoint[] = []; // along the boulevard, for the fill's distance to it
  const ends: number[] = []; // index count after each fill block
  const near: INear = { s: 0, d: 0, distance: 0, clearance: 0 };
  const point = new Vector3();
  const footing = groundY - FOOTING;
  const roof = paint(ROOF, 0, 0, FACADE.plain);
  const steel = paint(STEEL, 0, 0, FACADE.plain);
  let always = 0; // index count of everything drawn on every tier
  let density = 1;

  /** Every sampled point of a footprint stands margin beyond the barriers, and nothing stands there yet. */
  const fits = (x: number, z: number, yaw: number, width: number, depth: number, margin: number) => {
    const nx = Math.ceil(width / SAMPLE_M);
    const nz = Math.ceil(depth / SAMPLE_M);
    for (let i = 0; i <= nx; i++) {
      for (let j = 0; j <= nz; j++) {
        const [px, pz] = local(x, z, yaw, (i / nx - 0.5) * width, (j / nz - 0.5) * depth);
        if (place.near(px, pz, near).clearance < margin) return false;
      }
    }
    return place.free(x, z, yaw, width, depth);
  };

  const tower = (x: number, z: number, yaw: number, from: number, spec: ITower, seed: number) => {
    // a tower without a crown of fins carries a sign band under its roof line instead
    const wall = paint(spec.glass, seed, spec.lit, FACADE.tower, spec.crown ? 0 : spec.height);
    let width = spec.width;
    let depth = spec.depth;
    let bottom = from;
    let outline = rectangle(x, z, yaw, width, depth);
    for (const share of TIER_TOPS[spec.tiers - 1]) {
      const top = from + spec.height * share;
      outline = rectangle(x, z, yaw, width, depth);
      walls(builder, outline, bottom, top, wall, { bay: BAY, v0: bottom - from });
      cap(builder, outline, top, roof);
      bottom = top;
      width *= 0.8;
      depth *= 0.86;
    }
    if (spec.crown) walls(builder, grow(outline, 0.3), bottom - CROWN_DEPTH, bottom + 0.6, paint(spec.crown, seed, 0, FACADE.crown, GLOW.crown));
  };

  const podium = (x: number, z: number, yaw: number, width: number, depth: number, height: number, seed: number, tint = pick(random, NEON)) => {
    const outline = rectangle(x, z, yaw, width, depth);
    walls(builder, outline, footing, groundY + height, paint(tint, seed, height, FACADE.podium, GLOW.podium), { bay: BAY, v0: -FOOTING });
    cap(builder, outline, groundY + height, roof);
    const [fx, fz] = local(x, z, yaw, 0, depth / 2);
    fronts.push({ x: fx, z: fz, yaw, width, top: groundY + height });
  };

  // The floodlight masts: a pole, a head and its lamp face tilted down at the road; the lamps glow on every tier.
  const lamp = paint(LAMP, 0, 0, FACADE.lampBank, GLOW.lamp);
  const tilt = Math.atan2(0.28, 1);
  const mastParts = (from: number, to: number) => {
    for (const mast of masts.slice(from, to)) {
      place.point(mast.s, mast.d, point);
      const { x, z } = point;
      const yaw = mast.yaw;
      const top = point.y + mast.height;
      walls(builder, rectangle(x, z, yaw, 0.45, 0.45), footing, top - 0.5, steel);
      const [hx, hz] = local(x, z, yaw, 0, 0.35);
      const head = rectangle(hx, hz, yaw, 3, 0.5);
      walls(builder, head, top - 0.6, top + 0.6, steel);
      cap(builder, head, top + 0.6, steel);
      const corner = (lx: number, ly: number, lz: number): TVec3 => {
        const [wx, wz] = local(x, z, yaw, lx, lz);
        return [wx, top + ly, wz];
      };
      const normal: TVec3 = [Math.sin(yaw) * Math.cos(tilt), -Math.sin(tilt), Math.cos(yaw) * Math.cos(tilt)];
      quad(builder, [corner(-1.35, 0.5, 0.62), corner(1.35, 0.5, 0.62), corner(1.35, -0.5, 0.9), corner(-1.35, -0.5, 0.9)], normal, lamp, LAMP_BANK);
    }
  };

  // The venue's landmarks: each at its real spot, or pushed back from the track and slid along it until it keeps clear.
  const kit: ILandmarkKit = { builder, groundY, footing, podium: (x, z, yaw, width, depth, height, tint) => podium(x, z, yaw, width, depth, height, random(), tint) };
  const marks = track.landmarks.filter((one) => one.id in LANDMARK_RECIPES);
  const settle = (x: number, z: number, recipe: IRecipe) => {
    place.near(x, z, near);
    const side: TSide = near.d >= 0 ? 1 : -1;
    const [s0, d0] = [near.s, Math.abs(near.d)];
    for (const along of SPOT.slide) {
      for (let push = 0; push <= SPOT.push; push += SPOT.step) {
        if (along === 0 && push === 0) point.set(x, 0, z);
        else place.point(s0 + along, side * (d0 + push), point);
        const yaw = place.faceTrack(s0 + along, side);
        const [cx, cz] = local(point.x, point.z, yaw, 0, -recipe.back);
        if (!fits(cx, cz, yaw, recipe.width, recipe.depth, RESORT_CLEAR)) continue;
        place.reserve(cx, cz, yaw, recipe.width, recipe.depth);
        return { x: point.x, z: point.z, yaw };
      }
    }
    return null;
  };
  const landmarks = (from: number, to: number) => {
    for (const mark of marks.slice(from, to)) {
      const recipe = LANDMARK_RECIPES[mark.id];
      const spot = settle(mark.x, mark.z, recipe);
      if (spot) recipe.build(kit, spot.x, spot.z, spot.yaw);
    }
  };

  // The skyline to the north, placed from where the boulevard starts and turned to face it.
  const skyline = () => {
    const span = place.section('boulevard');
    if (!span) return;
    const origin = place.point(span.from, 0, new Vector3());
    for (const entry of SKYLINE) {
      const { recipe } = entry;
      const [x, z] = skylineSpot(origin, entry);
      const yaw = Math.atan2(origin.x - x, origin.z - z);
      const [cx, cz] = local(x, z, yaw, 0, -recipe.back);
      if (!fits(cx, cz, yaw, recipe.width, recipe.depth, RESORT_CLEAR)) continue;
      place.reserve(cx, cz, yaw, recipe.width, recipe.depth);
      recipe.build(kit, x, z, yaw);
    }
  };

  // the fill reads how far each lot is from the boulevard
  const measureStrip = () => {
    const span = place.section('boulevard');
    if (!span) return;
    for (let k = 0; k <= 24; k++) {
      place.point(place.at(span, k / 24), 0, point);
      stripPoints.push([point.x, point.z]);
    }
  };

  // Generic resorts along the rest of the boulevard: a podium on the street and a tower set back behind it.
  const resorts = (span: ISpan, side: TSide) => {
    const length = place.length(span);
    for (let along = 30; along < length - 30; along += range(random, 85, 130)) {
      const s = track.wrap(span.from + along);
      const yaw = place.faceTrack(s, side);
      const wall = place.wall(s, side);
      const seed = random();
      const width = range(random, 50, 90);
      const depth = range(random, 30, 50);
      const middle = wall + RESORT_CLEAR + range(random, 2, 12) + depth / 2;
      place.point(s, side * middle, point);
      if (fits(point.x, point.z, yaw, width, depth, RESORT_CLEAR)) {
        place.reserve(point.x, point.z, yaw, width, depth);
        podium(point.x, point.z, yaw, width, depth, range(random, 9, 18), seed);
      }
      const spec: ITower = {
        width: range(random, 26, 46), depth: range(random, 18, 30), height: range(random, 55, 150), tiers: pick(random, [1, 2, 2, 3] as const),
        glass: pick(random, GLASS), lit: range(random, 0.35, 0.75), crown: random() < 0.35 ? pick(random, CROWNS) : null,
      };
      const back = middle + depth / 2 + range(random, 10, 70) + spec.depth / 2;
      place.point(s + range(random, -15, 15), side * back, point);
      if (!fits(point.x, point.z, yaw, spec.width, spec.depth, RESORT_CLEAR)) continue;
      place.reserve(point.x, point.z, yaw, spec.width, spec.depth);
      tower(point.x, point.z, yaw, footing, spec, seed);
    }
  };

  // The fill: lots on a jittered lattice, taken more often and built taller near the strip.
  const fromStrip = (x: number, z: number) => {
    let best = Infinity;
    for (const [px, pz] of stripPoints) best = Math.min(best, (px - x) ** 2 + (pz - z) ** 2);
    return Math.sqrt(best);
  };
  const cols = Math.ceil((bounds.maxX - bounds.minX) / LOT);
  const rows = Math.ceil((bounds.maxZ - bounds.minZ) / LOT);
  const fillRows = (from: number, to: number) => {
    for (let j = from; j < to; j++) {
      for (let i = 0; i < cols; i++) {
        const x = bounds.minX + (i + 0.5) * LOT + (hash2(i + 101, j) - 0.5) * 2 * LOT_JITTER;
        const z = bounds.minZ + (j + 0.5) * LOT + (hash2(i, j + 211) - 0.5) * 2 * LOT_JITTER;
        const distance = stripPoints.length > 0 ? fromStrip(x, z) : 2000;
        if (hash2(i, j) > 0.12 + 0.55 * Math.exp(-distance / 700)) continue;
        const width = 16 + 34 * hash2(i + 307, j + 13);
        const depth = 16 + 30 * hash2(i + 5, j + 7);
        // the city's streets run north and south
        const yaw = (hash2(i + 41, j + 43) < 0.5 ? 0 : Math.PI / 2) + (hash2(i + 47, j + 53) - 0.5) * 0.06;
        if (!fits(x, z, yaw, width, depth, FILL_CLEAR)) continue;
        place.reserve(x, z, yaw, width, depth);
        const tall = hash2(i + 17, j + 31) < 0.04 * Math.exp(-distance / 1500);
        const height = tall ? 60 + 70 * hash2(i + 61, j + 67) : (6 + 26 * hash2(i + 71, j + 73)) * (1 + 2.2 * Math.exp(-distance / 450));
        lots.push({
          x, z, yaw, width, depth, height, tiers: height > 50 ? 2 : 1, glass: GLASS[Math.floor(hash2(i + 79, j + 83) * GLASS.length)],
          lit: 0.2 + 0.45 * hash2(i + 89, j + 97), crown: tall && hash2(i + 101, j + 103) < 0.35 ? CROWNS[Math.floor(hash2(i, j + 5) * CROWNS.length)] : null,
          seed: hash2(i + 109, j + 113),
        });
      }
    }
  };
  const fillBuild = (from: number, to: number) => {
    // shuffled once, so a draw range cut by the tier's density thins the city evenly
    if (from === 0) {
      for (let k = lots.length - 1; k > 0; k--) {
        const m = Math.floor(random() * (k + 1));
        [lots[k], lots[m]] = [lots[m], lots[k]];
      }
    }
    for (let k = from; k < to; k++) {
      const lot = lots[k];
      tower(lot.x, lot.z, lot.yaw, footing, lot, lot.seed);
      ends.push(builder.indexCount);
    }
  };

  const setDensity = (next: number) => {
    density = next;
    const kept = Math.floor(ends.length * Math.min(1, Math.max(0, next)));
    mesh.geometry.setDrawRange(0, next >= 1 || ends.length === 0 ? Infinity : kept > 0 ? ends[kept - 1] : always);
  };

  return {
    mesh,
    twin,
    fronts,
    jobs: () => [
      ...slicedJobs('city', MAST_SLICES, () => masts.length, mastParts),
      { label: 'city', weight: 1, run: measureStrip },
      ...slicedJobs('city', LANDMARK_SLICES, marks.length, landmarks),
      { label: 'city', weight: 1, run: skyline },
      ...([1, -1] as const).map((side) => ({
        label: 'city',
        weight: 1,
        run: () => {
          const span = place.section('boulevard');
          if (span) resorts(span, side);
          always = builder.indexCount;
        },
      })),
      ...slicedJobs('city', SLICES, rows, fillRows),
      ...slicedJobs('city', SLICES, () => lots.length, fillBuild),
      ...builder.buildJobs('city', SLICES, (geometry) => {
        mesh.geometry.dispose();
        mesh.geometry = geometry;
        twin.geometry = geometry;
        lots.length = 0;
        setDensity(density);
      }),
    ],
    setDensity,
    dispose() {
      mesh.geometry.dispose();
      material.dispose();
    },
  };
};
