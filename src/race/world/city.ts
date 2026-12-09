// The city around the circuit as one mesh in the far band, so it stays in view out to the mountains on every tier, and
// a depth twin of it so the track world never draws through a tower. It holds the floodlight masts with their lamp
// heads, the orb, the wheel, the strip of resorts along the boulevard (podiums, towers, crown lights) and a fill of
// lower blocks that thins out away from the strip. Everything is anchored to the track at run time through the place;
// the fill is drawn in a shuffled order after everything else, so the tier's density is just a draw range.
import { BufferGeometry, Color, Mesh, Vector3 } from 'three';
import type { IBuildJob } from '../contracts';
import { createFacadeMaterial, FACADE, FACADE_EXTRAS } from './facade';
import type { IFarBand } from './far';
import type { IMast } from './floodlights';
import { cap, counterClockwise, createBuilder, grow, quad, rectangle, walls, type IPaint, type TPoint, type TVec3 } from './geometry';
import { slicedJobs } from './jobs';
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
  orb(): Vector3 | null; // the orb's centre once placed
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
const STRIP_SLICES = 3;
const TIER_TOPS = [[1], [0.72, 1], [0.6, 0.85, 1]] as const; // setbacks as shares of a tower's height
const CROWN_DEPTH = 6;
const GLOW = { crown: 2.2, podium: 2.4, lamp: 7, orb: 0.8, wheel: 2.2, cabin: 0.9 };
const ORB = { radius: 78.6, lift: 33, clear: 12, rings: 26, segments: 72, columns: 160, row: 3 }; // centre 33 m above the ground; lamps about 3 m apart
const WHEEL = { radius: 79, hub: 88, band: 2.4, segments: 96, cabins: 28 };
const CURVE = { radius: 0.6, sag: 0.2 }; // an arc of rooms: its radius and sagitta as shares of its width

// linear colours
const GLASS = [new Color(0.018, 0.026, 0.036), new Color(0.034, 0.024, 0.012), new Color(0.022, 0.022, 0.026), new Color(0.045, 0.032, 0.01), new Color(0.012, 0.022, 0.03)];
const CROWNS = [new Color(1, 0.97, 0.9), new Color(0.25, 0.85, 1), new Color(1, 0.3, 0.75), new Color(1, 0.7, 0.3), new Color(0.6, 0.35, 1)];
const NEON = [new Color(1, 0.12, 0.6), new Color(0.1, 0.75, 1), new Color(1, 0.62, 0.18), new Color(0.55, 0.25, 1), new Color(1, 0.95, 0.85), new Color(1, 0.2, 0.15)];
const ROOF = new Color(0.03, 0.03, 0.032);
const STEEL = new Color(0.05, 0.052, 0.056);
const LAMP = new Color(1, 1, 1.06);
const CABIN = new Color(1, 0.85, 0.65);

// The boulevard as surveyed, generically: share of its length, the driver's side, metres from the centreline to the
// middle of the main block, its height and footprint, and its form.
interface IAnchor {
  readonly share: number;
  readonly side: TSide;
  readonly offset: number;
  readonly height: number;
  readonly width: number;
  readonly depth: number;
  readonly form: 'tower' | 'curve' | 'twin' | 'low';
  readonly crown: boolean;
}
const STRIP: readonly IAnchor[] = [
  { share: 0.05, side: -1, offset: 290, height: 30, width: 200, depth: 110, form: 'low', crown: false },
  { share: 0.14, side: -1, offset: 165, height: 110, width: 70, depth: 26, form: 'tower', crown: true },
  { share: 0.24, side: 1, offset: 260, height: 150, width: 80, depth: 30, form: 'tower', crown: true },
  { share: 0.53, side: -1, offset: 185, height: 115, width: 90, depth: 28, form: 'tower', crown: true },
  { share: 0.63, side: 1, offset: 220, height: 90, width: 70, depth: 26, form: 'tower', crown: false },
  { share: 0.75, side: 1, offset: 320, height: 85, width: 80, depth: 30, form: 'tower', crown: false },
  { share: 0.81, side: -1, offset: 300, height: 150, width: 170, depth: 24, form: 'curve', crown: true },
  { share: 0.86, side: 1, offset: 110, height: 165, width: 30, depth: 30, form: 'tower', crown: true },
  { share: 0.97, side: -1, offset: 195, height: 184, width: 34, depth: 28, form: 'twin', crown: true },
  { share: 0.97, side: 1, offset: 160, height: 125, width: 70, depth: 30, form: 'tower', crown: true },
];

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

/** A point given in a footprint's own frame (+Z its front), in world x and z, as rectangle() lays corners out. */
const local = (x: number, z: number, yaw: number, lx: number, lz: number): TPoint => {
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  return [x + lx * c + lz * s, z - lx * s + lz * c];
};

