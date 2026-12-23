// The places a viewer names at a glance (gdd 14.3, monaco.md 5): the round tower and the salmon block at Sainte
// Devote, Casino Square, the terraced hotel at the hairpin, the white block and the ship like clubhouse at the chicane,
// the pit building, the pool, the Rascasse terrace, the green slope and the palace on the Rock, and the grandstands.
// Generic massing only: no lettering, signs, flags or emblems anywhere.
import { Color } from 'three';
import { at, CASINO_S, GRANDSTANDS, PALACE, TUNNEL } from '../../track/monaco/data';
import { BAY, GROUND, STOREY, STYLE } from './facade';
import { box, cap, circle, counterClockwise, frustum, grow, lathe, quad, rectangle, walls, type IPaint, type TPoint, type TVec3 } from './geometry';
import { named, PAVEMENT_WIDTH, type IKit, type TSide } from './kit';
import { WATER_Y } from './site';

const WHITE = '#f1efe9';
const CREAM = '#e9dcc0';
const SALMON = '#e3a58e';
const PALACE_STONE = '#e3cc9c';
const PITS = '#e9e9e4';
const STONE = '#d9d2c3';
const ROOF = '#a9a49b';
const ZINC = '#5f6a73';
const VERDIGRIS = '#5f8073';
const WINDOW = '#2b2f33';
const GLASS = '#25333d';
const CONCRETE = '#9d9a94';
const STEEL = '#c9ccd0';
const LAWN = '#4c7433';
const SOIL = '#4d3b2a';
const FLOWERS = ['#c8262a', '#e9c84a', '#8a4fa8', '#f2f0ea', '#e0607e'];
const RED_SEATS = '#b5282f';
const BLUE_SEATS = '#2b4c9a';
const TILES = '#d5e5ea';
const POOL = '#1d9fb4';
const DECK = '#ddd8cb';
const PARASOLS = ['#f4f2ec', '#1f2f52', '#f4f2ec', '#2d6fb6'];

const TREAD = 0.85; // grandstand row depth
const RISE = 0.45;
const FRONT = 1.2; // the stand's front wall
const STAND_GAP = 3.4; // barrier face to stand front: the pavement and a little air

const darker = (paint: IPaint, k: number): IPaint => ({ colour: paint.colour.clone().multiplyScalar(k), extras: paint.extras });

/** A point in a frame at (x, z) turned by yaw, local +Z along (sin yaw, cos yaw) as in rectangle(). */
const local = (x: number, z: number, yaw: number, lx: number, lz: number): TPoint => [
  x + lx * Math.cos(yaw) + lz * Math.sin(yaw),
  z - lx * Math.sin(yaw) + lz * Math.cos(yaw),
];

const bounds = (x0: number, z0: number, x1: number, z1: number) => counterClockwise([[x0, z0], [x1, z0], [x1, z1], [x0, z1]]);

const centroid = (outline: readonly TPoint[]): TPoint => {
  let x = 0;
  let z = 0;
  for (const [px, pz] of outline) {
    x += px;
    z += pz;
  }
  return [x / outline.length, z / outline.length];
};

/** The lowest ground under an outline, from its corners and centre. */
const lowest = (kit: IKit, outline: readonly TPoint[]) => {
  const [cx, cz] = centroid(outline);
  return outline.reduce((low, [x, z]) => Math.min(low, kit.site.ground(x, z)), kit.site.ground(cx, cz));
};

const highest = (kit: IKit, outline: readonly TPoint[]) => Math.max(...outline.map(([x, z]) => kit.site.ground(x, z)));

/** Facade walls in whole bays from the street level up, over a stone plinth down to the lowest ground; returns the top. */
const facadeBlock = (kit: IKit, outline: readonly TPoint[], street: number, floors: number, upper: number, streetStyle: number, colour: string) => {
  const low = lowest(kit, outline) - 0.4;
  if (street - low > 0.05) walls(kit.matte, outline, low, street, kit.paint(STONE), { step: 8 });
  const top = street + GROUND + floors * STOREY;
  walls(kit.facade, outline, street, top, kit.wallPaint(upper, streetStyle, colour), { rows: floors + 1, step: 6, bay: BAY });
  return top;
};

/** Upper storeys only, from a given height (over the tunnel, on decks); returns the top. */
const upperBlock = (kit: IKit, outline: readonly TPoint[], base: number, floors: number, upper: number, colour: string) => {
  const top = base + floors * STOREY;
  walls(kit.facade, outline, base, top, kit.wallPaint(upper, upper, colour), { rows: floors, step: 6, bay: BAY, v0: GROUND });
  return top;
};

/** A flat roof behind a stone cornice. */
const flatRoof = (kit: IKit, outline: readonly TPoint[], top: number) => {
  const lip = grow(outline, 0.3);
  const stone = kit.paint(STONE);
  walls(kit.matte, lip, top - 0.4, top + 0.45, stone, { step: 8 });
  cap(kit.matte, lip, top - 0.4, stone, true);
  cap(kit.matte, lip, top + 0.45, kit.paint(ROOF));
};

