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
// the hull is one skin from nose to tail: where it comes apart, front to back, and what each stretch belongs to
const CUTS = [
  -1.95, // the bulkhead the nose cone bolts to, just ahead of the front axle
  0.2, // the driver's back: behind it the hull is engine cover
  1.78, // the end of the gearbox, which carries the crash structure and its rain light
] as const;
const STRETCHES: readonly TComponent[] = ['nose', 'chassis', 'cover', 'tail'];
const stretchAt = (z: number) => STRETCHES[CUTS.filter((cut) => z > cut).length];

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
  if (Math.abs(x) < 0.02 && z > 1.8 && p.min.y > 0.37 && p.max.y < 0.55) return 'tail'; // the tailpipe, round the bore above
  if (z > 1.72 && (y > 0.42 || Math.abs(x) > 0.3) && p.max.y > 0.4) return 'rearWing';
  if (z < -1.98 && p.part !== PART.body) return 'frontWing';
  if (p.max.y < 0.24 || (z > 1.5 && p.max.y < 0.4)) return 'floor';
  if (Math.abs(x) > 0.18 && z > -1 && z < 1.6) return side;
  if (p.part === PART.body && z > 0 && y > 0.4) return 'cover';
  if (p.part === PART.body && long > 0.05) return null;
  return z > 1.6 ? 'tail' : 'chassis';
};

/** A vertex the split adds: a share of the way from one vertex to another, or a copy where the two are the same. */
interface IAdded {
  readonly from: number;
  readonly to: number;
  readonly share: number;
}

type TTriangle = readonly [number, number, number];

const split = (geometry: BufferGeometry) => {
  const position = geometry.getAttribute('position');
  const index = geometry.index;
  if (!index) return;
  const count = position.count;
  const component = new Array<number>(count).fill(-1);
  const corner = geometry.getAttribute('aCorner');
  if (geometry.hasAttribute('aTag') || geometry.hasAttribute('aGlow')) {
    for (let i = 0; i < count; i++) component[i] = WHEELS[Math.round(corner.getX(i))];
    geometry.setAttribute('aApart', new BufferAttribute(Float32Array.from(component), 1));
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
  const triangles: number[] = [];
  let hull: TTriangle[] = [];
  for (let t = 0; t < index.count; t += 3) {
    const corners: TTriangle = [index.getX(t), index.getX(t + 1), index.getX(t + 2)];
    const name = names.get(root[corners[0]]);
    if (!name) {
      hull.push(corners);
      continue;
    }
    triangles.push(...corners);
    for (const v of corners) component[v] = id(name);
  }

  // every hull triangle across a cut is divided along it, so both sides part on a clean edge
  const added: IAdded[] = [];
  const zs = Array.from({ length: count }, (_, i) => position.getZ(i));
  const add = (from: number, to: number, share: number) => {
    added.push({ from, to, share });
    zs.push(zs[from] + (zs[to] - zs[from]) * share);
    component.push(-1);
    return zs.length - 1;
  };
  for (const cut of CUTS) {
    hull = hull.flatMap((corners): TTriangle[] => {
      const behind = corners.map((v) => zs[v] > cut);
      const alone = behind.findIndex((b, k) => b !== behind[(k + 1) % 3] && b !== behind[(k + 2) % 3]);
      if (alone < 0) return [corners];
      const [p, q, r] = [corners[alone], corners[(alone + 1) % 3], corners[(alone + 2) % 3]];
      const pq = add(p, q, (cut - zs[p]) / (zs[q] - zs[p]));
      const pr = add(p, r, (cut - zs[p]) / (zs[r] - zs[p]));
      return [[p, pq, pr], [pq, q, r], [pq, r, pr]];
    });
  }
  // a corner on a cut belongs to both sides: the second side takes a copy
  const copies = new Map<string, number>();
  for (const corners of hull) {
    const own = id(stretchAt((zs[corners[0]] + zs[corners[1]] + zs[corners[2]]) / 3));
    for (const v of corners) {
      let mine = v;
      if (component[v] !== own && component[v] !== -1) {
        const key = `${v} ${own}`;
        mine = copies.get(key) ?? add(v, v, 0);
        copies.set(key, mine);
      }
      component[mine] = own;
      triangles.push(mine);
    }
  }

  for (const [name, attribute] of Object.entries(geometry.attributes)) {
    const { itemSize, array, normalized } = attribute as BufferAttribute;
    const grown = new (array.constructor as new (length: number) => typeof array)((count + added.length) * itemSize);
    grown.set(array);
    added.forEach(({ from, to, share }, e) => {
      for (let k = 0; k < itemSize; k++) {
        const value = grown[from * itemSize + k] + (grown[to * itemSize + k] - grown[from * itemSize + k]) * share;
        grown[(count + e) * itemSize + k] = grown instanceof Float32Array ? value : Math.round(value);
      }
    });
    geometry.setAttribute(name, new BufferAttribute(grown, itemSize, normalized));
  }
  geometry.setAttribute('aApart', new BufferAttribute(Float32Array.from(component, (c) => Math.max(0, c)), 1));
  geometry.setIndex(new BufferAttribute(Uint32Array.from(triangles), 1));
};

/** This page's canvas shows through where alpha is 0, and it has no motion blur to mask: undoes the race's CAR_MASK. */
const unmask = (material: Material) => {
  const before = material.onBeforeCompile.bind(material);
  const key = material.customProgramCacheKey.bind(material);
  material.onBeforeCompile = (shader, renderer) => {
    before(shader, renderer);
    shader.fragmentShader = shader.fragmentShader.replace(CAR_MASK, '');
  };
  material.customProgramCacheKey = () => `${key()} solid`;
};

/** Adds the component offsets to a material's vertex shader, after every edit the car makes to it. */
const move = (material: Material, offsets: IUniform<Vector3[]>) => {
  const before = material.onBeforeCompile.bind(material);
  const key = material.customProgramCacheKey.bind(material);
  material.onBeforeCompile = (shader, renderer) => {
    before(shader, renderer);
    shader.uniforms.uApart = offsets;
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

/** Scene objects of their own, which no component carries. */
const APART = ['helmet', 'steering wheel', 'driver hands', 'driver arms'];

/** Runs once after the car's build jobs and before its materials compile. */
export const splitCar = (root: Group | Object3D): ISplitCar => {
  const offsets: IUniform<Vector3[]> = { value: COMPONENTS.map(() => new Vector3()) };
  const seen = new Set<Material>();
  const shadows: Object3D[] = [];
  const solid = (material: Material) => {
    if (seen.has(material)) return false;
    seen.add(material);
    unmask(material);
    return true;
  };
  root.traverse((o) => {
    if (!(o instanceof Mesh)) return;
    const mesh = o as Mesh<BufferGeometry, Material>;
    for (let up: Object3D | null = o.parent; up; up = up.parent) {
      if (!APART.includes(up.name)) continue;
      for (const material of [mesh.material].flat()) solid(material);
      return;
    }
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
    if (solid(mesh.material)) move(mesh.material, offsets);
  });
  return { offsets: offsets.value, helmet: root.getObjectByName('helmet'), wheel: root.getObjectByName('steering wheel'), shadows };
};
