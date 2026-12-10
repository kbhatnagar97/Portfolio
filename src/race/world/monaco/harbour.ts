// Port Hercule (gdd 14.3, monaco.md 5): the north jetty with its light and the long dike that close the basin, three
// pontoons, and white superyachts moored stern to along the pontoons, the quays and the dike, as they lie on race weekend.
import { Color } from 'three';
import { box, cap, counterClockwise, lathe, rectangle, walls, type TPoint } from './geometry';
import { named, type IKit } from './kit';
import { at, HARBOUR_FRONT, WATER_Y } from '../../track/monaco/data';

const CONCRETE = '#c9c3b6';
const DECK = '#b3ada2';
const PONTOON = '#8d8880';
const WHITE = '#f4f3ee';
const LANTERN = '#2c3d33';
// white hulls, as nearly every yacht in the basin has, with one navy and one pale grey in ten for variety
const HULLS = ['#f6f6f2', '#f6f6f2', '#f6f6f2', '#f6f6f2', '#f6f6f2', '#f6f6f2', '#f1f1ec', '#f6f6f2', '#1c2a44', '#d9dcdf'];
const BEAM = 0.21; // the hull's beam over its length (shapes.ts)
const MOORING = 1.4; // stern to quay
const SPACING = 1.8; // between hulls

/** A wide strip along a polyline, counter clockwise, for breakwaters. */
const ribbon = (path: readonly TPoint[], left: number, right: number): TPoint[] => {
  const side = (offset: number) =>
    path.map(([x, z], i) => {
      const [ax, az] = path[Math.max(0, i - 1)];
      const [bx, bz] = path[Math.min(path.length - 1, i + 1)];
      const length = Math.hypot(bx - ax, bz - az) || 1;
      return [x - ((bz - az) / length) * offset, z + ((bx - ax) / length) * offset] as const;
    });
  return counterClockwise([...side(left), ...side(-right).reverse()]);
};

/** A breakwater: a concrete deck on the water with a high parapet along its seaward edge. */
const breakwater = (kit: IKit, path: readonly TPoint[], width: number, deckY: number, seaward: 1 | -1) => {
  const concrete = kit.paint(CONCRETE);
  const outline = ribbon(path, width / 2, width / 2);
  kit.reserve(outline);
  walls(kit.matte, outline, WATER_Y - 0.5, deckY, concrete, { step: 10 });
  cap(kit.matte, outline, deckY, kit.paint(DECK));
  const parapet = seaward > 0 ? ribbon(path, width / 2, 1.6 - width / 2) : ribbon(path, 1.6 - width / 2, width / 2);
  walls(kit.matte, parapet, deckY, deckY + 2.6, concrete, { step: 10 });
  cap(kit.matte, parapet, deckY + 2.6, concrete);
  path.slice(1).forEach(([bx, bz], i) => {
    const [ax, az] = path[i];
    kit.shade.addBox((ax + bx) / 2, (az + bz) / 2, Math.atan2(bx - ax, bz - az), width, Math.hypot(bx - ax, bz - az), WATER_Y, deckY + 2.6);
  });
};

/** Yachts moored stern to along a line from a to b, their sterns offset beyond it, bows out to one side: toward 1 turns
 * them to the line's left seen from a, -1 to its right. Each hull checks it lies on open water and claims its berth. */