/** A zinc mansard over a stone cornice, with a dormer in every bay. */
const mansard = (kit: IKit, outline: readonly TPoint[], top: number, height: number) => {
  const eaves = grow(outline, 0.45);
  const stone = kit.paint(STONE);
  walls(kit.matte, eaves, top - 0.55, top, stone, { step: 8 });
  cap(kit.matte, eaves, top - 0.55, stone, true);
  const ridge = grow(outline, -height * 0.42);
  const zinc = kit.paint(ZINC);
  frustum(kit.matte, eaves, ridge, top, top + height, zinc);
  cap(kit.matte, ridge, top + height, darker(zinc, 0.8));
  const glass = kit.paint(WINDOW);
  outline.forEach(([ax, az], i) => {
    const [bx, bz] = outline[(i + 1) % outline.length];
    const length = Math.hypot(bx - ax, bz - az);
    const count = Math.floor(length / BAY) - 1;
    if (count < 1) return;
    const tx = (bx - ax) / length;
    const tz = (bz - az) / length;
    const yaw = Math.atan2(-tz, tx); // local +Z along the outward normal (-tz, tx)
    const margin = (length - count * BAY) / 2;
    for (let k = 0; k < count; k++) {
      const along = margin + (k + 0.5) * BAY;
      // the dormer's front sits in the facade plane, its body runs back into the slope
      const x = ax + tx * along + tz * 0.55;
      const z = az + tz * along - tx * 0.55;
      box(kit.matte, x, z, yaw, 1.3, 1.1, top, top + height * 0.62, stone);
      box(kit.matte, x - tz * 0.56, z + tx * 0.56, yaw, 0.8, 0.04, top + 0.35, top + height * 0.55, glass);
    }
  });
};

/** A terracotta hip roof from the facade atlas's tile cells, with eaves and their soffit. */
const tiledRoof = (kit: IKit, outline: readonly TPoint[], top: number, rise: number) => {
  const eaves = grow(outline, 0.6);
  const ridge = grow(outline, 0.6 - rise / Math.tan(0.5)); // about 29 degrees
  const tiles = kit.wallPaint(STYLE.classic, STYLE.shops, WHITE); // roofs take their cells from the roof row
  frustum(kit.facade, eaves, ridge, top, top + rise, tiles);
  cap(kit.facade, ridge, top + rise, tiles);
  cap(kit.matte, eaves, top, kit.paint(STONE), true);
};

/** A floor slab's edge standing proud of the facade, seen from above and below. */
const slab = (kit: IKit, outline: readonly TPoint[], y: number, out: number, colour: string) => {
  const edge = grow(outline, out);
  const paint = kit.paint(colour);
  walls(kit.matte, edge, y - 0.22, y, paint, { step: 8 });
  cap(kit.matte, edge, y, paint);
  cap(kit.matte, edge, y - 0.22, paint, true);
};

const railing = (kit: IKit, outline: readonly TPoint[], y: number, out: number) =>
  walls(kit.gloss, grow(outline, out), y, y + 1.05, kit.paint(GLASS), { step: 8 });

/** Sun shade of a building that follows the track, as boxes about 16 m long. */
const shadeStrip = (kit: IKit, s0: number, s1: number, side: TSide, near: number, far: number, base: number, top: number) => {
  const pieces = Math.max(1, Math.round(Math.abs(s1 - s0) / 16));
  const mid = (side * (near + far)) / 2;
  for (let k = 0; k < pieces; k++) {
    const sa = s0 + ((s1 - s0) * k) / pieces;
    const sb = s0 + ((s1 - s0) * (k + 1)) / pieces;
    const a = kit.point(sa, mid);
    const b = kit.point(sb, mid);
    const centre = kit.point((sa + sb) / 2, mid);
    kit.shade.addBox(centre.x, centre.z, kit.faceTrack((sa + sb) / 2, side), Math.hypot(b.x - a.x, b.z - a.z) + 1, far - near, base, top);
  }
};

/** A block that follows the track between |d| near and far, its street level at the road's height or the ground's. */
const stripBlock = (kit: IKit, s0: number, s1: number, side: TSide, near: number, far: number, floors: number, upper: number, street: number, colour: string) => {
  const outline = kit.strip(s0, s1, side, near, far);
  const level = Math.max(kit.point((s0 + s1) / 2, side * near).y, lowest(kit, outline));
  const top = facadeBlock(kit, outline, level, floors, upper, street, colour);
  shadeStrip(kit, s0, s1, side, near, far, level - 1, top + 1);
  kit.reserve(kit.zone(s0 - 3, s1 + 3, side, near - 2, far + 4));
  return { outline, level, top };
};

/** The round tower at Sainte Devote: a drum of flats with a balcony ring on every floor and a set back penthouse. */
const TOWER = { s: at(233), d: 31, radius: 13, floors: 17 } as const;
const towerDrum = (kit: IKit) => {
  const centre = kit.point(TOWER.s, TOWER.d);
  const drum = circle(centre.x, centre.z, TOWER.radius, 36);
  return { centre, drum, street: Math.max(centre.y, lowest(kit, drum)) };
};

