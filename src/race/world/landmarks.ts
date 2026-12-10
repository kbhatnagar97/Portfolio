// The Strip's own buildings as replica spec e.4 lists them, and its skyline beyond the lap, each a recipe that builds
// into the city mesh at the spot the city finds for it: Paris with its Eiffel Tower and balloon, the Bellagio's stepped
// curve, Caesars Palace and its colonnade, the Venetian's campanile with the Palazzo, Treasure Island, the Fashion
// Show's cloud, the Flamingo's pink neon, the High Roller, Planet Hollywood, the Cosmopolitan; north of the lap Wynn,
// Encore, Resorts World, Fontainebleau and the STRAT, and the Luxor's pyramid to the south. Heights are the real
// ones; forms are simplified.
import { Color } from 'three';
import { FACADE, facadePaint } from './facade';
import { ball, cap, circle, counterClockwise, grow, localPoint, quad, rectangle, strut, walls, type IBuilder, type IPaint, type TPoint, type TVec3 } from './geometry';

export interface ILandmarkKit {
  readonly builder: IBuilder;
  readonly groundY: number;
  readonly footing: number; // walls start this far down, under the ground
  /** A podium on the street with shopfront glow, its face listed for the neon's screens. */
  podium(x: number, z: number, yaw: number, width: number, depth: number, height: number, tint: Color): void;
}

/** A landmark's footprint (width along the track, depth away from it, its middle back metres behind the reference
 * point) and how it builds at a spot whose yaw turns local +Z toward the track. */
export interface IRecipe {
  readonly width: number;
  readonly depth: number;
  readonly back: number;
  build(kit: ILandmarkKit, x: number, z: number, yaw: number): void;
}

/** A building of the skyline beyond the lap: metres east and north of where the Strip piece starts. */
export interface ISkylineEntry {
  readonly east: number;
  readonly north: number;
  readonly recipe: IRecipe;
}

const BAY = 3.2; // the facade shader's bay
const CROWN_DEPTH = 6;

// linear colours
const ROOF = new Color(0.03, 0.03, 0.032);
const STEEL = new Color(0.05, 0.052, 0.056);
const CREAM = new Color(0.5, 0.4, 0.27);
const MARBLE = new Color(0.55, 0.52, 0.46);
const SAND = new Color(0.55, 0.45, 0.3);
const GOLD_STONE = new Color(0.62, 0.46, 0.24);
const BRICK = new Color(0.5, 0.2, 0.1);
const BLUSH = new Color(0.62, 0.42, 0.46);
const CONCRETE = new Color(0.42, 0.42, 0.45);
const DARK_GLASS = new Color(0.015, 0.022, 0.032);
const BLUE_GLASS = new Color(0.012, 0.028, 0.055);
const BRONZE_GLASS = new Color(0.06, 0.034, 0.012);
const IRON = new Color(1, 0.56, 0.2);
const GOLD = new Color(1, 0.66, 0.28);
const WARM = new Color(1, 0.82, 0.55);
const WHITE = new Color(1, 0.97, 0.92);
const CAESARS_BLUE = new Color(0.25, 0.5, 1);
const NEON_PINK = new Color(1, 0.16, 0.55);
const RIM_BLUE = new Color(0.2, 0.42, 1);
const TI_RED = new Color(1, 0.12, 0.08);
const RESORTS_RED = new Color(1, 0.08, 0.12);
const ICE = new Color(0.55, 0.82, 1);
const VIOLET = new Color(0.6, 0.3, 1);

const roof = facadePaint(ROOF, 0, 0, FACADE.plain);
const steel = facadePaint(STEEL, 0, 0, FACADE.plain);
const lamp = (colour: Color, glow: number): IPaint => facadePaint(colour, 0, 0, FACADE.lamp, glow);
const stone = (colour: Color, lit: number, seed = 0.1): IPaint => facadePaint(colour, seed, lit, FACADE.stone);
const glass = (colour: Color, lit: number, seed: number): IPaint => facadePaint(colour, seed, lit, FACADE.tower);

