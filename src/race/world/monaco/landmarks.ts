// The places a viewer recognises (monaco.md 5): hero buildings, grandstands, the pool, the harbour with its yachts,
// the palace on the Rock, and the planting and street furniture along the lap. Layout jobs place everything and
// reserve its ground so the generic city keeps off; finish jobs bake sunlight into every vertex and instance once
// the shade grid exists, then build one merged mesh per material plus a far copy of the facades.
import { Group, Mesh, MeshStandardMaterial, Vector3, type BufferGeometry } from 'three';
import type { IBuildJob, ITrack } from '../../contracts';
import type { ICanvasTexture } from '../canvas';
import type { IChunkSet } from './chunks';
import type { IFacades } from './facade';
import type { IFarBand } from '../far';
import { HARBOUR } from './harbour';
import { slicedJobs } from '../jobs';
import { HEROES } from './heroes';
import { createKit, type IKit } from './kit';
import { PLANTING } from './planting';
import { layMasonry } from './masonry';
import { RETAINING } from './retaining';
import { createProps } from './props';
import type { IShade } from './shade';
import type { ISite } from './site';
import { withSunVisibility } from './sun';

export interface ILandmarksDeps {
  readonly track: ITrack;
  readonly site: ISite;
  readonly shade: IShade;
  readonly facades: IFacades;
  readonly chunks: IChunkSet;
  readonly reach: { value: number };
  readonly band: IFarBand;
  readonly anisotropy: number;
  readonly maxTexture: number;
}

export interface ILandmarks {
  readonly root: Group; // main scene: merged meshes, their far copy in the band, and the props
  isReserved(x: number, z: number): boolean;
  isGarden(x: number, z: number): boolean;
  layoutJobs(): IBuildJob[];
  finishJobs(): IBuildJob[];
  show(visible: Uint8Array, density: number): void;
  readonly canvases: readonly ICanvasTexture[];
  dispose(): void;
}

export interface IPlacement {
  readonly label: string; // the load job's label
  readonly place: (kit: IKit) => void;
}

const labelled = (label: string, places: readonly ((kit: IKit) => void)[]): IPlacement[] => places.map((place) => ({ label, place }));

/** Everything the landmarks lay out, in placement order, one load job each. */
export const PLACEMENTS: readonly IPlacement[] = [
  ...labelled('landmarks', HEROES),
  ...labelled('harbour', HARBOUR),
  ...labelled('retaining walls', RETAINING),
  ...labelled('trees', PLANTING),
];

const SUN_PROBE_OFFSET = 0.3; // metres off the surface, so a wall does not shade itself

export const createLandmarks = (deps: ILandmarksDeps): ILandmarks => {
  const { site, shade, facades, chunks, reach, band } = deps;
  const root = new Group();
  const props = createProps({ site, shade, chunks, reach, anisotropy: deps.anisotropy, maxTexture: deps.maxTexture });
  root.add(props.root);
  const { kit, builders, starts, isReserved, isGarden } = createKit({ track: deps.track, site, shade, props });

  // finished geometry and meshes
  const materials = {
    matte: withSunVisibility(new MeshStandardMaterial({ vertexColors: true, roughness: 0.82, metalness: 0 }), 'landmark-matte', { reach, then: layMasonry }),
    gloss: withSunVisibility(new MeshStandardMaterial({ vertexColors: true, roughness: 0.12, metalness: 0 }), 'landmark-gloss', { reach }),
  };
  type TPart = keyof typeof builders;
  const geometries: Partial<Record<TPart, BufferGeometry>> = {};
  const part = (name: TPart) => geometries[name]!;

  // sunlight at every vertex, a little off the surface along its normal
  const probe = new Vector3();
  const bake = (geometry: BufferGeometry, name: string, component: number, from: number, to: number) => {
    const position = geometry.getAttribute('position');
    const normal = geometry.getAttribute('normal');
    const target = geometry.getAttribute(name);
    const values = target.array as Float32Array;
    for (let i = from; i < to; i++) {
      probe.set(position.getX(i), position.getY(i), position.getZ(i));
      probe.x += normal.getX(i) * SUN_PROBE_OFFSET;
      probe.y += normal.getY(i) * SUN_PROBE_OFFSET + 0.05;
      probe.z += normal.getZ(i) * SUN_PROBE_OFFSET;
      values[i * target.itemSize + component] = shade.visibility(probe.x, probe.y, probe.z);
    }
  };
  const bakeJobs = (pick: () => BufferGeometry, name: string, component: number, slices: number): IBuildJob[] =>
    slicedJobs('landmarks', slices, () => pick().getAttribute('position').count, (from, to) => bake(pick(), name, component, from, to));

  // each landmark's bounding sphere, so its far copy collapses as a whole
  const bounds = () => {
    const geometry = part('facade');
    const position = geometry.getAttribute('position');
    const values = geometry.getAttribute('aBounds').array as Float32Array;
    const ends = [...starts.slice(1), position.count];
    starts.forEach((from, k) => {
      const to = ends[k];
      const min = new Vector3(Infinity, Infinity, Infinity);
      const max = new Vector3(-Infinity, -Infinity, -Infinity);
      for (let i = from; i < to; i++) {
        probe.set(position.getX(i), position.getY(i), position.getZ(i));
        min.min(probe);
        max.max(probe);
      }
      const centre = min.clone().add(max).multiplyScalar(0.5);
      const radius = centre.distanceTo(max);
      for (let i = from; i < to; i++) values.set([centre.x, centre.y, centre.z, radius], i * 4);
    });
  };

  const assemble = () => {
    const g = { facade: part('facade'), matte: part('matte'), gloss: part('gloss') };
    const near = new Mesh(g.facade, facades.near);
    const far = new Mesh(g.facade, facades.far);
    band.add(far);
    const matte = new Mesh(g.matte, materials.matte);
    const gloss = new Mesh(g.gloss, materials.gloss);
    for (const mesh of [near, matte, gloss]) mesh.frustumCulled = false; // one mesh spans the whole city
    root.add(near, far, matte, gloss);
  };

  return {
    root,
    isReserved,
    isGarden,
    layoutJobs: () => PLACEMENTS.map(({ label, place }) => ({ label, weight: 1, run: () => place(kit) })),
    finishJobs: () => [
      ...builders.facade.buildJobs('landmarks', 4, (geometry) => (geometries.facade = geometry)),
      ...builders.matte.buildJobs('landmarks', 8, (geometry) => (geometries.matte = geometry)),
      ...builders.gloss.buildJobs('landmarks', 1, (geometry) => (geometries.gloss = geometry)),
      ...bakeJobs(() => part('facade'), 'aFacade', 2, 48),
      ...bakeJobs(() => part('matte'), 'sunVisibility', 0, 192), // about 50,000 vertices
      ...bakeJobs(() => part('gloss'), 'sunVisibility', 0, 12),
      { label: 'landmarks', weight: 1, run: bounds },
      { label: 'landmarks', weight: 1, run: assemble },
      ...props.finishJobs(),
    ],
    show: (visible, density) => props.show(visible, density),
    canvases: props.canvases,
    dispose() {
      props.dispose();
      for (const geometry of Object.values(geometries)) geometry.dispose();
      materials.matte.dispose();
      materials.gloss.dispose();
    },
  };
};