/** Balconies on floors f0 to f1. */
const towerBalconies = (f0: number, f1: number) =>
  named('towerBalconies', (kit) => {
    const { drum, street } = towerDrum(kit);
    for (let f = f0; f < f1; f++) {
      const y = street + GROUND + f * STOREY;
      slab(kit, drum, y, 1.6, WHITE);
      railing(kit, drum, y, 1.5);
    }
  });

const roundTower = (kit: IKit) => {
  kit.begin();
  const { drum, street } = towerDrum(kit);
  facadeBlock(kit, drum, street, TOWER.floors, STYLE.modern, STYLE.lobby, WHITE);
};

// the penthouse in a job of its own, still part of the tower's landmark
const towerCrown = (kit: IKit) => {
  const { centre, drum, street } = towerDrum(kit);
  const radius = TOWER.radius;
  const top = street + GROUND + TOWER.floors * STOREY; // where facadeBlock left the drum
  const crown = circle(centre.x, centre.z, radius - 3.5, 28);
  const crownTop = upperBlock(kit, crown, top, 2, STYLE.terrace, WHITE);
  slab(kit, drum, top, 0.4, WHITE);
  railing(kit, drum, top, 0.3);
  flatRoof(kit, crown, crownTop);
  const side = radius * Math.sqrt(Math.PI); // the square of equal area
  kit.shade.addBox(centre.x, centre.z, 0, side, side, street - 1, crownTop);
  kit.reserve(circle(centre.x, centre.z, radius + 7, 16));
};

/** The salmon pink block beyond the tower, on the outside of the climb. */
const salmonBlock = (kit: IKit) => {
  kit.begin();
  const { outline, top } = stripBlock(kit, at(280), at(320), 1, 13, 29, 13, STYLE.classic, STYLE.shops, SALMON);
  flatRoof(kit, outline, top);
};

/** Casino Square: an oval lawn with flower beds and palms inside the right hander, the casino like palace behind it
 * with domed corner towers, a large hotel front on the left and a cafe front where the road drops to Mirabeau. */
const casinoFrame = (kit: IKit) => {
  const s = CASINO_S;
  const h = kit.heading(s);
  const origin = kit.point(s, 0);
  // along the road, and out to the driver's right
  const at = (along: number, out: number): TPoint => [origin.x - Math.sin(h) * along + Math.cos(h) * out, origin.z - Math.cos(h) * along - Math.sin(h) * out];
  const oval = (scale: number, segments: number) =>
    counterClockwise(Array.from({ length: segments }, (_, k) => at(17 * scale * Math.cos((k / segments) * Math.PI * 2), 27 + 10.5 * scale * Math.sin((k / segments) * Math.PI * 2))));
  const lawn = oval(1, 40);
  return { at, oval, lawn, lawnY: highest(kit, lawn) + 0.35, towardTrack: Math.atan2(-Math.cos(h), Math.sin(h)) };
};

const casinoGardens = (kit: IKit) => {
  const { at, oval, lawn, lawnY } = casinoFrame(kit);
  // the lawn, raised a step on a stone kerb, with a flower bed in its middle and a ring of smaller ones
  walls(kit.matte, lawn, lowest(kit, lawn) - 0.4, lawnY, kit.paint(STONE), { step: 6 });
  cap(kit.matte, lawn, lawnY, kit.paint(LAWN));
  kit.garden(lawn);
  const bed = (outline: readonly TPoint[], colour: string) => {
    walls(kit.matte, outline, lawnY - 0.1, lawnY + 0.24, kit.paint(SOIL));
    cap(kit.matte, outline, lawnY + 0.24, kit.paint(colour));
  };
  bed(oval(0.42, 24), FLOWERS[0]);
  for (let k = 0; k < 10; k++) {
    const a = (k / 10) * Math.PI * 2;
    const [x, z] = at(13.2 * Math.cos(a), 27 + 7.4 * Math.sin(a));
    bed(circle(x, z, 1.3, 14), FLOWERS[(k % (FLOWERS.length - 1)) + 1]);
  }
  for (let k = 0; k < 14; k++) {
    const a = ((k + 0.5) / 14) * Math.PI * 2;
    const [x, z] = at(20.5 * Math.cos(a), 27 + 13.5 * Math.sin(a));
    kit.props.palm(x, kit.site.ground(x, z), z, 9 + kit.random() * 4);
  }
};