/** Walls on an outline from base to top and its roof; storeys count from the footing. */
const block = (kit: ILandmarkKit, outline: readonly TPoint[], base: number, top: number, paint: IPaint) => {
  walls(kit.builder, outline, base, top, paint, { bay: BAY, v0: base - kit.footing });
  cap(kit.builder, outline, top, roof);
};

const crown = (kit: ILandmarkKit, outline: readonly TPoint[], top: number, colour: Color, glow: number) =>
  walls(kit.builder, grow(outline, 0.3), top - CROWN_DEPTH, top + 0.6, facadePaint(colour, 0, 0, FACADE.crown, glow));

/** An arc of rooms, concave toward the track: the radius of its middle, its depth and half angle. */
const arc = (x: number, z: number, yaw: number, radius: number, depth: number, half: number, steps = 12): TPoint[] => {
  const side = (r: number, reverse: boolean) =>
    Array.from({ length: steps + 1 }, (_, k) => {
      const a = -half + (2 * half * (reverse ? steps - k : k)) / steps;
      return localPoint(x, z, yaw, r * Math.sin(a), radius - r * Math.cos(a));
    });
  return counterClockwise([...side(radius + depth / 2, false), ...side(radius - depth / 2, true)]);
};

/** Three wings round a core, one turned away from the track: the Y of the Strip's hotel towers. */
const wings = (kit: ILandmarkKit, x: number, z: number, yaw: number, length: number, depth: number, height: number, paint: IPaint, top?: Color) => {
  for (let k = 0; k < 3; k++) {
    const angle = yaw + (k * Math.PI * 2) / 3;
    const [cx, cz] = localPoint(x, z, angle, 0, -length / 2);
    const outline = rectangle(cx, cz, angle, depth, length);
    block(kit, outline, kit.footing, kit.groundY + height, paint);
    if (top) crown(kit, outline, kit.groundY + height, top, 2.2);
  }
};

/** A square frustum from y0 to y1, half widths w0 to w1 (0 makes a pyramid); uv in metres across and up each face. */
const taper = (builder: IBuilder, x: number, z: number, yaw: number, y0: number, y1: number, w0: number, w1: number, paint: IPaint) => {
  const slant = Math.hypot(y1 - y0, w0 - w1);
  for (let f = 0; f < 4; f++) {
    const angle = yaw + (f * Math.PI) / 2;
    const corner = (lx: number, lz: number, y: number): TVec3 => {
      const [px, pz] = localPoint(x, z, angle, lx, lz);
      return [px, y, pz];
    };
    const normal: TVec3 = [(Math.sin(angle) * (y1 - y0)) / slant, (w0 - w1) / slant, (Math.cos(angle) * (y1 - y0)) / slant];
    quad(builder, [corner(-w0, w0, y0), corner(w0, w0, y0), corner(w1, w1, y1), corner(-w1, w1, y1)], normal, paint, [[-w0, 0], [w0, 0], [w1, slant], [-w1, slant]]);
  }
};

const at = (x: number, z: number, yaw: number, lx: number, lz: number, y: number): TVec3 => {
  const [px, pz] = localPoint(x, z, yaw, lx, lz);
  return [px, y, pz];
};

