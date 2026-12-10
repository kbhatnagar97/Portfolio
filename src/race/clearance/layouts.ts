// Both venues laid out without a renderer, for the clearance audit: the worlds' own tracks, sites and placement code
// run as they do at load, and what they stand beside the road comes back as structures. The canvas textures the
// factories ask for are stubbed by the build plugin, so nothing here touches the DOM.
import type { IBuildJob, ITrack } from '../contracts';
import { createTrack } from '../track';
import { createMonacoTrack } from '../track/monaco';
import { createCity as createVegasCity } from '../world/city';
import { createFarBand } from '../world/far';
import { createFloodlights } from '../world/floodlights';
import { createChunkSet } from '../world/monaco/chunks';
import { createCity as createMonacoCity } from '../world/monaco/city';
import { createFacades } from '../world/monaco/facade';
import { createKit } from '../world/monaco/kit';
import { PLACEMENTS } from '../world/monaco/landmarks';
import type { IPropPlacer } from '../world/monaco/props';
import { createShade } from '../world/monaco/shade';
import { createSite, WATER_Y } from '../world/monaco/site';
import { createPlace } from '../world/place';
import { createStructures } from '../world/structures';
import { boxEdges, meshStructures, type IStructure } from './audit';

export interface ILayout {
  readonly venue: string;
  readonly track: ITrack;
  readonly structures: readonly IStructure[];
}

const run = async (jobs: readonly IBuildJob[]) => {
  for (const job of jobs) await job.run();
};

// trunk and post radii in metres; crowd cards and yachts are recorded at their full width and length
const PROP_BODY: Readonly<Record<string, number>> = { palm: 0.35, pine: 0.4, tree: 0.35, lamp: 0.15, parasol: 0.05, baluster: 0.1 };
const POST_HEIGHT = { lamp: 6, parasol: 2.6, baluster: 0.7 } as const;

/** Records where props are stood instead of drawing them: a trunk or a post as an upright line from its foot, which may
 * stand below the road it leans into, a crowd card and a yacht as a line across. */
const createPropLog = () => {
  let placed = new Map<string, number[]>();
  const edgesOf = (kind: string) => placed.get(kind) ?? placed.set(kind, []).get(kind)!;
  const trunk = (kind: string) => (x: number, y: number, z: number, height: number) => void edgesOf(kind).push(x, y, z, x, y + height, z);
  const post = (kind: keyof typeof POST_HEIGHT) => (x: number, y: number, z: number) => trunk(kind)(x, y, z, POST_HEIGHT[kind]);
  const line = (kind: string, x: number, y: number, z: number, alongX: number, alongZ: number) =>
    void edgesOf(kind).push(x - alongX, y, z - alongZ, x + alongX, y, z + alongZ);
  const placer: IPropPlacer = {
    palm: trunk('palm'),
    pine: trunk('pine'),
    tree: trunk('tree'),
    lamp: post('lamp'),
    parasol: post('parasol'),
    baluster: post('baluster'),
    crowd: (x, y, z, yaw, width) => line('crowd', x, y, z, (Math.cos(yaw) * width) / 2, (-Math.sin(yaw) * width) / 2),
    yacht: (x, z, yaw, length) => line('yacht', x, WATER_Y, z, (Math.sin(yaw) * length) / 2, (Math.cos(yaw) * length) / 2),
  };
  /** The props stood since the last call, a structure per kind. */
  const take = (owner: string): IStructure[] => {
    const structures = [...placed].map(([kind, edges]) => ({ name: `${owner}: ${kind}`, edges, body: PROP_BODY[kind] }));
    placed = new Map();
    return structures;
  };
  return { placer, take };
};

export const layOutMonaco = async (): Promise<ILayout> => {
  const track = createMonacoTrack();
  const site = createSite(track);
  await run(site.jobs());
  const shade = createShade(track);
  const props = createPropLog();
  const { kit, builders, isReserved } = createKit({ track, site, shade, props: props.placer });

  const structures: IStructure[] = [];
  const parts = Object.entries(builders);
  const marks = parts.map(() => [] as { name: string; from: number }[]);
  for (const { label, place } of PLACEMENTS) {
    const name = place.name || label;
    parts.forEach(([part, builder], k) => marks[k].push({ name: `${name} (${part})`, from: builder.vertexCount }));
    place(kit);
    structures.push(...props.take(name));
  }
  parts.forEach(([, builder], k) => structures.push(...meshStructures(builder.build(), marks[k])));

  const band = createFarBand();
  const city = createMonacoCity({ track, site, shade, facades: createFacades(1, band), chunks: createChunkSet(track.length), reach: { value: 0 }, band, isReserved });
  await run(city.layoutJobs());
  city.buildings.forEach((b, n) => structures.push({ name: `city building ${n + 1}`, edges: boxEdges(b.x, b.z, b.yaw, b.width, b.depth, b.base, b.base + b.height) }));
  return { venue: 'Monaco', track, structures };
};

export const layOutVegas = async (): Promise<ILayout> => {
  const track = createTrack();
  const place = createPlace(track);
  await run(place.jobs());
  const floodlights = createFloodlights(place);
  await run(floodlights.jobs());
  const groundY = track.tables.y.reduce((lowest, y) => Math.min(lowest, y), Infinity); // the world's ground lies a little under the lowest road
  const time = { value: 0 };
  const structures = createStructures({ place, groundY, reach: { value: 0 }, time, sunAt: floodlights.sunAt });
  await run([...structures.layoutJobs(), ...structures.buildJobs()]);
  const city = createVegasCity({ place, band: createFarBand(), masts: floodlights.masts, groundY, time });
  await run(city.jobs());
  return {
    venue: 'Las Vegas',
    track,
    structures: [
      ...meshStructures(structures.mesh.geometry, [{ name: 'grandstands and pit building', from: 0 }]),
      ...meshStructures(city.mesh.geometry, [{ name: 'city (masts, landmarks, resorts, skyline)', from: 0 }]),
    ],
  };
};
