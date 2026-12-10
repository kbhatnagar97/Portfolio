// Both venues laid out without a renderer, for the clearance audit: the worlds' own tracks, sites and placement code
// run as they do at load, and what they stand beside the road comes back as structures. The canvas textures the
// factories ask for are stubbed by the build plugin, so nothing here touches the DOM.
import type { Mesh, Vector3 } from 'three';
import type { IBuildJob, ILoadQuality, ITrack } from '../contracts';
import { createTrack } from '../track';
import { createMonacoTrack } from '../track/monaco';
import { createCity as createVegasCity } from '../world/city';
import { createFarBand } from '../world/far';
import { createFlags } from '../world/flags';
import { createFloodlights } from '../world/floodlights';
import { createFountains } from '../world/fountains';
import { createChunkSet } from '../world/monaco/chunks';
import { createCity as createMonacoCity } from '../world/monaco/city';
import { createFacades } from '../world/monaco/facade';
import { createKit } from '../world/monaco/kit';
import { PLACEMENTS } from '../world/monaco/landmarks';
import type { IPropPlacer } from '../world/monaco/props';
import { createShade } from '../world/monaco/shade';
import { createSite, WATER_Y } from '../world/monaco/site';
import { createNeon } from '../world/neon';
import { createPlace, type TSide } from '../world/place';
import { createSphere, SPHERE } from '../world/sphere';
import { createStructures } from '../world/structures';
import { createTrackside } from '../world/trackside';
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

const LOAD: ILoadQuality = { envSize: 128, backgroundSize: 256, maxTexture: 1024, anisotropy: 2, carDetail: 1, contactSize: 256 };
const ANY_HEIGHT = [-Infinity, Infinity] as const; // water lies in the ground under the lowest road
// The trackside mesh is allowed on the road where the cars never meet it: paint on the run off, the gantry, the
// footbridges and the boards on posts above the cars, and wraps on the wall faces, which the corridor's one metre
// table places up to 0.35 m off where a run off widens.
const TRACKSIDE = { body: -0.4, heights: [0.06, 1.25] } as const;
const RING_SEGMENTS = 64;

/** A level circle as edges. */
const ringEdges = (x: number, y: number, z: number, radius: number): number[] => {
  const edges: number[] = [];
  for (let k = 0; k < RING_SEGMENTS; k++) {
    const [a, b] = [(k / RING_SEGMENTS) * Math.PI * 2, ((k + 1) / RING_SEGMENTS) * Math.PI * 2];
    edges.push(x + radius * Math.cos(a), y, z + radius * Math.sin(a), x + radius * Math.cos(b), y, z + radius * Math.sin(b));
  }
  return edges;
};

/** The Sphere where it meets the ground and round its widest, at its centre's height. */
const sphereEdges = (centre: Vector3) => [
  ...ringEdges(centre.x, centre.y - SPHERE.lift, centre.z, Math.sqrt(SPHERE.radius ** 2 - SPHERE.lift ** 2)),
  ...ringEdges(centre.x, centre.y, centre.z, SPHERE.radius),
];

/** The mark atlas of the trackside makes its canvas as it is created, and the layout never paints it: a stand in
 * document for that one synchronous call, so the build's other plugins never see one. */
const withBlankDocument = <T>(create: () => T): T => {
  const scope = globalThis as { document?: unknown };
  scope.document = { createElement: () => ({}) };
  try {
    return create();
  } finally {
    delete scope.document;
  }
};

export const layOutVegas = async (): Promise<ILayout> => {
  const track = createTrack();
  const place = createPlace(track);
  await run(place.jobs());
  const { masts, sunAt, jobs: floodlightJobs } = createFloodlights(place);
  await run(floodlightJobs());
  const groundY = track.tables.y.reduce((lowest, y) => Math.min(lowest, y), Infinity); // the world's ground lies a little under the lowest road
  const band = createFarBand();
  const time = { value: 0 };
  const reach = { value: 0 };
  const structures = createStructures({ place, groundY, reach, time, sunAt });
  const sphere = createSphere({ place, band, groundY, time, load: LOAD });
  const fountains = createFountains({ place, band, groundY, time, sunAt });
  const city = createVegasCity({ place, band, masts, groundY, time });
  // in the world's order: what claims ground beside the track first, then the city round it
  await run([...structures.layoutJobs(), ...sphere.layoutJobs(), ...fountains.jobs(), ...city.jobs(), ...structures.buildJobs()]);
  const screenSide = place.pit ? (-place.pit.side as TSide) : null;
  const neon = createNeon({ place, band, fronts: city.fronts, groundY, time, screenSide });
  const flags = createFlags({ place, groundY, reach, time, sunAt, roofs: structures.roofs });
  const trackside = withBlankDocument(() => createTrackside({ place, load: LOAD, reach, sunAt, sphere: sphere.centre, masts }));
  await run([...neon.jobs(), ...flags.jobs(), ...trackside.layoutJobs()]);
  const whole = (mesh: Mesh, name: string, rules?: Pick<IStructure, 'body' | 'heights'>): IStructure[] => {
    const structures = meshStructures(mesh.geometry, [{ name, from: 0 }]);
    // a mesh whose jobs never ran would pass the audit with nothing checked
    if (structures.every((structure) => structure.edges.length === 0)) throw new Error(`clearance: nothing laid out for ${name}`);
    return structures.map((structure) => ({ ...structure, ...rules }));
  };
  const ball = sphere.centre();
  return {
    venue: 'Las Vegas',
    track,
    structures: [
      ...whole(structures.mesh, 'grandstands and pit building'),
      ...whole(city.mesh, 'city (masts, landmarks, resorts, skyline)'),
      ...(ball ? [{ name: 'Sphere', edges: sphereEdges(ball) }] : []),
      ...whole(fountains.lake, 'Bellagio lake', { heights: ANY_HEIGHT }),
      ...whole(fountains.jets, 'fountain jets', { heights: ANY_HEIGHT }),
      ...whole(neon.mesh, 'neon panels and big screens'),
      ...whole(flags.mesh, 'flags'),
      ...whole(trackside.mesh, 'trackside (wraps, hoardings, boards, bridges, truss, marshal posts)', TRACKSIDE),
    ],
  };
};
