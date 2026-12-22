// What the bodywork hides, built only for the take-apart: the fuel cell and battery behind the driver, the V6 with its
// covers, plenum and exhausts, the turbo in its V, the electric motor on its flank, the gearbox with its casing, and the
// radiators in the sidepods. Car space, metres, as src/race/car. Shapes follow the published layout, not a real engine.
import { CatmullRomCurve3, CylinderGeometry, Group, LatheGeometry, Mesh, MeshPhysicalMaterial, MeshStandardMaterial, TorusGeometry, TubeGeometry, Vector2, Vector3, type BufferGeometry, type Material } from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

export type TInternal = 'cell' | 'engine' | 'turbo' | 'gearbox' | 'radiatorLeft' | 'radiatorRight';

export interface IInternals {
  readonly root: Group;
  readonly parts: Readonly<Record<TInternal, Group>>;
  dispose(): void;
}

export const createInternals = (): IInternals => {
  const metal = {
    cast: new MeshStandardMaterial({ color: 0x8c9096, metalness: 0.9, roughness: 0.42 }),
    dark: new MeshStandardMaterial({ color: 0x2a2c31, metalness: 0.7, roughness: 0.45 }),
    cover: new MeshPhysicalMaterial({ color: 0x14205c, metalness: 0.3, roughness: 0.35, clearcoat: 1, clearcoatRoughness: 0.08 }),
    carbon: new MeshPhysicalMaterial({ color: 0x15161a, roughness: 0.5, clearcoat: 0.5, clearcoatRoughness: 0.25 }),
    // Inconel turned straw and violet by heat
    hot: new MeshPhysicalMaterial({ color: 0xb58a5e, metalness: 1, roughness: 0.3, iridescence: 0.25, iridescenceIOR: 1.6, iridescenceThicknessRange: [180, 320] }),
    gold: new MeshStandardMaterial({ color: 0xd9a63f, metalness: 1, roughness: 0.32 }),
    orange: new MeshStandardMaterial({ color: 0xf27a12, roughness: 0.55 }), // high voltage cable
    core: new MeshStandardMaterial({ color: 0x55585e, metalness: 0.8, roughness: 0.6 }),
    steel: new MeshStandardMaterial({ color: 0xc8ccd2, metalness: 1, roughness: 0.25 }),
    red: new MeshStandardMaterial({ color: 0xc4121f, roughness: 0.5 }),
  };
  const geometries: BufferGeometry[] = [];
  const root = new Group();
  const part = () => {
    const group = new Group();
    root.add(group);
    return group;
  };
  const parts = { cell: part(), engine: part(), turbo: part(), gearbox: part(), radiatorLeft: part(), radiatorRight: part() };
  const add = (group: Group, geometry: BufferGeometry, material: Material, x = 0, y = 0, z = 0) => {
    geometries.push(geometry);
    const mesh = new Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
    return mesh;
  };
  const box = (w: number, h: number, d: number, r = 0.012) => new RoundedBoxGeometry(w, h, d, 3, r);
  const along = (r0: number, r1: number, length: number, turns = 28) => new CylinderGeometry(r1, r0, length, turns).rotateX(Math.PI / 2);
  const across = (r: number, length: number, turns = 28) => new CylinderGeometry(r, r, length, turns).rotateZ(Math.PI / 2);
  const pipe = (points: readonly (readonly [number, number, number])[], r: number) =>
    new TubeGeometry(new CatmullRomCurve3(points.map(([x, y, z]) => new Vector3(x, y, z)), false, 'centripetal'), 40, r, 14);

  // the fuel cell over the battery, against the driver's back
  add(parts.cell, box(0.52, 0.34, 0.36, 0.05), metal.carbon, 0, 0.43, 0.36);
  add(parts.cell, box(0.46, 0.13, 0.4, 0.02), metal.dark, 0, 0.16, 0.38);
  for (let i = 0; i < 6; i++) add(parts.cell, box(0.42, 0.01, 0.045, 0.004), metal.cast, 0, 0.231, 0.21 + i * 0.066);
  add(parts.cell, box(0.16, 0.012, 0.1, 0.005), metal.orange, 0.1, 0.232, 0.38);
  add(parts.cell, new CylinderGeometry(0.035, 0.035, 0.03, 24), metal.red, -0.12, 0.61, 0.36);

  // the block: crankcase, two banks of three at 45 degrees either side, a cover on each and the plenum between
  add(parts.engine, box(0.3, 0.2, 0.52, 0.03), metal.cast, 0, 0.21, 0.86);
  add(parts.engine, box(0.36, 0.05, 0.54, 0.012), metal.dark, 0, 0.1, 0.86);
  for (const side of [-1, 1]) {
    const bank = new Group();
    bank.position.set(side * 0.1, 0.3, 0.86);
    bank.rotation.z = -side * 0.78;
    parts.engine.add(bank);
    add(bank, box(0.17, 0.2, 0.5, 0.02), metal.cast, 0, 0.09, 0);
    add(bank, box(0.18, 0.06, 0.52, 0.026), metal.cover, 0, 0.215, 0);
    for (let k = -1; k <= 1; k++) {
      add(bank, new CylinderGeometry(0.02, 0.02, 0.03, 18), metal.gold, 0, 0.25, k * 0.155);
      for (const w of [-0.075, 0.075]) add(bank, new CylinderGeometry(0.007, 0.007, 0.02, 10), metal.steel, w, 0.245, k * 0.155 + 0.07);
      // the headers sweep out, down and back into one collector a side
      const z = 0.86 + k * 0.155;
      add(parts.engine, pipe([[side * 0.24, 0.33, z], [side * 0.33, 0.3, z + 0.02], [side * 0.35, 0.24, z + 0.1], [side * 0.3, 0.27, 1.17], [side * 0.2, 0.36, 1.25]], 0.021), metal.hot);
    }
  }
  add(parts.engine, new RoundedBoxGeometry(0.17, 0.1, 0.46, 5, 0.045), metal.carbon, 0, 0.49, 0.84);
  for (let k = -1; k <= 1; k++) for (const side of [-1, 1]) add(parts.engine, pipe([[side * 0.05, 0.47, 0.84 + k * 0.15], [side * 0.1, 0.45, 0.84 + k * 0.15], [side * 0.13, 0.4, 0.84 + k * 0.15]], 0.022), metal.dark);
  // the 350 kW motor low on the left, fed by the orange cables from the battery
  add(parts.engine, along(0.075, 0.075, 0.26), metal.steel, -0.23, 0.17, 0.76);
  add(parts.engine, along(0.08, 0.08, 0.03), metal.dark, -0.23, 0.17, 0.88);
  for (let i = 0; i < 3; i++) add(parts.engine, pipe([[-0.23 + i * 0.03, 0.25, 0.7], [-0.22 + i * 0.03, 0.31, 0.62], [-0.16 + i * 0.03, 0.27, 0.56]], 0.009), metal.orange);
  add(parts.engine, new TorusGeometry(0.09, 0.012, 10, 40), metal.dark, 0, 0.2, 0.585);

  // the turbo: compressor and turbine housings on one shaft, the tailpipe behind
  const snail = (material: Material, z: number, turn: number) => {
    const housing = add(parts.turbo, new TorusGeometry(0.075, 0.036, 18, 48), material, 0, 0.42, z);
    housing.rotation.z = turn;
    add(parts.turbo, along(0.062, 0.05, 0.06), material, 0, 0.42, z);
  };
  snail(metal.cast, 1.2, 0);
  snail(metal.hot, 1.36, 1);
  add(parts.turbo, along(0.03, 0.03, 0.2), metal.steel, 0, 0.42, 1.28);
  add(parts.turbo, pipe([[0, 0.42, 1.38], [0, 0.44, 1.5], [0, 0.453, 1.7], [0, 0.453, 1.92]], 0.05), metal.hot);
  add(parts.turbo, pipe([[0.075, 0.46, 1.2], [0.16, 0.5, 1.1], [0.2, 0.42, 0.98], [0.26, 0.34, 0.8]], 0.032), metal.carbon);

  // the gearbox: a carbon case tapering back, with the differential and drive flanges across the rear axle
  const casing = new LatheGeometry([[0, 0], [0.15, 0], [0.165, 0.03], [0.15, 0.06], [0.14, 0.3], [0.12, 0.5], [0.1, 0.66], [0.07, 0.72], [0, 0.73]].map(([r, h]) => new Vector2(r, h)), 40);
  casing.rotateX(Math.PI / 2).scale(1, 1.05, 1);
  add(parts.gearbox, casing, metal.carbon, 0, 0.26, 1.16);
  add(parts.gearbox, across(0.1, 0.2), metal.cast, 0, 0.29, 1.7);
  for (const side of [-1, 1]) {
    add(parts.gearbox, across(0.045, 0.06), metal.steel, side * 0.13, 0.33, 1.7);
    add(parts.gearbox, across(0.018, 0.34), metal.dark, side * 0.3, 0.335, 1.7);
    for (let k = 0; k < 6; k++) add(parts.gearbox, new CylinderGeometry(0.008, 0.008, 0.03, 10).rotateX(Math.PI / 2), metal.steel, side * 0.155 * Math.cos(k * 0.52 - 1.3), 0.26 + 0.16 * Math.sin(k * 0.52 - 1.3), 1.2);
  }
  add(parts.gearbox, box(0.1, 0.06, 0.18, 0.015), metal.dark, 0, 0.44, 1.5);

  // a finned core laid back in each sidepod, with its end tanks and hoses
  for (const side of [-1, 1]) {
    const group = side < 0 ? parts.radiatorLeft : parts.radiatorRight;
    const lean = new Group();
    lean.position.set(side * 0.5, 0.32, 0.12);
    lean.rotation.set(-0.62, side * 0.18, 0);
    group.add(lean);
    add(lean, box(0.32, 0.5, 0.05, 0.008), metal.core);
    for (let i = 0; i < 17; i++) add(lean, box(0.31, 0.006, 0.062, 0.002), metal.steel, 0, -0.23 + i * 0.0287, 0);
    for (const x of [-0.17, 0.17]) add(lean, box(0.035, 0.51, 0.07, 0.014), metal.dark, x, 0, 0);
    add(group, pipe([[side * 0.36, 0.45, 0.22], [side * 0.3, 0.42, 0.42], [side * 0.22, 0.34, 0.62]], 0.022), metal.dark);
  }
  return {
    root,
    parts,
    dispose() {
      for (const geometry of geometries) geometry.dispose();
      for (const material of Object.values(metal)) material.dispose();
    },
  };
};
