// The clearance audit: nothing a venue stands beside its road may reach inside a barrier face. Every structure comes
// as the 3D edges of its mesh or footprint; the edges are walked in half metre steps against every pass of the lap
// near them. The race build runs it for both venues (plugin.ts) and fails on any breach.
import { Vector3, type BufferGeometry } from 'three';
import type { ITrack } from '../contracts';
import { createCorridor, newPass } from './corridor';

const STEP = 0.5; // metres between samples along an edge
const BURIED = 0.6; // deeper than this under the road is foundation, or belongs to a pass of the lap underneath
const STANDING = [-BURIED, Infinity] as const; // the heights that count for anything built up from the ground
const CEILING = 5.5; // higher than this over a covered road stands on the tunnel's roof
const EDGE = 6; // numbers per edge: ax, ay, az, bx, by, bz

/** Something built or planted in the world, as the edges of its mesh or footprint. */
export interface IStructure {
  readonly name: string;
  readonly edges: ArrayLike<number>; // ax, ay, az, bx, by, bz for every edge
  readonly body?: number; // metres its body reaches beyond the edges: a trunk's or a post's radius; negative for a skin hung on the barrier face
  /** Metres above the road that count, when not every height does: under them is paint on the road or ground at any
   * depth, over them a gantry, a bridge or a board that the cars pass beneath. */
  readonly heights?: readonly [number, number];
}

/** A structure inside a barrier line, at its worst sample. */
export interface IBreach {
  readonly name: string;
  readonly s: number; // lap metre of the road it stands on
  readonly inside: number; // metres past the barrier face
  readonly x: number;
  readonly z: number;
  readonly samples: number; // how many of its samples are inside
}

export const auditClearance = (track: ITrack, structures: readonly IStructure[]): IBreach[] => {
  const corridor = createCorridor(track);
  const covered = track.sections.find((section) => section.id === 'tunnel');
  const roofed = (s: number) => covered !== undefined && track.wrap(s - covered.from) < track.wrap(covered.to - covered.from);
  const first = newPass();
  const second = newPass();
  /** Metres the point reaches inside the barrier face of a pass at road height; 0 when it stands clear. */
  const insideOf = (pass: Readonly<typeof first>, y: number, body: number, [lowest, highest]: readonly [number, number]) => {
    const above = y - pass.y;
    if (pass.clearance >= body || above < lowest || above > highest || (above > CEILING && roofed(pass.s))) return 0;
    return body - pass.clearance;
  };

  const breaches: IBreach[] = [];
  for (const { name, edges, body = 0, heights = STANDING } of structures) {
    let worst = 0;
    let samples = 0;
    const at = { s: 0, x: 0, z: 0 };
    for (let e = 0; e < edges.length; e += EDGE) {
      const [ax, ay, az] = [edges[e], edges[e + 1], edges[e + 2]];
      const [dx, dy, dz] = [edges[e + 3] - ax, edges[e + 4] - ay, edges[e + 5] - az];
      const steps = Math.max(1, Math.ceil(Math.hypot(dx, dy, dz) / STEP));
      for (let k = 0; k <= steps; k++) {
        const t = k / steps;
        const [x, y, z] = [ax + dx * t, ay + dy * t, az + dz * t];
        if (!corridor.near(x, z, null, first)) continue;
        let inside = insideOf(first, y, body, heights);
        let s = first.s;
        // where two passes stack or run side by side, the farther one counts as well
        if (corridor.near(x, z, first.s, second) && insideOf(second, y, body, heights) > inside) {
          inside = insideOf(second, y, body, heights);
          s = second.s;
        }
        if (inside <= 0) continue;
        samples++;
        if (inside > worst) {
          worst = inside;
          at.s = s;
          at.x = x;
          at.z = z;
        }
      }
    }
    if (samples) breaches.push({ name, s: at.s, inside: worst, x: at.x, z: at.z, samples });
  }
  return breaches;
};

/** One structure per named run of a merged mesh's vertices: its triangles' edges. Marks are in vertex order. */
export const meshStructures = (geometry: BufferGeometry, marks: readonly { readonly name: string; readonly from: number }[]): IStructure[] => {
  const position = geometry.getAttribute('position');
  const index = geometry.getIndex();
  const corners = index ? index.count : position.count;
  const cornerAt = (k: number) => (index ? index.getX(k) : k);
  const parts = marks.map(({ name }) => ({ name, edges: [] as number[] }));
  const [a, b] = [new Vector3(), new Vector3()];
  for (let k = 0; k < corners; k += 3) {
    const triangle = [cornerAt(k), cornerAt(k + 1), cornerAt(k + 2)];
    let part = marks.length - 1;
    while (part > 0 && marks[part].from > triangle[0]) part--;
    for (let side = 0; side < 3; side++) {
      a.fromBufferAttribute(position, triangle[side]);
      b.fromBufferAttribute(position, triangle[(side + 1) % 3]);
      parts[part].edges.push(a.x, a.y, a.z, b.x, b.y, b.z);
    }
  }
  return parts.filter((part) => part.edges.length > 0);
};

/** The edges of an upright box: its base, its top and a diagonal up each face, so a road through the box meets one. */
export const boxEdges = (x: number, z: number, yaw: number, width: number, depth: number, base: number, top: number): number[] => {
  const [cos, sin] = [Math.cos(yaw), Math.sin(yaw)];
  const corners = [[-1, 1], [1, 1], [1, -1], [-1, -1]].map(([u, v]) => {
    const [lx, lz] = [(u * width) / 2, (v * depth) / 2];
    return [x + lx * cos + lz * sin, z - lx * sin + lz * cos] as const;
  });
  return corners.flatMap(([ax, az], k) => {
    const [bx, bz] = corners[(k + 1) % corners.length];
    return [ax, base, az, bx, base, bz, ax, top, az, bx, top, bz, ax, base, az, bx, top, bz];
  });
};

/** A line per breach, worst first, for the build log. */
export const describeBreaches = (venue: string, breaches: readonly IBreach[]): string[] =>
  [...breaches]
    .sort((p, q) => q.inside - p.inside)
    .map(
      ({ name, s, inside, x, z, samples }) =>
        `${venue}: ${name} reaches ${inside.toFixed(1)} m inside the barrier line at lap metre ${Math.round(s)} (x ${x.toFixed(1)}, z ${z.toFixed(1)}; ${samples} samples on the road)`,
    );
