// Laid out piece by piece in load jobs, so no job holds the main thread for long.
import { Color, Vector3 } from 'three';
import type { ITrack, ITrackSample, TSide } from '../../contracts';
import { KERB_WIDTH, KERBS, LIGHT_PANELS, PIT_LANE, START_GANTRY_S } from '../../track/data';
import { createPart, quad, seal, vertex } from './part';
import type { IPart, ISealedPart, TLayout } from './part';

export const ROAD_LAYOUT: TLayout = [['position', 3], ['normal', 3], ['uv', 2], ['aTrack', 3], ['aEdges', 3], ['aKerbs', 2], ['aSun', 1]];
export const SOLID_LAYOUT: TLayout = [['position', 3], ['normal', 3], ['color', 3], ['uv', 2], ['aLook', 3], ['aTrack', 3], ['aSun', 1]];
export const FENCE_LAYOUT: TLayout = [['position', 3], ['normal', 3], ['uv', 2], ['aTrack', 3], ['aSun', 1]];

/** Road surface kinds, read by the road shader from aTrack.z. */
export const SURFACE = { asphalt: 0, verge: 1, pitLane: 2 } as const;
/** Solid patterns, read by the solid shader from aLook.z. */
export const PATTERN = { plain: 0, concrete: 1 } as const;

export const PIECE_M = 25; // one load job's stretch of road: about 0.25 ms on a desktop, 1 ms on a mid phone
const ASPHALT_TILE_M = 2.5;
export const FENCE_TILE_M = 0.6;
export const FENCE_TOP = 4.2;
const WALL_H = 1.05;
const PIT_WALL_H = 1.2;
const WALL_TOP = 0.35; // the concrete block's width at its top
const FENCE_AT = 0.18; // the fence stands on the block, this far behind its face
const ROW_M = 1; // road rows in the tightest corners and wherever the cross section changes
const ROW_MAX_M = 4; // road rows on the straights
const CHORD_M = 0.01; // how far a road row's chord may stray from the curve
const BARRIER_ROW_M = 2; // walls and fences
const INSIDE_REACH = 0.85; // share of the corner radius an inside point may reach
const GUTTER_H = -0.02;
const KERB_RAISE = 0.02; // flat painted kerbs, barely proud of the asphalt
const VERGE_M = 3; // the pavement behind each wall
const VERGE_H = 0.1;
const GROUND_Y = -0.5; // the verge's far edge drops to this world height, under the ground the world lays
const POST_EVERY_M = 3;
const POST_WIDTH = 0.1;
const PANEL = { h: 3.3, width: 0.8, height: 0.5, depth: 0.12, overhang: 0.4 } as const;
export const PANEL_FACE = { width: 0.7, height: 0.42 } as const;
const LAMP_ROWS = [6.35, 6.75] as const;
const LAMP_POD_M = 0.96;

/** A face on the road side, as world position and yaw: a light panel's screen or a start lamp. */
export interface IFace {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly yaw: number;
}

/** An upright box in the track frame: centre (s, d, h), size along the road, across it and up. */
interface IBox {
  readonly s: number;
  readonly d: number;
  readonly h: number;
  readonly size: readonly [number, number, number];
}

export interface IPieceBuild {
  readonly road: ISealedPart;
  readonly solid: ISealedPart;
  readonly fence: ISealedPart;
  readonly min: readonly [number, number, number];
  readonly max: readonly [number, number, number];
}

type TLook = readonly [number, number, number]; // roughness, metalness, pattern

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
  readonly kerbL: boolean;
  readonly kerbR: boolean;
  readonly pitWall: boolean; // on the left, between the pit straight and the pit lane
  readonly pit: number | null; // the pit lane's centre d, where it runs
}

const PAINT = {
  concrete: new Color('#bdb9b0'),
  verge: new Color('#8f8c86'),
  gantry: new Color('#2c2f34'),
  lampBox: new Color('#0e0f10'),
  panel: new Color('#1f2225'),
  post: new Color('#6c7278'),
};
const LOOK = {
  concrete: [0.88, 0, PATTERN.concrete],
  metal: [0.45, 0.6, PATTERN.plain],
  matte: [0.9, 0, PATTERN.plain],
} as const satisfies Record<string, TLook>;

