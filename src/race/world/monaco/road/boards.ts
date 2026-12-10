// The real Monaco trackside partners (src/race/brands, so the owner swaps a logo by its file): boards on the rails and
// the pit wall in runs of one brand, the title partner or F1 after every partner, and the F1 and Louis Vuitton banner
// on the start gantry. Which board sits where in 2026 is not documented, so the order is the game's own.
// Every mark is drawn from the front only: a board's rail or wall hides its back, and the gantry banner, which stands
// proud of its beam, gets a plain back, so no mark ever reads mirrored.
import { Color, Mesh, MeshStandardMaterial, Vector3, type BufferAttribute, type WebGLRenderer } from 'three';
import { brandsFor, type TBrandId } from '../../../brands';
import { createDecalAtlas, type IDecalRect, type IDecalSpec } from '../../../brands/decal';
import type { IBuildJob, IGpuResident, ILoadQuality, ITrack, ITrackSample, TSide } from '../../../contracts';
import { START_GANTRY_S } from '../../../track/monaco/data';
import { createBuilder, type IPaint } from '../geometry';
import { withSunVisibility } from '../sun';
import type { TEdgeKind } from './layout';
import type { IShadeTarget } from './shade';

const ASPECT = 4; // every board cell is four times as long as it is tall
const BOARD = { bottom: 0.1, top: 0.98, inset: 0.02, gap: 0.3, run: 6, between: 12, column: 1.2 };
const BOARD_M = (BOARD.top - BOARD.bottom) * ASPECT;
const BOARDED: ReadonlySet<TEdgeKind> = new Set(['armco', 'pitwall']); // TecPro, tyres and run offs keep their own look
const WALK_M = 1;
const ATLAS_SIDE = 1024; // about 90 px a board's height, sharp at racing distance, and a quarter of the 2048 upload
// on the beam's face toward the grid (road layout: beam 7.25 to 7.95 m, the top start lamps end below 7 m)
const GANTRY = { bottom: 7, top: 8.2, face: 0.37, back: 0.36 };
const GANTRY_PANELS: readonly TBrandId[] = ['f1', 'louis-vuitton', 'f1'];
const BACK = '#2c2e33';
const WHITE = new Color(1, 1, 1);

const TITLE: readonly TBrandId[] = ['louis-vuitton', 'f1'];
const PARTNERS: readonly TBrandId[] = brandsFor('monaco-boards')
  .map(({ id }) => id)
  .filter((id) => !TITLE.includes(id));
const RIGHT_FIRST_RUN = PARTNERS.length - (PARTNERS.length % 2); // half way round the list, so facing boards differ
// boards as the real ones look: the mark's colour or white on the brand's own colour; white plates otherwise
const LOOKS: Partial<Record<TBrandId, Pick<IDecalSpec, 'plate' | 'tint'>>> = {
  f1: { plate: '#E10600', tint: '#FFFFFF' },
  fia: { plate: '#003063' },
  'american-express': { plate: '#016FD0' },
  'crypto-com': { plate: '#03316C', tint: '#FFFFFF' },
  dhl: { plate: '#FECC00' },
  lenovo: { plate: '#E42022' }, // its mark is white letters on a red block: one flat tint would fill the block
  'liqui-moly': { plate: '#00458F' },
  'louis-vuitton': { plate: '#3A2A20', tint: '#E9DCC0' },
  'moet-chandon': { plate: '#111111' },
  pirelli: { plate: '#111111' },
  'qatar-airways': { plate: '#5C0632', tint: '#FFFFFF' },
  santander: { plate: '#EA1D25', tint: '#FFFFFF' },
  'tag-heuer': { plate: '#000000' },
};
const SPECS: readonly IDecalSpec[] = [
  ...[...TITLE, ...PARTNERS].map((id): IDecalSpec => ({ id, plate: '#FFFFFF', ...LOOKS[id], aspect: ASPECT, pad: 0.16 })),
  { id: 'f1', key: 'back', tint: BACK, plate: BACK, aspect: 1, pad: 0.4 }, // a plain plate: the mark in the plate's colour
];