// the casino like palace across the lawn: four storeys, a mansard, a raised centre and two domed corner towers
const casinoPalace = (kit: IKit) => {
  const { at, lawnY, towardTrack } = casinoFrame(kit);
  kit.begin();
  const [cx, cz] = at(0, 62);
  const body = rectangle(cx, cz, towardTrack, 56, 26);
  const street = Math.max(lowest(kit, body), lawnY - 0.35);
  const top = facadeBlock(kit, body, street, 3, STYLE.ornate, STYLE.lobby, CREAM);
  mansard(kit, body, top, 3.6);
  const [px, pz] = at(0, 48);
  const porch = rectangle(px, pz, towardTrack, 15, 4);
  flatRoof(kit, porch, facadeBlock(kit, porch, street, 4, STYLE.ornate, STYLE.lobby, CREAM));
  for (const along of [-23.5, 23.5]) {
    const [x, z] = at(along, 53.5);
    const tower = rectangle(x, z, towardTrack, 9, 9);
    const towerTop = facadeBlock(kit, tower, street, 5, STYLE.ornate, STYLE.lobby, CREAM);
    const ring = grow(tower, 0.4);
    walls(kit.matte, ring, towerTop - 0.5, towerTop + 0.2, kit.paint(STONE));
    cap(kit.matte, ring, towerTop + 0.2, kit.paint(STONE));
    lathe(kit.matte, x, towerTop + 0.2, z, [[4.1, 0], [4.1, 1.1], [3.6, 2.8], [2.4, 4.3], [0.9, 5.3], [0.3, 6.1], [0.08, 7.4]], 16, kit.paint(VERDIGRIS));
    kit.shade.addBox(x, z, towardTrack, 9, 9, street, towerTop + 6);
  }
  kit.shade.addBox(cx, cz, towardTrack, 56, 26, street - 1, top + 3);
  for (let k = 0; k < 6; k++) {
    const [x, z] = at(-25 + k * 10, 44);
    kit.props.palm(x, kit.site.ground(x, z), z, 10 + kit.random() * 3);
  }
  kit.reserve(counterClockwise([at(-34, 9), at(34, 9), at(34, 80), at(-34, 80)]));
};

// the large hotel front on the left of the square, and the cafe front past it
const casinoFronts = (kit: IKit) => {
  kit.begin();
  const hotel = stripBlock(kit, at(872), at(925), 1, 14.5, 36, 6, STYLE.ornate, STYLE.shops, CREAM);
  mansard(kit, hotel.outline, hotel.top, 3.4);
  kit.begin();
  const cafe = stripBlock(kit, at(945), at(985), 1, 14, 31, 3, STYLE.ornate, STYLE.shops, WHITE);
  mansard(kit, cafe.outline, cafe.top, 3.2);
  for (let k = 0; k < 5; k++) {
    const p = kit.point(at(878) + k * 11, 11.5);
    kit.props.palm(p.x, p.y, p.z, 9 + kit.random() * 3);
  }
};

/** The terraced hotel at the hairpin: a tall wing facing the hairpin, a lower one over the tunnel and the lowest on the
 * seafront, balconies on every floor and spectators on those that look onto the hairpin. */
const HOTEL = { from: at(1508), to: at(1640) } as const;
const hotelRoad = (kit: IKit) => Math.min(kit.point(HOTEL.from, 0).y, kit.point(HOTEL.to, 0).y);
const terraces = (kit: IKit, outline: readonly TPoint[], base: number, floors: number) => {
  for (let f = 0; f < floors; f++) slab(kit, outline, base + f * STOREY, 1.3, WHITE);
};

const hotelWest = (kit: IKit) => {
  kit.begin();
  const { from, to } = HOTEL;
  const road = hotelRoad(kit);
  const west = kit.strip(from, to, -1, 13, 34);
  const westStreet = Math.max(road, lowest(kit, west));
  const westTop = facadeBlock(kit, west, westStreet, 9, STYLE.terrace, STYLE.lobby, CREAM);
  terraces(kit, west, westStreet + GROUND, 9);
  flatRoof(kit, west, westTop);
  shadeStrip(kit, from, to, -1, 13, 34, westStreet - 1, westTop);
  kit.reserve(kit.zone(from - 6, to + 6, -1, 0, 38));
};

// spectators on the west wing's balconies, along its face and on its end toward the hairpin
const hotelCrowd = (kit: IKit) => {
  const { from, to } = HOTEL;
  const westStreet = Math.max(hotelRoad(kit), lowest(kit, kit.strip(from, to, -1, 13, 34)));
  // a balcony the wing lost to the hairpin's pavement has no spectators either
  const onWing = (p: { readonly x: number; readonly z: number }, s: number) => kit.clearance(p.x, p.z, s) >= PAVEMENT_WIDTH;
  for (let f = 1; f <= 7; f++) {
    const y = westStreet + GROUND + (f - 1) * STOREY;
    for (let s = from + 2; s < to - 2; s += 3.6) {
      if (kit.random() > 0.55) continue;
      const p = kit.point(s, -34.7);
      if (onWing(p, s)) kit.props.crowd(p.x, y, p.z, kit.faceTrack(s, -1) + Math.PI, 3.3);
    }
    for (let d = 15; d < 33; d += 3.6) {
      if (kit.random() > 0.7) continue;
      const p = kit.point(from - 0.7, -d);
      if (onWing(p, from)) kit.props.crowd(p.x, y, p.z, kit.heading(from), 3.3);
    }
  }
};

// podiums beside the tunnel shell carry the middle wing, its deck over the tunnel's ceiling
const hotelMiddle = (kit: IKit) => {
  kit.begin();
  const { from, to } = HOTEL;
  const deck = hotelRoad(kit) + 6.4;
  for (const [side, near, far] of [[-1, kit.wall(from, -1) + 1.7, 13], [1, kit.wall(from, 1) + 4.4, 11]] as const) {
    const podium = kit.strip(from, to, side, near, far);
    walls(kit.facade, podium, lowest(kit, podium) - 0.4, deck, kit.wallPaint(STYLE.plain, STYLE.lobby, CREAM), { rows: 2, step: 6, bay: BAY });
  }
  const middle = kit.strip(from, to, 1, -13, 11);
  const middleTop = upperBlock(kit, middle, deck, 7, STYLE.terrace, CREAM);
  terraces(kit, middle, deck, 7);
  flatRoof(kit, middle, middleTop);
  shadeStrip(kit, from, to, 1, -13, 11, deck, middleTop);
};