const paint = (colour: Color, seed: number, param: number, kind: number, glow = 0): IPaint => ({ colour, extras: [seed, param, kind, glow] });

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
  const ends: number[] = []; // index count after each fill block
  const near: INear = { s: 0, d: 0, distance: 0, clearance: 0 };
  const point = new Vector3();
  const footing = groundY - FOOTING;
  const roof = paint(ROOF, 0, 0, FACADE.plain);
  const steel = paint(STEEL, 0, 0, FACADE.plain);
  let always = 0; // index count of everything drawn on every tier
  let orbCentre: Vector3 | null = null;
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
    const wall = paint(spec.glass, seed, spec.lit, FACADE.tower);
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

  const podium = (x: number, z: number, yaw: number, width: number, depth: number, height: number, seed: number) => {
    const outline = rectangle(x, z, yaw, width, depth);
    walls(builder, outline, footing, groundY + height, paint(pick(random, NEON), seed, height, FACADE.podium, GLOW.podium), { bay: BAY, v0: -FOOTING });
    cap(builder, outline, groundY + height, roof);
    const [fx, fz] = local(x, z, yaw, 0, depth / 2);
    fronts.push({ x: fx, z: fz, yaw, width, top: groundY + height });
  };

  // The floodlight masts: a pole, a head and its lamp face tilted down at the road; the lamps glow on every tier.
  const lamp = paint(LAMP, 0, 0, FACADE.lamp, GLOW.lamp);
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
      quad(builder, [corner(-1.35, 0.5, 0.62), corner(1.35, 0.5, 0.62), corner(1.35, -0.5, 0.9), corner(-1.35, -0.5, 0.9)], normal, lamp);
    }
  };

  // The orb: a sphere of lamps beside the orb section, sunk so its centre stands 33 m up, clear of every barrier.
  const placeOrb = () => {
    const corner = place.corner('T8') ?? place.corner('T7');
    const section = place.section('orb-section');
    const anchor = corner ? (corner.apexS ?? corner.markerS) : section ? place.at(section, 0.5) : null;
    if (anchor === null) return;
    const footprint = Math.sqrt(ORB.radius ** 2 - ORB.lift ** 2);
    for (const side of [1, -1] as const) {
      for (const along of [0, -40, 40, -80, 80]) {
        for (const offset of [110, 130, 155, 185, 220]) {
          place.point(anchor + along, side * offset, point);
          if (place.near(point.x, point.z, near).clearance < footprint + ORB.clear) continue;
          if (!place.free(point.x, point.z, 0, footprint * 2, footprint * 2)) continue;
          place.reserve(point.x, point.z, 0, footprint * 2, footprint * 2);
          orbCentre = new Vector3(point.x, groundY + ORB.lift, point.z);
          return;
        }
      }
    }
  };

  const sphere = (centre: Vector3) => {
    const look = paint(LAMP, 0.5, 0, FACADE.orb, GLOW.orb);
    const from = Math.asin(-ORB.lift / ORB.radius); // where the sphere meets the ground
    const rings: number[][] = [];
    for (let r = 0; r <= ORB.rings; r++) {
      const lat = from + ((Math.PI / 2 - from) * r) / ORB.rings;
      const ring: number[] = [];
      for (let k = 0; k <= ORB.segments; k++) {
        const lon = (k / ORB.segments) * Math.PI * 2;
        const nx = Math.cos(lat) * Math.cos(lon);
        const ny = Math.sin(lat);
        const nz = Math.cos(lat) * Math.sin(lon);
        const u = (k / ORB.segments) * ORB.columns;
        const v = ((lat - from) * ORB.radius) / ORB.row;
        ring.push(builder.vertex(centre.x + ORB.radius * nx, centre.y + ORB.radius * ny, centre.z + ORB.radius * nz, nx, ny, nz, u, v, look));
      }
      rings.push(ring);
    }
    for (let r = 0; r < ORB.rings; r++) {
      for (let k = 0; k < ORB.segments; k++) {
        builder.triangle(rings[r][k], rings[r + 1][k], rings[r][k + 1]);
        builder.triangle(rings[r][k + 1], rings[r + 1][k], rings[r + 1][k + 1]);
      }
    }
  };

  // The wheel: a lit rim and its cabins on a leaning frame, west of the back straight, turned to face the lap.
  const placeWheel = () => {
    const section = place.section('back-straight');
    if (!section) return;
    const anchor = place.at(section, 0.94);
    const middle = { x: (bounds.minX + bounds.maxX) / 2, z: (bounds.minZ + bounds.maxZ) / 2 };
    for (const offset of [367, 320, 420, 280, 240]) {
      for (const along of [0, -60, 60]) {
        place.point(anchor + along, offset, point);
        if (place.near(point.x, point.z, near).clearance < 40) continue;
        const yaw = Math.atan2(middle.x - point.x, middle.z - point.z);
        if (!place.free(point.x, point.z, yaw, WHEEL.radius * 2 + 20, 50)) continue;
        place.reserve(point.x, point.z, yaw, WHEEL.radius * 2 + 20, 50);
        wheel(point.x, point.z, yaw);
        return;
      }
    }
  };

  const wheel = (x: number, z: number, yaw: number) => {
    const hub = groundY + WHEEL.hub;
    const at = (angle: number, radius: number, lz: number): TVec3 => {
      const [wx, wz] = local(x, z, yaw, radius * Math.cos(angle), lz);
      return [wx, hub + radius * Math.sin(angle), wz];
    };
    // the rim as a flat band facing both ways, u running once round it for the shader's colour drift
    const rim = paint(new Color(0.9, 0.95, 1), 0.3, 0, FACADE.wheel, GLOW.wheel);
    for (const face of [1, -1]) {
      const nx = Math.sin(yaw) * face;
      const nz = Math.cos(yaw) * face;
      const first = builder.vertexCount;
      for (let k = 0; k <= WHEEL.segments; k++) {
        const angle = (k / WHEEL.segments) * Math.PI * 2;
        for (const radius of [WHEEL.radius - WHEEL.band / 2, WHEEL.radius + WHEEL.band / 2]) {
          const [px, py, pz] = at(angle, radius, face * 0.6);
          builder.vertex(px, py, pz, nx, 0, nz, k / WHEEL.segments, 0, rim);
        }
      }
      for (let k = 0; k < WHEEL.segments; k++) {
        const [a, b, c, d] = [first + k * 2, first + k * 2 + 1, first + k * 2 + 3, first + k * 2 + 2];
        if (face > 0) {
          builder.triangle(a, b, c);
          builder.triangle(a, c, d);
        } else {
          builder.triangle(a, c, b);
          builder.triangle(a, d, c);
        }
      }
    }
    const cabin = paint(CABIN, 0, 0, FACADE.lamp, GLOW.cabin);
    for (let k = 0; k < WHEEL.cabins; k++) {
      const [cx, cy, cz] = at((k / WHEEL.cabins) * Math.PI * 2, WHEEL.radius + 3.5, 0);
      const outline = rectangle(cx, cz, yaw, 6, 4);
      walls(builder, outline, cy - 2.2, cy + 2.2, cabin);
      cap(builder, outline, cy + 2.2, cabin);
    }
    // two legs from the hub, spread in the wheel's plane and leaning back
    for (const side of [-1, 1]) {
      const [fx, fz] = local(x, z, yaw, side * 36, -14);
      beam(at(0, 0, -1.5), [fx, footing, fz], 2.4);
    }
  };

  /** A square beam between two points, its four long faces only. */
  const beam = (from: TVec3, to: TVec3, size: number) => {
    const dir = new Vector3(to[0] - from[0], to[1] - from[1], to[2] - from[2]).normalize();
    const across = new Vector3(0, 1, 0).cross(dir).normalize();
    const up = new Vector3().crossVectors(dir, across);
    const h = size / 2;
    const at = (end: TVec3, a: number, b: number): TVec3 => [end[0] + (across.x * a + up.x * b) * h, end[1] + (across.y * a + up.y * b) * h, end[2] + (across.z * a + up.z * b) * h];
    const sides: readonly (readonly [number, number, number, number])[] = [[1, -1, 1, 1], [1, 1, -1, 1], [-1, 1, -1, -1], [-1, -1, 1, -1]];
    for (const [a0, b0, a1, b1] of sides) {
      const normal: TVec3 = [(across.x * (a0 + a1) + up.x * (b0 + b1)) / 2, (across.y * (a0 + a1) + up.y * (b0 + b1)) / 2, (across.z * (a0 + a1) + up.z * (b0 + b1)) / 2];
      quad(builder, [at(from, a0, b0), at(from, a1, b1), at(to, a1, b1), at(to, a0, b0)], normal, steel);
    }
  };

  /** Footprint of an anchor's main block: its size, and how far its middle sits toward the track from the anchor. */
  const footprintOf = (spec: IAnchor) =>
    spec.form === 'twin'
      ? { width: spec.width * 2 + 20, depth: spec.depth, lift: 0 }
      : spec.form === 'curve'
        ? { width: spec.width, depth: spec.depth + CURVE.sag * spec.width, lift: (CURVE.sag * spec.width) / 2 }
        : { width: spec.width, depth: spec.depth, lift: 0 };

  /** Pushes a block back from offset until it keeps clear of the track and of what stands, and reserves it there. */
  const findSpot = (s: number, side: TSide, offset: number, size: ReturnType<typeof footprintOf>) => {
    const yaw = place.faceTrack(s, side);
    for (let push = 0; push <= 150; push += 25) {
      place.point(s, side * (offset + push), point);
      const [cx, cz] = local(point.x, point.z, yaw, 0, size.lift);
      if (!fits(cx, cz, yaw, size.width, size.depth, RESORT_CLEAR)) continue;
      place.reserve(cx, cz, yaw, size.width, size.depth);
      return { x: point.x, z: point.z, yaw, offset: offset + push };
    }
    return null;
  };

  // an arc of rooms, concave toward the track, its ends CURVE.sag of its width nearer the track than its middle
  const curve = (x: number, z: number, yaw: number, spec: IAnchor, seed: number) => {
    const radius = spec.width * CURVE.radius;
    const half = Math.acos(1 - CURVE.sag / CURVE.radius);
    const arc = (r: number, reverse: boolean) =>
      Array.from({ length: 13 }, (_, k) => {
        const a = -half + (2 * half * (reverse ? 12 - k : k)) / 12;
        return local(x, z, yaw, r * Math.sin(a), radius - r * Math.cos(a));
      });
    const outline = counterClockwise([...arc(radius + spec.depth / 2, false), ...arc(radius - spec.depth / 2, true)]);
    const top = groundY + spec.height;
    walls(builder, outline, footing, top, paint(pick(random, GLASS), seed, range(random, 0.45, 0.75), FACADE.tower), { bay: BAY, v0: -FOOTING });
    cap(builder, outline, top, roof);
    if (spec.crown) walls(builder, grow(outline, 0.3), top - CROWN_DEPTH, top + 0.6, paint(pick(random, CROWNS), seed, 0, FACADE.crown, GLOW.crown));
  };

  const strip = (from: number, to: number) => {
    const span = place.section('boulevard');
    if (!span) return;
    // the fill reads how far each lot is from the boulevard
    if (from === 0) {
      for (let k = 0; k <= 24; k++) {
        place.point(place.at(span, k / 24), 0, point);
        stripPoints.push([point.x, point.z]);
      }
    }
    for (const spec of STRIP.slice(from, to)) {
      const s = place.at(span, spec.share);
      const seed = random();
      const size = footprintOf(spec);
      const spot = findSpot(s, spec.side, spec.offset, size);
      if (!spot) continue;
      const { x, z, yaw } = spot;
      const look: ITower = {
        width: spec.width, depth: spec.depth, height: spec.height, tiers: spec.height > 140 ? 3 : 2, glass: pick(random, GLASS),
        lit: range(random, 0.45, 0.75), crown: spec.crown ? pick(random, CROWNS) : null,
      };
      if (spec.form === 'low') podium(x, z, yaw, spec.width, spec.depth, spec.height, seed);
      else if (spec.form === 'curve') curve(x, z, yaw, spec, seed);
      else if (spec.form === 'twin') {
        for (const along of [-1, 1]) {
          const [tx, tz] = local(x, z, yaw, along * (spec.width / 2 + 10), 0);
          tower(tx, tz, yaw, footing, { ...look, tiers: 1, height: spec.height - (along > 0 ? 8 : 0) }, (seed + 0.5 * (along + 1) * 0.37) % 1);
        }
      } else tower(x, z, yaw, footing, look, seed);
      // a podium on the street in front of a block set back far enough
      const front = place.wall(s, spec.side) + RESORT_CLEAR + 2;
      const nearest = spot.offset - spec.depth / 2 - 2 * size.lift;
      const depth = Math.min(55, nearest - front - 12);
      if (spec.form === 'low' || depth < 25) continue;
      place.point(s, spec.side * (front + depth / 2), point);
      const width = Math.min(size.width * 1.2, 140);
      if (!fits(point.x, point.z, yaw, width, depth, RESORT_CLEAR)) continue;
      place.reserve(point.x, point.z, yaw, width, depth);
      podium(point.x, point.z, yaw, width, depth, range(random, 10, 20), seed);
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
  const stripPoints: TPoint[] = [];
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
    orb: () => orbCentre,
    jobs: () => [
      ...slicedJobs('city', MAST_SLICES, () => masts.length, mastParts),
      { label: 'city', weight: 1, run: placeOrb },
      {
        label: 'city',
        weight: 1,
        run: () => {
          if (orbCentre) sphere(orbCentre);
        },
      },
      { label: 'city', weight: 1, run: placeWheel },
      ...slicedJobs('city', STRIP_SLICES, STRIP.length, strip),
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
