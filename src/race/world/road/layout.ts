// What stands along the lap, piece by piece: the road with its gutters, pavements, kerb bevels, escape roads and pit
// lane; the rails, walls, tunnel shell, gantry and footbridge; the debris fences; and where each repeated prop goes.
// Laid out in the track frame (s along, d to the left, h up from the centreline height) during load jobs.
import { Color, Vector3 } from 'three';
import type { ITrack, ITrackSample, TSide } from '../../contracts';
import { BARRIER_ZONES, FOOTBRIDGE_S, KERBS, LIGHT_PANELS, PIT_LANE, START_GANTRY_S, TUNNEL } from '../../track/data';
import type { TBarrierKind, TKerbKind } from '../../track/data';
import { createRandom } from '../random';
import { createPart, quad, seal, vertex } from './part';
import type { IPart, ISealedPart, TLayout } from './part';

export const ROAD_LAYOUT: TLayout = [['position', 3], ['normal', 3], ['uv', 2], ['aTrack', 3], ['aEdges', 4], ['aKerbs', 2], ['aLeft', 2], ['aSun', 1]];
export const SOLID_LAYOUT: TLayout = [['position', 3], ['normal', 3], ['color', 3], ['uv', 2], ['aLook', 4], ['aTrack', 3], ['aLeft', 2], ['aSun', 1]];
export const FENCE_LAYOUT: TLayout = [['position', 3], ['normal', 3], ['uv', 2], ['aTrack', 3], ['aSun', 1]];

/** Road surface kinds, read by the road shader from aTrack.z. */
export const SURFACE = { asphalt: 0, pavement: 1, pitLane: 2 } as const;
/** Solid patterns, read by the solid shader from aLook.z. */
export const PATTERN = { plain: 0, tiles: 1, concrete: 2, armco: 3, stone: 4 } as const;

export const PIECE_M = 50; // one load job's stretch of road
const ASPHALT_TILE_M = 2.5;
export const FENCE_TILE_M = 0.6;
export const FENCE_TOP = 4.6;
export const ESCAPE_M = 10;
/** The tunnel's cross section; strips gives the lateral d of the two light strips along the ceiling, over the lanes. */
export const TUNNEL_SHELL = { ceiling: 5.8, walkwayRight: 1.2, galleryLeft: 4, tilesTo: 2.2, columnEveryM: 7.5, strips: [2.4, -2.4], stripWidth: 0.3, portalTop: 9.5, portalSide: 3 } as const;
const ROW_M = 1; // road rows in the tightest corners and wherever the cross section changes
const ROW_MAX_M = 4; // road rows on the straights
const CHORD_M = 0.01; // how far a road row's chord may stray from the curve
const BARRIER_ROW_M = 2; // rails, walls and fences, also the spacing of their baked shade
const INSIDE_REACH = 0.85; // share of the corner radius an inside point may reach
const CROWN_M = 0.05;
const GUTTER_H = -0.02;
const PAVEMENT_H = 0.12;
const PAVEMENT_M = 3;
const ISLAND_H = 0.4;
const ISLAND_M = 4;
const KERB_RAISE: Readonly<Record<TKerbKind, number>> = { flat: 0.03, blocks: 0.07, sausage: 0.03 };
/** Three stacked W beams, drawn as one flat strip at their mid depth; the solid shader folds each beam's profile into
 * its normal, so the crests and valleys light like steel at no geometry cost. */
export const RAIL = { count: 3, base: 0.07, pitch: 0.31, depth: 0.08 } as const;
const POST_EVERY_M = 3;
const PANEL = { h: 3.3, width: 0.8, height: 0.5, depth: 0.12, overhang: 0.4 } as const;
export const PANEL_FACE = { width: 0.7, height: 0.42 } as const;
const LAMP_ROWS = [6.35, 6.75] as const;
const LAMP_POD_M = 0.96;

export type TPropKind = 'post' | 'tecpro' | 'tyre' | 'water' | 'bollard' | 'shrub';
export const PROP_KINDS: readonly TPropKind[] = ['post', 'tecpro', 'tyre', 'water', 'bollard', 'shrub'];

/** What lines the road on one side: a barrier kind, or no barrier at all on the hairpin island. */
export type TEdgeKind = TBarrierKind | 'armco' | 'pitwall' | 'island' | 'tunnel';

/** One instance: world position of its centre, yaw (the road heading), size along its local x, y and z, linear colour,
 * and the track point (s, d, h) whose sunlight it takes. */
export interface IPlacement {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly yaw: number;
  readonly sx: number;
  readonly sy: number;
  readonly sz: number;
  readonly color: Color;
  readonly s: number;
  readonly d: number;
  readonly h: number;
}

/** A face on the road side, as world position and yaw: a light panel's screen or a start lamp. */
export interface IFace {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly yaw: number;
}

/** An upright box in the track frame: centre (s, d, h), size along the road, across it and up. */
export interface IBox {
  readonly s: number;
  readonly d: number;
  readonly h: number;
  readonly size: readonly [number, number, number];
}

export interface IPieceBuild {
  readonly road: ISealedPart;
  readonly solid: ISealedPart;
  readonly fence: ISealedPart;
  readonly props: Readonly<Record<TPropKind, readonly IPlacement[]>>;
  readonly min: readonly [number, number, number];
  readonly max: readonly [number, number, number];
}

