// The Las Vegas trackside as replica spec e.2 has it, one lit mesh in the track world: wraps along every wall face with
// the partners' marks, the aramco and TAG Heuer walls round the Sphere with the red Vegas board, sponsor hoardings and
// distance boards before every braking point, the start gantry's marks, the pit building's F1 sign, garage signs and
// race banner, footbridges with T-Mobile and F1 banners, the magenta T-Mobile truss beside the Sphere with the race
// banner, the giant TAG Heuer mark painted on the run off there, and marshal posts round the lap. Everything is
// anchored to the venue's track at load.
import { BufferGeometry, Color, Mesh, MeshStandardMaterial, Vector3, type WebGLRenderer } from 'three';
import type { IBuildJob, ILoadQuality, ITrackSample } from '../../contracts';
import { createBuilder, type IPaint } from '../geometry';
import { slicedJobs } from '../jobs';
import type { INear, IPlace, ISpan, TSide } from '../place';
import { PIT_BUILDING } from '../structures';
import { withSunVisibility } from '../sun';
import { createMarks, DISTANCES, PARTNERS, TEAMS, type ICell } from './marks';

const EXTRAS = [
  { name: 'sunVisibility', size: 1 },
  { name: 'aBoard', size: 2 }, // the sheet its uvs point at, and its own glow
] as const;
const INSIDE_REACH = 0.85; // as the road builder: inside a tight corner a point stops short of the corner's centre
const STEP_M = 2; // along the track between a face's columns
const WRAP = { bottom: 0.08, top: 0.98, out: 0.012, run: 6 }; // on the wall face; panels of one brand in a row
const WRAP_M = (WRAP.top - WRAP.bottom) * 4;
const HOARDING = { gap: 1.6, bottom: 1.5, top: 3.5, from: 150, to: 50 }; // behind the fence, metres before the braking point
const MARKER = { gap: 0.3, bottom: 1.3, top: 2.3 }; // gap: from the wall face to the board's inner edge
const GANTRY = { bottom: 6.95, top: 8.25, face: 0.37 }; // on the beam's face toward the grid (road builder: beam 7.25 to 7.95)
const PIT = { signBottom: 10.4, signTop: 14.6, garageBottom: 5.3, garageTop: 6.5, out: 0.06, banner: [0.9, 5.3] };
const BRIDGE = { beyond: 4.5, tower: 4, deck: [6.4, 7.6], half: 1.8, banner: [6.45, 7.55], min: 350, at: 0.45 };
const TRUSS = { beyond: 3.2, chords: [6.6, 9.2], node: 5, column: 30, beam: 0.32, header: [9.4, 12], hang: [4.9, 6.4], every: 40 };
const SPHERE_ZONE = { before: 320, after: 80 }; // the T-Mobile Zone and the Turn 7 and 8 walls, metres of lap round the Sphere
const PAINT = { lift: 0.04, margin: 0.6, least: 5 };
const MARSHAL = { every: 280, first: 140, beyond: 2.4, size: 1.8, height: 2.4, lamp: 0.5 }; // posts behind the fence
const WRAP_SLICES = 3; // per side: a lap of wall faces is about 10 ms of work on a desk
const GLOW = { wrap: 0.25, hoarding: 0.45, marker: 0.35, gantry: 0.8, sign: 1.4, garage: 0.8, banner: 0.7, truss: 0.9, steel: 0, paint: 0, post: 0.3, light: 3 };

const WHITE = new Color(1, 1, 1);
const STEEL = new Color(0.32, 0.33, 0.35);
const MARSHAL_ORANGE = new Color(1, 0.38, 0.04);
const GREEN_LIGHT = new Color(0.1, 1, 0.25);

export interface ITrackside {
  readonly mesh: Mesh; // in the track world
  /** The marks, then the boards; run after the floodlights' and the Sphere's jobs. */
  jobs(renderer: WebGLRenderer): IBuildJob[];
  /** The boards alone, which need no renderer: what the clearance audit lays out. */
  layoutJobs(): IBuildJob[];
  rebuildGpu(renderer: WebGLRenderer): void;
  dispose(): void;
}

export interface ITracksideDeps {
  readonly place: IPlace;
  readonly load: ILoadQuality;
  readonly reach: { value: number };
  readonly sunAt: (s: number, d: number, height: number) => number;
  readonly sphere: () => Vector3 | null; // the Sphere's centre, once placed
  readonly masts: readonly { readonly s: number }[]; // the floodlight masts in lap order, so posts stand between them
}

