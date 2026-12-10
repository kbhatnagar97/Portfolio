// The car lab's stand in for the world: a straight night road down -Z with a twelve car grid, concrete barriers,
// floodlights on poles and a few neon signs, and a straight ITrack to match, so the car, the rivals and the camera
// can be judged without the world builder's scene.
import {
  BoxGeometry,
  Color,
  DirectionalLight,
  DoubleSide,
  FogExp2,
  HemisphereLight,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  PMREMGenerator,
  PointLight,
  Scene,
} from 'three';
import type { BufferGeometry, Material, WebGLRenderer } from 'three';
import type { ICorner, ITrack, ITrackSample, TSectorIndex } from '../contracts';

const LENGTH = 3000;
const HALF_ROAD = 7.5;
const WALL = 9;
export const POLE_S = 300; // pole's s; the grid runs back from it in 8 m steps
const GRID_STEP = 8;
const GRID_D = 2.4;

/** A straight track: s runs down -Z from the origin, d to the driver's left, which is -X. */
const straightTrack = (): ITrack => {
  const count = LENGTH;
  const filled = (value: number) => new Float32Array(count).fill(value);
  const z = new Float32Array(count);
  for (let s = 0; s < count; s++) z[s] = -s;
  const wrap = (s: number) => ((s % LENGTH) + LENGTH) % LENGTH;
  const corner: ICorner = {
    id: 'lab',
    label: 'T1',
    name: 'T1',
    turns: [1],
    markerS: LENGTH - 1,
    apexS: null,
    apexKmh: null,
    brakeS: null,
    zoneFrom: LENGTH - 60,
    zoneTo: LENGTH - 1,
    sector: 2,
  };
  const sector = (index: TSectorIndex) => ({ index, name: `Sector ${index + 1}`, from: (index * LENGTH) / 3, to: ((index + 1) * LENGTH) / 3 });
  return {
    length: LENGTH,
    tables: {
      count,
      x: filled(0),
      y: filled(0),
      z,
      heading: filled(0),
      curvature: filled(0),
      grade: filled(0),
      edgeLeft: filled(HALF_ROAD),
      edgeRight: filled(HALF_ROAD),
      wallLeft: filled(WALL),
      wallRight: filled(WALL),
      kerbLeft: new Uint8Array(count),
      kerbRight: new Uint8Array(count),
      line: filled(0),
      grip: filled(1),
      straight: new Uint8Array(count).fill(1),
    },
    sectors: [sector(0), sector(1), sector(2)],
    corners: [corner],
    sections: [],
    straights: [{ id: 'lab', from: 0, to: LENGTH, overtake: false, name: 'the straight' }],
    landmarks: [],
    grid: Array.from({ length: 12 }, (_, i) => POLE_S - GRID_STEP * i),
    gridD: Array.from({ length: 12 }, (_, i) => (i % 2 === 0 ? GRID_D : -GRID_D)),
    wrap,
    delta: (from, to) => wrap(to - from + LENGTH / 2) - LENGTH / 2,
    sample(s, out: ITrackSample) {
      out.s = wrap(s);
      out.position.set(0, 0, -out.s);
      out.tangent.set(0, 0, -1);
      out.left.set(-1, 0, 0);
      out.up.set(0, 1, 0);
      out.heading = 0;
      out.curvature = 0;
      out.grade = 0;
      out.edgeLeft = HALF_ROAD;
      out.edgeRight = HALF_ROAD;
      out.wallLeft = WALL;
      out.wallRight = WALL;
      out.line = 0;
      out.grip = 1;
      out.sector = 0;
      return out;
    },
    toWorld: (s, d, out) => out.set(-d, 0, -s),
    project(p, _hint, out) {
      out.s = wrap(-p.z);
      out.d = -p.x;
      out.height = p.y;
      return out;
    },
    cornerAt: () => null,
    nextCorner: () => corner,
  };
};

export interface ILabStage {
  readonly scene: Scene;
  readonly track: ITrack;
  dispose(): void;
}

const NEON = [0xff2bd6, 0x22e4ff, 0xffb020, 0x8a5cff];