type TLook = readonly [number, number, number, number]; // roughness, metalness, pattern, glow

/** The track frame at one s, with the zone facts every builder asks for. */
interface IRow {
  readonly s: number; // unwrapped inside its piece, so the lap's last row reads the lap length
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly lx: number; // flat left
  readonly lz: number;
  readonly tx: number; // flat tangent
  readonly tz: number;
  readonly up: readonly [number, number, number];
  readonly heading: number;
  readonly curvature: number; // 1/m, positive turning left
  readonly edgeL: number;
  readonly edgeR: number;
  readonly wallL: number;
  readonly wallR: number;
  readonly line: number;
  readonly kerbL: TKerbKind | null;
  readonly kerbR: TKerbKind | null;
  readonly kindL: TEdgeKind;
  readonly kindR: TEdgeKind;
}

const PAINT = {
  rail: new Color('#a7adb2'),
  concrete: new Color('#c9c3b6'),
  tiles: new Color('#d8d2c2'),
  tunnelConcrete: new Color('#8a8781'),
  ceiling: new Color('#6f6c67'),
  gallery: new Color('#5e5b56'),
  column: new Color('#8d8a84'),
  portal: new Color('#a39e94'),
  strip: new Color('#fff1da'),
  gantry: new Color('#3a3d42'),
  lampBox: new Color('#121314'),
  panel: new Color('#26292c'),
  bridge: new Color('#e6e0d2'),
  stone: new Color('#b3a68f'),
  soil: new Color('#4b3b2e'),
  sausage: new Color('#e8c21e'),
  post: new Color('#7d8389'),
  tecproBlue: new Color('#2b4c9a'),
  tecproWhite: new Color('#e8e8e8'),
  tyre: new Color('#161616'),
  waterRed: new Color('#c8262a'),
  waterWhite: new Color('#eeeeee'),
  bollard: new Color('#2a2c2e'),
  leaves: [new Color('#5f7f4a'), new Color('#6f8f5a'), new Color('#4e6a32'), new Color('#7a9466')],
};
const LOOK = {
  rail: [0.42, 0.55, PATTERN.armco, 0],
  concrete: [0.85, 0, PATTERN.concrete, 0],
  tiles: [0.3, 0, PATTERN.tiles, 0],
  stone: [0.8, 0, PATTERN.stone, 0],
  painted: [0.6, 0.1, PATTERN.plain, 0],
  metal: [0.5, 0.6, PATTERN.plain, 0],
  matte: [0.9, 0, PATTERN.plain, 0],
  strip: [0.5, 0, PATTERN.plain, 5],
} as const satisfies Record<string, TLook>;

const railsOffset = (kind: TEdgeKind) => (kind === 'tecpro' ? 0.85 : kind === 'tyres' ? 1.3 : kind === 'escape' ? ESCAPE_M : 0);
const hasRails = (kind: TEdgeKind) => kind !== 'pitwall' && kind !== 'island';
/** Where the debris fence stands behind the barrier face, or null where there is none. */
export const fenceOffset = (kind: TEdgeKind) => (kind === 'pitwall' ? 0.2 : kind === 'island' || kind === 'tunnel' ? null : railsOffset(kind) + 0.12);

