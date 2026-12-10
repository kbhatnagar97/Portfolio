// The repeated pieces along the road, one instanced mesh per kind with instances stored by chunk (posts, TecPro blocks,
// tyre stacks, water barriers, bollards, shrubs), and the lamps that signal: the five pairs of start lights on the
// gantry and the 19 marshal light panels.
import {
  BoxGeometry,
  CircleGeometry,
  Color,
  Euler,
  Group,
  IcosahedronGeometry,
  InstancedMesh,
  LatheGeometry,
  Matrix4,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  Quaternion,
  Vector2,
  Vector3,
  type BufferGeometry,
  type Material,
} from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { TPanelSignal } from '../../../contracts';
import { createChunkedMesh } from '../chunks';
import { withSunVisibility } from '../sun';
import { PANEL_FACE, PROP_KINDS, type IFace, type IPlacement, type TPropKind, type TRoadLayout } from './layout';
import type { IShadeTarget } from './shade';

const SUN_EXTRA = [{ name: 'sunVisibility', size: 1 }] as const;

/** A lathe round the y axis through unit height, from [radius, height] pairs bottom to top. */
const lathe = (profile: readonly (readonly [number, number])[], segments: number) =>
  new LatheGeometry(profile.map(([r, y]) => new Vector2(r, y)), segments);

// four stacked tyres, each bulging between narrow waists, and the dark hole down the middle
const tyreStack = () =>
  lathe([...Array.from({ length: 9 }, (_, k) => [k % 2 ? 0.5 : 0.44, -0.5 + k * 0.125] as const), [0.26, 0.5], [0, 0.38]], 10);
const bollard = () => lathe([[0, -0.5], [0.5, -0.5], [0.5, 0.3], [0.42, 0.44], [0.24, 0.5], [0, 0.5]], 12);
// a water filled barrier: a wide foot tapering to a narrow top
const waterBarrier = () => {
  const geometry = new BoxGeometry(1, 1, 1, 1, 2, 1);
  const position = geometry.getAttribute('position');
  for (let i = 0; i < position.count; i++) if (position.getY(i) > 0.25) position.setX(i, position.getX(i) * 0.45);
  geometry.computeVertexNormals();
  return geometry;
};

const SPECS: Readonly<Record<TPropKind, { readonly geometry: () => BufferGeometry; readonly material: () => Material }>> = {
  post: { geometry: () => new BoxGeometry(1, 1, 1), material: () => new MeshStandardMaterial({ roughness: 0.5, metalness: 0.6 }) },
  tecpro: { geometry: () => new RoundedBoxGeometry(1, 1, 1, 1, 0.08), material: () => new MeshStandardMaterial({ roughness: 0.55, metalness: 0 }) },
  tyre: { geometry: tyreStack, material: () => new MeshStandardMaterial({ roughness: 0.92, metalness: 0 }) },
  water: { geometry: waterBarrier, material: () => new MeshStandardMaterial({ roughness: 0.45, metalness: 0 }) },
  bollard: { geometry: bollard, material: () => new MeshStandardMaterial({ roughness: 0.6, metalness: 0.4 }) },
  shrub: { geometry: () => new IcosahedronGeometry(0.5, 1), material: () => new MeshStandardMaterial({ roughness: 0.9, metalness: 0 }) },
};

const matrix = new Matrix4();
const position = new Vector3();
const rotation = new Quaternion();
const euler = new Euler();
const scale = new Vector3();
const compose = (x: number, y: number, z: number, yaw: number, sx: number, sy: number, sz: number) =>
  matrix.compose(position.set(x, y, z), rotation.setFromEuler(euler.set(0, yaw, 0)), scale.set(sx, sy, sz));

/** Every kind dissolves over the last 60 m before reach metres from the camera. */
export const createRoadProps = (metres: number) => {
  const root = new Group();
  const reach = { value: metres };
  const kinds = PROP_KINDS.map((kind) => {
    const geometry = SPECS[kind].geometry();
    const material = withSunVisibility(SPECS[kind].material(), 'road-props', { reach });
    return { kind, geometry, material, mesh: createChunkedMesh(geometry, material, SUN_EXTRA) };
  });
  const targets: IShadeTarget[] = [];
  let visible: Uint8Array | null = null;

  const show = (chunks: Uint8Array) => {
    visible = chunks;
    for (const { mesh } of kinds) {
      mesh.show(chunks, 1);
      mesh.mesh.visible = mesh.mesh.count > 0;
    }
  };

  return {
    root,
    reach, // metres, a uniform: set it with the tier
    /** Packs every placement, chunk by chunk in s order, and lists the shade targets in the same order. */
    finish(pieces: readonly { readonly chunk: number; readonly props: Readonly<Record<TPropKind, readonly IPlacement[]>> }[]) {
      for (const { kind, mesh } of kinds) {
        const points: number[] = [];
        for (const { chunk, props } of pieces) {
          for (const p of props[kind]) {
            mesh.add(chunk, 0, compose(p.x, p.y, p.z, p.yaw, p.sx, p.sy, p.sz), p.color, [1]);
            points.push(p.s, p.d, p.h);
          }
        }
        const packed = mesh.seal();
        root.add(mesh.mesh);
        if (packed.count > 0) {
          targets.push({ points: Float32Array.from(points), out: packed.extras[0], ground: false, done: () => visible && show(visible) });
        }
      }
    },
    show,
    targets,
    dispose() {
      for (const { geometry, material, mesh } of kinds) {
        mesh.dispose();
        geometry.dispose();
        material.dispose();
      }
    },
  };
};

const LAMP_OFF = new Color('#2a0606');
const LAMP_ON = new Color().setRGB(6, 0.25, 0.15);
const PANEL_COLORS: Readonly<Record<TPanelSignal, Color>> = {
  none: new Color('#1a1c1e'),
  green: new Color().setRGB(0.2, 3, 0.4),
  purple: new Color().setRGB(2, 0.3, 3),
};

/** The start lamps and the light panels' screens, drawn unlit in one material. */
export const createSignals = (layout: TRoadLayout, glow: MeshBasicMaterial) => {
  const faces = (geometry: BufferGeometry, list: readonly IFace[], color: Color) => {
    const mesh = new InstancedMesh(geometry, glow, list.length);
    list.forEach((face, k) => {
      mesh.setMatrixAt(k, compose(face.x, face.y, face.z, face.yaw, 1, 1, 1));
      mesh.setColorAt(k, color);
    });
    mesh.computeBoundingSphere();
    return mesh;
  };
  const lamps = faces(new CircleGeometry(0.17, 20), layout.lamps(), LAMP_OFF);
  const panels = faces(new PlaneGeometry(PANEL_FACE.width, PANEL_FACE.height), layout.panelFaces, PANEL_COLORS.none);
  const root = new Group();
  root.add(lamps, panels);
  const paint = (mesh: InstancedMesh, color: (k: number) => Color) => {
    for (let k = 0; k < mesh.count; k++) mesh.setColorAt(k, color(k));
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  };
  return {
    root,
    /** 0..5 pods lit from the left, -1 all dark after lights out. */
    setStartLights: (lit: number) => paint(lamps, (k) => (Math.floor(k / 2) < lit ? LAMP_ON : LAMP_OFF)),
    signal: (kind: TPanelSignal) => paint(panels, () => PANEL_COLORS[kind]),
    dispose() {
      for (const mesh of [lamps, panels]) {
        mesh.geometry.dispose();
        mesh.dispose();
      }
    },
  };
};
