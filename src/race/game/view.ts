// What the game adds to the scene (gdd 7.1, 7.2, 7.3, 9.4): one instanced mesh per pickup kind, chip and tool labels,
// the pit boards with their live line, pickup bursts and the finale's fireworks. Load jobs build it all; frame() only
// changes what moved or was caught since the last frame, with preallocated math.
import {
  AdditiveBlending,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  DoubleSide,
  DynamicDrawUsage,
  Group,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  MeshBasicMaterial,
  MeshStandardMaterial,
  OctahedronGeometry,
  PlaneGeometry,
  Points,
  Quaternion,
  ShaderMaterial,
  Shape,
  ShapeGeometry,
  SRGBColorSpace,
  Vector3,
  type Material,
  type PerspectiveCamera,
} from 'three';
import type { IBoard, IChip, IDisposable, IGameState, ITrack, ITrail } from '../contracts';
import { COPY, fill } from '../content';
import { createTrackSample } from '../sim/vehicle';
import type { ILayout } from './layout';
import type { ISession } from './session';

const CHIP_HEIGHT = 1.0;
const SPARK_HEIGHT = 0.7;
const TOOL_HEIGHT = 0.9;
const CHIP_LABEL_HEIGHT = 1.9;
const TOOL_LABEL_HEIGHT = 1.5;
const LABEL_FADE: readonly [number, number] = [50, 60]; // gdd 7.1: titles show within 60 m
const ATLAS = 1024;
const LABEL_SLOT = [256, 32] as const;
const BOARD_SLOT = [256, 96] as const;
const STRIP_SLOT = [256, 24] as const;
const BOARD_SIZE = [2.4, 0.9] as const;
const STRIP_HEIGHT = 0.225;
const BOARD_CENTRE = 2.4;
const BOARD_OUTSIDE = 0.6; // behind the barrier face
const BOARD_TOE = Math.tan((15 * Math.PI) / 180); // boards turn 15 degrees toward the road
const BURST_COUNT = 12; // gdd 7.1: 12 particles over 250 ms
const BURST_S = 0.25;
const FLIGHT_S = 0.4;
const FADE_S = 0.2;
const POOL = 640;
const FIREWORK_TIMES_S = [0.5, 1.1, 1.7, 2.3, 2.9, 3.5]; // at least 500 ms apart (gdd 7.3)
const FIREWORK_PARTICLES = 80;
const FIREWORK_LIFE_S = 1.8;
const FIREWORK_SPREAD_M = 45;
const FIREWORK_HEIGHT = [70, 100] as const;
const HARBOUR_FROM_S = 1960; // the chicane round to the start straight rings the harbour
const POINT_SCALE = 450; // pixels per metre at 1 m, about half a 900 px tall view
const IN_SET_ALPHA = 0.35;
const COLORS = {
  chip: [0.93, 0.95, 0.98],
  gold: [1, 0.75, 0.32],
  spark: [1, 1, 1],
  tool: [0.25, 0.85, 1],
  fireworks: [
    [0.94, 0.71, 0.3],
    [1, 1, 1],
    [0.25, 0.85, 1],
    [0.7, 0.42, 1],
    [0.17, 0.83, 0.42],
  ],
} as const;

export interface IViewDeps {
  readonly track: ITrack;
  readonly chips: readonly IChip[];
  readonly trails: readonly ITrail[];
  readonly boards: readonly IBoard[];
  readonly state: Readonly<IGameState>;
  readonly session: Readonly<ISession>;
  readonly sparkCaught: Uint8Array;
  readonly toolCaught: Uint8Array;
  readonly reducedMotion: boolean;
}

export interface IGameView extends IDisposable {
  readonly root: Group;
  /** Load job: every pickup mesh at its place, once the layout exists. */
  build(layout: ILayout): void;
  /** Load job after the fonts: the label and board canvases. */
  draw(): void;
  frame(camera: PerspectiveCamera, frameDt: number): void;
  fireworks(): void;
  setEffects(share: number): void;
  setCalm(on: boolean): void;
}

const ATLAS_VERTEX = /* glsl */ `
attribute vec4 uvRect;
attribute float instanceAlpha;
uniform float uBillboard;
uniform vec2 uFade;
varying vec2 vUv;
varying float vAlpha;
void main() {
  vUv = uvRect.xy + uv * uvRect.zw;
  vec4 centre = modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
  float fade = uFade.y > 0.0 ? 1.0 - smoothstep(uFade.x, uFade.y, distance(centre.xyz, cameraPosition)) : 1.0;
  vAlpha = instanceAlpha * fade;
  vec4 mv = uBillboard > 0.5
    ? viewMatrix * centre + vec4(position.xy * vec2(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz)), 0.0, 0.0)
    : viewMatrix * modelMatrix * instanceMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
}`;

