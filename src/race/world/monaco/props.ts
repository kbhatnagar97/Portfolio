// Instanced props, stored by chunk of track like the buildings: palms, umbrella pines, street trees, street lights,
// parasols, balusters, crowd cards and yachts. Placement runs during layout (tree crowns join the shade grid); the sun
// on each instance is baked once the grid exists. One draw call per kind however many chunks are in view.
import { Color, DoubleSide, Group, Matrix4, MeshStandardMaterial, Quaternion, Vector3, type BufferGeometry } from 'three';
import type { IBuildJob } from '../../contracts';
import { createCanvasTexture, type ICanvasTexture } from '../canvas';
import { createChunkedMesh, type IChunkSet, type IChunkedMesh, type IExtra } from './chunks';
import { slicedJobs } from '../jobs';
import { createRandom } from '../random';
import type { IShade } from './shade';
import { WATER_Y, type ISite, type ITrackNear } from './site';
import { baluster, broadleafCrown, crowdCard, mast, palmCrown, palmTrunk, parasol, pineCrown, pineTrunk, streetLight, yachtCabin, yachtHull, YACHT_REFERENCE } from './shapes';
import { withSunVisibility } from './sun';

const CROWD_COLUMNS = 4;
const CROWD_ROWS = 2;

/** Where the placement modules stand props; the build's clearance audit records the same calls. */
export interface IPropPlacer {
  palm(x: number, y: number, z: number, height: number): void;
  pine(x: number, y: number, z: number, height: number): void;
  tree(x: number, y: number, z: number, height: number): void; // a round crowned street tree
  lamp(x: number, y: number, z: number, yaw: number): void; // the arm reaches along the yaw's +Z
  parasol(x: number, y: number, z: number, colour: Color): void;
  baluster(x: number, y: number, z: number): void;
  crowd(x: number, y: number, z: number, yaw: number, width: number): void; // a row of seated people facing the yaw's +Z
  yacht(x: number, z: number, yaw: number, length: number, hull: Color, sail: boolean): void; // bow along the yaw's +Z
}

export interface IProps extends IPropPlacer {
  readonly root: Group;
  finishJobs(): IBuildJob[];
  show(visible: Uint8Array, density: number): void;
  readonly canvases: readonly ICanvasTexture[]; // the crowd atlas
  dispose(): void;
}

export interface IPropsDeps {
  readonly site: ISite;
  readonly shade: IShade;
  readonly chunks: IChunkSet;
  readonly reach: { value: number };
  readonly anisotropy: number;
}

interface IKind {
  readonly mesh: IChunkedMesh;
  readonly thin: boolean; // drops with the tier's density; balustrades and crowds stay whole
}

interface IPending {
  readonly kind: IKind;
  readonly chunk: number;
  readonly priority: number;
  readonly matrix: Matrix4;
  readonly colour: Color;
  readonly probe: Vector3; // where the sun is sampled
  readonly cell: readonly number[];
}

const SKINS = ['#f1c9a5', '#e0ac85', '#c68863', '#8d5a3b', '#f5d6bc', '#b07650'];
const SHIRTS = ['#f4f2ec', '#1f2f52', '#b5282f', '#7fb3de', '#e9c84a', '#232323', '#e58fa6', '#3f7d4f', '#e07b2d', '#9aa3ad', '#f4f2ec', '#2b4c9a'];
const HAIR = ['#2a1d16', '#4a3222', '#8a6a3a', '#c9a86a', '#9a9a9a', '#151515'];

/** Rows of seated spectators, five to a cell: shirts, heads, hair, hats and sunglasses, on a clear background. */
const paintCrowd = (ctx: CanvasRenderingContext2D, width: number, height: number) => {
  const random = createRandom(4242);
  const pick = (list: readonly string[]) => list[Math.floor(random() * list.length)];
  const cellW = width / CROWD_COLUMNS;
  const cellH = height / CROWD_ROWS;
  ctx.clearRect(0, 0, width, height);
  for (let row = 0; row < CROWD_ROWS; row++) {
    for (let col = 0; col < CROWD_COLUMNS; col++) {
      // uv row 0 is the bottom of the texture: canvas rows count from the top
      const ox = col * cellW;
      const bottom = (CROWD_ROWS - row) * cellH;
      const unit = cellH / 1.1; // pixels per metre: a card is 1.1 m tall
      for (let p = 0; p < 5; p++) {
        const cx = ox + (p + 0.5 + (random() - 0.5) * 0.3) * (cellW / 5);
        const lift = (random() < 0.2 ? 0.18 : 0) + random() * 0.06;
        const shoulders = bottom - (0.55 + lift) * unit;
        ctx.fillStyle = pick(SHIRTS);
        ctx.beginPath();
        ctx.roundRect(cx - 0.22 * unit, shoulders, 0.44 * unit, bottom - shoulders, 0.1 * unit);
        ctx.fill();
        const headY = shoulders - 0.13 * unit;
        ctx.fillStyle = pick(SKINS);
        ctx.beginPath();
        ctx.ellipse(cx, headY, 0.095 * unit, 0.115 * unit, 0, 0, Math.PI * 2);
        ctx.fill();
        const hat = random();
        ctx.fillStyle = hat < 0.25 ? pick(['#f2ead6', '#d9c7a0', '#1f2f52', '#f4f2ec']) : pick(HAIR);
        ctx.beginPath();
        if (hat < 0.15) ctx.ellipse(cx, headY - 0.07 * unit, 0.17 * unit, 0.04 * unit, 0, 0, Math.PI * 2); // sun hat brim
        ctx.ellipse(cx, headY - 0.06 * unit, 0.1 * unit, 0.07 * unit, 0, Math.PI, Math.PI * 2);
        ctx.fill();
        if (random() < 0.4) {
          ctx.fillStyle = '#141414';
          ctx.fillRect(cx - 0.08 * unit, headY - 0.02 * unit, 0.16 * unit, 0.035 * unit); // sunglasses
        }
        if (random() < 0.25) {
          ctx.fillStyle = pick(SKINS);
          ctx.fillRect(cx + 0.16 * unit, shoulders - 0.2 * unit, 0.06 * unit, 0.3 * unit); // a raised arm
        }
      }
    }
  }
};