export const createLabStage = (renderer: WebGLRenderer): ILabStage => {
  const scene = new Scene();
  scene.background = new Color(0x04060c);
  scene.fog = new FogExp2(0x070a12, 0.0035);
  const geometries: BufferGeometry[] = [];
  const materials: Material[] = [];
  const add = (geometry: BufferGeometry, material: Material, shadow = false) => {
    geometries.push(geometry);
    if (!materials.includes(material)) materials.push(material);
    const mesh = new Mesh(geometry, material);
    mesh.receiveShadow = shadow;
    scene.add(mesh);
    return mesh;
  };

  const from = POLE_S + 200;
  const to = POLE_S - 400;
  add(new PlaneGeometry(2 * WALL, from - to).rotateX(-Math.PI / 2).translate(0, 0, -(from + to) / 2), new MeshStandardMaterial({ color: 0x1d1e22, roughness: 0.86 }), true);
  const paint = new MeshStandardMaterial({ color: 0xd8dadc, roughness: 0.6 });
  for (const x of [-HALF_ROAD, HALF_ROAD]) add(new PlaneGeometry(0.15, from - to).rotateX(-Math.PI / 2).translate(x, 0.004, -(from + to) / 2), paint);
  for (let i = 0; i < 12; i++) {
    const s = POLE_S - GRID_STEP * i;
    const x = -(i % 2 === 0 ? GRID_D : -GRID_D);
    add(new PlaneGeometry(1.4, 0.12).rotateX(-Math.PI / 2).translate(x, 0.004, -s - 3.2), paint);
  }
  add(new PlaneGeometry(2 * HALF_ROAD, 0.5).rotateX(-Math.PI / 2).translate(0, 0.004, -(POLE_S + 8)), paint);
  const concrete = new MeshStandardMaterial({ color: 0x6b6d72, roughness: 0.9 });
  for (const x of [-WALL - 0.3, WALL + 0.3]) add(new BoxGeometry(0.6, 1.0, from - to).translate(x, 0.5, -(from + to) / 2), concrete, true);

  // floodlights: a warm lamp head on a pole every 40 m, alternating sides
  const head = new MeshBasicMaterial({ color: new Color(6, 5.6, 4.8) });
  const pole = new MeshStandardMaterial({ color: 0x2a2c30, roughness: 0.7 });
  for (let s = to + 20, i = 0; s < from; s += 40, i++) {
    const side = i % 2 === 0 ? 1 : -1;
    const x = side * (WALL + 1.2);
    add(new BoxGeometry(0.25, 12, 0.25).translate(x, 6, -s), pole);
    add(new BoxGeometry(1.6, 0.25, 0.8).translate(x - side * 0.6, 12, -s), head);
    if (Math.abs(s - POLE_S) < 160) {
      const lamp = new PointLight(0xffe2c0, 900, 0, 2);
      lamp.position.set(x - side * 0.6, 11.7, -s);
      scene.add(lamp);
    }
  }
  // neon signs behind the barriers, for the clear coat to catch
  NEON.forEach((hex, i) => {
    const side = i % 2 === 0 ? -1 : 1;
    const glow = new MeshBasicMaterial({ color: new Color(hex).multiplyScalar(4) });
    add(new BoxGeometry(0.3, 1.2, 14).translate(side * (WALL + 4), 4 + i, -(POLE_S - 60 * i)), glow);
  });

  // the key light the car's light patch scales, standing in for the floodlight pool's main lamp
  const key = new DirectionalLight(0xffe8d0, 2.2);
  key.position.set(8, 20, -POLE_S + 30);
  key.target.position.set(0, 0, -POLE_S + 40);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  Object.assign(key.shadow.camera, { left: -30, right: 30, top: 70, bottom: -70, near: 1, far: 80 });
  scene.add(key, key.target, new HemisphereLight(0x23304f, 0x0b0b0d, 0.7));

  // reflections: a dark room with bright lamp cards and neon strips
  const room = new Scene();
  room.background = new Color(0x020308);
  const card = (hex: number, scale: number, w: number, h: number, x: number, y: number, z: number) => {
    const mesh = new Mesh(new PlaneGeometry(w, h), new MeshBasicMaterial({ color: new Color(hex).multiplyScalar(scale), side: DoubleSide }));
    mesh.position.set(x, y, z);
    mesh.lookAt(0, 0, 0);
    room.add(mesh);
  };
  for (let i = 0; i < 6; i++) card(0xfff0dc, 12, 2.5, 1.2, Math.cos(i) * 12, 9, Math.sin(i) * 12);
  NEON.forEach((hex, i) => card(hex, 5, 6, 0.4, Math.cos(i * 1.7) * 14, 3, Math.sin(i * 1.7) * 14));
  const pmrem = new PMREMGenerator(renderer);
  const environment = pmrem.fromScene(room, 0.02);
  scene.environment = environment.texture;
  room.traverse((object) => {
    if (object instanceof Mesh) {
      object.geometry.dispose();
      (object.material as Material).dispose();
    }
  });
  pmrem.dispose();

  return {
    scene,
    track: straightTrack(),
    dispose() {
      for (const geometry of geometries) geometry.dispose();
      for (const material of materials) material.dispose();
      environment.dispose();
    },
  };
};