const hotelEast = (kit: IKit) => {
  kit.begin();
  const { from, to } = HOTEL;
  const east = kit.strip(from, to, 1, 11, 22);
  const eastStreet = lowest(kit, east);
  const eastTop = facadeBlock(kit, east, eastStreet, 4, STYLE.terrace, STYLE.lobby, CREAM);
  terraces(kit, east, eastStreet + GROUND, 4);
  flatRoof(kit, east, eastTop);
  shadeStrip(kit, from, to, 1, 11, 22, eastStreet - 1, eastTop);
  kit.reserve(kit.zone(from - 6, to + 6, 1, 0, 25));
};

/** A paved terrace over the tunnel where the hotel does not stand, so the shell's unlit roof is never seen from above:
 * stone walls from the ground up both sides into a parapet, and palms along the sea side. */
const LID = { top: 6.6, landward: 2.2, seaward: 5, wall: 0.5, parapet: 1, palmEvery: 28 } as const; // m above the road, past the barrier faces
const tunnelLid = (kit: IKit) => {
  kit.begin();
  // just inside each portal, whose headwall hides the ends
  for (const [from, to] of [[TUNNEL.from + 0.5, HOTEL.from], [HOTEL.to, TUNNEL.to - 0.5]] as const) {
    let road = -Infinity;
    let landward = 0;
    let seaward = 0;
    for (let s = from; s <= to; s += 5) {
      road = Math.max(road, kit.point(s, 0).y);
      landward = Math.max(landward, kit.wall(s, -1) + LID.landward);
      seaward = Math.max(seaward, kit.wall(s, 1) + LID.seaward);
    }
    const top = road + LID.top;
    cap(kit.matte, kit.strip(from, to, 1, -landward, seaward), top, kit.paint(DECK));
    for (const [side, far] of [[-1, landward], [1, seaward]] as const) {
      const wall = kit.strip(from, to, side, far - LID.wall, far);
      walls(kit.matte, wall, WATER_Y, top + LID.parapet, kit.paint(STONE), { step: 8 });
      cap(kit.matte, wall, top + LID.parapet, kit.paint(STONE));
    }
    for (let s = from + LID.palmEvery / 2; s < to - LID.palmEvery / 2; s += LID.palmEvery) {
      const p = kit.point(s, seaward - 2);
      kit.props.palm(p.x, top, p.z, 8 + kit.random() * 3);
    }
    kit.reserve(kit.zone(from, to, 1, -landward - 2, seaward + 2));
  }
};

const CLUBHOUSE_S = TUNNEL.to + 60; // on the harbour side of the quay out of the tunnel, before the chicane
/** The ship like clubhouse on piles over the harbour: stacked white decks stepping back, glass rails and a mast frame. */
const clubhouse = (kit: IKit) => {
  kit.begin();
  const centre = kit.point(CLUBHOUSE_S, 25);
  const yaw = kit.faceTrack(CLUBHOUSE_S, 1) + Math.PI / 2; // local +Z along the quay
  const deckAt = (length: number, width: number, shift: number) => {
    const half = length / 2 - width / 2;
    const r = width / 2;
    const points: TPoint[] = [];
    for (const end of [1, -1]) {
      for (let k = 0; k <= 8; k++) {
        const a = (end > 0 ? -Math.PI / 2 : Math.PI / 2) + (k / 8) * Math.PI;
        points.push(local(centre.x, centre.z, yaw, r * Math.sin(a), shift + end * half + r * Math.cos(a)));
      }
    }
    return counterClockwise(points);
  };
  const decks = [deckAt(62, 22, 0), deckAt(54, 19, -3), deckAt(44, 16, -6), deckAt(28, 12, -9)];
  let base = 1.6;
  walls(kit.facade, decks[0], base, base + GROUND, kit.wallPaint(STYLE.terrace, STYLE.lobby, WHITE), { rows: 2, step: 6, bay: BAY });
  slab(kit, decks[0], base, 0.6, WHITE);
  base += GROUND;
  decks.forEach((outline, level) => {
    if (level > 0) base = upperBlock(kit, outline, base, 1, STYLE.terrace, WHITE);
    slab(kit, outline, base, 1.4, WHITE);
    railing(kit, outline, base, 1.3);
  });
  cap(kit.matte, decks[3], base + 0.05, kit.paint(STONE));
  const concrete = kit.paint(CONCRETE);
  for (let along = -27; along <= 27; along += 9) {
    for (const across of [-7, 0, 7]) {
      const [x, z] = local(centre.x, centre.z, yaw, across, along);
      box(kit.matte, x, z, yaw, 0.7, 0.7, WATER_Y, 1.4, concrete);
    }
  }
  const steel = kit.paint(STEEL);
  for (const across of [-2.6, 2.6]) {
    const [x, z] = local(centre.x, centre.z, yaw, across, 4);
    box(kit.matte, x, z, yaw, 0.45, 0.45, base, base + 21, steel);
  }
  const [mx, mz] = local(centre.x, centre.z, yaw, 0, 4);
  for (const y of [6, 12, 18, 21]) box(kit.matte, mx, mz, yaw, 6.2, 0.3, base + y - 0.3, base + y, steel);
  kit.shade.addBox(centre.x, centre.z, yaw, 22, 62, WATER_Y, base);
  kit.reserve(grow(decks[0], 4));
};