// Paris Las Vegas: the Eiffel Tower at half scale, its leg near the road, the hotel behind and the balloon beside it
const EIFFEL = {
  legs: [[24, 0], [14.5, 28.8], [7, 57.9]], // half spread at a height
  leg: [9, 6, 4], // a leg's size at the same heights
  shaft: [[7, 57.9], [2.2, 138], [1.4, 150]],
  antenna: 164.6,
  decks: [[28.8, 17.5, 3], [57.9, 9.5, 2.4], [138, 3.2, 2]], // height, half width, thickness
};
const paris: IRecipe = {
  width: 110,
  depth: 140,
  back: 40,
  build(kit, x, z, yaw) {
    const { builder, groundY: y } = kit;
    const iron = facadePaint(IRON, 0, 0, FACADE.lattice, 1.9);
    const decks = lamp(GOLD, 2.6);
    for (const [sx, sz] of [[1, 1], [1, -1], [-1, -1], [-1, 1]]) {
      const joints = EIFFEL.legs.map(([w, h], k) => at(x, z, yaw, sx * w, sz * w, k === 0 ? kit.footing : y + h));
      strut(builder, joints[0], joints[1], EIFFEL.leg[0], EIFFEL.leg[1], iron);
      strut(builder, joints[1], joints[2], EIFFEL.leg[1], EIFFEL.leg[2], iron);
    }
    for (let k = 0; k < EIFFEL.shaft.length - 1; k++) {
      const [[w0, h0], [w1, h1]] = [EIFFEL.shaft[k], EIFFEL.shaft[k + 1]];
      taper(builder, x, z, yaw, y + h0, y + h1, w0, w1, iron);
    }
    strut(builder, [x, y + 150, z], [x, y + EIFFEL.antenna, z], 0.9, 0.3, lamp(WHITE, 3));
    for (const [h, half, thick] of EIFFEL.decks) {
      const outline = rectangle(x, z, yaw, half * 2, half * 2);
      walls(builder, outline, y + h - thick / 2, y + h + thick / 2, decks);
      cap(builder, outline, y + h + thick / 2, roof);
    }
    const [hx, hz] = localPoint(x, z, yaw, 0, -85);
    const hotel = rectangle(hx, hz, yaw, 90, 24);
    block(kit, hotel, kit.footing, y + 101, stone(CREAM, 0.6, 0.05));
    crown(kit, hotel, y + 101, WARM, 1.2);
    // the balloon marquee, its colours drifting
    strut(builder, at(x, z, yaw, -42, 8, kit.footing), at(x, z, yaw, -42, 8, y + 14), 3, 2, steel);
    ball(builder, at(x, z, yaw, -42, 8, y + 25), 11, facadePaint(WARM, 0.6, 0, FACADE.wheel, 1.1));
  },
};

const bellagio: IRecipe = {
  width: 190,
  depth: 56,
  back: -14,
  build(kit, x, z, yaw) {
    // the curve steps up to its middle, 36 storeys at the top
    let base = kit.footing;
    for (const [half, height] of [[0.62, 118], [0.4, 140], [0.2, 155]]) {
      const outline = arc(x, z, yaw, 150, 24, half);
      block(kit, outline, base, kit.groundY + height, stone(CREAM, 0.62));
      crown(kit, outline, kit.groundY + height, WARM, 0.9);
      base = kit.groundY + height;
    }
  },
};

const caesars: IRecipe = {
  width: 170,
  depth: 130,
  back: 35,
  build(kit, x, z, yaw) {
    const { builder, groundY: y } = kit;
    const marble = stone(MARBLE, -1);
    const [px, pz] = localPoint(x, z, yaw, 0, 12);
    block(kit, rectangle(px, pz, yaw, 120, 24), kit.footing, y + 16, stone(MARBLE, 0.5));
    // the colonnade along the Strip: columns, then the entablature across them
    for (let k = 0; k <= 24; k++) {
      const [cx, cz] = localPoint(x, z, yaw, -54 + k * 4.5, 28);
      walls(builder, rectangle(cx, cz, yaw, 1.6, 1.6), kit.footing, y + 13, marble);
    }
    const [ex, ez] = localPoint(x, z, yaw, 0, 27.5);
    block(kit, rectangle(ex, ez, yaw, 112, 3), y + 13, y + 15.6, marble);
    for (const [lx, lz, width, height, turn] of [[-25, -38, 95, 115, -0.35], [45, -50, 70, 98, 0.4], [-60, -12, 55, 88, 0.9]]) {
      const [tx, tz] = localPoint(x, z, yaw, lx, lz);
      const outline = rectangle(tx, tz, yaw + turn, width, 20);
      block(kit, outline, kit.footing, y + height, stone(MARBLE, 0.55, 0.15));
      crown(kit, outline, y + height, CAESARS_BLUE, 2.6);
    }
  },
};

