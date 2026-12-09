// The lamps that signal: five pairs of start lights on the gantry and the 21 marshal light panels, unlit and instanced.
import { CircleGeometry, Color, Euler, Group, InstancedMesh, Matrix4, PlaneGeometry, Quaternion, Vector3, type BufferGeometry, type MeshBasicMaterial } from 'three';
import type { TPanelSignal } from '../../contracts';
import { PANEL_FACE, type IFace, type TRoadLayout } from './layout';

// kept low: brighter, the tone mapping turns the red lamps orange and the panels pale
const LAMP_OFF = new Color('#2a0606');
const LAMP_ON = new Color().setRGB(1.4, 0.015, 0.01);
const PANEL_COLORS: Readonly<Record<TPanelSignal, Color>> = {
  none: new Color('#1a1c1e'),
  green: new Color().setRGB(0.02, 0.9, 0.12),
  purple: new Color().setRGB(0.75, 0.04, 1.1),
};

const matrix = new Matrix4();
const position = new Vector3();
const rotation = new Quaternion();
const euler = new Euler();
const unit = new Vector3(1, 1, 1);

export const createSignals = (layout: TRoadLayout, glow: MeshBasicMaterial) => {
  const faces = (geometry: BufferGeometry, list: readonly IFace[], color: Color) => {
    const mesh = new InstancedMesh(geometry, glow, list.length);
    list.forEach((face, k) => {
      mesh.setMatrixAt(k, matrix.compose(position.set(face.x, face.y, face.z), rotation.setFromEuler(euler.set(0, face.yaw, 0)), unit));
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