const moor = (kit: IKit, a: TPoint, b: TPoint, offset: number, toward: 1 | -1, shortest: number, longest: number) => {
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const tx = (b[0] - a[0]) / length;
  const tz = (b[1] - a[1]) / length;
  const nx = tz * toward;
  const nz = -tx * toward;
  const yaw = Math.atan2(nx, nz);
  const clear = (x: number, z: number) => kit.site.isWater(x, z) && !kit.occupied(x, z);
  for (let along = 2; ; ) {
    const size = shortest + kit.random() * (longest - shortest);
    const beam = size * BEAM;
    if (along + beam > length) return;
    const out = offset + MOORING + size / 2;
    const x = a[0] + tx * (along + beam / 2) + nx * out;
    const z = a[1] + tz * (along + beam / 2) + nz * out;
    const probes = [[size / 2, 0], [1 - size / 2, 0], [0, beam * 0.6], [0, -beam * 0.6]];
    if (probes.every(([n, t]) => clear(x + nx * n + tx * t, z + nz * n + tz * t))) {
      const hull = new Color(HULLS[Math.floor(kit.random() * HULLS.length)]);
      kit.props.yacht(x, z, yaw, size, hull, size < 36 && kit.random() < 0.18);
      kit.reserve(rectangle(x, z, yaw, beam + 1, size + 1));
    }
    along += beam + SPACING + kit.random() * 1.4;
  }
};

/** The first metre of open water south of the north quay at this x, past the stands and the clubhouse. */
const quayEdge = (kit: IKit, x: number) => {
  for (let z = -240; z < 0; z += 1) if (kit.site.isWater(x, z) && !kit.occupied(x, z)) return z + 1;
  return 0;
};

// the north jetty from the tunnel exit out to the harbour mouth, and the long dike from the Rock's foot that shelters
// the basin from the east
const JETTY: TPoint[] = [[452, -224], [515, -178], [576, -140]];
const DIKE: TPoint[] = [[478, 322], [522, 150], [586, -70]];
const PONTOONS = [168, 248, 326]; // off the north quay

/** The harbour in placement order, one load job each: walls first, so the yachts keep off them. */
export const HARBOUR: readonly ((kit: IKit) => void)[] = [
  named('breakwaters', (kit) => {
    breakwater(kit, JETTY, 14, 1.2, -1);
    const [lx, lz] = JETTY[JETTY.length - 1];
    lathe(kit.matte, lx, 1.2, lz, [[2.3, 0], [2.3, 0.6], [1.9, 1], [1.7, 8.4], [2.2, 8.6], [2.2, 8.9]], 16, kit.paint(WHITE));
    lathe(kit.gloss, lx, 10.1, lz, [[1.1, 0], [1.1, 1.3]], 12, kit.paint(LANTERN));
    lathe(kit.matte, lx, 11.4, lz, [[1.4, 0], [0.9, 0.5], [0.1, 1.2]], 12, kit.paint(LANTERN));
    kit.shade.addBox(lx, lz, 0, 4, 4, 1.2, 12.6);
    breakwater(kit, DIKE, 25, 2, 1);
  }),
  ...PONTOONS.map((x, n) => named(`pontoon ${n + 1}`, (kit) => {
    const from = quayEdge(kit, x);
    const to = from + 86;
    box(kit.matte, x, (from + to) / 2, 0, 2.6, to - from, WATER_Y + 0.1, WATER_Y + 0.55, kit.paint(PONTOON));
    moor(kit, [x, from], [x, to], 1.3, 1, 18, 32);
    moor(kit, [x, from], [x, to], 1.3, -1, 18, 32);
  })),
  // superyachts along the dike's inner face, the jetty, the pool quay and the quay under the Rock
  named('yachts on the dike and the jetty', (kit) => {
    moor(kit, DIKE[2], DIKE[1], 12.5, -1, 45, 92);
    moor(kit, DIKE[1], DIKE[0], 12.5, -1, 45, 92);
    moor(kit, JETTY[0], JETTY[2], 7, -1, 36, 70);
  }),
  named('yachts on the quays', (kit) => {
    const [from, to] = [HARBOUR_FRONT.arcTo, at(2505)];
    const pool0 = kit.point(from, kit.wall(from, 1) + 4.6);
    const pool1 = kit.point(to, kit.wall(to, 1) + 4.6);
    moor(kit, [pool0.x, pool0.z], [pool1.x, pool1.z], 0, 1, 30, 62);
    moor(kit, [214, 286], [468, 296], 0, 1, 28, 70);
  }),
];