/** The brand of the k-th run of boards: a partner, then the title partner or F1, round the list. */
const brandOfRun = (k: number) => (k % 2 === 0 ? PARTNERS[(k / 2) % PARTNERS.length] : TITLE[((k - 1) / 2) % TITLE.length]);

export interface IBoards extends IGpuResident {
  readonly mesh: Mesh;
  jobs(renderer: WebGLRenderer): IBuildJob[];
  shadeTarget(): IShadeTarget; // once the jobs have run
}

export const createBoards = (track: ITrack, load: ILoadQuality, kindAt: (s: number, side: TSide) => TEdgeKind): IBoards => {
  const atlas = createDecalAtlas(SPECS, { ...load, maxTexture: ATLAS_SIDE }, 'trackside boards');
  const material = withSunVisibility(new MeshStandardMaterial({ map: atlas.texture, roughness: 0.55, metalness: 0 }), 'monaco-boards');
  const mesh = new Mesh(undefined, material);
  mesh.name = 'trackside boards';
  mesh.matrixAutoUpdate = false;
  const builder = createBuilder([{ name: 'sunVisibility', size: 1 }, { name: 'aTrack', size: 3 }]);
  const extras = [1, 0, 0, 0]; // sun visibility, then the track point the road shade reads
  const paint: IPaint = { colour: WHITE, extras };

  const sample: ITrackSample = {
    s: 0, position: new Vector3(), tangent: new Vector3(), left: new Vector3(), up: new Vector3(), heading: 0, curvature: 0,
    grade: 0, edgeLeft: 0, edgeRight: 0, wallLeft: 0, wallRight: 0, line: 0, grip: 1, sector: 0,
  };
  const normal = new Vector3();
  const point = new Vector3();
  const last = new Vector3();

  /** Samples the frame of s; returns the d of a board on one side, just in front of the rails or the wall. */
  const faceAt = (s: number, sign: 1 | -1) => {
    track.sample(s, sample);
    return sign * ((sign > 0 ? sample.wallLeft : sample.wallRight) - BOARD.inset);
  };
  /** The point h above the road, d across and along metres ahead of the sampled frame, as the road layout places it. */
  const offset = (d: number, h: number, along = 0) =>
    point.set(
      sample.position.x + sample.left.x * d - Math.sin(sample.heading) * along,
      sample.position.y + h,
      sample.position.z + sample.left.z * d - Math.cos(sample.heading) * along,
    );
  const vertex = (d: number, h: number, u: number, v: number, cell: IDecalRect, along = 0) => {
    offset(d, h, along);
    extras[1] = sample.s + along;
    extras[2] = d;
    extras[3] = h;
    return builder.vertex(point.x, point.y, point.z, normal.x, normal.y, normal.z, cell.x + u * cell.w, cell.y + v * cell.h, paint);
  };
  /** Two triangles of a quad whose corners a, b, c, d run counter clockwise as its viewer sees them. */
  const quad = (a: number, b: number, c: number, d: number) => {
    builder.triangle(a, b, c);
    builder.triangle(a, c, d);
  };

  /** Where a board starting at s on one side ends, metres of barrier face later; null where the face runs out first. */
  const walk = (from: number, sign: 1 | -1, metres: number, fits: (s: number) => boolean) => {
    last.copy(offset(faceAt(from, sign), 0));
    let run = 0;
    for (let s = from + WALK_M; s < track.length && fits(s); s += WALK_M) {
      const step = offset(faceAt(s, sign), 0).distanceTo(last);
      if (run + step >= metres) return s - WALK_M * (1 - (metres - run) / step);
      run += step;
      last.copy(point);
    }
    return null;
  };

  /** One board from s0 to s1 facing the road, its columns bent along the barrier, its mark read left to right. */
  const board = (s0: number, s1: number, sign: 1 | -1, cell: IDecalRect) => {
    const columns = Math.ceil(BOARD_M / BOARD.column);
    let prev: readonly [number, number] | null = null;
    for (let k = 0; k <= columns; k++) {
      const d = faceAt(s0 + ((s1 - s0) * k) / columns, sign);
      normal.set(sample.left.x, 0, sample.left.z).normalize().multiplyScalar(-sign);
      const u = sign > 0 ? k / columns : 1 - k / columns;
      const column = [vertex(d, BOARD.bottom, u, 0, cell), vertex(d, BOARD.top, u, 1, cell)] as const;
      if (prev && sign > 0) quad(prev[0], column[0], column[1], prev[1]);
      else if (prev) quad(column[0], prev[0], prev[1], column[1]);
      prev = column;
    }
  };

  /** Runs of boards round the lap on one side, wherever its rails or wall have room for them. */
  const side = (sign: 1 | -1, firstRun: number) => {
    const name: TSide = sign > 0 ? 'left' : 'right';
    const fits = (s: number) => BOARDED.has(kindAt(s, name));
    let runs = firstRun;
    for (let s = 0; s < track.length; s += BOARD.between) {
      while (s < track.length && !fits(s)) s += WALK_M;
      const cell = atlas.rect(brandOfRun(runs));
      let placed = 0;
      for (let end = walk(s, sign, BOARD_M, fits); end !== null; end = placed < BOARD.run ? walk(s, sign, BOARD_M, fits) : null) {
        board(s, end, sign, cell);
        placed++;
        s = end + BOARD.gap;
      }
      if (placed > 0) runs++;
    }
  };

  /** The banner's panels across the gantry beam, facing the grid, and their plain back just behind them. */
  const gantry = () => {
    const width = (GANTRY.top - GANTRY.bottom) * ASPECT;
    track.sample(START_GANTRY_S, sample);
    const middle = (sample.wallLeft - sample.wallRight) / 2;
    const half = GANTRY_PANELS.length / 2;
    const back = atlas.rect('back');
    const height = (v: number) => (v ? GANTRY.top : GANTRY.bottom);
    GANTRY_PANELS.forEach((id, k) => {
      const [d0, d1] = [middle + width * (half - k), middle + width * (half - k - 1)];
      const cell = atlas.rect(id);
      normal.set(Math.sin(sample.heading), 0, Math.cos(sample.heading)); // toward the grid
      const front = ([[d0, 0, 0], [d1, 1, 0], [d1, 1, 1], [d0, 0, 1]] as const).map(([d, u, v]) => vertex(d, height(v), u, v, cell, -GANTRY.face));
      quad(front[0], front[1], front[2], front[3]);
      normal.negate();
      const rear = ([[d1, 0], [d0, 0], [d0, 1], [d1, 1]] as const).map(([d, v]) => vertex(d, height(v), 0.5, 0.5, back, -GANTRY.back));
      quad(rear[0], rear[1], rear[2], rear[3]);
    });
  };

  return {
    mesh,
    jobs: (renderer) => [
      ...atlas.jobs(renderer),
      { label: 'trackside boards', weight: 1, run: () => side(1, 0) },
      { label: 'trackside boards', weight: 1, run: () => side(-1, RIGHT_FIRST_RUN) },
      {
        label: 'trackside boards',
        weight: 1,
        run: () => {
          gantry();
          mesh.geometry = builder.build();
        },
      },
    ],
    shadeTarget: () => ({
      points: mesh.geometry.getAttribute('aTrack') as BufferAttribute,
      out: mesh.geometry.getAttribute('sunVisibility') as BufferAttribute,
      ground: false,
      done: () => {},
    }),
    rebuildGpu: (renderer) => atlas.rebuildGpu(renderer),
    dispose() {
      mesh.geometry.dispose();
      material.dispose();
      atlas.dispose();
    },
  };
};