export const createLayout = (track: ITrack) => {
  const { length } = track;
  const sample: ITrackSample = {
    s: 0, position: new Vector3(), tangent: new Vector3(), left: new Vector3(), up: new Vector3(), heading: 0, curvature: 0,
    grade: 0, edgeLeft: 0, edgeRight: 0, wallLeft: 0, wallRight: 0, line: 0, grip: 1, sector: 0,
  };
  const within = (s: number, from: number, to: number) => track.wrap(s - from) <= track.wrap(to - from);
  const kerbAt = (s: number, side: TSide) => KERBS.find((k) => k.side === side && within(s, k.from, k.to))?.kind ?? null;
  const kindAt = (s: number, side: TSide): TEdgeKind => {
    if (within(s, TUNNEL.from, TUNNEL.to)) return 'tunnel';
    if (side === 'right' && within(s, PIT_LANE.wall.from, PIT_LANE.wall.to)) return 'pitwall';
    if (kerbAt(s, side) === 'blocks') return 'island';
    return BARRIER_ZONES.find((z) => z.side === side && within(s, z.from, z.to))?.kind ?? 'armco';
  };

  const rowAt = (s: number): IRow => {
    track.sample(s, sample);
    const { position: p, left, up } = sample;
    return {
      s, x: p.x, y: p.y, z: p.z, lx: left.x, lz: left.z, tx: -Math.sin(sample.heading), tz: -Math.cos(sample.heading),
      up: [up.x, up.y, up.z], heading: sample.heading, curvature: sample.curvature, edgeL: sample.edgeLeft, edgeR: sample.edgeRight,
      wallL: sample.wallLeft, wallR: sample.wallRight, line: sample.line,
      kerbL: kerbAt(s, 'left'), kerbR: kerbAt(s, 'right'), kindL: kindAt(s, 'left'), kindR: kindAt(s, 'right'),
    };
  };
  const side = (row: IRow, sign: 1 | -1) =>
    sign > 0 ? { kind: row.kindL, wall: row.wallL, edge: row.edgeL } : { kind: row.kindR, wall: row.wallR, edge: row.edgeR };

  /** World point at lateral d, height h (above the centreline height) and a distance along the road. Inside the
   * hairpin a point never reaches the centre of curvature, so the pavement and island there cannot fold over. */
  const at = (row: IRow, d: number, h: number, along = 0): [number, number, number] => {
    const reach = d * row.curvature > INSIDE_REACH ? INSIDE_REACH / row.curvature : d;
    return [row.x + row.lx * reach + row.tx * along, row.y + h, row.z + row.lz * reach + row.tz * along];
  };
  /** Unit world direction from parts along the left, the road normal and the tangent. */
  const dir = (row: IRow, l: number, u: number, t = 0): [number, number, number] => {
    const x = row.lx * l + row.up[0] * u + row.tx * t;
    const y = row.up[1] * u;
    const z = row.lz * l + row.up[2] * u + row.tz * t;
    const n = Math.hypot(x, y, z) || 1;
    return [x / n, y / n, z / n];
  };

  // vertex values in layout order
  const roadV = (row: IRow, d: number, h: number, surface: number, n: readonly number[], apron = 0) => [
    ...at(row, d, h), ...n, d / ASPHALT_TILE_M, row.s / ASPHALT_TILE_M, row.s, d, surface,
    row.edgeL, row.edgeR, row.line, apron, row.kerbL ? 1 : 0, row.kerbR ? 1 : 0, row.lx, row.lz, 1,
  ];
  // lit false: the tunnel shell, whose aSun stays 0 because no sun ever reaches it; the shade jobs pass it by
  const solidV = (row: IRow, d: number, h: number, n: readonly number[], c: Color, look: TLook, u: number, v: number, lit = true) => [
    ...at(row, d, h), ...n, c.r, c.g, c.b, u, v, ...look, row.s, d, h, row.lx, row.lz, lit ? 1 : 0,
  ];
  const fenceV = (row: IRow, d: number, h: number, n: readonly number[]) => [
    ...at(row, d, h), ...n, row.s / FENCE_TILE_M, h / FENCE_TILE_M, row.s, d, h, 1,
  ];

  /** Quads between consecutive rows, point k to point k; the profile gives every row the same count of points. */
  const ribbon = (part: IPart, rows: readonly IRow[], profile: (row: IRow) => readonly (readonly number[])[]) => {
    let prev: number[] | null = null;
    for (const row of rows) {
      const ids = profile(row).map((values) => vertex(part, values));
      if (prev) for (let k = 0; k + 1 < ids.length; k++) quad(part, prev[k], prev[k + 1], ids[k + 1], ids[k]);
      prev = ids;
    }
  };

  /** Splits rows into runs of one kind; the first row of a run also closes the run before it, so strips meet. */
  const runsOf = <T>(rows: readonly IRow[], key: (row: IRow) => T) => {
    const runs: { kind: T; rows: IRow[] }[] = [];
    for (const row of rows) {
      const kind = key(row);
      const last = runs[runs.length - 1];
      if (last?.kind === kind) last.rows.push(row);
      else {
        last?.rows.push(row);
        runs.push({ kind, rows: [row] });
      }
    }
    return runs.filter((run) => run.rows.length > 1);
  };

  /** An upright box, square to the road at its own s. */
  const emitBox = (part: IPart, box: IBox, c: Color, look: TLook, lit = true) => {
    const row = rowAt(box.s);
    const flat: IRow = { ...row, up: [0, 1, 0] };
    const [a, w, u] = [box.size[0] / 2, box.size[1] / 2, box.size[2] / 2];
    // each face: outward normal as [left, up, along], then its corners as [along, across, up]
    const faces: readonly (readonly [readonly [number, number, number], readonly (readonly [number, number, number])[]])[] = [
      [[1, 0, 0], [[-a, w, -u], [a, w, -u], [a, w, u], [-a, w, u]]],
      [[-1, 0, 0], [[-a, -w, -u], [-a, -w, u], [a, -w, u], [a, -w, -u]]],
      [[0, 1, 0], [[-a, -w, u], [-a, w, u], [a, w, u], [a, -w, u]]],
      [[0, -1, 0], [[-a, -w, -u], [a, -w, -u], [a, w, -u], [-a, w, -u]]],
      [[0, 0, 1], [[a, -w, -u], [a, -w, u], [a, w, u], [a, w, -u]]],
      [[0, 0, -1], [[-a, -w, -u], [-a, w, -u], [-a, w, u], [-a, -w, u]]],
    ];
    for (const [[nl, nu, nt], corners] of faces) {
      const n = dir(flat, nl, nu, nt);
      const ids = corners.map(([ca, cw, cu]) => {
        const h = box.h + cu;
        return vertex(part, [...at(flat, box.d + cw, h, ca), ...n, c.r, c.g, c.b, ca + cw, cu, ...look, box.s + ca, box.d + cw, h, row.lx, row.lz, lit ? 1 : 0]);
      });
      quad(part, ids[0], ids[1], ids[2], ids[3]);
    }
  };

  // The start gantry over the road and the footbridge between Rascasse and Antony Noghès: what they draw is also what
  // their shadows are cast from.
  const gantryRow = rowAt(START_GANTRY_S);
  const bridgeRow = rowAt(FOOTBRIDGE_S);
  const gantry: readonly IBox[] = [
    { s: START_GANTRY_S, d: gantryRow.wallL + 0.9, h: 4, size: [0.45, 0.45, 8] },
    { s: START_GANTRY_S, d: -(gantryRow.wallR + 0.9), h: 4, size: [0.45, 0.45, 8] },
    { s: START_GANTRY_S, d: (gantryRow.wallL - gantryRow.wallR) / 2, h: 7.6, size: [0.7, gantryRow.wallL + gantryRow.wallR + 2.25, 0.7] },
  ];
  const lampBox: IBox = { s: START_GANTRY_S, d: 0, h: 6.55, size: [0.4, 4.8, 1] };
  const bridgeSpan = bridgeRow.wallL + bridgeRow.wallR + 8;
  const bridgeMid = (bridgeRow.wallL - bridgeRow.wallR) / 2;
  const footbridge: readonly IBox[] = [
    { s: FOOTBRIDGE_S, d: bridgeMid, h: 5.3, size: [2.6, bridgeSpan, 0.6] },
    ...[-1.24, 1.24].map((along): IBox => ({ s: FOOTBRIDGE_S + along, d: bridgeMid, h: 6.15, size: [0.12, bridgeSpan, 1.1] })),
    ...[bridgeRow.wallL + 3, -(bridgeRow.wallR + 3)].flatMap((d) => [-0.9, 0.9].map((along): IBox => ({ s: FOOTBRIDGE_S + along, d, h: 2.5, size: [0.5, 0.5, 5] }))),
  ];
  const panels = LIGHT_PANELS.map(({ s, side: which }) => {
    const row = rowAt(s);
    const sign = which === 'left' ? 1 : -1;
    const { kind, wall } = side(row, sign);
    // on the fence line, reaching out over the barrier toward the road
    const box: IBox = { s, d: sign * (wall + (fenceOffset(kind) ?? 0) - PANEL.overhang), h: PANEL.h, size: [PANEL.depth, PANEL.width, PANEL.height] };
    const [x, y, z] = at(row, box.d, box.h, -PANEL.depth / 2 - 0.005);
    const face: IFace = { x, y, z, yaw: row.heading };
    return { box, face };
  });

  // The road: gutter under each barrier, edge, kerb, kerb bevel, crown; kerbs stand proud by their kind
  const buildRoad = (road: IPart, rows: readonly IRow[]) => {
    ribbon(road, rows, (row) => {
      const crown = (d: number, edge: number) => CROWN_M * Math.max(0, 1 - (d / edge) ** 2);
      const raiseL = row.kerbL ? KERB_RAISE[row.kerbL] : 0;
      const raiseR = row.kerbR ? KERB_RAISE[row.kerbR] : 0;
      const apron = row.kerbL === 'blocks' ? 1 : 0;
      const up = dir(row, 0, 1);
      const columns: readonly (readonly [number, number])[] = [
        [row.wallL + 0.25, GUTTER_H],
        [row.edgeL, raiseL],
        [row.edgeL - 0.9, crown(row.edgeL - 0.9, row.edgeL) + raiseL],
        [row.edgeL - 0.98, crown(row.edgeL - 0.98, row.edgeL)],
        [0, CROWN_M],
        [-(row.edgeR - 0.98), crown(row.edgeR - 0.98, row.edgeR)],
        [-(row.edgeR - 0.9), crown(row.edgeR - 0.9, row.edgeR) + raiseR],
        [-row.edgeR, raiseR],
        [-(row.wallR + 0.25), GUTTER_H],
      ];
      return columns.map(([d, h]) => roadV(row, d, h, SURFACE.asphalt, up, apron));
    });
  };

  // Behind each barrier: a pavement with its kerbstone face, the tunnel walkways, the hairpin island or an escape road
  const buildVerge = (road: IPart, solid: IPart, rows: readonly IRow[], sign: 1 | -1) => {
    for (const run of runsOf(rows, (row) => side(row, sign).kind)) {
      if (run.kind === 'pitwall') continue; // the pit lane runs behind it
      const width = run.kind === 'tunnel' ? (sign > 0 ? TUNNEL_SHELL.galleryLeft : TUNNEL_SHELL.walkwayRight) : run.kind === 'escape' ? ESCAPE_M : run.kind === 'island' ? ISLAND_M : PAVEMENT_M;
      const h = run.kind === 'escape' ? GUTTER_H : run.kind === 'island' ? ISLAND_H : run.kind === 'tunnel' ? 0.15 : PAVEMENT_H;
      const surface = run.kind === 'escape' ? SURFACE.asphalt : SURFACE.pavement;
      const from = run.kind === 'island' ? 0.3 : 0.25;
      ribbon(road, run.rows, (row) => {
        const wall = side(row, sign).wall;
        const up = dir(row, 0, 1);
        return [roadV(row, sign * (wall + from), h, surface, up), roadV(row, sign * (wall + width), h, surface, up)];
      });
      if (run.kind !== 'escape') {
        // the kerbstone face toward the road, and the far edge dropping to the ground the world lays
        for (const [o, h0, h1, out] of [[from, GUTTER_H, h, -1], [width, h, -0.3, 1]] as const) {
          ribbon(road, run.rows, (row) => {
            const d = sign * (side(row, sign).wall + o);
            const n = dir(row, sign * out, 0);
            return [roadV(row, d, h0, surface, n), roadV(row, d, h1, surface, n)];
          });
        }
      }
      if (run.kind === 'island') {
        // the hairpin's low stone ring on the wall line
        ribbon(solid, run.rows, (row) => {
          const d = sign * side(row, sign).wall;
          const n = dir(row, -sign, 0);
          return [solidV(row, d, 0, n, PAINT.stone, LOOK.stone, row.s, 0), solidV(row, d, 0.45, n, PAINT.stone, LOOK.stone, row.s, 0.45)];
        });
        ribbon(solid, run.rows, (row) => {
          const wall = side(row, sign).wall;
          const up = dir(row, 0, 1);
          return [solidV(row, sign * wall, 0.45, up, PAINT.stone, LOOK.stone, row.s, 0), solidV(row, sign * (wall + 0.3), 0.45, up, PAINT.stone, LOOK.stone, row.s, 0.3)];
        });
      }
    }
  };

  // Rails, the pit wall and the debris fence on one side
  const buildBarrier = (solid: IPart, fence: IPart, rows: readonly IRow[], sign: 1 | -1) => {
    const runs = runsOf(rows, (row) => side(row, sign).kind);
    runs.forEach((run, k) => {
      const kind = run.kind;
      if (hasRails(kind)) {
        const offset = railsOffset(kind) + RAIL.depth / 2;
        const top = RAIL.base + RAIL.count * RAIL.pitch;
        ribbon(solid, run.rows, (row) => {
          const d = sign * (side(row, sign).wall + offset);
          const n = dir(row, -sign, 0);
          return [solidV(row, d, RAIL.base, n, PAINT.rail, LOOK.rail, row.s, RAIL.base), solidV(row, d, top, n, PAINT.rail, LOOK.rail, row.s, top)];
        });
        // where the rails step back behind TecPro, tyres or a run off road, a rail panel closes the step
        const next = runs[k + 1];
        if (next && hasRails(next.kind) && railsOffset(next.kind) !== railsOffset(kind)) {
          const row = next.rows[0];
          const [a, b] = [railsOffset(kind), railsOffset(next.kind)].map((o) => side(row, sign).wall + o + RAIL.depth / 2);
          const box: IBox = { s: row.s, d: (sign * (a + b)) / 2, h: (RAIL.base + top) / 2, size: [0.1, Math.abs(b - a), top - RAIL.base] };
          emitBox(solid, box, PAINT.rail, LOOK.rail);
        }
      }
      if (kind === 'pitwall') {
        // [out from, h from, out to, h to, normal out, normal up]: the face, the top and the back
        const faces = [[0, 0, 0, 1.2, -1, 0], [0, 1.2, 0.4, 1.2, 0, 1], [0.4, 1.2, 0.4, 0, 1, 0]] as const;
        for (const [o1, h1, o2, h2, nOut, nUp] of faces) {
          ribbon(solid, run.rows, (row) => {
            const wall = side(row, sign).wall;
            const n = dir(row, sign * nOut, nUp);
            return [solidV(row, sign * (wall + o1), h1, n, PAINT.concrete, LOOK.concrete, row.s, h1 + o1), solidV(row, sign * (wall + o2), h2, n, PAINT.concrete, LOOK.concrete, row.s, h2 + o2)];
          });
        }
      }
      const fo = fenceOffset(kind);
      if (fo === null) return;
      const bottom = kind === 'pitwall' ? 1.2 : 1;
      ribbon(fence, run.rows, (row) => {
        const d = sign * (side(row, sign).wall + fo);
        const n = dir(row, -sign, 0);
        return [fenceV(row, d, bottom, n), fenceV(row, d, FENCE_TOP, n)];
      });
    });
  };

  // Beside the pool the left fence top leans 45 degrees over the road (monaco.md 4.3)
  const buildAngledTop = (fence: IPart, rows: readonly IRow[]) => {
    const angled = rows.filter((row) => within(row.s, 2470, 2690) && fenceOffset(row.kindL) !== null);
    if (angled.length < 2) return;
    ribbon(fence, angled, (row) => {
      const d = row.wallL + (fenceOffset(row.kindL) ?? 0);
      const n = dir(row, -0.7, -0.7);
      return [fenceV(row, d, FENCE_TOP, n), fenceV(row, d - 0.8, FENCE_TOP + 0.8, n)];
    });
  };

  const buildTunnel = (solid: IPart, rows: readonly IRow[], from: number, to: number) => {
    const inside = rows.filter((row) => within(row.s, TUNNEL.from, TUNNEL.to));
    const c = TUNNEL_SHELL;
    if (inside.length > 1) {
      // landward on the right: tiles low, concrete above
      const wallBand = (h1: number, h2: number, paint: Color, look: TLook) =>
        ribbon(solid, inside, (row) => {
          const d = -(row.wallR + c.walkwayRight);
          const n = dir(row, 1, 0);
          return [solidV(row, d, h1, n, paint, look, row.s, h1, false), solidV(row, d, h2, n, paint, look, row.s, h2, false)];
        });
      wallBand(0.15, c.tilesTo, PAINT.tiles, LOOK.tiles);
      wallBand(c.tilesTo, c.ceiling, PAINT.tunnelConcrete, LOOK.concrete);
      // the two continuous light strips, just under the ceiling and facing down
      for (const d of c.strips) {
        ribbon(solid, inside, (row) => {
          const n = dir(row, 0, -1);
          const [d1, d2] = [d - c.stripWidth / 2, d + c.stripWidth / 2];
          return [solidV(row, d1, c.ceiling - 0.03, n, PAINT.strip, LOOK.strip, row.s, d1, false), solidV(row, d2, c.ceiling - 0.03, n, PAINT.strip, LOOK.strip, row.s, d2, false)];
        });
      }
      ribbon(solid, inside, (row) => {
        const n = dir(row, 0, -1);
        const [right, left] = [-(row.wallR + c.walkwayRight), row.wallL + c.galleryLeft];
        return [solidV(row, right, c.ceiling, n, PAINT.ceiling, LOOK.concrete, row.s, right, false), solidV(row, left, c.ceiling, n, PAINT.ceiling, LOOK.concrete, row.s, left, false)];
      });
      // seaward: a dark gallery behind a row of columns
      ribbon(solid, inside, (row) => {
        const d = row.wallL + c.galleryLeft;
        const n = dir(row, -1, 0);
        return [solidV(row, d, 0.15, n, PAINT.gallery, LOOK.concrete, row.s, 0.15, false), solidV(row, d, c.ceiling, n, PAINT.gallery, LOOK.concrete, row.s, c.ceiling, false)];
      });
    }
    for (let s = TUNNEL.from + c.columnEveryM / 2; s < TUNNEL.to; s += c.columnEveryM) {
      if (s < from || s >= to) continue;
      const row = rowAt(s);
      emitBox(solid, { s, d: row.wallL + 1.6, h: (c.ceiling + 0.15) / 2, size: [0.6, 0.6, c.ceiling - 0.15] }, PAINT.column, LOOK.concrete, false);
    }
    // portals: a concrete face over and beside each opening, facing out of the tunnel
    for (const [s, out] of [[TUNNEL.from, -1], [TUNNEL.to, 1]] as const) {
      if (s < from || s >= to) continue;
      const row = rowAt(s);
      const n = dir(row, 0, 0, out);
      const [right, left] = [-(row.wallR + c.walkwayRight), row.wallL + c.galleryLeft];
      const faces = [[right - c.portalSide, left + c.portalSide, c.ceiling, c.portalTop], [right - c.portalSide, right, 0, c.ceiling], [left, left + c.portalSide, 0, c.ceiling]] as const;
      for (const [d1, d2, h1, h2] of faces) {
        const ids = [[d1, h1], [d2, h1], [d2, h2], [d1, h2]].map(([d, h]) => vertex(solid, solidV(row, d, h, n, PAINT.portal, LOOK.concrete, d, h)));
        quad(solid, ids[0], ids[1], ids[2], ids[3]);
      }
    }
  };

  // The hairpin island's round planter of stone, soil and shrubs
  const planterS = (KERBS.find((k) => k.kind === 'blocks')?.to ?? 0) - 10;
  const buildPlanter = (solid: IPart, shrubs: IPlacement[]) => {
    const row = rowAt(planterS);
    const d = row.wallL + 2.2;
    const [cx, cy, cz] = at(row, d, ISLAND_H);
    const [outer, inner, top, soil, steps] = [1.5, 1.28, 0.75, 0.65, 24];
    const point = (a: number, r: number, h: number, n: readonly number[], c: Color, look: TLook, u: number, v: number) =>
      vertex(solid, [cx + Math.cos(a) * r, cy + h, cz + Math.sin(a) * r, ...n, c.r, c.g, c.b, u, v, ...look, planterS, d, ISLAND_H + h, row.lx, row.lz, 1]);
    const ring = (radius: number, facing: 1 | -1, h1: number, h2: number) => {
      const ids: number[] = [];
      for (let k = 0; k <= steps; k++) {
        const a = (k / steps) * Math.PI * 2;
        const n = [Math.cos(a) * facing, 0, Math.sin(a) * facing];
        ids.push(point(a, radius, h1, n, PAINT.stone, LOOK.stone, a * radius, h1), point(a, radius, h2, n, PAINT.stone, LOOK.stone, a * radius, h2));
      }
      for (let k = 0; k < steps; k++) quad(solid, ids[k * 2], ids[k * 2 + 2], ids[k * 2 + 3], ids[k * 2 + 1]);
    };
    const disc = (r1: number, r2: number, h: number, c: Color, look: TLook) => {
      const ids: number[] = [];
      for (let k = 0; k <= steps; k++) {
        const a = (k / steps) * Math.PI * 2;
        ids.push(point(a, r1, h, [0, 1, 0], c, look, Math.cos(a) * r1, Math.sin(a) * r1), point(a, r2, h, [0, 1, 0], c, look, Math.cos(a) * r2, Math.sin(a) * r2));
      }
      for (let k = 0; k < steps; k++) quad(solid, ids[k * 2], ids[k * 2 + 1], ids[k * 2 + 3], ids[k * 2 + 2]);
    };
    ring(outer, 1, 0, top);
    ring(inner, -1, soil, top);
    disc(inner, outer, top, PAINT.stone, LOOK.stone);
    disc(0, inner, soil, PAINT.soil, LOOK.matte);
    const random = createRandom(1266);
    for (let k = 0; k < 14; k++) {
      const a = random() * Math.PI * 2;
      const r = Math.sqrt(random()) * (inner - 0.3);
      const size = 0.35 + random() * 0.35;
      shrubs.push({
        x: cx + Math.cos(a) * r, y: cy + soil + size * 0.3, z: cz + Math.sin(a) * r, yaw: random() * Math.PI * 2,
        sx: size, sy: size * 0.8, sz: size, color: PAINT.leaves[k % PAINT.leaves.length], s: planterS, d, h: ISLAND_H + soil + 0.2,
      });
    }
  };

  // The pool exit's raised yellow sausage kerb, just outside the red and white one
  const buildSausage = (solid: IPart, rows: readonly IRow[]) => {
    for (const zone of KERBS) {
      if (zone.kind !== 'sausage') continue;
      const run = rows.filter((row) => within(row.s, zone.from, zone.to));
      if (run.length < 2) continue;
      const sign = zone.side === 'left' ? 1 : -1;
      ribbon(solid, run, (row) => {
        const taper = Math.max(0, Math.min(1, (row.s - zone.from) / 1.2, (zone.to - row.s) / 1.2));
        const centre = sign * (side(row, sign).edge + 0.28);
        return Array.from({ length: 7 }, (_, k) => {
          const a = (k / 6) * Math.PI;
          const [o, h] = [Math.cos(a) * 0.14, Math.sin(a) * 0.12 * taper];
          return solidV(row, centre - sign * o, h, dir(row, -sign * Math.cos(a), Math.sin(a) * 1.2), PAINT.sausage, LOOK.painted, row.s, h);
        });
      });
    }
  };

  // The pit lane, visual only: along its path, starting where the pavement or the pit wall ends
  const path = PIT_LANE.path;
  const unwrap = (s: number) => (s < path[0][0] ? s + length : s);
  const pitCentre = (s: number) => {
    const u = unwrap(s);
    for (let k = 0; k + 1 < path.length; k++) {
      const [a, b] = [unwrap(path[k][0]), unwrap(path[k + 1][0])];
      if (u >= a && u <= b) return path[k][1] + ((path[k + 1][1] - path[k][1]) * (u - a)) / (b - a);
    }
    return null;
  };
  const buildPitLane = (road: IPart, rows: readonly IRow[]) => {
    const lane = rows.filter((row) => pitCentre(row.s) !== null);
    if (lane.length < 2) return;
    ribbon(road, lane, (row) => {
      const centre = pitCentre(row.s) ?? 0;
      const inner = row.kindR === 'pitwall' ? -(row.wallR + 0.4) : Math.min(centre + PIT_LANE.width / 2, -(row.wallR + PAVEMENT_M));
      const outer = Math.min(centre - PIT_LANE.width / 2, inner - 0.5);
      const up = dir(row, 0, 1);
      return [roadV(row, inner, 0, SURFACE.pitLane, up), roadV(row, outer, 0, SURFACE.pitLane, up)];
    });
  };

  const buildProps = (props: Record<TPropKind, IPlacement[]>, from: number, to: number) => {
    const owns = (s: number) => s >= from && s < to;
    const place = (kind: TPropKind, row: IRow, d: number, h: number, size: readonly [number, number, number], color: Color) => {
      const [x, y, z] = at(row, d, h);
      props[kind].push({ x, y, z, yaw: row.heading, sx: size[0], sy: size[1], sz: size[2], color, s: row.s, d, h });
    };
    // fence posts every 3 m of s, behind the fence
    for (let s = Math.ceil(from / POST_EVERY_M) * POST_EVERY_M; s < to; s += POST_EVERY_M) {
      const row = rowAt(s);
      for (const sign of [1, -1] as const) {
        const { kind, wall } = side(row, sign);
        const fo = fenceOffset(kind);
        if (fo !== null) place('post', row, sign * (wall + fo + 0.06), (FENCE_TOP + 0.05) / 2, [0.08, FENCE_TOP + 0.05, 0.08], PAINT.post);
      }
    }
    for (const zone of BARRIER_ZONES) {
      const sign = zone.side === 'left' ? 1 : -1;
      const span = track.wrap(zone.to - zone.from);
      const pitch = zone.kind === 'tecpro' ? 1 : zone.kind === 'escape' ? 1.85 : 0.66;
      for (let k = 0; (k + 0.5) * pitch < span; k++) {
        const s = track.wrap(zone.from + (k + 0.5) * pitch);
        if (!owns(s)) continue;
        const row = rowAt(s);
        const wall = side(row, sign).wall;
        if (zone.kind === 'tecpro') place('tecpro', row, sign * (wall + 0.4), 0.5, [0.8, 1, 0.98], k % 2 ? PAINT.tecproWhite : PAINT.tecproBlue);
        if (zone.kind === 'escape') place('water', row, sign * (wall + 0.25), 0.45, [0.5, 0.9, 1.8], k % 2 ? PAINT.waterWhite : PAINT.waterRed);
        if (zone.kind === 'tyres') for (const o of [0.32, 0.96]) place('tyre', row, sign * (wall + o), 0.5, [0.64, 1, 0.64], PAINT.tyre);
      }
    }
    // bollards along the harbour pavement
    for (let s = 2160; s < 2420; s += 6) {
      if (!owns(s)) continue;
      const row = rowAt(s);
      if (row.kindL === 'armco') place('bollard', row, row.wallL + PAVEMENT_M - 0.3, PAVEMENT_H + 0.3, [0.3, 0.6, 0.3], PAINT.bollard);
    }
  };

  /** What shapes the road's cross section at s: kerbs, barrier kinds and the pit lane. */
  const crossSection = (s: number) => `${kerbAt(s, 'left')} ${kerbAt(s, 'right')} ${kindAt(s, 'left')} ${kindAt(s, 'right')} ${pitCentre(s) !== null}`;

  /** Road rows from s from to s to, as far apart as the curve allows, and 1 m apart where the cross section changes. */
  const roadRows = (from: number, to: number) => {
    const { curvature, count } = track.tables;
    const rows = [rowAt(from)];
    let s = from;
    while (to - s > 1e-6) {
      let step = ROW_MAX_M;
      for (let k = Math.floor(s); k <= s + ROW_MAX_M; k++) {
        const kappa = Math.abs(curvature[Math.min(count - 1, Math.floor(track.wrap(k)))]);
        step = Math.min(step, Math.sqrt((8 * CHORD_M) / Math.max(kappa, 1e-9)));
      }
      const here = crossSection(s);
      while (step > ROW_M && crossSection(s + step) !== here) step /= 2;
      s = Math.min(to, s + Math.max(ROW_M, step));
      rows.push(rowAt(s));
    }
    return rows;
  };

  /** Everything of the road from s from to s to; the lap's last piece ends exactly on the lap length. */
  const buildPiece = (from: number, to: number): IPieceBuild => {
    const rows = roadRows(from, to);
    const steps = Math.max(1, Math.ceil((to - from) / BARRIER_ROW_M));
    const sparse = Array.from({ length: steps + 1 }, (_, k) => rowAt(from + ((to - from) * k) / steps));
    const [road, solid, fence] = [createPart(ROAD_LAYOUT), createPart(SOLID_LAYOUT), createPart(FENCE_LAYOUT)];
    const props = Object.fromEntries(PROP_KINDS.map((kind) => [kind, [] as IPlacement[]])) as Record<TPropKind, IPlacement[]>;
    buildRoad(road, rows);
    buildPitLane(road, rows);
    for (const sign of [1, -1] as const) {
      buildVerge(road, solid, rows, sign);
      buildBarrier(solid, fence, sparse, sign);
    }
    buildAngledTop(fence, sparse);
    buildTunnel(solid, sparse, from, to);
    buildSausage(solid, rows);
    const owns = (box: IBox) => box.s >= from && box.s < to;
    for (const box of gantry.filter(owns)) emitBox(solid, box, PAINT.gantry, LOOK.metal);
    if (owns(lampBox)) emitBox(solid, lampBox, PAINT.lampBox, LOOK.matte);
    for (const box of footbridge.filter(owns)) emitBox(solid, box, PAINT.bridge, LOOK.painted);
    for (const { box } of panels) if (owns(box)) emitBox(solid, box, PAINT.panel, LOOK.metal);
    if (planterS >= from && planterS < to) buildPlanter(solid, props.shrub);
    buildProps(props, from, to);

    const min: [number, number, number] = [Infinity, Infinity, Infinity];
    const max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
    for (const part of [road, solid, fence]) {
      const p = part.data[0];
      for (let i = 0; i < p.length; i += 3) {
        for (let c = 0; c < 3; c++) {
          min[c] = Math.min(min[c], p[i + c]);
          max[c] = Math.max(max[c], p[i + c]);
        }
      }
    }
    return { road: seal(road), solid: seal(solid), fence: seal(fence), props, min, max };
  };

  /** The start lamps: five pods of two on the gantry's face toward the grid, pod 0 on the left. */
  const lamps = (): IFace[] =>
    Array.from({ length: 10 }, (_, k) => {
      const pod = Math.floor(k / 2);
      const [x, y, z] = at(gantryRow, (2 - pod) * LAMP_POD_M, LAMP_ROWS[k % 2], -lampBox.size[0] / 2 - 0.01);
      return { x, y, z, yaw: gantryRow.heading };
    });

  return {
    buildPiece,
    kindAt,
    /** Boxes that cast the road's own shadows besides the barriers. */
    casters: [...gantry, lampBox, ...footbridge],
    /** The 19 marshal light panels' screens, facing approaching cars. */
    panelFaces: panels.map(({ face }) => face),
    lamps,
  };
};

export type TRoadLayout = ReturnType<typeof createLayout>;