// Where a crown sits on its reference trunk, and how it shades: lean and top of the trunk, crown middle and radius.
interface ITree {
  readonly lean: number;
  readonly top: number;
  readonly middle: number;
  readonly radius: number;
  readonly transmit: number;
}
const PALM: ITree = { lean: 0.6, top: 10, middle: 0, radius: 3.6, transmit: 0.6 };
const PINE: ITree = { lean: 1.2, top: 8.7, middle: 1.8, radius: 5.6, transmit: 0.25 };
const STREET_TREE: ITree = { lean: 1.2, top: 8.7, middle: 2.8, radius: 4.4, transmit: 0.3 };

const shared = new Vector3();
const turn = new Quaternion();
const UP = new Vector3(0, 1, 0);

export const createProps = (deps: IPropsDeps): IProps => {
  const { site, shade, chunks, reach } = deps;
  const random = createRandom(777);
  const root = new Group();
  const matte = withSunVisibility(new MeshStandardMaterial({ vertexColors: true, roughness: 0.8, metalness: 0 }), 'prop', { reach });
  const gloss = withSunVisibility(new MeshStandardMaterial({ vertexColors: true, roughness: 0.22, metalness: 0 }), 'prop-gloss', { reach });
  // palm fronds are single sheets seen from above and below: half the triangles of a sheet per face. Seen from below
  // they keep their upward normal, as sunlight comes through a leaf
  const fronds = withSunVisibility(new MeshStandardMaterial({ vertexColors: true, roughness: 0.8, metalness: 0, side: DoubleSide }), 'prop-fronds', {
    reach,
    then: (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <normal_fragment_begin>',
        '#include <normal_fragment_begin>\nnormal = normalize( vNormal );\nnonPerturbedNormal = normal;',
      );
    },
  });
  const atlas = createCanvasTexture({ width: 1024, height: 256, srgb: true, anisotropy: deps.anisotropy, draw: paintCrowd, label: 'crowd' });
  const crowdMaterial = withSunVisibility(new MeshStandardMaterial({ map: atlas.texture, alphaTest: 0.5, roughness: 0.9, metalness: 0 }), 'crowd', {
    reach,
    atlas: [CROWD_COLUMNS, CROWD_ROWS],
  });
  const sunExtra: readonly IExtra[] = [{ name: 'sunVisibility', size: 1 }];
  const geometries: BufferGeometry[] = [];
  const kind = (geometry: BufferGeometry, material: MeshStandardMaterial, thin: boolean, extras = sunExtra): IKind => {
    geometries.push(geometry);
    const mesh = createChunkedMesh(geometry, material, extras);
    root.add(mesh.mesh);
    return { mesh, thin };
  };
  const kinds = {
    palmTrunk: kind(palmTrunk(), matte, true),
    palmCrown: kind(palmCrown(), fronds, true),
    pineTrunk: kind(pineTrunk(), matte, true),
    pineCrown: kind(pineCrown(), matte, true),
    treeCrown: kind(broadleafCrown(), matte, true),
    lamp: kind(streetLight(), matte, true),
    parasol: kind(parasol(), matte, true),
    baluster: kind(baluster(), matte, false),
    crowd: kind(crowdCard(), crowdMaterial, false, [...sunExtra, { name: 'aCell', size: 2 }]),
    // seen from the quays at a grazing angle, glossy topsides mirrored the sky and every yacht turned into a pale
    // streak; matte gelcoat keeps the hulls white and the window bands dark
    hull: kind(yachtHull(), matte, true),
    cabin: kind(yachtCabin(), matte, true),
    mast: kind(mast(), gloss, true),
  };
  const pending: IPending[] = [];
  const near: ITrackNear = { s: 0, d: 0, clearance: 0 };
  const white = new Color(1, 1, 1);

  const add = (target: IKind, x: number, y: number, z: number, yaw: number, scale: Vector3, colour: Color, probeHeight: number, radius: number, cell: readonly number[] = []) => {
    site.near(x, z, near);
    const chunk = chunks.chunkOf(near.s);
    chunks.include(chunk, x, y + probeHeight, z, radius);
    turn.setFromAxisAngle(UP, yaw);
    pending.push({
      kind: target,
      chunk,
      priority: near.clearance,
      matrix: new Matrix4().compose(shared.set(x, y, z), turn, scale),
      colour: colour.clone(),
      probe: new Vector3(x, y + probeHeight, z),
      cell,
    });
  };

  // A trunk from shapes.ts (its reference height is 10 m) with a crown set on its leaning top, a little lighter or
  // darker than the next.
  const crowned = (trunk: IKind, crown: IKind, x: number, y: number, z: number, height: number, tree: ITree) => {
    const k = height / 10;
    const yaw = random() * Math.PI * 2;
    add(trunk, x, y, z, yaw, new Vector3(k, k, k), white, height * 0.5, 2);
    const cx = x + Math.cos(yaw) * tree.lean * k;
    const cz = z - Math.sin(yaw) * tree.lean * k;
    const base = y + tree.top * k;
    shade.addCrown(cx, base + tree.middle * k, cz, tree.radius * k, tree.transmit);
    const tint = new Color().setScalar(0.88 + random() * 0.24);
    add(crown, cx, base, cz, random() * Math.PI * 2, new Vector3(k, k, k), tint, tree.middle * k, tree.radius * k);
  };

  return {
    root,
    palm(x, y, z, height) {
      crowned(kinds.palmTrunk, kinds.palmCrown, x, y, z, height, PALM);
    },
    pine(x, y, z, height) {
      crowned(kinds.pineTrunk, kinds.pineCrown, x, y, z, height, PINE);
    },
    tree(x, y, z, height) {
      crowned(kinds.pineTrunk, kinds.treeCrown, x, y, z, height * 0.8, STREET_TREE);
    },
    lamp(x, y, z, yaw) {
      add(kinds.lamp, x, y, z, yaw, new Vector3(1, 1, 1), white, 6, 1);
    },
    parasol(x, y, z, colour) {
      add(kinds.parasol, x, y, z, random() * Math.PI, new Vector3(1, 1, 1), colour, 2.6, 1.7);
    },
    baluster(x, y, z) {
      add(kinds.baluster, x, y, z, 0, new Vector3(1, 1, 1), white, 0.7, 0.2);
    },
    crowd(x, y, z, yaw, width) {
      const cell = [Math.floor(random() * CROWD_COLUMNS), Math.floor(random() * CROWD_ROWS)];
      add(kinds.crowd, x, y, z, yaw, new Vector3(width, 1.1, 1), white.clone().multiplyScalar(0.85 + random() * 0.15), 0.9, width / 2, cell);
    },
    yacht(x, z, yaw, length, hull, sail) {
      const k = length / YACHT_REFERENCE;
      const beam = 0.92 + random() * 0.16;
      const y = WATER_Y;
      add(kinds.hull, x, y, z, yaw, new Vector3(k * beam, k, k), hull, 3.5 * k, length / 2);
      const cabin = new Color().setScalar(0.94 + random() * 0.08);
      add(kinds.cabin, x, y, z, yaw, sail ? new Vector3(k * beam * 0.9, k * 0.42, k * 0.7) : new Vector3(k * beam, k, k), cabin, 6 * k, length / 2);
      if (sail) add(kinds.mast, x, y + 3 * k, z, yaw, new Vector3(k * beam, length * 1.25, 1), white, length * 0.6, length);
    },
    finishJobs: () => {
      const bake = (from: number, to: number) => {
        for (let i = from; i < to; i++) {
          const item = pending[i];
          const sun = shade.visibility(item.probe.x, item.probe.y, item.probe.z);
          item.kind.mesh.add(item.chunk, item.priority, item.matrix, item.colour, [sun, ...item.cell]);
        }
      };
      return [
        ...slicedJobs('trees', 8, () => pending.length, bake),
        {
          label: 'trees',
          weight: 1,
          run: () => {
            pending.length = 0;
          },
        },
        ...Object.values(kinds).flatMap((target) => target.mesh.sealJobs('trees', 1)),
      ];
    },
    show(visible, density) {
      for (const target of Object.values(kinds)) target.mesh.show(visible, target.thin ? density : 1);
    },
    canvases: [atlas],
    dispose() {
      for (const target of Object.values(kinds)) target.mesh.dispose();
      for (const geometry of geometries) geometry.dispose();
      matte.dispose();
      gloss.dispose();
      fronds.dispose();
      crowdMaterial.dispose();
      atlas.dispose();
    },
  };
};