/** The pit building between the start straight and the pool: garages below, hospitality and a roof terrace above. */
// the lane the road draws: in after Rascasse, behind the garages, out beside Sainte Devote
const pitLane = (kit: IKit) => {
  kit.reserve(kit.zone(at(2953), kit.track.length + at(140), -1, 4, 40));
  kit.reserve(kit.zone(at(140), at(250), -1, 4, 22));
};

const pitBuilding = (kit: IKit) => {
  kit.begin();
  const { outline, top } = stripBlock(kit, at(3055), at(3295), -1, 11, 32.5, 1, STYLE.terrace, STYLE.lobby, PITS);
  slab(kit, outline, top - STOREY, 1.1, PITS);
  flatRoof(kit, outline, top);
  railing(kit, outline, top + 0.45, -0.3);
  for (let s = at(3065); s < at(3290); s += 12) {
    for (const d of [-15, -27]) {
      const p = kit.point(s, d);
      kit.props.parasol(p.x, top + 0.45, p.z, new Color(PARASOLS[Math.floor(kit.random() * PARASOLS.length)]));
    }
  }
};

/** The pool between the start straight and the harbour: a raised deck round a tiled basin of turquoise water. */
const swimmingPool = (kit: IKit) => {
  // between the pit lane (x 7 to 15) and the pool section's barrier (x 40)
  const [x0, z0, x1, z1] = [16.5, -85, 37, -18];
  const [w0, v0, w1, v1] = [20, -80, 33.5, -23];
  const deck = bounds(x0, z0, x1, z1);
  const water = bounds(w0, v0, w1, v1);
  const deckY = highest(kit, deck) + 0.6;
  const waterY = deckY - 0.3;
  walls(kit.matte, deck, lowest(kit, deck) - 0.4, deckY, kit.paint(STONE), { step: 8 });
  const paving = kit.paint(DECK);
  for (const strip of [bounds(x0, z0, x1, v0), bounds(x0, v1, x1, z1), bounds(x0, v0, w0, v1), bounds(w1, v0, x1, v1)]) cap(kit.matte, strip, deckY, paving);
  walls(kit.matte, [...water].reverse(), waterY - 0.05, deckY, kit.paint(TILES));
  cap(kit.gloss, water, waterY, kit.paint(POOL));
  for (let lane = 1; lane < 6; lane++) {
    box(kit.matte, w0 + ((w1 - w0) * lane) / 6, (v0 + v1) / 2, 0, 0.12, v1 - v0 - 0.4, waterY, waterY + 0.05, kit.paint(lane % 2 ? FLOWERS[0] : FLOWERS[3]));
  }
  for (let k = 0; k < 6; k++) kit.props.parasol(x0 + 1.6, deckY, -74 + k * 10, new Color(PARASOLS[k % 2]));
  kit.reserve(grow(deck, 3));
};

/** The terrace bar on the outside of the Rascasse: a two storey building behind a terrace of parasols. */
const rascasse = (kit: IKit) => {
  kit.begin();
  const { outline, top } = stripBlock(kit, at(2893), at(2927), 1, 15, 25, 1, STYLE.classic, STYLE.shops, CREAM);
  tiledRoof(kit, outline, top, 2.2);
  const terrace = kit.strip(at(2893), at(2927), 1, 9.2, 15);
  const y = highest(kit, terrace) + 0.3;
  walls(kit.matte, terrace, lowest(kit, terrace) - 0.4, y, kit.paint(STONE), { step: 6 });
  cap(kit.matte, terrace, y, kit.paint(DECK));
  for (let s = at(2896); s < at(2926); s += 5) {
    for (const d of [10.8, 13.4]) {
      const p = kit.point(s, d);
      kit.props.parasol(p.x, y, p.z, new Color(PARASOLS[Math.floor(kit.random() * 2)]));
    }
  }
};

/** The salmon building at Antony Noghes and the planted slope behind it that climbs toward the Rock. */
const rockSlope = (kit: IKit) => {
  kit.begin();
  const { outline, top } = stripBlock(kit, at(2955), at(2990), 1, 10, 26, 5, STYLE.classic, STYLE.shops, SALMON);
  tiledRoof(kit, outline, top, 2.6);
  const slope = kit.strip(at(2992), at(3062), 1, 9, 60);
  kit.garden(slope);
  kit.reserve(slope);
  for (let k = 0; k < 26; k++) {
    const p = kit.point(at(2995) + kit.random() * 64, 11 + kit.random() * 46);
    const y = kit.site.ground(p.x, p.z);
    if (kit.random() < 0.6) kit.props.palm(p.x, y, p.z, 8 + kit.random() * 5);
    else kit.props.pine(p.x, y, p.z, 9 + kit.random() * 4);
  }
};

