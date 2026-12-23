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
  readonly maxTexture: number;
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
const SHIRTS = ['#f4f2ec', '#1f2f52', '#b5282f', '#7fb3de', '#d8b84a', '#2a2a2c', '#d98a9f', '#3f7d4f', '#d8702b', '#9aa3ad', '#e9e4d6', '#2b4c9a', '#c9352c', '#17264f'];
const HAIR = ['#2a1d16', '#4a3222', '#8a6a3a', '#c9a86a', '#9a9a9a', '#151515'];
const HATS = ['#f2ead6', '#d9c7a0', '#1b2a52', '#c23028', '#f4f2ec', '#1c1c1e'];
const FLAGS = ['#c8102e', '#f4f2ec', '#1b2a52', '#e8b923'];

/** Rows of seated spectators, five to a cell and no two alike: they turn, lean, point, clap, film and wave, on a clear background. */
const paintCrowd = (ctx: CanvasRenderingContext2D, width: number, height: number) => {
  const random = createRandom(4242);
  const pick = (list: readonly string[]) => list[Math.floor(random() * list.length)];
  const cellW = width / CROWD_COLUMNS;
  const cellH = height / CROWD_ROWS;
  const unit = cellH / 1.1; // pixels per metre: a card is 1.1 m tall
  ctx.clearRect(0, 0, width, height);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  /** An arm: shoulder, elbow, hand, in metres from the person's middle and up from the seat; the sleeve ends at the elbow. */
  const arm = (points: readonly (readonly [number, number])[], sleeve: string, skin: string) => {
    const [a, b, c] = points.map(([x, y]) => [x * unit, -y * unit] as const);
    for (const [from, to, colour, wide] of [[b, c, skin, 0.058], [a, b, sleeve, 0.085]] as const) {
      ctx.strokeStyle = colour;
      ctx.lineWidth = wide * unit;
      ctx.beginPath();
      ctx.moveTo(from[0], from[1]);
      ctx.lineTo(to[0], to[1]);
      ctx.stroke();
    }
    ctx.fillStyle = skin;
    ctx.beginPath();
    ctx.arc(c[0], c[1], 0.036 * unit, 0, Math.PI * 2);
    ctx.fill();
  };
  const person = (cx: number, seat: number) => {
    const size = 0.9 + random() * 0.18;
    const lean = (random() - 0.5) * 0.16;
    const look = (random() - 0.5) * 0.07; // the head turned toward the cars
    const shirt = pick(SHIRTS);
    const skin = pick(SKINS);
    const hair = pick(HAIR);
    ctx.save();
    ctx.translate(cx, seat);
    ctx.rotate(lean);
    ctx.scale(size, size);
    const s = (x: number) => x * unit;
    // hair that falls to the shoulders goes behind them
    const long = random() < 0.35;
    if (long) {
      ctx.fillStyle = hair;
      ctx.beginPath();
      ctx.roundRect(s(-0.115 + look), s(-0.8), s(0.23), s(0.32), s(0.09));
      ctx.fill();
    }
    // the trunk: neck, sloping shoulders, narrowing to the lap
    ctx.fillStyle = skin;
    ctx.fillRect(s(-0.045), s(-0.64), s(0.09), s(0.12));
    ctx.fillStyle = shirt;
    ctx.beginPath();
    ctx.moveTo(s(-0.06), s(-0.585));
    ctx.bezierCurveTo(s(-0.17), s(-0.56), s(-0.215), s(-0.53), s(-0.215), s(-0.44));
    ctx.lineTo(s(-0.175), s(0.02));
    ctx.lineTo(s(0.175), s(0.02));
    ctx.lineTo(s(0.215), s(-0.44));
    ctx.bezierCurveTo(s(0.215), s(-0.53), s(0.17), s(-0.56), s(0.06), s(-0.585));
    ctx.quadraticCurveTo(0, s(-0.52), s(-0.06), s(-0.585));
    ctx.fill();
    // a darker lap and folds, so a shirt is not one flat patch
    const fold = ctx.createLinearGradient(0, s(-0.55), 0, 0);
    fold.addColorStop(0, 'rgba(0,0,0,0)');
    fold.addColorStop(0.55, 'rgba(0,0,0,0.12)');
    fold.addColorStop(1, 'rgba(0,0,0,0.5)');
    ctx.fillStyle = fold;
    ctx.fill();
    if (random() < 0.3) {
      ctx.fillStyle = 'rgba(255,255,255,0.85)'; // a team shirt's print
      ctx.fillRect(s(-0.07), s(-0.4), s(0.14), s(0.05));
    }
    // the head, its shaded side, hair or a hat
    const hx = look;
    const hy = -0.735;
    const ball = (x: number, y: number, rx: number, ry: number, from = 0, to = Math.PI * 2) => {
      ctx.beginPath();
      ctx.ellipse(s(x), s(y), s(rx), s(ry), 0, from, to);
      ctx.fill();
    };
    ctx.fillStyle = skin;
    ball(hx, hy, 0.088, 0.112);
    ctx.fillStyle = 'rgba(60,20,10,0.22)';
    ball(hx + 0.045, hy + 0.01, 0.045, 0.1);
    const hat = random();
    ctx.fillStyle = hat < 0.42 ? pick(HATS) : hair;
    ball(hx, hy - 0.03, 0.098, 0.098, Math.PI, Math.PI * 2);
    if (hat < 0.3) ball(hx + look * 1.4, hy - 0.028, 0.115, 0.026); // a cap's peak
    else if (hat < 0.42) ball(hx, hy - 0.03, 0.185, 0.034); // a sun hat's brim
    if (random() < 0.5) {
      ctx.fillStyle = '#131315';
      ctx.beginPath();
      ctx.roundRect(s(hx - 0.074 + look * 0.3), s(hy - 0.012), s(0.148), s(0.04), s(0.016)); // sunglasses
      ctx.fill();
    }
    // what the hands do
    const does = random();
    const side = random() < 0.5 ? 1 : -1;
    const rest = (k: number) => arm([[0.185 * k, 0.5], [0.225 * k, 0.24], [0.07 * k, 0.12]], shirt, skin);
    const upward = (k: number, x: number, y: number) => arm([[0.185 * k, 0.5], [0.27 * k, 0.6], [x * k, y]], shirt, skin);
    if (does < 0.16) {
      upward(1, 0.2, 0.92);
      upward(-1, 0.22, 0.9); // both arms up
    } else if (does < 0.34) {
      rest(-side);
      upward(side, 0.25, 0.93);
      if (does < 0.27) {
        ctx.fillStyle = pick(FLAGS);
        ctx.beginPath();
        ctx.moveTo(s(0.25 * side), s(-0.98));
        ctx.quadraticCurveTo(s(0.36 * side), s(-1.08), s(0.5 * side), s(-0.99));
        ctx.lineTo(s(0.5 * side), s(-0.84));
        ctx.quadraticCurveTo(s(0.36 * side), s(-0.92), s(0.25 * side), s(-0.82));
        ctx.fill();
      }
    } else if (does < 0.5) {
      // filming on a phone held out before the face
      arm([[0.185, 0.5], [0.2, 0.42], [0.075, 0.62]], shirt, skin);
      arm([[-0.185, 0.5], [-0.2, 0.42], [-0.075, 0.62]], shirt, skin);
      ctx.fillStyle = '#0c0c0e';
      ctx.fillRect(s(-0.085), s(-0.67), s(0.17), s(0.085));
    } else if (does < 0.64) {
      arm([[0.185, 0.5], [0.22, 0.32], [0.02, 0.4]], shirt, skin);
      arm([[-0.185, 0.5], [-0.22, 0.32], [-0.02, 0.4]], shirt, skin); // clapping
    } else {
      rest(1);
      rest(-1);
    }
    ctx.restore();
  };
  for (let row = 0; row < CROWD_ROWS; row++) {
    for (let col = 0; col < CROWD_COLUMNS; col++) {
      // uv row 0 is the bottom of the texture: canvas rows count from the top
      const ox = col * cellW;
      const bottom = (CROWD_ROWS - row) * cellH;
      ctx.save();
      ctx.beginPath();
      ctx.rect(ox, bottom - cellH, cellW, cellH);
      ctx.clip();
      for (let p = 0; p < 5; p++) person(ox + (p + 0.5 + (random() - 0.5) * 0.3) * (cellW / 5), bottom - random() * 0.05 * unit);
      ctx.restore();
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

// A crown is a canopy of a few smooth lumps, which alone reads as green clay. Noise in the tree's own space breaks it into
// leaves: gaps between the clumps go dark, each leaf catches the sun its own way, and the outline frays where the canopy
// turns away from the eye. Leaves finer than a pixel settle to their mean, so a far tree never shimmers.
const LEAF_PARS = /* glsl */ `
varying vec3 vLeafAt;
float leafHash( vec3 p ) {
  p = fract( p * 0.3183099 + 0.1 ) * 17.0;
  return fract( p.x * p.y * p.z * ( p.x + p.y + p.z ) );
}
float leafNoise( vec3 p ) {
  vec3 i = floor( p );
  vec3 f = fract( p );
  f = f * f * ( 3.0 - 2.0 * f );
  vec2 e = vec2( 0.0, 1.0 );
  return mix(
    mix( mix( leafHash( i ), leafHash( i + e.yxx ), f.x ), mix( leafHash( i + e.xyx ), leafHash( i + e.yyx ), f.x ), f.y ),
    mix( mix( leafHash( i + e.xxy ), leafHash( i + e.yxy ), f.x ), mix( leafHash( i + e.xyy ), leafHash( i + e.yyy ), f.x ), f.y ), f.z );
}`;
const LEAF_CUT = /* glsl */ `
float leafFine = 1.0 - smoothstep( 30.0, 90.0, length( vViewPosition ) );
float leafClump = leafNoise( vLeafAt * 1.7 );
float leafBit = mix( 0.5, leafNoise( vLeafAt * 6.5 ), leafFine );
float leafTuft = leafBit * 0.55 + leafClump * 0.45;
float leafEdge = 1.0 - abs( dot( normalize( vNormal ), normalize( vViewPosition ) ) );
if ( leafTuft < 0.66 * leafEdge * leafEdge - 0.04 ) discard;`;
const LEAF_COLOUR = /* glsl */ `
diffuseColor.rgb *= mix( 0.38, 1.55, smoothstep( 0.22, 0.78, leafTuft ) ) * mix( vec3( 0.92, 1.0, 0.98 ), vec3( 1.14, 1.05, 0.78 ), leafClump );`;
const LEAF_NORMAL = /* glsl */ `
normal = normalize( normal + leafFine * 1.1 * ( vec3( leafBit, leafNoise( vLeafAt * 6.5 + 7.3 ), leafNoise( vLeafAt * 6.5 + 13.7 ) ) - 0.5 ) );`;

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
  const leaves = withSunVisibility(new MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0 }), 'prop-leaves', {
    reach,
    then: (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vLeafAt;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLeafAt = position + instanceMatrix[ 3 ].xyz * 0.37;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>\n${LEAF_PARS}`)
        .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>\n${LEAF_CUT}`)
        .replace('#include <color_fragment>', `#include <color_fragment>\n${LEAF_COLOUR}`)
        .replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>\n${LEAF_NORMAL}`);
    },
  });
  const atlas = createCanvasTexture({ width: deps.maxTexture, height: deps.maxTexture / 4, srgb: true, anisotropy: deps.anisotropy, draw: paintCrowd, label: 'crowd' });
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
    pineCrown: kind(pineCrown(), leaves, true),
    treeCrown: kind(broadleafCrown(), leaves, true),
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
      leaves.dispose();
      crowdMaterial.dispose();
      atlas.dispose();
    },
  };
};
