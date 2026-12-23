// Takes the built RB22 to pieces. The game merges the car into one mesh per material, which is right for racing and
// useless for a take-apart, so this reads the merged meshes back: vertices joined by triangles are one built piece, each
// piece is named by where it sits and what it is painted as, and every vertex learns its component. A few lines added to
// each material's shader then move the components, so nothing is rebuilt per frame and the game's own car never changes.
import { BufferAttribute, Mesh, Vector3, type BufferGeometry, type Group, type IUniform, type Material, type Object3D } from 'three';
import { CAR_MASK } from '../../race/car/materials';
import { PART } from '../../race/car/parts';

export const COMPONENTS = ['chassis', 'nose', 'frontWing', 'halo', 'cover', 'podLeft', 'podRight', 'floor', 'rearWing', 'tail', 'wheelFL', 'wheelFR', 'wheelRL', 'wheelRR', 'front', 'rear'] as const;
export type TComponent = (typeof COMPONENTS)[number];

const id = (name: TComponent) => COMPONENTS.indexOf(name);
const WHEELS = [id('wheelFL'), id('wheelFR'), id('wheelRL'), id('wheelRR')];
const NOSE_CUT = -1.95; // the bulkhead the nose cone bolts to, just ahead of the front axle
const TUB_END = 0.2; // the carbon tub stops at the driver's back: behind it the hull is engine cover

interface IPiece {
  readonly min: Vector3;
  readonly max: Vector3;
  part: number; // its livery family, -1 on meshes without one
  skinned: boolean; // suspension
  readonly lamp: boolean;
}

/** Union by shared vertices: the root vertex of every vertex's piece. */
const piecesOf = (index: ArrayLike<number>, count: number) => {
  const root = new Uint32Array(count);
  for (let i = 0; i < count; i++) root[i] = i;
  const find = (i: number) => {
    while (root[i] !== i) {
      root[i] = root[root[i]];
      i = root[i];
    }
    return i;
  };
  for (let t = 0; t < index.length; t += 3) {
    const a = find(index[t]);
    root[find(index[t + 1])] = a;
    root[find(index[t + 2])] = a;
  }
  for (let i = 0; i < count; i++) root[i] = find(i);
  return root;
};

/** Which component a painted, carbon, lamp or glass piece belongs to; null leaves it to each triangle's own place. */
const nameOf = (p: IPiece): TComponent | null => {
  const x = (p.min.x + p.max.x) / 2;
  const y = (p.min.y + p.max.y) / 2;
  const z = (p.min.z + p.max.z) / 2;
  const long = p.max.z - p.min.z;
  const side = x < 0 ? 'podLeft' : 'podRight';
  if (p.skinned) return z < 0 ? 'front' : 'rear';
  if (p.lamp) return z < 1.5 ? side : Math.abs(x) > 0.3 ? 'rearWing' : 'tail';
  if (p.part === PART.halo) return 'halo';
  if (p.part === PART.frontPlate) return 'frontWing';
  if (p.part === PART.rearPlate) return 'rearWing';
  if (p.part === PART.tcam) return 'cover';
  if (p.part === PART.suit || p.part === PART.interior) return z > 1.4 ? 'tail' : 'chassis';
  if (z > 1.72 && (y > 0.42 || Math.abs(x) > 0.3) && p.max.y > 0.4) return 'rearWing';
  if (z < -1.98 && p.part !== PART.body) return 'frontWing';
  if (p.max.y < 0.24 || (z > 1.5 && p.max.y < 0.4)) return 'floor';
  if (Math.abs(x) > 0.18 && z > -1 && z < 1.6) return side;
  if (p.part === PART.body && z > 0 && y > 0.4) return 'cover';
  if (p.part === PART.body && long > 0.05) return null;
  return z > 1.6 ? 'tail' : 'chassis';
};