/** Generic palace massing on the Rock: ochre wings with crenellated parapets, corner towers and a taller tower over the
 * harbour side. No flags or emblems. */
const PALACE_YAW = 0.18;
const PALACE_BODY = rectangle(PALACE.x, PALACE.z, PALACE_YAW, 110, 70);

/** A parapet lip with merlons every 2.4 m along the outline. */
const crenellate = (kit: IKit, outline: readonly TPoint[], y: number) => {
  const stone = kit.paint(STONE);
  const lip = grow(outline, 0.25);
  walls(kit.matte, lip, y - 0.4, y + 0.6, stone, { step: 8 });
  cap(kit.matte, lip, y + 0.6, kit.paint(ROOF));
  outline.forEach(([ax, az], i) => {
    const [bx, bz] = outline[(i + 1) % outline.length];
    const length = Math.hypot(bx - ax, bz - az);
    const along = Math.atan2(bx - ax, bz - az);
    for (let t = 1.2; t < length - 0.6; t += 2.4) {
      box(kit.matte, ax + ((bx - ax) * t) / length, az + ((bz - az) * t) / length, along, 0.6, 1.2, y + 0.6, y + 1.5, stone);
    }
  });
};

const palace = (kit: IKit) => {
  kit.begin();
  const { x, z } = PALACE;
  const body = PALACE_BODY;
  const street = lowest(kit, body);
  const top = facadeBlock(kit, body, street, 3, STYLE.classic, STYLE.classic, PALACE_STONE);
  crenellate(kit, body, top);
  kit.shade.addBox(x, z, PALACE_YAW, 110, 70, street - 1, top + 2);
  kit.reserve(rectangle(x, z, PALACE_YAW, 140, 90));
};

// the corner towers and the taller tower over the harbour side
const palaceTowers = (kit: IKit) => {
  kit.begin();
  const { x, z } = PALACE;
  const street = lowest(kit, PALACE_BODY);
  for (const [cx, cz] of rectangle(x, z, PALACE_YAW, 104, 64)) {
    const tower = rectangle(cx, cz, PALACE_YAW, 12, 12);
    crenellate(kit, tower, facadeBlock(kit, tower, street, 5, STYLE.classic, STYLE.classic, PALACE_STONE));
  }
  const [kx, kz] = local(x, z, PALACE_YAW, -20, -30);
  const keep = rectangle(kx, kz, PALACE_YAW, 10, 10);
  crenellate(kit, keep, facadeBlock(kit, keep, street, 8, STYLE.classic, STYLE.classic, PALACE_STONE));
};

interface IStand {
  readonly from: number;
  readonly to: number;
  readonly rows: number;
  readonly seats: string;
  readonly roofed: boolean;
  readonly water: boolean; // on piles over the harbour
}

const SECTION = 4; // metres of stand between cross sections
const BACK_WALL = 0.6; // metres deep, as the shade sees it
const END_BANNER = { from: 1.6, inset: 0.7, proud: 0.05 }; // metres: up from the road, in from the wall's edges, off its face
const SECTIONS_PER_JOB = 12;

/** Sections k0 to k1 of a grandstand on the driver's left: rows of seats stepping up from a front wall, spectators on
 * most of them, and on the start straight a cantilevered roof. */