export const createLayout = (track: ITrack) => {
  const { length } = track;
  const sample: ITrackSample = {
    s: 0, position: new Vector3(), tangent: new Vector3(), left: new Vector3(), up: new Vector3(), heading: 0, curvature: 0,
    grade: 0, edgeLeft: 0, edgeRight: 0, wallLeft: 0, wallRight: 0, line: 0, grip: 1, sector: 0,
  };
  const within = (s: number, from: number, to: number) => track.wrap(s - from) <= track.wrap(to - from);
  const kerbAt = (s: number, side: TSide) => KERBS.some((k) => k.side === side && within(s, k.from, k.to));
  const pitWallAt = (s: number) => within(s, PIT_LANE.wall.from, PIT_LANE.wall.to);

  // the pit lane's centre along its path, null outside it
  const path = PIT_LANE.path;
  const unwrap = (s: number) => (track.wrap(s) < path[0][0] ? track.wrap(s) + length : track.wrap(s));
  const pitCentre = (s: number) => {
    const u = unwrap(s);
    for (let k = 0; k + 1 < path.length; k++) {
      const [a, b] = [unwrap(path[k][0]), unwrap(path[k + 1][0])];
      if (u >= a && u <= b) return path[k][1] + ((path[k + 1][1] - path[k][1]) * (u - a)) / (b - a);
    }
    return null;
  };

  const rowAt = (s: number): IRow => {
    track.sample(s, sample);
    const { position: p, left, up } = sample;
    return {
      s, x: p.x, y: p.y, z: p.z, lx: left.x, lz: left.z, tx: -Math.sin(sample.heading), tz: -Math.cos(sample.heading),
      up: [up.x, up.y, up.z], heading: sample.heading, curvature: sample.curvature, edgeL: sample.edgeLeft, edgeR: sample.edgeRight,
      wallL: sample.wallLeft, wallR: sample.wallRight, line: sample.line,
      kerbL: kerbAt(s, 'left'), kerbR: kerbAt(s, 'right'), pitWall: pitWallAt(s), pit: pitCentre(s),
    };
  };
  const wallOf = (row: IRow, sign: 1 | -1) => (sign > 0 ? row.wallL : row.wallR);
  const wallHeight = (row: IRow, sign: 1 | -1) => (sign > 0 && row.pitWall ? PIT_WALL_H : WALL_H);

  /** World point at lateral d, height h and a distance along; inside a tight corner it stops short of the centre, so nothing folds. */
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
  const roadV = (row: IRow, d: number, h: number, surface: number, n: readonly number[], y?: number) => {
    const p = at(row, d, h);
    if (y !== undefined) p[1] = y;
    return [...p, ...n, d / ASPHALT_TILE_M, row.s / ASPHALT_TILE_M, row.s, d, surface, row.edgeL, row.edgeR, row.line, row.kerbL ? 1 : 0, row.kerbR ? 1 : 0, 1];
  };
  const solidV = (row: IRow, d: number, h: number, n: readonly number[], c: Color, look: TLook, u: number, v: number) => [
    ...at(row, d, h), ...n, c.r, c.g, c.b, u, v, ...look, row.s, d, h, 1,
  ];
  const fenceV = (row: IRow, d: number, h: number, n: readonly number[]) => [...at(row, d, h), ...n, row.s / FENCE_TILE_M, h / FENCE_TILE_M, row.s, d, h, 1];

  /** Quads between consecutive rows, point k to point k; the profile gives every row the same count of points. */
  const ribbon = (part: IPart, rows: readonly IRow[], profile: (row: IRow) => readonly (readonly number[])[]) => {
    let prev: number[] | null = null;
    for (const row of rows) {
      const ids = profile(row).map((values) => vertex(part, values));
      if (prev) for (let k = 0; k + 1 < ids.length; k++) quad(part, prev[k], prev[k + 1], ids[k + 1], ids[k]);
      prev = ids;
    }
  };

  /** Splits rows into runs of one key; the first row of a run also closes the run before it, so strips meet. */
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
  const emitBox = (part: IPart, box: IBox, c: Color, look: TLook) => {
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
        return vertex(part, [...at(flat, box.d + cw, h, ca), ...n, c.r, c.g, c.b, ca + cw, cu, ...look, box.s + ca, box.d + cw, h, 1]);
      });
      quad(part, ids[0], ids[1], ids[2], ids[3]);
    }
  };

  // the start gantry spans the track between posts behind the walls; the lamp box hangs under its beam
  const gantryRow = rowAt(START_GANTRY_S);
  const gantry: readonly IBox[] = [
    { s: START_GANTRY_S, d: gantryRow.wallL + 0.9, h: 4, size: [0.45, 0.45, 8] },
    { s: START_GANTRY_S, d: -(gantryRow.wallR + 0.9), h: 4, size: [0.45, 0.45, 8] },
    { s: START_GANTRY_S, d: (gantryRow.wallL - gantryRow.wallR) / 2, h: 7.6, size: [0.7, gantryRow.wallL + gantryRow.wallR + 2.25, 0.7] },
  ];
  const lampBox: IBox = { s: START_GANTRY_S, d: 0, h: 6.55, size: [0.4, 4.8, 1] };
  const panels = LIGHT_PANELS.map(({ s, side: which }) => {
    const row = rowAt(s);
    const sign = which === 'left' ? 1 : -1;
    // on the fence line, reaching out over the wall toward the road
    const box: IBox = { s, d: sign * (wallOf(row, sign) + FENCE_AT - PANEL.overhang), h: PANEL.h, size: [PANEL.depth, PANEL.width, PANEL.height] };
    const [x, y, z] = at(row, box.d, box.h, -PANEL.depth / 2 - 0.005);
    const face: IFace = { x, y, z, yaw: row.heading };
    return { box, face };
  });

  // flat between the kerbs at the centreline height: the plane the car rides on (track.toWorld, no camber)
  const buildRoad = (road: IPart, rows: readonly IRow[]) => {
    ribbon(road, rows, (row) => {
      const raiseL = row.kerbL ? KERB_RAISE : 0;
      const raiseR = row.kerbR ? KERB_RAISE : 0;
      const up = dir(row, 0, 1);
      // the two inner columns let the floodlight pools baked per vertex curve across the road
      const columns: readonly (readonly [number, number])[] = [
        [row.wallL + 0.25, GUTTER_H],
        [row.edgeL, raiseL],
        [row.edgeL - KERB_WIDTH, raiseL],
        [row.edgeL - KERB_WIDTH - 0.08, 0],
        [0.4 * row.edgeL, 0],
        [-0.4 * row.edgeR, 0],
        [-(row.edgeR - KERB_WIDTH - 0.08), 0],
        [-(row.edgeR - KERB_WIDTH), raiseR],
        [-row.edgeR, raiseR],
        [-(row.wallR + 0.25), GUTTER_H],
      ];
      return columns.map(([d, h]) => roadV(row, d, h, SURFACE.asphalt, up));
    });
  };

  // Behind each wall a pavement, whose far edge drops below the world's ground; the pit lane takes its place on the left
  const buildVerge = (road: IPart, rows: readonly IRow[], sign: 1 | -1) => {
    for (const run of runsOf(rows, (row) => sign > 0 && row.pit !== null)) {
      if (run.kind) continue;
      const far = (row: IRow) => sign * (wallOf(row, sign) + WALL_TOP + VERGE_M);
      ribbon(road, run.rows, (row) => {
        const up = dir(row, 0, 1);
        return [roadV(row, sign * (wallOf(row, sign) + WALL_TOP), VERGE_H, SURFACE.verge, up), roadV(row, far(row), VERGE_H, SURFACE.verge, up)];
      });
      ribbon(road, run.rows, (row) => {
        const out = dir(row, sign, 0);
        return [roadV(row, far(row), VERGE_H, SURFACE.verge, out), roadV(row, far(row), 0, SURFACE.verge, out, GROUND_Y)];
      });
    }
  };

  // The pit lane, visual only: from the back of the wall out to its far edge, which drops like a verge
  const buildPitLane = (road: IPart, rows: readonly IRow[]) => {
    for (const run of runsOf(rows, (row) => row.pit !== null)) {
      if (!run.kind) continue;
      const outer = (row: IRow) => {
        const centre = row.pit ?? 0;
        return Math.max(centre + PIT_LANE.width / 2, row.wallL + WALL_TOP + 0.5);
      };
      ribbon(road, run.rows, (row) => {
        const up = dir(row, 0, 1);
        return [roadV(row, row.wallL + WALL_TOP, 0, SURFACE.pitLane, up), roadV(row, outer(row), 0, SURFACE.pitLane, up)];
      });
      ribbon(road, run.rows, (row) => {
        const out = dir(row, 1, 0);
        return [roadV(row, outer(row), 0, SURFACE.pitLane, out), roadV(row, outer(row), 0, SURFACE.pitLane, out, GROUND_Y)];
      });
    }
  };

  // The concrete blocks on one side: face, top and back; the debris fence stands on top of them
  const buildBarrier = (solid: IPart, fence: IPart, rows: readonly IRow[], sign: 1 | -1) => {
    // [out from, h from, out to, h to, normal out, normal up]: the face, the top and the back
    const faces = (top: number) => [[0, 0, 0, top, -1, 0], [0, top, WALL_TOP, top, 0, 1], [WALL_TOP, top, WALL_TOP, 0, 1, 0]] as const;
    for (const run of runsOf(rows, (row) => wallHeight(row, sign))) {
      for (const [o1, h1, o2, h2, nOut, nUp] of faces(run.kind)) {
        ribbon(solid, run.rows, (row) => {
          const wall = wallOf(row, sign);
          const n = dir(row, sign * nOut, nUp);
          return [
            solidV(row, sign * (wall + o1), h1, n, PAINT.concrete, LOOK.concrete, row.s, h1 + o1),
            solidV(row, sign * (wall + o2), h2, n, PAINT.concrete, LOOK.concrete, row.s, h2 + o2),
          ];
        });
      }
      ribbon(fence, run.rows, (row) => {
        const d = sign * (wallOf(row, sign) + FENCE_AT);
        const n = dir(row, -sign, 0);
        return [fenceV(row, d, run.kind, n), fenceV(row, d, FENCE_TOP, n)];
      });
    }
  };

  // Fence posts every 3 m, one quad each facing the track: thin enough that their sides never show
  const buildPosts = (solid: IPart, from: number, to: number) => {
    for (let s = Math.ceil(from / POST_EVERY_M) * POST_EVERY_M; s < to; s += POST_EVERY_M) {
      const row = rowAt(s);
      for (const sign of [1, -1] as const) {
        const d = sign * (wallOf(row, sign) + FENCE_AT + 0.04);
        const n = dir(row, -sign, 0);
        const bottom = wallHeight(row, sign);
        const ids = [[-1, bottom], [1, bottom], [1, FENCE_TOP + 0.05], [-1, FENCE_TOP + 0.05]].map(([side, h]) => {
          const along = (side * POST_WIDTH) / 2;
          return vertex(solid, [...at(row, d, h, along), ...n, PAINT.post.r, PAINT.post.g, PAINT.post.b, along, h, ...LOOK.metal, s, d, h, 1]);
        });
        quad(solid, ids[0], ids[1], ids[2], ids[3]);
      }
    }
  };

  /** What shapes the road's cross section at s: kerbs, the pit wall and the pit lane. */
  const crossSection = (s: number) => `${kerbAt(s, 'left')} ${kerbAt(s, 'right')} ${pitWallAt(s)} ${pitCentre(s) !== null}`;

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
    buildRoad(road, rows);
    buildPitLane(road, rows);
    for (const sign of [1, -1] as const) {
      buildVerge(road, rows, sign);
      buildBarrier(solid, fence, sparse, sign);
    }
    buildPosts(solid, from, to);
    const owns = (box: IBox) => box.s >= from && box.s < to;
    for (const box of gantry.filter(owns)) emitBox(solid, box, PAINT.gantry, LOOK.metal);
    if (owns(lampBox)) emitBox(solid, lampBox, PAINT.lampBox, LOOK.matte);
    for (const { box } of panels) if (owns(box)) emitBox(solid, box, PAINT.panel, LOOK.metal);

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
    return { road: seal(road), solid: seal(solid), fence: seal(fence), min, max };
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
    /** The marshal light panels' screens, facing approaching cars. */
    panelFaces: panels.map(({ face }) => face),
    lamps,
  };
};

export type TRoadLayout = ReturnType<typeof createLayout>;
