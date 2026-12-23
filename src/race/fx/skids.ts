// The black lines a sliding or locked tyre leaves: ribbons laid on the road from a ring of quads, so the oldest marks
// make way for new ones and a whole race costs one draw.
import { BufferAttribute, BufferGeometry, DynamicDrawUsage, Mesh, MeshBasicMaterial, Vector3 } from 'three';
import { VIEW_LAYER } from '../world/surface';

const QUADS = 1400;
const STEP_M = 0.3;
const BREAK_M = 2.5; // a longer jump is a new mark
const LIFT = 0.012;

export interface ISkids {
  readonly mesh: Mesh;
  /** One tyre's contact patch this frame: strength 0 lifts the pen. across is the tyre's axle direction. */
  draw(tyre: number, at: Readonly<Vector3>, across: Readonly<Vector3>, half: number, strength: number): void;
  flush(): void;
  clear(): void;
  dispose(): void;
}

export const createSkids = (tyres: number): ISkids => {
  const position = new BufferAttribute(new Float32Array(QUADS * 12), 3).setUsage(DynamicDrawUsage);
  const colour = new BufferAttribute(new Float32Array(QUADS * 16), 4).setUsage(DynamicDrawUsage);
  const index = new Uint16Array(QUADS * 6);
  for (let q = 0; q < QUADS; q++) index.set([q * 4, q * 4 + 1, q * 4 + 2, q * 4 + 2, q * 4 + 1, q * 4 + 3], q * 6);
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', position);
  geometry.setAttribute('color', colour);
  geometry.setIndex(new BufferAttribute(index, 1));
  const material = new MeshBasicMaterial({ color: 0x020202, vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
  const mesh = new Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.layers.set(VIEW_LAYER);
  mesh.renderOrder = 1;
  const last = Array.from({ length: tyres }, () => ({ at: new Vector3(), left: new Vector3(), right: new Vector3(), strength: 0, down: false }));
  let head = 0;
  let dirty = false;
  const corner = new Vector3();
  const put = (q: number, k: number, p: Vector3, a: number) => {
    position.setXYZ(q * 4 + k, p.x, p.y, p.z);
    colour.setXYZW(q * 4 + k, 1, 1, 1, a);
  };
  return {
    mesh,
    draw(tyre, at, across, half, strength) {
      const pen = last[tyre];
      if (strength <= 0.02) {
        pen.down = false;
        return;
      }
      const jump = pen.at.distanceTo(at);
      if (pen.down && jump < STEP_M) return;
      const left = corner.copy(across).multiplyScalar(-half).add(at);
      left.y += LIFT;
      if (pen.down && jump < BREAK_M) {
        put(head, 0, pen.left, pen.strength);
        put(head, 1, pen.right, pen.strength);
        put(head, 2, left, strength);
        pen.left.copy(left);
        pen.right.copy(across).multiplyScalar(half).add(at).y += LIFT;
        put(head, 3, pen.right, strength);
        head = (head + 1) % QUADS;
        dirty = true;
      } else {
        pen.left.copy(left);
        pen.right.copy(across).multiplyScalar(half).add(at).y += LIFT;
      }
      pen.at.copy(at);
      pen.strength = strength;
      pen.down = true;
    },
    flush() {
      if (!dirty) return;
      dirty = false;
      position.needsUpdate = colour.needsUpdate = true;
    },
    clear() {
      (colour.array as Float32Array).fill(0);
      for (const pen of last) pen.down = false;
      dirty = true;
    },
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
};