const standSections = (kit: IKit, stand: IStand, k0: number, k1: number) => {
  const { from, to, rows, roofed, water } = stand;
  const seat = kit.paint(stand.seats);
  const tread = darker(seat, 0.72);
  const grey = kit.paint(CONCRETE);
  const roofPaint = kit.paint(STONE);
  const steel = kit.paint(STEEL);
  const depth = rows * TREAD;
  const seatsTop = FRONT + rows * RISE;
  const top = roofed ? seatsTop + 2.8 : seatsTop + 1;
  const up: TVec3 = [0, 1, 0];
  const down: TVec3 = [0, -1, 0];
  /** A point d metres back from the stand's front at s, lifted above the road. */
  const at = (s: number, d: number, lift: number): TVec3 => {
    const p = kit.point(s, kit.wall(s, 1) + STAND_GAP + d);
    return [p.x, p.y + lift, p.z];
  };
  /** A face between the stand's cross sections at sa and sb, from (d0, lift0) to (d1, lift1). */
  const span = (sa: number, sb: number, d0: number, l0: number, d1: number, l1: number, normal: TVec3, paint: IPaint) =>
    quad(kit.matte, [at(sa, d0, l0), at(sb, d0, l0), at(sb, d1, l1), at(sa, d1, l1)], normal, paint);
  const floorAt = (s: number) => (water ? WATER_Y - kit.point(s, 0).y : -1);

  const steps = Math.ceil((to - from) / SECTION);
  for (let k = k0; k < k1; k++) {
    const sa = from + ((to - from) * k) / steps;
    const sb = from + ((to - from) * (k + 1)) / steps;
    const sm = (sa + sb) / 2;
    const h = kit.heading(sm);
    const toTrack: TVec3 = [Math.cos(h), 0, -Math.sin(h)];
    const away: TVec3 = [-Math.cos(h), 0, Math.sin(h)];
    const floor = floorAt(sm);
    const [ax, , az] = at(sa, 0, 0);
    const [bx, , bz] = at(sb, 0, 0);
    const length = Math.hypot(bx - ax, bz - az);
    const yaw = kit.faceTrack(sm, 1);
    span(sa, sb, 0, floor, 0, FRONT, toTrack, grey);
    for (let r = 0; r < rows; r++) {
      const lift = FRONT + r * RISE;
      span(sa, sb, r * TREAD, lift, (r + 1) * TREAD, lift, up, tread);
      // the seat backs stand just ahead of the next riser and hide it
      span(sa, sb, (r + 1) * TREAD - 0.12, lift, (r + 1) * TREAD - 0.12, lift + RISE, toTrack, seat);
      if (kit.random() < 0.74) {
        const [x, y, z] = at(sm, r * TREAD + 0.42, lift);
        kit.props.crowd(x, y, z, yaw, length * 0.96);
      }
    }
    span(sa, sb, depth, floor, depth, seatsTop + 1, away, grey);
    span(sa, sb, depth - 0.2, seatsTop, depth - 0.2, seatsTop + 1, toTrack, grey);
    if (roofed) {
      span(sa, sb, 0.6, top, depth + 0.4, top, up, roofPaint);
      span(sa, sb, 0.6, top - 0.35, depth + 0.4, top - 0.35, down, darker(roofPaint, 0.8));
      span(sa, sb, 0.6, top - 0.9, 0.6, top, toTrack, roofPaint);
      if (k % 3 === 0) {
        const [x, y, z] = at(sa, depth + 0.2, 0);
        box(kit.matte, x, z, yaw, 0.4, 0.4, y + floor, y + top, steel);
      }
    }
    // the back wall casts the stand's shade at its full height, one box a section, so the shade on the road and on the
    // seats has one straight edge instead of a step every few rows
    const road = kit.point(sm, 0).y;
    const [wx, , wz] = at(sm, depth - BACK_WALL / 2, 0);
    kit.shade.addBox(wx, wz, yaw, length + 0.3, BACK_WALL, road + floor, road + seatsTop + 1);
    if (roofed) {
      const [x, , z] = at(sm, depth / 2, 0);
      kit.shade.addBox(x, z, yaw, length + 0.3, depth, road + top - 0.35, road + top);
    }
  }
  // closed ends, on the first and the last job
  for (const s of [...(k0 === 0 ? [from] : []), ...(k1 === steps ? [to] : [])]) {
    const h = kit.heading(s);
    const outward: TVec3 = s === from ? [Math.sin(h), 0, Math.cos(h)] : [-Math.sin(h), 0, -Math.cos(h)];
    const floor = floorAt(s);
    quad(kit.matte, [at(s, 0, floor), at(s, depth, floor), at(s, depth, top), at(s, 0, top)], outward, grey);
    // dressed for the week in the principality's red and white
    const middle = (END_BANNER.from + top - END_BANNER.inset) / 2;
    for (const [low, high, colour] of [[middle, top - END_BANNER.inset, '#c8142b'], [END_BANNER.from, middle, '#efece4']] as const) {
      const hung = (d: number, lift: number): TVec3 => {
        const [x, y, z] = at(s, d, lift);
        return [x + outward[0] * END_BANNER.proud, y, z + outward[2] * END_BANNER.proud];
      };
      quad(kit.matte, [hung(END_BANNER.inset, low), hung(depth - END_BANNER.inset, low), hung(depth - END_BANNER.inset, high), hung(END_BANNER.inset, high)], outward, kit.paint(colour));
    }
  }
  if (k1 === steps) {
    const near = kit.wall((from + to) / 2, 1) + STAND_GAP;
    kit.reserve(kit.zone(from - 2, to + 2, 1, near - 1, near + depth + 3));
  }
};

/** A grandstand as load jobs of a few sections each. */
const grandstand = (id: string, stand: IStand) => {
  const sections = Math.ceil((stand.to - stand.from) / SECTION);
  return Array.from({ length: Math.ceil(sections / SECTIONS_PER_JOB) }, (_, n) =>
    named(`${id} grandstand`, (kit) => standSections(kit, stand, n * SECTIONS_PER_JOB, Math.min(sections, (n + 1) * SECTIONS_PER_JOB))),
  );
};

/** The hero pieces in placement order, one load job each. */
export const HEROES: readonly ((kit: IKit) => void)[] = [
  roundTower,
  towerCrown,
  towerBalconies(0, 9),
  towerBalconies(9, TOWER.floors),
  salmonBlock,
  casinoGardens,
  casinoPalace,
  casinoFronts,
  hotelWest,
  hotelCrowd,
  hotelMiddle,
  hotelEast,
  tunnelLid,
  clubhouse,
  pitLane,
  pitBuilding,
  swimmingPool,
  rascasse,
  rockSlope,
  palace,
  palaceTowers,
  ...GRANDSTANDS.flatMap(({ id, from, to, rows, seats, roofed, water }) =>
    grandstand(id, { from, to, rows, seats: seats === 'red' ? RED_SEATS : BLUE_SEATS, roofed, water }),
  ),
];