const venetian: IRecipe = {
  width: 180,
  depth: 150,
  back: 50,
  build(kit, x, z, yaw) {
    const { builder, groundY: y } = kit;
    // the campanile: brick shaft, lit belfry, stone attic, pyramid spire and its gold angel
    const [cx, cz] = localPoint(x, z, yaw, -45, 25);
    const square = (half: number) => rectangle(cx, cz, yaw, half * 2, half * 2);
    walls(builder, square(6), kit.footing, y + 60, lamp(BRICK, 0.55));
    walls(builder, square(6), y + 60, y + 68, lamp(WARM, 1.8));
    block(kit, square(6.4), y + 68, y + 74, stone(CREAM, -1));
    taper(builder, cx, cz, yaw, y + 74, y + 95, 6.4, 0, lamp(GOLD, 0.9));
    strut(builder, [cx, y + 95, cz], [cx, y + 99, cz], 0.8, 0.4, lamp(GOLD, 4));
    // the Venetian's tower and the Palazzo, gold lit
    const [vx, vz] = localPoint(x, z, yaw, 15, -35);
    wings(kit, vx, vz, yaw, 55, 20, 145, stone(GOLD_STONE, 0.6, 0.2), GOLD);
    const [qx, qz] = localPoint(x, z, yaw, 60, -75);
    const palazzo = rectangle(qx, qz, yaw + 0.3, 60, 28);
    block(kit, palazzo, kit.footing, y + 196, glass(BRONZE_GLASS, 0.6, 0.55));
    crown(kit, palazzo, y + 196, GOLD, 2.2);
  },
};

const treasureIsland: IRecipe = {
  width: 110,
  depth: 110,
  back: 0,
  build(kit, x, z, yaw) {
    wings(kit, x, z, yaw, 45, 18, 110, stone(SAND, 0.55, 0.05), TI_RED);
  },
};

const fashionShow: IRecipe = {
  width: 170,
  depth: 100,
  back: 5,
  build(kit, x, z, yaw) {
    const { builder, groundY: y } = kit;
    const [mx, mz] = localPoint(x, z, yaw, 0, -15);
    kit.podium(mx, mz, yaw, 150, 60, 22, WHITE);
    // the cloud: a lens of screens on three masts over the plaza
    const lens = counterClockwise(Array.from({ length: 28 }, (_, k): TPoint => localPoint(x, z, yaw, 73 * Math.cos((k / 28) * Math.PI * 2), 22 + 28 * Math.sin((k / 28) * Math.PI * 2))));
    walls(builder, lens, y + 34, y + 37, lamp(WHITE, 1.4));
    cap(builder, lens, y + 37, roof);
    cap(builder, lens, y + 34, facadePaint(WHITE, 0.2, 0, FACADE.wheel, 1.5), true);
    for (const [lx, lz] of [[-40, 22], [0, 40], [40, 22]]) strut(builder, at(x, z, yaw, lx, lz, kit.footing), at(x, z, yaw, lx, lz, y + 34), 1.6, 1.2, steel);
  },
};

const flamingo: IRecipe = {
  width: 130,
  depth: 100,
  back: 18,
  build(kit, x, z, yaw) {
    const { builder, groundY: y } = kit;
    const [tx, tz] = localPoint(x, z, yaw, 0, -35);
    const tower = rectangle(tx, tz, yaw, 80, 20);
    block(kit, tower, kit.footing, y + 100, stone(BLUSH, 0.6, 0.12));
    crown(kit, tower, y + 100, NEON_PINK, 2.6);
    const [px, pz] = localPoint(x, z, yaw, 0, 12);
    kit.podium(px, pz, yaw, 110, 34, 14, NEON_PINK);
    // the neon bloom on the corner, tubes chasing up it
    const [nx, nz] = localPoint(x, z, yaw, -48, 26);
    walls(builder, circle(nx, nz, 9), kit.footing, y + 26, facadePaint(NEON_PINK, 0, 0, FACADE.crown, 3.2));
    cap(builder, circle(nx, nz, 9), y + 26, lamp(NEON_PINK, 1.5));
  },
};