const split = (geometry: BufferGeometry) => {
  const position = geometry.getAttribute('position');
  const index = geometry.index;
  if (!index) return;
  const count = position.count;
  const component = new Float32Array(count);
  const corner = geometry.getAttribute('aCorner');
  if (geometry.hasAttribute('aTag') || geometry.hasAttribute('aGlow')) {
    for (let i = 0; i < count; i++) component[i] = WHEELS[Math.round(corner.getX(i))];
    geometry.setAttribute('aApart', new BufferAttribute(component, 1));
    return;
  }
  const family = geometry.getAttribute('aPart');
  const weight = geometry.getAttribute('aT');
  const root = piecesOf(index.array, count);
  const pieces = new Map<number, IPiece>();
  const at = new Vector3();
  for (let i = 0; i < count; i++) {
    let piece = pieces.get(root[i]);
    if (!piece) {
      piece = { min: new Vector3(Infinity, Infinity, Infinity), max: new Vector3(-Infinity, -Infinity, -Infinity), part: family ? Math.round(family.getX(i)) : -1, skinned: false, lamp: geometry.hasAttribute('aLight') };
      pieces.set(root[i], piece);
    }
    at.fromBufferAttribute(position, i);
    piece.min.min(at);
    piece.max.max(at);
    if (weight && weight.getX(i) > 0.01) piece.skinned = true;
  }
  const names = new Map([...pieces].map(([key, piece]) => [key, nameOf(piece)]));
  for (let i = 0; i < count; i++) {
    const name = names.get(root[i]) ?? null;
    component[i] = id(name ?? (position.getZ(i) < NOSE_CUT ? 'nose' : position.getZ(i) > TUB_END ? 'cover' : 'chassis'));
  }
  geometry.setAttribute('aApart', new BufferAttribute(component, 1));

  // a hull triangle across a cut would stretch as the two sides part: its strays get their own copies
  const triangles = index.array;
  const extra: number[] = [];
  const next = Uint32Array.from(triangles);
  for (let t = 0; t < next.length; t += 3) {
    const own = component[next[t]];
    for (let k = 1; k < 3; k++) {
      if (component[next[t + k]] === own) continue;
      extra.push(next[t + k], own);
      next[t + k] = count + extra.length / 2 - 1;
    }
  }
  if (extra.length === 0) return;
  const added = extra.length / 2;
  for (const [name, attribute] of Object.entries(geometry.attributes)) {
    const { itemSize, array } = attribute as BufferAttribute;
    const grown = new (array.constructor as new (length: number) => typeof array)((count + added) * itemSize);
    grown.set(array);
    for (let e = 0; e < added; e++) {
      for (let k = 0; k < itemSize; k++) grown[(count + e) * itemSize + k] = name === 'aApart' ? extra[e * 2 + 1] : array[extra[e * 2] * itemSize + k];
    }
    geometry.setAttribute(name, new BufferAttribute(grown, itemSize, (attribute as BufferAttribute).normalized));
  }
  geometry.setIndex(new BufferAttribute(next, 1));
};

/** Adds the component offsets to a material's vertex shader, after every edit the car makes to it. */
const move = (material: Material, offsets: IUniform<Vector3[]>) => {
  const before = material.onBeforeCompile.bind(material);
  const key = material.customProgramCacheKey.bind(material);
  material.onBeforeCompile = (shader, renderer) => {
    before(shader, renderer);
    shader.uniforms.uApart = offsets;
    // this page's canvas shows through where alpha is 0, and it has no motion blur to mask
    shader.fragmentShader = shader.fragmentShader.replace(CAR_MASK, '');
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nuniform vec3 uApart[ ${COMPONENTS.length} ];\nattribute float aApart;`)
      .replace('#include <project_vertex>', 'transformed += uApart[ int( aApart + 0.5 ) ];\n#include <project_vertex>');
  };
  material.customProgramCacheKey = () => `${key()} apart`;
};

export interface ISplitCar {
  /** Each component's offset in metres, car space, in COMPONENTS order; write in place. */
  readonly offsets: readonly Vector3[];
  /** The driver's helmet and the steering wheel, which are scene objects of their own. */
  readonly helmet: Object3D | undefined;
  readonly wheel: Object3D | undefined;
  readonly shadows: readonly Object3D[]; // what lies on the ground under the assembled car
}

/** Runs once after the car's build jobs and before its materials compile. */
export const splitCar = (root: Group | Object3D): ISplitCar => {
  const offsets: IUniform<Vector3[]> = { value: COMPONENTS.map(() => new Vector3()) };
  const seen = new Set<Material>();
  const shadows: Object3D[] = [];
  root.traverse((o) => {
    if (!(o instanceof Mesh)) return;
    for (let up: Object3D | null = o.parent; up; up = up.parent) if (up.name === 'helmet' || up.name === 'steering wheel') return;
    const mesh = o as Mesh<BufferGeometry, Material>;
    const { attributes } = mesh.geometry;
    if (!attributes.normal || Object.keys(attributes).length < 2) return;
    // the contact shadow is a flat plane with a texture; everything the car is made of carries more or no uvs
    if ((mesh.material as { map?: unknown }).map && !attributes.aTag) {
      shadows.push(mesh);
      return;
    }
    split(mesh.geometry);
    if (!mesh.geometry.hasAttribute('aApart')) return;
    mesh.frustumCulled = false; // the parts leave the bounds the merged mesh was measured with
    if (!seen.has(mesh.material)) {
      seen.add(mesh.material);
      move(mesh.material, offsets);
    }
  });
  return { offsets: offsets.value, helmet: root.getObjectByName('helmet'), wheel: root.getObjectByName('steering wheel'), shadows };
};