const ATLAS_FRAGMENT = /* glsl */ `
uniform sampler2D uMap;
varying vec2 vUv;
varying float vAlpha;
void main() {
  vec4 texel = texture2D(uMap, vUv);
  if (texel.a * vAlpha < 0.01) discard;
  gl_FragColor = vec4(texel.rgb, texel.a * vAlpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const POINTS_VERTEX = /* glsl */ `
attribute vec3 color;
attribute float alpha;
attribute float size;
uniform float uScale;
varying vec3 vColor;
varying float vAlpha;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = alpha > 0.0 ? size * uScale / max(0.1, -mv.z) : 0.0;
  gl_Position = projectionMatrix * mv;
  vColor = color;
  vAlpha = alpha;
}`;

const POINTS_FRAGMENT = /* glsl */ `
varying vec3 vColor;
varying float vAlpha;
void main() {
  float r = length(gl_PointCoord - 0.5) * 2.0;
  if (r > 1.0) discard;
  gl_FragColor = vec4(vColor * vAlpha * (1.0 - r * r), 1.0);
  #include <colorspace_fragment>
}`;

const canvas2d = (width: number, height: number) => {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('[race] no 2D canvas for the game labels');
  return { canvas, context };
};

const texture = (canvas: HTMLCanvasElement) => {
  const map = new CanvasTexture(canvas);
  map.colorSpace = SRGBColorSpace;
  map.anisotropy = 4;
  return map;
};

/** A rounded tile with a core, the flat chip face of gdd 7.1. */
const chipTexture = (face: string, core: string) => {
  const { canvas, context } = canvas2d(64, 64);
  context.fillStyle = face;
  context.beginPath();
  context.roundRect(2, 2, 60, 60, 12);
  context.fill();
  context.fillStyle = core;
  context.beginPath();
  context.roundRect(18, 18, 28, 28, 6);
  context.fill();
  return texture(canvas);
};

const chevron = () => {
  const shape = new Shape();
  shape.moveTo(-0.25, 0.15);
  shape.lineTo(0, -0.15);
  shape.lineTo(0.25, 0.15);
  shape.lineTo(0.16, 0.15);
  shape.lineTo(0, -0.04);
  shape.lineTo(-0.16, 0.15);
  shape.closePath();
  return new ShapeGeometry(shape);
};

/** Where a slot of the atlas sits in uv space; the canvas is flipped on upload. */
const slotRect = (index: number, slot: readonly [number, number], top: number, out: Float32Array, at: number) => {
  const columns = ATLAS / slot[0];
  const x = (index % columns) * slot[0];
  const y = top + Math.floor(index / columns) * slot[1];
  out[at] = x / ATLAS;
  out[at + 1] = 1 - (y + slot[1]) / ATLAS;
  out[at + 2] = slot[0] / ATLAS;
  out[at + 3] = slot[1] / ATLAS;
};

/** Text shrunk until it fits the width. */
const fitText = (context: CanvasRenderingContext2D, text: string, x: number, y: number, width: number, weight: string, size: number, family: string) => {
  let px = size;
  context.font = `${weight} ${px}px ${family}`;
  while (px > 9 && context.measureText(text).width > width) {
    px--;
    context.font = `${weight} ${px}px ${family}`;
  }
  context.fillText(text, x, y);
};

const SANS = 'Geist, system-ui, sans-serif';
const MONO = '"Geist Mono", ui-monospace, monospace';

const atlasMaterial = (billboard: boolean, fade: readonly [number, number] | null, transparent: boolean) =>
  new ShaderMaterial({
    vertexShader: ATLAS_VERTEX,
    fragmentShader: ATLAS_FRAGMENT,
    uniforms: { uMap: { value: null }, uBillboard: { value: billboard ? 1 : 0 }, uFade: { value: fade ? [...fade] : [0, 0] } },
    transparent,
    depthWrite: !transparent,
    side: DoubleSide,
  });

interface IKind {
  readonly mesh: InstancedMesh;
  readonly base: Float32Array; // each instance's matrix as built, to show it again
}

export const createGameView = (deps: IViewDeps): IGameView => {
  const { track, chips, trails, boards, state, session, sparkCaught, toolCaught } = deps;
  const root = new Group();
  root.name = 'game';
  const owned: { dispose(): void }[] = [];
  const own = <T extends { dispose(): void }>(thing: T) => {
    owned.push(thing);
    return thing;
  };
  const m = new Matrix4();
  const q = new Quaternion();
  const p = new Vector3();
  const one = new Vector3(1, 1, 1);
  const shrink = new Vector3();
  const up = new Vector3(0, 1, 0);
  const sample = createTrackSample();
  const spin = { value: 0 };
  const view = { calm: deps.reducedMotion, share: 1, clock: 0, fireworksAt: -1, fired: 0 };

  // per item: world position, and what this frame last showed
  const chipAt = new Float32Array(chips.length * 3);
  const chipShown = new Int8Array(chips.length).fill(-1); // 0 hidden, 1 in play, 2 in the set already
  const chipFlight = new Float32Array(chips.length).fill(-1); // seconds into the flight, -1 none
  let sparkAt = new Float32Array(0);
  let sparkShown = new Uint8Array(0);
  let sparkSlot = new Int16Array(0); // slot in the white or red mesh
  let sparkRed = new Uint8Array(0);
  const toolAt = new Float32Array(trails.length * 8 * 3);
  const toolShown = new Uint8Array(trails.length * 8);
  const chipSlot = Int16Array.from(chips, (chip, i) => chips.slice(0, i).filter((other) => other.gold === chip.gold).length);
  const stripSector = new Int8Array(boards.length);
  const stripShown = new Int16Array(3).fill(-1);
  const sectorTotals = [0, 0, 0];
  chips.forEach((chip) => sectorTotals[chip.sector]++);
  const stripOffset = [0, sectorTotals[0] + 1, sectorTotals[0] + sectorTotals[1] + 2];
  const forkStrip = stripOffset[2] + sectorTotals[2] + 1;

  let standard: IKind | null = null;
  let gold: IKind | null = null;
  let white: IKind | null = null;
  let red: IKind | null = null;
  let tools: IKind | null = null;
  let labels: InstancedMesh | null = null;
  let strips: InstancedMesh | null = null;

  // particles: pickup bursts and fireworks share one pool of points
  const pool = {
    position: new Float32Array(POOL * 3),
    velocity: new Float32Array(POOL * 3),
    color: new Float32Array(POOL * 3),
    alpha: new Float32Array(POOL),
    size: new Float32Array(POOL),
    age: new Float32Array(POOL).fill(1e9),
    life: new Float32Array(POOL).fill(1),
    gravity: new Float32Array(POOL),
    next: 0,
    alive: 0,
  };
  const pointsGeometry = own(new BufferGeometry());
  const positionAttribute = new BufferAttribute(pool.position, 3).setUsage(DynamicDrawUsage);
  const alphaAttribute = new BufferAttribute(pool.alpha, 1).setUsage(DynamicDrawUsage);
  const colorAttribute = new BufferAttribute(pool.color, 3).setUsage(DynamicDrawUsage);
  const sizeAttribute = new BufferAttribute(pool.size, 1).setUsage(DynamicDrawUsage);
  pointsGeometry.setAttribute('position', positionAttribute);
  pointsGeometry.setAttribute('alpha', alphaAttribute);
  pointsGeometry.setAttribute('color', colorAttribute);
  pointsGeometry.setAttribute('size', sizeAttribute);
  const points = new Points(
    pointsGeometry,
    own(
      new ShaderMaterial({
        vertexShader: POINTS_VERTEX,
        fragmentShader: POINTS_FRAGMENT,
        uniforms: { uScale: { value: POINT_SCALE } },
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
      }),
    ),
  );
  points.name = 'particles';
  points.frustumCulled = false;
  root.add(points);
  const harbour = new Vector3();

  const kind = (name: string, geometry: BufferGeometry, material: Material, count: number): IKind => {
    const mesh = own(new InstancedMesh(own(geometry), own(material), Math.max(1, count)));
    mesh.name = name;
    mesh.count = count;
    mesh.frustumCulled = false;
    root.add(mesh);
    return { mesh, base: new Float32Array(Math.max(1, count) * 16) };
  };

  /** The base matrix of an item at (s, d), height metres up, facing the oncoming car. */
  const place = (k: IKind, slot: number, s: number, d: number, height: number, at: Float32Array, item: number) => {
    track.sample(track.wrap(s), sample);
    track.toWorld(track.wrap(s), d, p);
    p.y += height;
    at[item * 3] = p.x;
    at[item * 3 + 1] = p.y;
    at[item * 3 + 2] = p.z;
    q.setFromAxisAngle(up, sample.heading);
    m.compose(p, q, one);
    m.toArray(k.base, slot * 16);
    k.mesh.setMatrixAt(slot, m);
  };

  const patchSpin = (material: MeshBasicMaterial) => {
    material.onBeforeCompile = (shader) => {
      shader.uniforms.uSpin = spin;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float instanceAlpha;\nuniform float uSpin;\nvarying float vAlpha;')
        .replace(
          '#include <begin_vertex>',
          '#include <begin_vertex>\nfloat spinC = cos(uSpin);\nfloat spinS = sin(uSpin);\ntransformed.xz = mat2(spinC, spinS, -spinS, spinC) * transformed.xz;\nvAlpha = instanceAlpha;',
        );
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying float vAlpha;')
        .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.a *= vAlpha;');
    };
    material.customProgramCacheKey = () => 'race-chip';
    return material;
  };

  const chipKind = (gold: boolean, count: number) => {
    const map = own(gold ? chipTexture('#F0B44C', '#FFE2A6') : chipTexture('#EEF2FA', '#1B2B4B'));
    const material = patchSpin(new MeshBasicMaterial({ map, transparent: true }));
    // gold reads above the bloom threshold, so it carries its soft halo (gdd 7.1)
    if (gold) material.color.setScalar(1.8);
    const k = kind(gold ? 'gold chips' : 'chips', new BoxGeometry(0.9, 0.9, 0.06), material, count);
    k.mesh.geometry.setAttribute('instanceAlpha', new InstancedBufferAttribute(new Float32Array(Math.max(1, count)).fill(1), 1));
    return k;
  };

  const glow = (color: readonly number[], scale: number) => {
    const material = new MeshBasicMaterial({ side: DoubleSide });
    material.color.setRGB(color[0] * scale, color[1] * scale, color[2] * scale);
    return material;
  };

  const show = (k: IKind, slot: number, visible: boolean) => {
    const array = k.mesh.instanceMatrix.array as Float32Array;
    for (let i = 0; i < 16; i++) array[slot * 16 + i] = visible ? k.base[slot * 16 + i] : 0;
    k.mesh.instanceMatrix.needsUpdate = true;
  };

  const spawn = (x: number, y: number, z: number, speed: number, life: number, gravity: number, size: number, color: readonly number[]) => {
    const i = pool.next;
    pool.next = (pool.next + 1) % POOL;
    // a direction on the unit sphere
    const u = Math.random() * 2 - 1;
    const a = Math.random() * Math.PI * 2;
    const r = Math.sqrt(1 - u * u) * speed;
    pool.position[i * 3] = x;
    pool.position[i * 3 + 1] = y;
    pool.position[i * 3 + 2] = z;
    pool.velocity[i * 3] = Math.cos(a) * r;
    pool.velocity[i * 3 + 1] = u * speed;
    pool.velocity[i * 3 + 2] = Math.sin(a) * r;
    pool.color[i * 3] = color[0];
    pool.color[i * 3 + 1] = color[1];
    pool.color[i * 3 + 2] = color[2];
    pool.age[i] = 0;
    pool.life[i] = life;
    pool.gravity[i] = gravity;
    pool.size[i] = size;
    pool.alpha[i] = 1;
  };

  const burst = (at: Float32Array, item: number, color: readonly number[]) => {
    if (view.calm) return;
    const count = Math.round(BURST_COUNT * view.share);
    for (let k = 0; k < count; k++) spawn(at[item * 3], at[item * 3 + 1], at[item * 3 + 2], 2 + Math.random() * 2, BURST_S, 0, 0.12, color);
  };

  const fireworkBurst = () => {
    const x = harbour.x + (Math.random() - 0.5) * 2 * FIREWORK_SPREAD_M;
    const z = harbour.z + (Math.random() - 0.5) * 2 * FIREWORK_SPREAD_M;
    const y = FIREWORK_HEIGHT[0] + Math.random() * (FIREWORK_HEIGHT[1] - FIREWORK_HEIGHT[0]);
    const color = COLORS.fireworks[Math.floor(Math.random() * COLORS.fireworks.length)];
    const count = Math.round(FIREWORK_PARTICLES * view.share);
    for (let k = 0; k < count; k++) spawn(x, y, z, 14 + Math.random() * 6, FIREWORK_LIFE_S, 6, 1.1, color);
  };

  const particles = (dt: number) => {
    let alive = 0;
    for (let i = 0; i < POOL; i++) {
      if (pool.age[i] >= pool.life[i]) {
        pool.alpha[i] = 0;
        continue;
      }
      alive++;
      pool.age[i] += dt;
      pool.velocity[i * 3 + 1] -= pool.gravity[i] * dt;
      pool.position[i * 3] += pool.velocity[i * 3] * dt;
      pool.position[i * 3 + 1] += pool.velocity[i * 3 + 1] * dt;
      pool.position[i * 3 + 2] += pool.velocity[i * 3 + 2] * dt;
      const left = Math.max(0, 1 - pool.age[i] / pool.life[i]);
      pool.alpha[i] = left * Math.sqrt(left);
    }
    if (alive === 0 && pool.alive === 0) return;
    pool.alive = alive;
    positionAttribute.needsUpdate = true;
    alphaAttribute.needsUpdate = true;
    colorAttribute.needsUpdate = true;
    sizeAttribute.needsUpdate = true;
  };

  /** gdd 7.1: a caught chip flies to the chips counter at the top centre in 400 ms; calm fades it where it was. */
  const flights = (camera: PerspectiveCamera, dt: number) => {
    for (let i = 0; i < chips.length; i++) {
      if (chipFlight[i] < 0) continue;
      const k = chips[i].gold ? gold : standard;
      if (!k) continue;
      chipFlight[i] += dt;
      const slot = chipSlot[i];
      const alphas = k.mesh.geometry.getAttribute('instanceAlpha') as InstancedBufferAttribute;
      const end = view.calm ? FADE_S : FLIGHT_S;
      if (chipFlight[i] >= end) {
        chipFlight[i] = -1;
        show(k, slot, false);
        alphas.setX(slot, 1);
        alphas.needsUpdate = true;
        continue;
      }
      const t = chipFlight[i] / end;
      if (view.calm) {
        alphas.setX(slot, 1 - t);
        alphas.needsUpdate = true;
        continue;
      }
      // the counter sits at the top centre, 3 m in front of the camera
      const depth = 3;
      p.set(0, Math.tan((camera.fov * Math.PI) / 360) * depth * 0.85, -depth).applyMatrix4(camera.matrixWorld);
      const e = t * t;
      p.set(
        chipAt[i * 3] + (p.x - chipAt[i * 3]) * e,
        chipAt[i * 3 + 1] + (p.y - chipAt[i * 3 + 1]) * e,
        chipAt[i * 3 + 2] + (p.z - chipAt[i * 3 + 2]) * e,
      );
      m.fromArray(k.base, slot * 16);
      q.setFromRotationMatrix(m);
      const scale = 1 - 0.75 * t;
      m.compose(p, q, shrink.set(scale, scale, scale));
      k.mesh.setMatrixAt(slot, m);
      k.mesh.instanceMatrix.needsUpdate = true;
    }
  };

  const syncChips = () => {
    for (let i = 0; i < chips.length; i++) {
      const k = chips[i].gold ? gold : standard;
      if (!k) return;
      const next = state.collected[i] === 1 ? 0 : state.set[i] === 1 ? 2 : 1;
      if (next === chipShown[i]) continue;
      const slot = chipSlot[i];
      const alphas = k.mesh.geometry.getAttribute('instanceAlpha') as InstancedBufferAttribute;
      if (next === 0 && chipShown[i] >= 0) {
        chipFlight[i] = 0;
        burst(chipAt, i, chips[i].gold ? COLORS.gold : COLORS.chip);
      } else if (next !== 0) {
        chipFlight[i] = -1;
        show(k, slot, true);
        alphas.setX(slot, next === 2 ? IN_SET_ALPHA : 1);
        alphas.needsUpdate = true;
      } else show(k, slot, false);
      if (labels) setLabel(i, next === 0 ? 0 : 1);
      chipShown[i] = next;
    }
  };

  const syncSparks = () => {
    for (let i = 0; i < sparkShown.length; i++) {
      const caught = sparkCaught[i];
      if (caught !== sparkShown[i]) continue;
      // shown is the opposite of caught; a change flips it
      const k = sparkRed[i] === 1 ? red : white;
      if (!k) return;
      sparkShown[i] = caught === 1 ? 0 : 1;
      show(k, sparkSlot[i], caught === 0);
      if (caught === 1) burst(sparkAt, i, COLORS.spark);
    }
  };

  const syncTools = () => {
    if (!tools) return;
    for (let i = 0; i < toolShown.length; i++) {
      const caught = toolCaught[i];
      if (caught !== toolShown[i]) continue;
      toolShown[i] = caught === 1 ? 0 : 1;
      show(tools, i, caught === 0);
      if (labels) setLabel(chips.length + i, caught === 1 ? 0 : 1);
      if (caught === 1) burst(toolAt, i, COLORS.tool);
    }
  };

  const setLabel = (index: number, alpha: number) => {
    if (!labels) return;
    const alphas = labels.geometry.getAttribute('instanceAlpha') as InstancedBufferAttribute;
    alphas.setX(index, alpha);
    alphas.needsUpdate = true;
  };

  const syncStrips = () => {
    if (!strips) return;
    let changed = false;
    for (let n = 0; n < 3; n++) {
      const got = session.lapBySector[n];
      if (got === stripShown[n]) continue;
      stripShown[n] = got;
      changed = true;
    }
    if (!changed) return;
    const rects = strips.geometry.getAttribute('uvRect') as InstancedBufferAttribute;
    for (let b = 0; b < boards.length; b++) {
      const n = stripSector[b];
      if (n < 0) continue;
      slotRect(stripOffset[n] + Math.min(stripShown[n], sectorTotals[n]), STRIP_SLOT, stripTop, rects.array as Float32Array, b * 4);
    }
    rects.needsUpdate = true;
  };

  const boardRows = Math.ceil(boards.length / (ATLAS / BOARD_SLOT[0]));
  const stripTop = boardRows * BOARD_SLOT[1];

  return {
    root,
    build(layout) {
      const golds = chips.filter((chip) => chip.gold).length;
      standard = chipKind(false, chips.length - golds);
      gold = chipKind(true, golds);
      chips.forEach((chip, i) => place(chip.gold ? (gold as IKind) : (standard as IKind), chipSlot[i], chip.s, layout.chipD[i], CHIP_HEIGHT, chipAt, i));

      const sparks = layout.sparkS.length;
      sparkAt = new Float32Array(sparks * 3);
      sparkShown = new Uint8Array(sparks).fill(1);
      sparkRed = layout.sparkRed;
      sparkSlot = new Int16Array(sparks);
      const reds = layout.sparkRed.reduce((n, v) => n + v, 0);
      white = kind('sparks', new OctahedronGeometry(0.15), glow(COLORS.spark, 1.6), sparks - reds);
      red = kind('red sparks', chevron(), glow([1, 0.23, 0.19], 1.6), reds);
      let whites = 0;
      let redCount = 0;
      for (let i = 0; i < sparks; i++) {
        const isRed = layout.sparkRed[i] === 1;
        sparkSlot[i] = isRed ? redCount++ : whites++;
        place(isRed ? red : white, sparkSlot[i], layout.sparkS[i], layout.sparkD[i], SPARK_HEIGHT, sparkAt, i);
      }

      tools = kind('tool sparks', new OctahedronGeometry(0.22), glow(COLORS.tool, 1.6), layout.toolS.length);
      toolShown.fill(1);
      for (let i = 0; i < layout.toolS.length; i++) place(tools, i, layout.toolS[i], layout.toolD[i], TOOL_HEIGHT, toolAt, i);

      // the harbour: the middle of the waterfront from the chicane round to the start straight
      let n = 0;
      harbour.set(0, 0, 0);
      for (let s = HARBOUR_FROM_S; s < track.length; s += 10, n++) harbour.add(track.toWorld(s, 0, p));
      harbour.divideScalar(Math.max(1, n));
    },
    draw() {
      // labels: 50 chip titles, then the tool names in trail order
      const toolNames = trails.flatMap((trail) => trail.tools);
      const labelTexts = [...chips.map((chip) => chip.title), ...toolNames];
      const { canvas: labelCanvas, context: lc } = canvas2d(ATLAS, ATLAS);
      const columns = ATLAS / LABEL_SLOT[0];
      lc.textAlign = 'center';
      lc.textBaseline = 'middle';
      labelTexts.forEach((text, i) => {
        const x = (i % columns) * LABEL_SLOT[0];
        const y = Math.floor(i / columns) * LABEL_SLOT[1];
        lc.fillStyle = 'rgba(8, 14, 26, 0.78)';
        lc.beginPath();
        lc.roundRect(x + 2, y + 2, LABEL_SLOT[0] - 4, LABEL_SLOT[1] - 4, 8);
        lc.fill();
        lc.fillStyle = i < chips.length && chips[i].gold ? '#F0B44C' : '#EEF2FA';
        fitText(lc, text, x + LABEL_SLOT[0] / 2, y + LABEL_SLOT[1] / 2 + 1, LABEL_SLOT[0] - 16, '600', 20, SANS);
      });
      const labelMap = own(texture(labelCanvas));
      const labelMaterial = own(atlasMaterial(true, LABEL_FADE, true));
      labelMaterial.uniforms.uMap.value = labelMap;
      const labelGeometry = own(new PlaneGeometry(1, 1));
      const rects = new Float32Array(labelTexts.length * 4);
      labelTexts.forEach((_, i) => slotRect(i, LABEL_SLOT, 0, rects, i * 4));
      labelGeometry.setAttribute('uvRect', new InstancedBufferAttribute(rects, 4));
      labelGeometry.setAttribute('instanceAlpha', new InstancedBufferAttribute(new Float32Array(labelTexts.length).fill(1), 1));
      labels = own(new InstancedMesh(labelGeometry, labelMaterial, labelTexts.length));
      labels.frustumCulled = false;
      labels.name = 'labels';
      labels.renderOrder = 2;
      const scale = new Vector3();
      labelTexts.forEach((_, i) => {
        const chip = i < chips.length;
        const at = chip ? chipAt : toolAt;
        const item = chip ? i : i - chips.length;
        p.set(at[item * 3], at[item * 3 + 1] + (chip ? CHIP_LABEL_HEIGHT - CHIP_HEIGHT : TOOL_LABEL_HEIGHT - TOOL_HEIGHT), at[item * 3 + 2]);
        scale.set(chip ? 2.4 : 1.6, chip ? 0.3 : 0.2, 1);
        m.compose(p, q.identity(), scale);
        labels?.setMatrixAt(i, m);
      });
      root.add(labels);
      chipShown.fill(-1);
      toolShown.fill(1);

      // boards: two fixed lines per panel, then every live line a strip can show
      const { canvas: boardCanvas, context: bc } = canvas2d(ATLAS, ATLAS);
      const boardColumns = ATLAS / BOARD_SLOT[0];
      boards.forEach((board, b) => {
        const x = (b % boardColumns) * BOARD_SLOT[0];
        const y = Math.floor(b / boardColumns) * BOARD_SLOT[1];
        bc.fillStyle = '#0E1626';
        bc.fillRect(x, y, BOARD_SLOT[0], BOARD_SLOT[1]);
        bc.fillStyle = board.fork ? '#F0B44C' : '#EEF2FA';
        bc.fillRect(x, y, BOARD_SLOT[0], 6);
        bc.textAlign = 'left';
        bc.textBaseline = 'middle';
        bc.fillStyle = '#EEF2FA';
        fitText(bc, board.lines[0], x + 14, y + 36, BOARD_SLOT[0] - 28, '700', 28, SANS);
        bc.fillStyle = '#B7C2D9';
        fitText(bc, board.lines[1], x + 14, y + 72, BOARD_SLOT[0] - 28, '500', 20, SANS);
      });
      const live: string[] = [];
      for (let n = 0; n < 3; n++) for (let got = 0; got <= sectorTotals[n]; got++) live.push(fill(COPY.board.count, { got, total: sectorTotals[n], n: n + 1 }));
      live.push(COPY.board.forkLive);
      const stripColumns = ATLAS / STRIP_SLOT[0];
      live.forEach((text, i) => {
        const x = (i % stripColumns) * STRIP_SLOT[0];
        const y = stripTop + Math.floor(i / stripColumns) * STRIP_SLOT[1];
        bc.fillStyle = '#060B15';
        bc.fillRect(x, y, STRIP_SLOT[0], STRIP_SLOT[1]);
        bc.fillStyle = '#F0B44C';
        bc.textAlign = 'center';
        fitText(bc, text, x + STRIP_SLOT[0] / 2, y + STRIP_SLOT[1] / 2 + 1, STRIP_SLOT[0] - 16, '500', 16, MONO);
      });
      const boardMap = own(texture(boardCanvas));
      const panelMaterial = own(atlasMaterial(false, null, false));
      panelMaterial.uniforms.uMap.value = boardMap;
      const panelGeometry = own(new PlaneGeometry(1, 1));
      const stripGeometry = own(new PlaneGeometry(1, 1));
      const panelRects = new Float32Array(boards.length * 4);
      const stripRects = new Float32Array(boards.length * 4);
      boards.forEach((board, b) => {
        slotRect(b, BOARD_SLOT, 0, panelRects, b * 4);
        stripSector[b] = board.fork ? -1 : board.sector;
        slotRect(board.fork ? forkStrip : stripOffset[board.sector], STRIP_SLOT, stripTop, stripRects, b * 4);
      });
      panelGeometry.setAttribute('uvRect', new InstancedBufferAttribute(panelRects, 4));
      panelGeometry.setAttribute('instanceAlpha', new InstancedBufferAttribute(new Float32Array(boards.length).fill(1), 1));
      stripGeometry.setAttribute('uvRect', new InstancedBufferAttribute(stripRects, 4));
      stripGeometry.setAttribute('instanceAlpha', new InstancedBufferAttribute(new Float32Array(boards.length).fill(1), 1));
      const panels = own(new InstancedMesh(panelGeometry, panelMaterial, boards.length));
      strips = own(new InstancedMesh(stripGeometry, panelMaterial, boards.length));
      const postMaterial = own(new MeshStandardMaterial({ color: 0x2a2f38, roughness: 0.6, metalness: 0.4 }));
      const posts = own(new InstancedMesh(own(new BoxGeometry(0.1, 1, 0.1)), postMaterial, boards.length * 2));
      const normal = new Vector3();
      const across = new Vector3();
      const basis = new Matrix4();
      boards.forEach((board, b) => {
        track.sample(board.s, sample);
        const left = board.side === 'left';
        const d = left ? sample.wallLeft + BOARD_OUTSIDE : -(sample.wallRight + BOARD_OUTSIDE);
        const base = track.toWorld(board.s, d, new Vector3());
        // face the oncoming car, turned a little toward the road
        normal.copy(sample.tangent).negate().addScaledVector(sample.left, (left ? -1 : 1) * BOARD_TOE).setY(0).normalize();
        across.crossVectors(up, normal);
        basis.makeBasis(across, up, normal);
        q.setFromRotationMatrix(basis);
        p.copy(base).setY(base.y + BOARD_CENTRE);
        panels.setMatrixAt(b, m.compose(p, q, scale.set(BOARD_SIZE[0], BOARD_SIZE[1], 1)));
        p.setY(base.y + BOARD_CENTRE - BOARD_SIZE[1] / 2 - STRIP_HEIGHT / 2);
        strips?.setMatrixAt(b, m.compose(p, q, scale.set(BOARD_SIZE[0], STRIP_HEIGHT, 1)));
        // two posts under the panel, a little behind it
        const height = BOARD_CENTRE - BOARD_SIZE[1] / 2 - STRIP_HEIGHT;
        for (let side = 0; side < 2; side++) {
          p.copy(base).addScaledVector(across, (side ? 1 : -1) * BOARD_SIZE[0] * 0.4).addScaledVector(normal, -0.05);
          p.y = base.y + height / 2;
          posts.setMatrixAt(b * 2 + side, m.compose(p, q, scale.set(1, height, 1)));
        }
      });
      panels.name = 'boards';
      strips.name = 'board strips';
      posts.name = 'board posts';
      for (const mesh of [panels, strips, posts]) {
        mesh.frustumCulled = false;
        root.add(mesh);
      }
      stripShown.fill(-1);
    },
    frame(camera, frameDt) {
      view.clock += frameDt;
      // gdd 7.1: half a revolution a second
      spin.value = (spin.value + frameDt * Math.PI) % (Math.PI * 2);
      syncChips();
      syncSparks();
      syncTools();
      syncStrips();
      flights(camera, frameDt);
      if (view.fireworksAt >= 0) {
        while (view.fired < FIREWORK_TIMES_S.length && view.clock - view.fireworksAt >= FIREWORK_TIMES_S[view.fired]) {
          view.fired++;
          fireworkBurst();
        }
        if (view.fired === FIREWORK_TIMES_S.length) view.fireworksAt = -1;
      }
      particles(frameDt);
    },
    fireworks() {
      if (view.calm) return;
      view.fireworksAt = view.clock;
      view.fired = 0;
    },
    setEffects(share) {
      view.share = Math.max(0, Math.min(1, share));
    },
    setCalm(on) {
      view.calm = on || deps.reducedMotion;
    },
    dispose() {
      root.removeFromParent();
      for (const thing of owned) thing.dispose();
      owned.length = 0;
    },
  };
};