export const createTrackside = (deps: ITracksideDeps): ITrackside => {
  const { place, load, reach, sunAt } = deps;
  const { track } = place;
  const marks = createMarks(load);
  const text = { value: marks.text.texture };
  const material = withSunVisibility(
    new MeshStandardMaterial({ map: marks.atlas.texture, vertexColors: true, roughness: 0.55, metalness: 0, alphaTest: 0.5 }),
    'trackside',
    {
      reach,
      then: (shader) => {
        shader.uniforms.uText = text;
        shader.vertexShader = shader.vertexShader
          .replace('#include <common>', '#include <common>\nattribute vec2 aBoard;\nvarying vec2 vBoard;')
          .replace('#include <begin_vertex>', '#include <begin_vertex>\nvBoard = aBoard;');
        shader.fragmentShader = shader.fragmentShader
          .replace('#include <common>', '#include <common>\nuniform sampler2D uText;\nvarying vec2 vBoard;')
          .replace('#include <map_fragment>', 'diffuseColor *= vBoard.x > 0.5 ? texture2D( uText, vMapUv ) : texture2D( map, vMapUv );')
          // backlit boards and the truss's lights keep them in view between the floodlight pools
          .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * vBoard.y;');
      },
    },
  );
  const mesh = new Mesh(new BufferGeometry(), material);
  mesh.name = 'trackside';
  mesh.frustumCulled = false; // spread round the lap; the fade at reach bounds what it costs
  const builder = createBuilder(EXTRAS);

  const sample: ITrackSample = {
    s: 0, position: new Vector3(), tangent: new Vector3(), left: new Vector3(), up: new Vector3(), heading: 0, curvature: 0,
    grade: 0, edgeLeft: 0, edgeRight: 0, wallLeft: 0, wallRight: 0, line: 0, grip: 1, sector: 0,
  };
  const frame = (s: number) => track.sample(track.wrap(s), sample);
  const wall = (s: number, side: TSide) => (side === 1 ? frame(s).wallLeft : frame(s).wallRight);
  const point = new Vector3();
  /** World point at (s, d) and h above the road, kept short of a tight corner's centre as the road builder keeps it. */
  const at = (s: number, d: number, h: number, out: Vector3) => {
    frame(s);
    const reach = d * sample.curvature > INSIDE_REACH ? INSIDE_REACH / sample.curvature : d;
    return out.copy(sample.position).addScaledVector(sample.left, reach).setY(sample.position.y + h);
  };
  const paintOf = (cell: ICell, glow: number, colour = WHITE, sun = 0): IPaint => ({ colour, extras: [sun, cell.sheet, glow] });
  const vertex = (s: number, d: number, h: number, normal: Vector3, u: number, v: number, cell: ICell, glow: number, colour = WHITE) => {
    at(s, d, h, point);
    return builder.vertex(point.x, point.y, point.z, normal.x, normal.y, normal.z, cell.x + cell.w * u, cell.y + cell.h * v, paintOf(cell, glow, colour, sunAt(s, d, h)));
  };
  const facing = new Vector3();

  /** A face along the track from s0 to s1 at lateral d(s), from h0 to h1, facing the track from its side; the mark
   * reads left to right for someone on the track looking at it. */
  const alongFace = (s0: number, s1: number, side: TSide, d: (s: number) => number, h0: number, h1: number, cell: ICell, glow: number, colour = WHITE) => {
    const columns = Math.max(1, Math.ceil((s1 - s0) / STEP_M));
    let below: [number, number] | null = null;
    for (let k = 0; k <= columns; k++) {
      const s = s0 + ((s1 - s0) * k) / columns;
      frame(s);
      facing.copy(sample.left).multiplyScalar(-side);
      const u = side === 1 ? k / columns : 1 - k / columns;
      const column: [number, number] = [vertex(s, d(s), h0, facing, u, 0, cell, glow, colour), vertex(s, d(s), h1, facing, u, 1, cell, glow, colour)];
      if (below) {
        // wound to face the track: counter clockwise seen from it
        if (side === 1) {
          builder.triangle(below[0], column[0], column[1]);
          builder.triangle(below[0], column[1], below[1]);
        } else {
          builder.triangle(below[0], below[1], column[1]);
          builder.triangle(below[0], column[1], column[0]);
        }
      }
      below = column;
    }
  };

  /** A flat board across the road at s, from d0 to d1 (d0 > d1), facing the cars that come toward it, or away. */
  const acrossFace = (s: number, d0: number, d1: number, h0: number, h1: number, cell: ICell, glow: number, toward = true, colour = WHITE) => {
    frame(s);
    facing.copy(sample.tangent).setY(0).normalize().multiplyScalar(toward ? -1 : 1);
    // seen by an oncoming car the mark runs from left (d0) to right (d1); from behind it runs the other way
    const [from, to] = toward ? [d0, d1] : [d1, d0];
    const a = vertex(s, from, h0, facing, 0, 0, cell, glow, colour);
    const b = vertex(s, to, h0, facing, 1, 0, cell, glow, colour);
    const c = vertex(s, to, h1, facing, 1, 1, cell, glow, colour);
    const e = vertex(s, from, h1, facing, 0, 1, cell, glow, colour);
    builder.triangle(a, b, c);
    builder.triangle(a, c, e);
  };

  const UP = new Vector3(0, 1, 0);
  const DOWN = new Vector3(0, -1, 0);
  /** A flat face from s0 to s1 and d0 to d1 (d0 > d1) at h, facing up, or down for a deck's underside; a mark on it
   * reads upright for a driver coming toward it. */
  const level = (s0: number, s1: number, d0: number, d1: number, h: number, cell: ICell, glow: number, down = false, colour = WHITE) => {
    const normal = down ? DOWN : UP;
    const columns = Math.max(1, Math.ceil((s1 - s0) / STEP_M));
    let below: [number, number] | null = null;
    for (let k = 0; k <= columns; k++) {
      const s = s0 + ((s1 - s0) * k) / columns;
      const column: [number, number] = [vertex(s, d0, h, normal, 0, k / columns, cell, glow, colour), vertex(s, d1, h, normal, 1, k / columns, cell, glow, colour)];
      if (below && !down) {
        builder.triangle(below[0], column[1], column[0]);
        builder.triangle(below[0], below[1], column[1]);
      } else if (below) {
        builder.triangle(below[0], column[0], column[1]);
        builder.triangle(below[0], column[1], below[1]);
      }
      below = column;
    }
  };

  const across = new Vector3();
  const along = new Vector3();
  const corner = new Vector3();
  /** A square beam between two track points (s, d, h), its four long faces; for trusses, posts and columns. */
  const beam = (a: readonly [number, number, number], b: readonly [number, number, number], size: number, cell: ICell, glow: number, colour = WHITE) => {
    const pa = at(a[0], a[1], a[2], new Vector3());
    const pb = at(b[0], b[1], b[2], new Vector3());
    along.subVectors(pb, pa).normalize();
    across.set(0, 1, 0).cross(along);
    if (across.lengthSq() < 1e-6) across.set(1, 0, 0);
    across.normalize();
    const up = new Vector3().crossVectors(along, across);
    const half = size / 2;
    const sides = [[across, up], [up, across.clone().negate()], [across.clone().negate(), up.clone().negate()], [up.clone().negate(), across]] as const;
    for (const [normal, tangent] of sides) {
      const ids = [[pa, -1], [pb, -1], [pb, 1], [pa, 1]].map(([end, t]) => {
        corner.copy(end as Vector3).addScaledVector(normal, half).addScaledVector(tangent, half * (t as number));
        const s = end === pa ? a[0] : b[0];
        return builder.vertex(corner.x, corner.y, corner.z, normal.x, normal.y, normal.z, cell.x + cell.w * 0.03, cell.y + cell.h * 0.05, paintOf(cell, glow, colour, sunAt(s, end === pa ? a[1] : b[1], end === pa ? a[2] : b[2])));
      });
      builder.triangle(ids[0], ids[2], ids[1]);
      builder.triangle(ids[0], ids[3], ids[2]);
    }
  };

  // Where the Sphere stands against the lap: the zone of the T-Mobile truss and the Turn 7 and 8 walls round it.
  const near: INear = { s: 0, d: 0, distance: 0, clearance: 0 };
  const sphereZone = (): { span: ISpan; side: TSide; s: number } | null => {
    const centre = deps.sphere();
    if (!centre) return null;
    place.near(centre.x, centre.z, near);
    return { span: { from: track.wrap(near.s - SPHERE_ZONE.before), to: track.wrap(near.s + SPHERE_ZONE.after) }, side: near.d >= 0 ? 1 : -1, s: near.s };
  };

  /** Wraps along one wall, panels from to to of the lap: the partners in runs, the aramco and TAG Heuer walls round
   * the Sphere, and the red Vegas board where the TAG Heuer wall ends. */
  const panels = Math.floor(track.length / WRAP_M);
  const wraps = (side: TSide, zone: ReturnType<typeof sphereZone>, from: number, to: number) => {
    const length = track.length / panels;
    const offset = side === 1 ? 0 : 3;
    for (let k = from; k < to; k++) {
      const s0 = k * length;
      const middle = s0 + length / 2;
      let key: string = PARTNERS[(Math.floor(k / WRAP.run) + offset) % PARTNERS.length];
      if (zone && place.inside(middle, zone.span)) {
        const last = !place.inside(middle + length, zone.span);
        key = side === zone.side ? (k % 2 === 0 ? 'aramco-green' : 'aramco-blue') : last ? 'vegas-board' : 'tag-heuer-board';
      }
      alongFace(s0, s0 + length, side, (s) => side * (wall(s, side) - WRAP.out), WRAP.bottom, WRAP.top, marks.cell(key), GLOW.wrap);
    }
  };

  /** Before every braking point from to to: hoardings behind the fence on the outside, then the 150, 100 and 50
   * boards on the wall. */
  const brakingZones = (from: number, to: number) => {
    track.corners.slice(from, to).forEach((one, k) => {
      const n = from + k;
      if (one.brakeS === null) return;
      const apex = one.apexS ?? one.markerS;
      const side: TSide = track.tables.curvature[Math.min(track.tables.count - 1, Math.floor(track.wrap(apex)))] > 0 ? -1 : 1;
      const length = (HOARDING.top - HOARDING.bottom) * 4;
      for (let s = one.brakeS - HOARDING.from, board = 0; s + length <= one.brakeS - HOARDING.to; s += length, board++) {
        const key = PARTNERS[(n * 3 + Math.floor(board / 2)) % PARTNERS.length];
        alongFace(s, s + length, side, (x) => side * (wall(x, side) + HOARDING.gap), HOARDING.bottom, HOARDING.top, marks.cell(key), GLOW.hoarding);
      }
      for (const metres of DISTANCES) {
        const s = one.brakeS - metres;
        const width = (MARKER.top - MARKER.bottom) * marks.distance(metres).aspect;
        const d = side * (wall(s, side) + MARKER.gap + width / 2);
        acrossFace(s, d + width / 2, d - width / 2, MARKER.bottom, MARKER.top, marks.distance(metres), GLOW.marker);
        beam([s + 0.1, d, 0.95], [s + 0.1, d, MARKER.bottom], 0.08, marks.cell('plate-white'), GLOW.steel, STEEL);
      }
    });
  };

  /** A marshal post every few hundred metres, sides taking turns, midway between two floodlight masts: an orange
   * cabin with its green light on top. */
  const marshalPosts = () => {
    const plate = marks.cell('plate-white');
    const { masts } = deps;
    for (let nominal = MARSHAL.first, k = 0; nominal < track.length; nominal += MARSHAL.every, k++) {
      const next = masts.findIndex((mast) => mast.s > nominal);
      const s = next > 0 ? (masts[next - 1].s + masts[next].s) / 2 : nominal;
      const side: TSide = k % 2 === 0 ? 1 : -1;
      const d = side * (wall(s, side) + MARSHAL.beyond + MARSHAL.size / 2);
      beam([s, d, 0], [s, d, MARSHAL.height], MARSHAL.size, plate, GLOW.post, MARSHAL_ORANGE);
      beam([s, d, MARSHAL.height], [s, d, MARSHAL.height + MARSHAL.lamp], MARSHAL.lamp, plate, GLOW.light, GREEN_LIGHT);
    }
  };

  const gantry = () => {
    if (place.gantryS === null) return;
    const s = place.gantryS - GANTRY.face;
    frame(s);
    const middle = (sample.wallLeft - sample.wallRight) / 2;
    const width = (GANTRY.top - GANTRY.bottom) * 4;
    const keys = ['heineken-green', 'f1', 'heineken-green'];
    keys.forEach((key, k) => {
      const left = middle + width * (keys.length / 2 - k);
      acrossFace(s, left, left - width, GANTRY.bottom, GANTRY.top, marks.cell(key), GLOW.gantry);
    });
  };

  const pitBuilding = () => {
    const pit = place.pit;
    if (!pit) return;
    const length = place.length(pit.span);
    const d = () => pit.side * (pit.near - PIT.out);
    const signLength = (PIT.signTop - PIT.signBottom) * 4;
    const middle = place.at(pit.span, 0.5);
    alongFace(middle - signLength / 2, middle + signLength / 2, pit.side, d, PIT.signBottom, PIT.signTop, marks.cell('f1-dark'), GLOW.sign);
    const garageLength = (PIT.garageTop - PIT.garageBottom) * 4;
    TEAMS.forEach((team, k) => {
      const s = pit.span.from + (length * (k + 0.5)) / TEAMS.length;
      alongFace(s - garageLength / 2, s + garageLength / 2, pit.side, d, PIT.garageBottom, PIT.garageTop, marks.cell(`garage-${team}`), GLOW.garage);
    });
    // the race banner across the ground floor of the end the grid looks at
    const [bottom, top] = PIT.banner;
    const half = ((top - bottom) * marks.banner.aspect) / 2;
    const centre = pit.side * (pit.near + PIT_BUILDING.depth / 2);
    acrossFace(pit.span.from - PIT_BUILDING.before - PIT.out, centre + half, centre - half, bottom, top, marks.banner, GLOW.banner);
  };

  /** A deck across the road at s, half metres either way along it: its two faces and its underside. */
  const slab = (s: number, d0: number, d1: number, h0: number, h1: number, half: number) => {
    const plate = marks.cell('plate-white');
    acrossFace(s - half, d0, d1, h0, h1, plate, GLOW.steel, true, STEEL);
    acrossFace(s + half, d0, d1, h0, h1, plate, GLOW.steel, false, STEEL);
    level(s - half, s + half, d0, d1, h0, plate, GLOW.steel, true, STEEL);
  };

  /** A footbridge over the middle of every long straight, its banners facing both ways. */
  const bridges = (zone: ReturnType<typeof sphereZone>) => {
    for (const straight of track.straights) {
      const length = track.wrap(straight.to - straight.from);
      if (length < BRIDGE.min) continue;
      const s = track.wrap(straight.from + length * BRIDGE.at);
      if ((zone && place.inside(s, zone.span)) || (place.pit && place.inside(s, place.pit.span))) continue;
      frame(s);
      const [left, right] = [sample.wallLeft + BRIDGE.beyond, -(sample.wallRight + BRIDGE.beyond)];
      slab(s, left, right, BRIDGE.deck[0], BRIDGE.deck[1], BRIDGE.half);
      for (const end of [left + BRIDGE.tower / 2, right - BRIDGE.tower / 2]) beam([s, end, 0], [s, end, BRIDGE.deck[1]], BRIDGE.tower, marks.cell('plate-white'), GLOW.steel, STEEL);
      const width = (BRIDGE.banner[1] - BRIDGE.banner[0]) * 4;
      const keys = ['t-mobile-board', 'f1-magenta', 't-mobile-board'];
      for (const toward of [true, false]) {
        keys.forEach((key, k) => {
          const from = (left + right) / 2 + width * (keys.length / 2 - k);
          acrossFace(s + (toward ? -1 : 1) * (BRIDGE.half + 0.02), from, from - width, BRIDGE.banner[0], BRIDGE.banner[1], marks.cell(key), GLOW.banner, toward);
        });
      }
    }
  };

  /** The magenta truss along the Sphere side of the zone: two chords, posts and braces, columns to the ground, the
   * race banner on its header and T-Mobile boards hung under it. */
  const truss = (zone: NonNullable<ReturnType<typeof sphereZone>>) => {
    const { side, span } = zone;
    const length = place.length(span);
    const magenta = marks.cell('plate-magenta');
    const d = (s: number) => side * (wall(s, side) + TRUSS.beyond);
    const nodes = Math.floor(length / TRUSS.node);
    const [low, high] = TRUSS.chords;
    for (let k = 0; k < nodes; k++) {
      const a = span.from + k * TRUSS.node;
      const b = a + TRUSS.node;
      beam([a, d(a), low], [b, d(b), low], TRUSS.beam * 1.2, magenta, GLOW.truss);
      beam([a, d(a), high], [b, d(b), high], TRUSS.beam * 1.2, magenta, GLOW.truss);
      beam([a, d(a), low], [a, d(a), high], TRUSS.beam, magenta, GLOW.truss);
      beam(k % 2 === 0 ? [a, d(a), low] : [a, d(a), high], k % 2 === 0 ? [b, d(b), high] : [b, d(b), low], TRUSS.beam * 0.8, magenta, GLOW.truss);
      if ((k * TRUSS.node) % TRUSS.column < TRUSS.node) beam([a, d(a), 0], [a, d(a), low], TRUSS.beam * 1.4, magenta, GLOW.truss);
      if (k > 0 && (k * TRUSS.node) % TRUSS.every < TRUSS.node) {
        const hang = (TRUSS.hang[1] - TRUSS.hang[0]) * 4;
        alongFace(a - hang / 2, a + hang / 2, side, (s) => d(s) - side * 0.3, TRUSS.hang[0], TRUSS.hang[1], marks.cell('t-mobile-board'), GLOW.banner);
      }
    }
    // the header near the start of the zone: the F1 mark, then the race's name, read left to right from the track
    const tall = TRUSS.header[1] - TRUSS.header[0];
    const mark = tall * 4;
    const words = tall * marks.banner.aspect;
    const start = span.from + 4;
    const markFrom = side === 1 ? start : start + words;
    const wordsFrom = side === 1 ? start + mark : start;
    const header = (s: number) => d(s) - side * 0.35;
    alongFace(markFrom, markFrom + mark, side, header, TRUSS.header[0], TRUSS.header[1], marks.cell('f1-magenta'), GLOW.banner);
    alongFace(wordsFrom, wordsFrom + words, side, header, TRUSS.header[0], TRUSS.header[1], marks.banner, GLOW.banner);
  };

  /** The giant TAG Heuer mark on the widest run off round the Sphere. */
  const runOffPaint = (zone: NonNullable<ReturnType<typeof sphereZone>>) => {
    let best = { s: 0, side: 1 as TSide, width: 0, edge: 0 };
    for (let k = 0; k <= place.length(zone.span); k += 4) {
      const s = place.at(zone.span, k / place.length(zone.span));
      frame(s);
      for (const side of [1, -1] as const) {
        const edge = side === 1 ? sample.edgeLeft : sample.edgeRight;
        const width = (side === 1 ? sample.wallLeft : sample.wallRight) - edge;
        if (width > best.width) best = { s, side, width, edge };
      }
    }
    if (best.width < PAINT.least) return;
    const cell = marks.cell('tag-heuer-paint');
    const across = best.width - 2 * PAINT.margin;
    const length = across / cell.aspect;
    const [inner, outer] = [best.side * (best.edge + PAINT.margin), best.side * (best.edge + best.width - PAINT.margin)];
    level(best.s - length / 2, best.s + length / 2, Math.max(inner, outer), Math.min(inner, outer), PAINT.lift, cell, GLOW.paint);
  };

  let built: BufferGeometry | null = null;
  const layoutJobs = (): IBuildJob[] => [
    ...([1, -1] as const).flatMap((side) => slicedJobs('trackside', WRAP_SLICES, panels, (from, to) => wraps(side, sphereZone(), from, to))),
    ...slicedJobs('trackside', 2, track.corners.length, brakingZones),
    { label: 'trackside', weight: 1, run: marshalPosts },
    {
      label: 'trackside',
      weight: 1,
      run: () => {
        gantry();
        pitBuilding();
        bridges(sphereZone());
      },
    },
    {
      label: 'trackside',
      weight: 1,
      run: () => {
        const zone = sphereZone();
        if (zone) truss(zone);
      },
    },
    {
      label: 'trackside',
      weight: 1,
      run: () => {
        const zone = sphereZone();
        if (zone) runOffPaint(zone);
      },
    },
    ...builder.buildJobs('trackside', 3, (geometry) => {
      built = geometry;
    }),
    {
      label: 'trackside',
      weight: 1,
      run: () => {
        if (!built) return;
        mesh.geometry.dispose();
        mesh.geometry = built;
      },
    },
  ];
  return {
    mesh,
    jobs: (renderer) => [...marks.jobs(renderer), ...layoutJobs()],
    layoutJobs,
    rebuildGpu: (renderer) => marks.rebuildGpu(renderer),
    dispose() {
      mesh.geometry.dispose();
      material.dispose();
      marks.dispose();
    },
  };
};