const horseshoe: IRecipe = {
  width: 110,
  depth: 50,
  back: 0,
  build(kit, x, z, yaw) {
    const outline = rectangle(x, z, yaw, 95, 22);
    block(kit, outline, kit.footing, kit.groundY + 95, stone(SAND, 0.55, 0.08));
    crown(kit, outline, kit.groundY + 95, GOLD, 2);
  },
};

const planetHollywood: IRecipe = {
  width: 120,
  depth: 100,
  back: 15,
  build(kit, x, z, yaw) {
    const [tx, tz] = localPoint(x, z, yaw, 0, -35);
    const tower = rectangle(tx, tz, yaw, 70, 24);
    block(kit, tower, kit.footing, kit.groundY + 120, glass(DARK_GLASS, 0.62, 0.6));
    crown(kit, tower, kit.groundY + 120, WHITE, 2.2);
    const [px, pz] = localPoint(x, z, yaw, 0, 15);
    kit.podium(px, pz, yaw, 110, 40, 18, VIOLET);
  },
};

const cosmopolitan: IRecipe = {
  width: 110,
  depth: 100,
  back: 10,
  build(kit, x, z, yaw) {
    for (const [lx, height] of [[-22, 184], [22, 176]]) {
      const [tx, tz] = localPoint(x, z, yaw, lx, -22);
      const tower = rectangle(tx, tz, yaw, 34, 28);
      block(kit, tower, kit.footing, kit.groundY + height, glass(BLUE_GLASS, 0.66, 0.62));
      crown(kit, tower, kit.groundY + height, ICE, 2.4);
    }
    const [px, pz] = localPoint(x, z, yaw, 0, 22);
    kit.podium(px, pz, yaw, 100, 34, 16, ICE);
  },
};

