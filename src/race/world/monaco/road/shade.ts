// Sunlight on the road and everything bolted to it. The ground is baked into an R8 texture in track space, 0.25 m per
// texel across 32 m, the lap cut into 256 m bands stacked down the texture, so shade edges stay crisp. The road
// ribbon's vertices keep the same shade averaged over 32 m of s, which the road shows at speed (WCAG 2.3.1); vertical
// surfaces and props keep one value per vertex or instance. Each value is the world's sunAt (buildings, palms and
// other trees) times the road's own casters: rails and walls, the debris fences at 0.6 transmission, the start gantry,
// the footbridge and the tunnel.
import { DataTexture, LinearFilter, LinearMipmapLinearFilter, RedFormat, UnsignedByteType, type BufferAttribute, type WebGLRenderer } from 'three';
import type { IBuildJob, ITrack } from '../../../contracts';
import { TUNNEL } from '../../../track/monaco/data';
import { SUN_DIRECTION } from '../sun';
import { ESCAPE_M, FENCE_TOP, TUNNEL_SHELL, type TEdgeKind, type TRoadLayout } from './layout';
import { timedJobs, type ITask } from '../../road/slices';

/** The ground shade texture: texels of step metres, from -half to half across the centreline, bands of band texels. */
export const GROUND = { step: 0.25, half: 16, band: 1024 } as const;
export const GROUND_COLUMNS = (2 * GROUND.half) / GROUND.step;
/** Bands of the ground texture for a lap: 13 for Monaco, a 1024 by 1664 texture. */
export const groundBands = (length: number) => Math.ceil(length / (GROUND.band * GROUND.step));
const GROUND_H = 0.05;
const BLOCK = 8; // texels per side of the blocks the bake refines only where the world's shade changes
const BLUR_M = 16; // a road vertex averages the ground from s - 16 to s + 16, in 1 m taps
const GROUND_SLOTS = 400; // timed jobs for the ground bake: a desktop needs about 60, a slow phone the rest
const POINT_SLOTS = 60;
const FENCE_TRANSMIT = 0.6;
const SELF_M = 0.3; // a surface never shades itself through the barrier plane it stands in
const REACH_M = 40; // how far along s a structure's shadow can fall
const PORTALS = [TUNNEL.from, TUNNEL.to] as const;

const KIND_CODES: readonly TEdgeKind[] = ['armco', 'tecpro', 'tyres', 'escape', 'pitwall', 'island', 'tunnel'];

/** Sun let through a barrier of one kind at height h: rails and walls block, the fence above them passes 0.6. */
const transmit = (code: number, h: number) => {
  switch (KIND_CODES[code]) {
    case 'armco':
      return h < 0.07 ? 1 : h < 1 ? 0 : h < FENCE_TOP ? FENCE_TRANSMIT : 1;
    case 'tecpro':
    case 'tyres':
      return h < 1 ? 0 : h < FENCE_TOP ? FENCE_TRANSMIT : 1;
    case 'pitwall':
      return h < 1.2 ? 0 : h < FENCE_TOP ? FENCE_TRANSMIT : 1;
    case 'escape':
      return h < 0.9 ? 0 : 1;
    case 'island':
      return h < 0.45 ? 0 : 1;
    default:
      return 0;
  }
};

type TSunAt = (s: number, d: number, height: number) => number;

/** Per vertex or per instance shade: track points in, sun visibility out. */
export interface IShadeTarget {
  readonly points: BufferAttribute | Float32Array; // (s, d, h) triples, or (s, d, surface) for the road ribbon
  readonly out: BufferAttribute | Float32Array;
  readonly ground: boolean; // the road ribbon: near the centreline its value is the ground shade averaged along s
  done(): void;
}

