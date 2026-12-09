// createWorld: Las Vegas at night round the circuit. Composes the sky, the key light, the valley floor, the city (masts,
// towers, the orb, the wheel), neon, the lake and its fountains, the stands and the pit building, and the track
// builder's road into the one scene the integration draws: the far band first through its own 9 km projection, then a
// depth reset and the city's depth twin, then the track world under the tier's far plane and the haze.
import { FogExp2, Scene, Vector3 } from 'three';
import type { IWorld, IWorldDeps } from '../contracts';
import { createBackdrop, HAZE } from './backdrop';
import { createCity } from './city';
import { createFarBand } from './far';
import { createFloodlights } from './floodlights';
import { createFountains } from './fountains';
import { createNeon } from './neon';
import { createPlace, type TSide } from './place';
import { createRoad } from './road';
import { createSky } from './sky';
import { createStructures } from './structures';
import { createSun } from './sun';

const VERGE_FLOOR = -0.5; // the road's verges drop to this height, under the ground laid here
const GROUND_BELOW_ROAD = 0.8;

/** The world as the contract has it, plus where the orb stands, for the lab's shots. */
export interface IWorldWithLandmarks extends IWorld {
  orb(): Vector3 | null;
}

export const createWorld = (deps: IWorldDeps): IWorldWithLandmarks => {
  const { track, renderer, load } = deps;
  const scene = new Scene();
  const band = createFarBand();
  const place = createPlace(track);
  const floodlights = createFloodlights(place);
  const time = { value: 0 }; // shared by every animated world material
  const reach = { value: deps.tier.far };
  let lowest = Infinity;
  for (let i = 0; i < track.tables.count; i++) lowest = Math.min(lowest, track.tables.y[i]);
  const groundY = Math.max(VERGE_FLOOR + 0.1, lowest - GROUND_BELOW_ROAD);
  const { bounds } = place;
  const centre = { x: (bounds.minX + bounds.maxX) / 2, z: (bounds.minZ + bounds.maxZ) / 2 };
  const boulevard = place.section('boulevard');
  const strip = boulevard ? place.point(place.at(boulevard, 0.5), 0, new Vector3()) : centre;

  const sky = createSky({ renderer, load, scene, band });
  const sun = createSun(deps.tier);
  const backdrop = createBackdrop({ band, centre, strip: { x: strip.x, z: strip.z }, groundY });
  const structures = createStructures({ place, groundY, reach, sunAt: floodlights.sunAt });
  const fountains = createFountains({ place, band, groundY, time, sunAt: floodlights.sunAt });
  const city = createCity({ place, band, masts: floodlights.masts, groundY, time });
  const screenSide = place.pit ? (-place.pit.side as TSide) : null; // the big screens face the pits across the start
  const neon = createNeon({ place, band, fronts: city.fronts, groundY, time, screenSide });
  const road = createRoad(deps);

  scene.fog = new FogExp2(0xffffff, HAZE);
  scene.fog.color.copy(sky.horizon);
  scene.add(backdrop.mesh, city.mesh, neon.mesh, fountains.lake, fountains.jets, band.reset, city.twin, sun.root, structures.mesh, road.root);

  const world: IWorldWithLandmarks = {
    scene,
    orb: () => city.orb(),
    jobs: () => {
      const reflections = sky.jobs();
      return [
        ...reflections.prepare,
        ...place.jobs(),
        // what claims ground beside the track first, then the city round it
        ...structures.layoutJobs(),
        ...fountains.jobs(),
        ...city.jobs(),
        ...reflections.capture,
        ...neon.jobs(),
        ...floodlights.jobs(),
        ...road.jobs(),
        ...road.shadeJobs(floodlights.sunAt),
        ...structures.buildJobs(),
      ];
    },
    update(camera, pose, timeS) {
      time.value = timeS;
      band.follow(camera);
      sky.follow(camera);
      sun.follow(pose.position);
      road.update(camera, timeS);
    },
    setTier(next) {
      reach.value = next.far;
      city.setDensity(next.density);
      sun.setTier(next);
      road.setTier(next);
    },
    lightAt: (s, d, out) => floodlights.lightAt(s, d, out),
    setStartLights: (lit) => road.setStartLights(lit),
    signal: (kind) => road.signal(kind),
    async rebuildGpu(next) {
      await sky.rebuildGpu(next);
      await road.rebuildGpu(next);
    },
    dispose() {
      road.dispose();
      structures.dispose();
      neon.dispose();
      fountains.dispose();
      city.dispose();
      backdrop.dispose();
      sun.dispose();
      sky.dispose();
      band.dispose();
      scene.clear();
    },
  };
  city.setDensity(deps.tier.density);
  return world;
};