// the High Roller: a blue rim and its cabins on a leaning frame, 167.6 m to the top
const WHEEL = { radius: 79, hub: 88, band: 2.4, segments: 96, cabins: 28, cabin: 3.4 };
const highRoller: IRecipe = {
  width: WHEEL.radius * 2 + 20,
  depth: 50,
  back: 0,
  build(kit, x, z, yaw) {
    const { builder } = kit;
    const hub = kit.groundY + WHEEL.hub;
    const point = (angle: number, radius: number, lz: number): TVec3 => at(x, z, yaw, radius * Math.cos(angle), lz, hub + radius * Math.sin(angle));
    const rim = lamp(RIM_BLUE, 2.4);
    for (const face of [1, -1]) {
      const nx = Math.sin(yaw) * face;
      const nz = Math.cos(yaw) * face;
      const first = builder.vertexCount;
      for (let k = 0; k <= WHEEL.segments; k++) {
        const angle = (k / WHEEL.segments) * Math.PI * 2;
        for (const radius of [WHEEL.radius - WHEEL.band / 2, WHEEL.radius + WHEEL.band / 2]) {
          const [px, py, pz] = point(angle, radius, face * 0.6);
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
    // round glass cabins lit from inside, hung outside the rim, and the cable spokes that hold the rim to the hub
    const cabin = lamp(ICE, 1.3);
    const spoke = lamp(RIM_BLUE, 1.1);
    for (let k = 0; k < WHEEL.cabins; k++) {
      const angle = (k / WHEEL.cabins) * Math.PI * 2;
      ball(builder, point(angle, WHEEL.radius + WHEEL.cabin + 1.2, 0), WHEEL.cabin, cabin, 6, 12);
      for (const face of [1, -1]) strut(builder, point(0, 0, face * 0.6), point(angle + face * 0.06, WHEEL.radius, face * 0.6), 0.35, 0.35, spoke);
    }
    ball(builder, point(0, 0, 0), 5, steel, 6, 12);
    // two legs from the hub, spread in the wheel's plane and leaning back
    for (const side of [-1, 1]) strut(builder, point(0, 0, -1.5), at(x, z, yaw, side * 36, -14, kit.footing), 2.4, 2.4, steel);
  },
};

const curvedTower = (radius: number, half: number, height: number, paint: IPaint, top: Color, glow: number): IRecipe => ({
  width: 2 * radius * Math.sin(half) + 30,
  depth: 24 + radius * (1 - Math.cos(half)) + 10,
  back: -(radius * (1 - Math.cos(half))) / 2,
  build(kit, x, z, yaw) {
    const outline = arc(x, z, yaw, radius, 24, half);
    block(kit, outline, kit.footing, kit.groundY + height, paint);
    crown(kit, outline, kit.groundY + height, top, glow);
  },
});

const resortsWorld: IRecipe = {
  width: 100,
  depth: 40,
  back: 0,
  build(kit, x, z, yaw) {
    const outline = rectangle(x, z, yaw, 85, 30);
    block(kit, outline, kit.footing, kit.groundY + 200, glass(DARK_GLASS, 0.5, 0.7));
    crown(kit, outline, kit.groundY + 200, RESORTS_RED, 3);
  },
};

const strat: IRecipe = {
  width: 60,
  depth: 60,
  back: 0,
  build(kit, x, z, yaw) {
    const { builder, groundY: y } = kit;
    taper(builder, x, z, yaw, kit.footing, y + 255, 9, 6, stone(CONCRETE, -1));
    walls(builder, circle(x, z, 21), y + 255, y + 262, lamp(WHITE, 1.6));
    block(kit, circle(x, z, 24), y + 262, y + 273, stone(CONCRETE, 0.7, 0.3));
    walls(builder, circle(x, z, 21), y + 273, y + 281, lamp(VIOLET, 1.6));
    cap(builder, circle(x, z, 21), y + 281, roof);
    strut(builder, [x, y + 281, z], [x, y + 350, z], 1.4, 0.4, lamp(WHITE, 1.4));
    ball(builder, [x, y + 351, z], 1.2, lamp(TI_RED, 8), 4, 8);
  },
};

const luxorPyramid: IRecipe = {
  width: 190,
  depth: 190,
  back: 0,
  build(kit, x, z, yaw) {
    taper(kit.builder, x, z, yaw, kit.footing, kit.groundY + 107, 90, 0, glass(DARK_GLASS, 0.3, 0.1));
  },
};

/** The venue's landmarks that have a building of their own, by the track's landmark id. */
export const LANDMARK_RECIPES: Readonly<Record<string, IRecipe>> = {
  'high-roller': highRoller,
  'fashion-show': fashionShow,
  'treasure-island': treasureIsland,
  venetian,
  'caesars-palace': caesars,
  flamingo,
  horseshoe,
  bellagio,
  'eiffel-tower': paris,
  'planet-hollywood': planetHollywood,
  cosmopolitan,
};

/** Where a skyline entry stands, from the point where the Strip piece starts (x east, z south). */
export const skylineSpot = (origin: { readonly x: number; readonly z: number }, entry: ISkylineEntry): TPoint => [origin.x + entry.east, origin.z - entry.north];

/** The Luxor, whose beam the skylights draw from the top of its pyramid. */
export const LUXOR: ISkylineEntry & { readonly top: number } = { east: -80, north: -1900, recipe: luxorPyramid, top: 107 };

/** Skyline only (spec e.4): north of the lap, seen from the pit building and the Strip; the Luxor far to the south. */
export const SKYLINE: readonly ISkylineEntry[] = [
  LUXOR,
  { east: 110, north: 300, recipe: curvedTower(110, 0.55, 187, glass(BRONZE_GLASS, 0.5, 0.58), GOLD, 1.2) }, // Wynn
  { east: 190, north: 440, recipe: curvedTower(100, 0.55, 192, glass(BRONZE_GLASS, 0.5, 0.52), GOLD, 1.2) }, // Encore
  { east: -190, north: 1000, recipe: resortsWorld },
  { east: 110, north: 1150, recipe: curvedTower(90, 0.6, 224, glass(BLUE_GLASS, 0.55, 0.64), WHITE, 1.8) }, // Fontainebleau
  { east: 180, north: 2700, recipe: strat },
];