export const createRoadShade = (track: ITrack, layout: TRoadLayout, anisotropy: number) => {
  const { tables, length } = track;
  const count = tables.count;
  const sun = SUN_DIRECTION;
  const shell = TUNNEL_SHELL;
  const kinds = { left: new Uint8Array(count), right: new Uint8Array(count) };
  const near = new Uint8Array(count); // 1 where a structure or a portal lies within reach
  for (let i = 0; i < count; i++) {
    kinds.left[i] = KIND_CODES.indexOf(layout.kindAt(i + 0.5, 'left'));
    kinds.right[i] = KIND_CODES.indexOf(layout.kindAt(i + 0.5, 'right'));
    const close = (s: number) => Math.abs(track.delta(s, i + 0.5)) < REACH_M + 1;
    near[i] = layout.casters.some((box) => close(box.s)) || PORTALS.some(close) ? 1 : 0;
  }
  const casters = layout.casters.map((box) => ({
    s: box.s,
    halfS: box.size[0] / 2,
    d0: box.d - box.size[1] / 2,
    d1: box.d + box.size[1] / 2,
    h0: box.h - box.size[2] / 2,
    h1: box.h + box.size[2] / 2,
  }));
  const insideTunnel = (s: number) => s >= TUNNEL.from && s <= TUNNEL.to;

  // the ray toward the sun in the local track frame: metres of s, d and height per metre travelled
  let a = 0;
  let b = 0;
  let c = 0;
  let wallL = 0;
  let wallR = 0;
  const frame = (i: number) => {
    const sin = Math.sin(tables.heading[i]);
    const cos = Math.cos(tables.heading[i]);
    a = -sun.x * sin - sun.z * cos;
    b = -sun.x * cos + sun.z * sin;
    c = sun.y - tables.grade[i] * a;
    wallL = tables.wallLeft[i];
    wallR = tables.wallRight[i];
  };

  /** Light through the barrier standing in the plane d = plane, for a ray leaving (s, d, h). */
  const barrier = (s: number, d: number, h: number, plane: number, side: Uint8Array) => {
    if (Math.abs(plane - d) < SELF_M || Math.abs(b) < 1e-6) return 1;
    const t = (plane - d) / b;
    if (t <= 0) return 1;
    const hit = h + c * t;
    if (hit >= FENCE_TOP) return 1;
    const code = side[Math.min(count - 1, Math.floor(track.wrap(s + a * t)))];
    let light = transmit(code, hit);
    if (light > 0 && KIND_CODES[code] === 'escape') {
      // the run off road's own rails and fence stand ESCAPE_M further out
      const far = plane + Math.sign(plane) * ESCAPE_M;
      const tf = (far - d) / b;
      if (tf > 0 && Math.abs(far - d) >= SELF_M) light *= transmit(0, h + c * tf);
    }
    return light;
  };

  /** Slab test of the ray against one axis of a box; narrows [t0, t1] and returns false on a miss. */
  let t0 = 0;
  let t1 = Infinity;
  const slab = (p: number, dir: number, lo: number, hi: number) => {
    if (Math.abs(dir) < 1e-9) return p >= lo && p <= hi;
    const ta = (lo - p) / dir;
    const tb = (hi - p) / dir;
    t0 = Math.max(t0, Math.min(ta, tb));
    t1 = Math.min(t1, Math.max(ta, tb));
    return t0 <= t1;
  };

  /** The road's own shadow factor at a track point: 0 in the tunnel, else what its barriers and structures let by. */
  const own = (s: number, d: number, h: number) => {
    const w = track.wrap(s);
    const i = Math.min(count - 1, Math.floor(w));
    frame(i);
    if (insideTunnel(w) && d > -(wallR + shell.walkwayRight + 0.5) && d < wallL + shell.galleryLeft + 0.5) return 0;
    const light = barrier(w, d, h, wallL, kinds.left) * barrier(w, d, h, -wallR, kinds.right);
    if (light === 0 || !near[i]) return light;
    for (const box of casters) {
      const ps = track.delta(box.s, w);
      if (Math.abs(ps) > REACH_M) continue;
      [t0, t1] = [0, Infinity];
      if (slab(ps, a, -box.halfS, box.halfS) && slab(d, b, box.d0, box.d1) && slab(h, c, box.h0, box.h1) && t1 > 0) return 0;
    }
    // outside near a portal: the portal face, or the dark tube behind the opening
    if (insideTunnel(w) || Math.abs(a) < 1e-6) return light;
    for (const portal of PORTALS) {
      const ps = track.delta(portal, w);
      const t = -ps / a;
      if (Math.abs(ps) > REACH_M || t <= 0) continue;
      const [hd, hh] = [d + b * t, h + c * t];
      if (hh < shell.portalTop && hd > -(wallR + shell.walkwayRight + shell.portalSide) && hd < wallL + shell.galleryLeft + shell.portalSide) return 0;
    }
    return light;
  };

  // The ground texture: band k holds s from 256 k to 256 (k + 1) m in its 1024 columns and d in its 128 rows
  const columns = GROUND_COLUMNS;
  const bands = groundBands(length);
  const texels = bands * GROUND.band; // along s; the last band runs on past the lap, wrapping round
  const data = new Uint8Array(texels * columns);
  const texture = new DataTexture(data, GROUND.band, bands * columns, RedFormat, UnsignedByteType);
  texture.minFilter = LinearMipmapLinearFilter;
  texture.magFilter = LinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = anisotropy;
  const sAt = (i: number) => (i + 0.5) * GROUND.step;
  const dAt = (j: number) => -GROUND.half + (j + 0.5) * GROUND.step;
  const texel = (i: number, j: number) => {
    const band = Math.floor(i / GROUND.band);
    return (band * columns + j) * GROUND.band + i - band * GROUND.band;
  };

  const groundTasks = (sunAt: TSunAt, renderer: WebGLRenderer): ITask[] => {
    const world = new Uint8Array(texels * columns); // the world's sunAt as 1 + 254 v; 0 where not asked yet
    const worldAt = (i: number, j: number) => {
      const o = i * columns + j;
      if (world[o] === 0) world[o] = 1 + Math.round(sunAt(sAt(i), dAt(j), GROUND_H) * 254);
      return world[o];
    };
    // a block whose corners agree takes their value; any other splits down to single texels
    const fill = (i0: number, j0: number, n: number) => {
      const [i1, j1] = [Math.min(i0 + n, texels - 1), Math.min(j0 + n, columns - 1)];
      const v = worldAt(i0, j0);
      if (n > 1 && (worldAt(i1, j0) !== v || worldAt(i0, j1) !== v || worldAt(i1, j1) !== v)) {
        const half = n / 2;
        fill(i0, j0, half);
        fill(i0 + half, j0, half);
        fill(i0, j0 + half, half);
        fill(i0 + half, j0 + half, half);
        return;
      }
      for (let i = i0; i < i0 + n; i++) world.fill(v, i * columns + j0, i * columns + j0 + n);
    };
    const across = columns / BLOCK;
    const bake: ITask = {
      units: (texels / BLOCK) * across,
      unit(k) {
        const [i0, j0] = [Math.floor(k / across) * BLOCK, (k % across) * BLOCK];
        fill(i0, j0, BLOCK);
        for (let i = i0; i < i0 + BLOCK; i++) {
          for (let j = j0; j < j0 + BLOCK; j++) {
            const lit = (world[i * columns + j] - 1) / 254;
            data[texel(i, j)] = lit > 0 ? Math.round(lit * own(sAt(i), dAt(j), GROUND_H) * 255) : 0;
          }
        }
      },
    };
    const upload: ITask = {
      units: 1,
      unit() {
        texture.needsUpdate = true;
        renderer.initTexture(texture);
      },
    };
    return [bake, upload];
  };

  /** The ground shade averaged along s around (s, d), from the baked texture. */
  const groundAverage = (s: number, d: number) => {
    const j = Math.min(columns - 1, Math.max(0, Math.floor((d + GROUND.half) / GROUND.step)));
    let sum = 0;
    for (let k = -BLUR_M; k <= BLUR_M; k++) sum += data[texel(Math.floor(track.wrap(s + k) / GROUND.step), j)];
    return sum / ((2 * BLUR_M + 1) * 255);
  };

  const pointTask = (target: IShadeTarget, sunAt: TSunAt): ITask => {
    const points = 'array' in target.points ? target.points.array : target.points;
    const out = 'array' in target.out ? target.out.array : target.out;
    // consecutive points of one rail or wall column share a value
    let [ls, ld, lh, lv] = [NaN, NaN, NaN, 1];
    return {
      units: points.length / 3,
      unit(k) {
        const [s, d, third] = [points[k * 3], points[k * 3 + 1], points[k * 3 + 2]];
        if (target.ground && Math.abs(d) < GROUND.half - 1) {
          out[k] = groundAverage(s, d);
          return;
        }
        if (!target.ground && out[k] === 0) return; // built with 0: never sees the sun
        const h = target.ground ? GROUND_H : third;
        if (!(Math.abs(s - ls) < 0.05 && Math.abs(d - ld) < 0.15 && Math.abs(h - lh) < 0.2)) {
          [ls, ld, lh] = [s, d, h];
          lv = sunAt(s, d, h) * own(s, d, h);
        }
        out[k] = lv;
      },
      finish() {
        if ('array' in target.out) target.out.needsUpdate = true;
        target.done();
      },
    };
  };

  return {
    texture,
    /** Bakes and uploads the ground texture, then every target's values; the targets are read when their first job runs. */
    jobs: (sunAt: TSunAt, renderer: WebGLRenderer, targets: () => readonly IShadeTarget[]): IBuildJob[] => [
      ...timedJobs('road shade', GROUND_SLOTS, 0.1, () => groundTasks(sunAt, renderer)),
      ...timedJobs('road shade', POINT_SLOTS, 0.1, () => targets().map((target) => pointTask(target, sunAt))),
    ],
    dispose() {
      texture.dispose();
    },
  };
};

export type TRoadShade = ReturnType<typeof createRoadShade>;
