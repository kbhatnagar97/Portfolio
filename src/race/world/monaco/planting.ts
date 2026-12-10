// Planting and street furniture along the lap (monaco.md 5): street lights on both pavements, umbrella pines on the
// start straight and inside Sainte Devote, plane trees above the harbour on the Beau Rivage climb, palms along the
// seafront and the quays, and the stone balustrade above the sea at Portier.
import { at, BARRIER_ZONES, HARBOUR_FRONT, KERBS, LIGHT_PANELS, PIT_LANE, sectionById, TUNNEL } from '../../track/monaco/data';
import { box } from './geometry';
import { named, PAVEMENT_WIDTH, type IKit, type TSide } from './kit';
import type { ITrackNear } from './site';

const LAMP_EVERY = 32;
const LAMP_OUT = 1.8; // pavement behind the barrier face
const PAVEMENT = 0.12; // kerb height of the pavement above the road
const ROOM = 3; // metres kept between a tree trunk and a lamp post
const PORTAL_ROOM = 8; // metres a palm keeps from the tunnel portal, so its fronds stay off the headwall
const GROVE_ROOM = 5; // metres from a grove trunk to another pass's barrier face: its pavement and the crown's lean
const BALUSTRADE = { from: at(1405), to: at(1500), out: 2.85, plinth: 0.25, rail: 0.97, top: 1.1, pitch: 0.32, piece: 2 } as const;
const STONE = '#ddd5c4';

type TPlant = (kit: IKit, x: number, y: number, z: number) => void;

const within = (kit: IKit, s: number, from: number, to: number) => kit.track.wrap(s - from) <= kit.track.wrap(to - from);
const firstLamp = (side: TSide) => (side === 1 ? 0 : LAMP_EVERY / 2); // the two sides alternate

/** Free ground for a post or a trunk on the pavement at s: not water, no landmark on it, and as far from any other
 * pass of the lap as a street light stands from its own. */
const clear = (kit: IKit, x: number, z: number, s: number) => {
  const near: ITrackNear = { s: 0, d: 0, clearance: 0 };
  return !kit.site.isWater(x, z) && !kit.occupied(x, z) && kit.site.near(x, z, near).clearance > 1 && kit.clearance(x, z, s) >= LAMP_OUT;
};

/** False where a post would stand in the tunnel, on the pit wall, on the hairpin island, in an escape road or by a
 * light panel. */
const lampEdge = (kit: IKit, s: number, side: TSide) => {
  const name = side === 1 ? 'left' : 'right';
  if (within(kit, s, TUNNEL.from - 12, TUNNEL.to + 12)) return false;
  if (side === -1 && within(kit, s, PIT_LANE.wall.from, PIT_LANE.wall.to)) return false;
  if (KERBS.some((kerb) => kerb.kind === 'blocks' && kerb.side === name && within(kit, s, kerb.from - 6, kerb.to + 6))) return false;
  if (BARRIER_ZONES.some((zone) => zone.kind === 'escape' && zone.side === name && within(kit, s, zone.from - 6, zone.to + 6))) return false;
  return !LIGHT_PANELS.some((panel) => panel.side === name && within(kit, s, panel.s - 5, panel.s + 5));
};

const lamps = (kit: IKit, side: TSide) => {
  for (let s = firstLamp(side); s < kit.track.length; s += LAMP_EVERY) {
    if (!lampEdge(kit, s, side)) continue;
    const p = kit.point(s, side * (kit.wall(s, side) + LAMP_OUT));
    if (clear(kit, p.x, p.z, s)) kit.props.lamp(p.x, p.y + PAVEMENT, p.z, kit.faceTrack(s, side));
  }
};

/** A row of trees from s0 to s1 about every step metres, out metres behind the barrier face, clear of the lamps. */
const row = (kit: IKit, s0: number, s1: number, side: TSide, step: number, out: number, plant: TPlant) => {
  for (let s = s0; s < s1; s += step * (0.8 + kit.random() * 0.4)) {
    const along = kit.track.wrap(s - firstLamp(side)) % LAMP_EVERY;
    if (out < LAMP_OUT + ROOM && Math.min(along, LAMP_EVERY - along) < ROOM) continue;
    const behind = out + kit.random() * 0.6;
    const p = kit.point(s, side * (kit.wall(s, side) + behind));
    // the ground under a pavement is the fill behind its retaining wall, as low as a pass of the lap below it
    if (clear(kit, p.x, p.z, s)) plant(kit, p.x, behind < PAVEMENT_WIDTH ? p.y + PAVEMENT : kit.site.ground(p.x, p.z), p.z);
  }
};

const palm: TPlant = (kit, x, y, z) => kit.props.palm(x, y, z, 8 + kit.random() * 4);
const pine: TPlant = (kit, x, y, z) => kit.props.pine(x, y, z, 10 + kit.random() * 3);
const planeTree: TPlant = (kit, x, y, z) => kit.props.tree(x, y, z, 7.5 + kit.random()); // clears facades 5 m back

/** Portier's balustrade above the sea: a stone plinth, turned balusters, a stone rail. */
const balustrade = (kit: IKit) => {
  const stone = kit.paint(STONE);
  const { from, to, out, plinth, rail, top, pitch, piece } = BALUSTRADE;
  for (let s = from; s < to; s += piece) {
    const mid = kit.point(s + piece / 2, kit.wall(s + piece / 2, 1) + out);
    const yaw = kit.faceTrack(s + piece / 2, 1);
    const y = mid.y + PAVEMENT;
    box(kit.matte, mid.x, mid.z, yaw, piece + 0.05, 0.42, y - 0.2, y + plinth, stone);
    box(kit.matte, mid.x, mid.z, yaw, piece + 0.05, 0.3, y + rail, y + top, stone);
  }
  for (let s = from; s < to; s += pitch) {
    const p = kit.point(s, kit.wall(s, 1) + out);
    kit.props.baluster(p.x, p.y + PAVEMENT + plinth, p.z);
  }
};

/** Planting in placement order, one load job each. */
export const PLANTING: readonly ((kit: IKit) => void)[] = [
  named('street lights on the left', (kit) => lamps(kit, 1)),
  named('street lights on the right', (kit) => lamps(kit, -1)),
  // umbrella pines between the start straight's stand and its buildings, and a grove inside Sainte Devote beyond the
  // pit exit lane
  named('umbrella pines', (kit) => {
    row(kit, at(3300), kit.track.length + at(95), 1, 14, 7, pine);
    const grove = kit.strip(at(150), at(235), -1, 23, 42); // the Tabac arc runs through its far side
    kit.reserve(grove);
    kit.garden(grove);
    for (let k = 0; k < 9; k++) {
      const s = at(152) + kit.random() * 80;
      const p = kit.point(s, -(25 + kit.random() * 15));
      if (!kit.site.isWater(p.x, p.z) && kit.clearance(p.x, p.z, s) >= GROVE_ROOM) pine(kit, p.x, kit.site.ground(p.x, p.z), p.z);
    }
  }),
  // plane trees on the harbour side of the climb; palms on the seafront at Portier, the harbour quays and the pool quay
  named('tree rows', (kit) => {
    row(kit, at(330), sectionById('beau-rivage-climb').to, -1, 12, 2, planeTree);
    row(kit, at(1395), TUNNEL.from - PORTAL_ROOM, 1, 9, 1.4, palm);
    row(kit, HARBOUR_FRONT.from + 10, HARBOUR_FRONT.arcFrom, 1, 10, 2.2, palm);
    row(kit, HARBOUR_FRONT.arcTo, at(2550), 1, 10, 2.2, palm);
  }),
  balustrade,
];
