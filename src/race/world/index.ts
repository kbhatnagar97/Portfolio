// createWorld: Las Vegas at night round the circuit. Composes the sky, the key light, the valley floor, the city
// (masts, the Strip's landmarks, towers), the Sphere and its show, neon, the Bellagio lake and its fountains, the
// stands with their crowds and flags, the pit building, the trackside marks, searchlights and the helicopter,
// fireworks, the race's token gates and the track builder's road into the one scene the integration draws: the far
// band first through its own 9 km projection, then a depth reset and the depth twins, then the track world under the
// tier's far plane and the haze. The race's moments set the fireworks off.
import { Color, FogExp2, Quaternion, Scene, Vector2, Vector3 } from 'three';
import type { IWorld, IWorldDeps } from '../contracts';
import { onMoment, type IMoment } from '../game/moments';
import { createBackdrop, HAZE } from './backdrop';
import { createCity } from './city';
import { createFarBand } from './far';
import { createFireworks, RISE_S, SHELLS } from './fireworks';
import { createFinale, createFrameSpots, type IFinaleVolley } from './frame';
import { createFlags } from './flags';
import { createFloodlights } from './floodlights';
import { createFountains } from './fountains';
import { createNeon } from './neon';
import { createOvercast, type IOvercastLook } from './overcast';
import { createPlace, type TSide } from './place';
import { createRoad } from './road';
import { createSkylights } from './skylights';
import { createSky } from './sky';
import { createSphere } from './sphere';
import { createStructures } from './structures';
import { createSun } from './sun';
import { createTokenGates } from './tokens';
import { createTrackside } from './trackside';

const VERGE_FLOOR = -0.5; // the road's verges drop to this height, under the ground laid here
const GROUND_BELOW_ROAD = 0.8;
// where the planned fireworks go up: metres off the lap and above the ground; the start and the passes stay within about
// 15 degrees of a chase camera's horizon, or they burst above its frame. A pass's shells are aimed from where the car
// will be when they burst.
const BURSTS = {
  start: { ahead: 150, out: 70, up: 65 },
  corner: { out: 90, up: 85 },
  pass: { ahead: 190, up: 34 },
} as const;
const COMBO_SPOT = { out: 150, x: 0, y: 0.45 } as const; // of the camera's frame, as in Monaco
// the flag's volleys burst at spots of the finish camera's frame, three at once round the car, then beside the card
const FINALE: readonly IFinaleVolley[] = [
  { afterS: 0, out: 130, x: 0.45, y: 0.5 },
  { afterS: 0.4, out: 130, x: -0.45, y: 0.55 },
  { afterS: 0.8, out: 140, x: 0, y: 0.65 },
  { afterS: 2.6, out: 150, x: 0.8, y: 0.65 },
  { afterS: 3.6, out: 150, x: -0.6, y: 0.7 },
];
const FINALE_SHELLS = 8;
const FIREWORK_COLOURS = {
  team: [SHELLS.red, SHELLS.yellow, SHELLS.blue, SHELLS.white], // the RB22's colours
  vegas: [SHELLS.magenta, SHELLS.gold, SHELLS.cyan, SHELLS.white, SHELLS.green],
} as const;
const CROSSING_M = 40; // a step longer than this is a cut or a rewind, not driving past
// a broadcast key light rides with the cars: never darker than this share between the pools, full under a mast, so
// the bodywork is modelled by the lights it passes and its gloss blue, red and yellow still read in the gaps
const CAR_KEY_FLOOR = 0.6;
// and the banks of lamps on both sides fill the cars far more than the dark sky fills the street
const CAR_FILL = 4;

// low cloud over the Strip, lit from below by it
const OVERCAST: IOvercastLook = { haze: new Color(0.034, 0.028, 0.034), cloud: new Color(0.05, 0.036, 0.042), shade: new Color(0.008, 0.008, 0.013), density: 7 };

/** The world as the contract has it, plus where the Sphere stands, for the lab's shots. */
export interface IWorldWithLandmarks extends IWorld {
  sphere(): Vector3 | null;
}

export const createWorld = (deps: IWorldDeps): IWorldWithLandmarks => {
  const { track, renderer, load } = deps;
  const scene = new Scene();
  const band = createFarBand();
  const place = createPlace(track);
  const floodlights = createFloodlights(place);
  const time = { value: 0 }; // game time, shared by every animated world material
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
  const structures = createStructures({ place, groundY, reach, time, sunAt: floodlights.sunAt });
  const flags = createFlags({ place, groundY, reach, time, sunAt: floodlights.sunAt, roofs: structures.roofs });
  const sphere = createSphere({ place, band, groundY, time, load });
  const fountains = createFountains({ place, band, groundY, time, sunAt: floodlights.sunAt });
  const city = createCity({ place, band, masts: floodlights.masts, groundY, time });
  const screenSide = place.pit ? (-place.pit.side as TSide) : null; // the big screens face the pits across the start
  const neon = createNeon({ place, band, fronts: city.fronts, groundY, time, screenSide });
  const trackside = createTrackside({ place, load, reach, sunAt: floodlights.sunAt, sphere: sphere.centre, masts: floodlights.masts });
  const fireworks = createFireworks(band, time);
  const skylights = createSkylights({ place, band, groundY, time, sphere: sphere.centre });
  const gates = createTokenGates(place, time);
  const road = createRoad(deps);

  scene.fog = new FogExp2(0xffffff, HAZE);
  scene.fog.color.copy(sky.horizon);
  scene.add(backdrop.mesh, city.mesh, sphere.mesh, neon.mesh, fountains.lake, fountains.jets, skylights.mesh, fireworks.points, band.reset, city.twin, sphere.twin);
  scene.add(sun.root, structures.mesh, flags.mesh, trackside.mesh, gates.mesh, road.root);

  const overcast = createOvercast(scene, OVERCAST, (wet) => {
    sky.clear(!wet);
    sun.dim(wet ? 0.72 : 1, 1);
  });

  // The fireworks' planned places, worked out once the lap is laid out; written in place, so firing allocates nothing.
  const at = new Vector3();
  const ahead = new Vector3();
  const finalCorner = track.corners.length > 0 ? track.corners[track.corners.length - 1] : null;
  const finalS = finalCorner ? (finalCorner.apexS ?? finalCorner.markerS) : null;
  const outside = (s: number): TSide => (track.tables.curvature[Math.min(track.tables.count - 1, Math.floor(track.wrap(s)))] > 0 ? -1 : 1);
  const over = (s: number, d: number, up: number) => place.point(s, d, at).setY(groundY + up);
  const plan = {
    start: () => over(track.grid[0] + BURSTS.start.ahead, (place.pit ? -place.pit.side : 1) * BURSTS.start.out, BURSTS.start.up),
    corner: () => (finalS === null ? null : over(finalS, outside(finalS) * BURSTS.corner.out, BURSTS.corner.up)),
  };
  // the player's car as the last frame drew it: moments arrive between frames
  let carS = 0;
  let carSpeed = 0;
  const car = new Vector3();
  const facing = new Quaternion();
  const passing = () => {
    ahead.set(0, 0, -1).applyQuaternion(facing).multiplyScalar(BURSTS.pass.ahead + carSpeed * RISE_S);
    return at.copy(car).add(ahead).setY(groundY + BURSTS.pass.up);
  };
  const frame = createFrameSpots();
  const finale = createFinale(frame, FINALE, (k, spot) =>
    fireworks.volley(spot, FINALE_SHELLS, 40, 0.5, k % 2 === 0 ? FIREWORK_COLOURS.team : FIREWORK_COLOURS.vegas),
  );
  const celebrate = (moment: Readonly<IMoment>) => {
    switch (moment.kind) {
      case 'start':
        finale.stop();
        fireworks.volley(plan.start(), 8, 60, 2.5, FIREWORK_COLOURS.vegas);
        break;
      case 'sphere':
        // the ball fills the frame beside the car; a volley over its crown would burst above the chase camera's view
        sphere.ring();
        fireworks.volley(passing(), 6, 70, 2, FIREWORK_COLOURS.vegas);
        break;
      case 'overtake':
        fireworks.volley(passing(), 2, 30, 0.4, FIREWORK_COLOURS.team);
        break;
      case 'lead':
        fireworks.volley(passing(), 5, 60, 1.5, FIREWORK_COLOURS.team);
        break;
      case 'combo':
        fireworks.volley(frame.at(COMBO_SPOT), 2, 30, 0.4, FIREWORK_COLOURS.team);
        break;
      case 'finish':
        finale.start(time.value);
        break;
      case 'rewind':
        finale.stop();
        fireworks.clear();
        break;
      default:
        break;
    }
  };
  const unsubscribe = onMoment(celebrate);
  const drawing = new Vector2();

  const world: IWorldWithLandmarks = {
    scene,
    sphere: () => sphere.centre(),
    showTokens: (field) => gates.show(field),
    jobs: () => {
      const reflections = sky.jobs();
      return [
        ...reflections.prepare,
        ...place.jobs(),
        // what claims ground beside the track first, then the city round it
        ...structures.layoutJobs(),
        ...sphere.layoutJobs(),
        ...fountains.jobs(),
        ...city.jobs(),
        ...skylights.jobs(),
        ...reflections.capture,
        // after the capture: its first draw would wait on the GPU for the profile's upload
        ...sphere.buildJobs(renderer),
        ...neon.jobs(),
        ...floodlights.jobs(),
        ...road.jobs(),
        ...road.shadeJobs(floodlights.sunAt),
        ...structures.buildJobs(),
        ...flags.jobs(),
        ...trackside.jobs(renderer),
      ];
    },
    update(camera, pose, timeS) {
      time.value = timeS;
      band.follow(camera);
      sky.follow(camera);
      sun.follow(pose.position);
      road.update(camera, timeS);
      sphere.update(camera, pose);
      fountains.update(pose);
      gates.update();
      frame.follow(camera);
      finale.update(timeS);
      fireworks.update(camera, timeS, renderer.getDrawingBufferSize(drawing).y);
      car.copy(pose.position);
      facing.copy(pose.quaternion);
      // the final corner's volley, once a lap, as the player's car goes through it
      if (finalS !== null && Math.abs(track.delta(carS, pose.s)) < CROSSING_M && track.delta(finalS, carS) < 0 && track.delta(finalS, pose.s) >= 0) {
        const above = plan.corner();
        if (above) fireworks.volley(above, 5, 60, 1.5, FIREWORK_COLOURS.vegas);
      }
      carS = pose.s;
      carSpeed = pose.speed;
    },
    setTier(next) {
      reach.value = next.far;
      city.setDensity(next.density);
      sun.setTier(next);
      road.setTier(next);
      fireworks.setDensity(next.particles);
      skylights.setDensity(next.particles);
    },
    lightAt(s, d, out) {
      floodlights.lightAt(s, d, out);
      out.sun = CAR_KEY_FLOOR + (1 - CAR_KEY_FLOOR) * out.sun;
      out.sky *= CAR_FILL;
      return out;
    },
    setStartLights: (lit) => road.setStartLights(lit),
    signal: (kind) => road.signal(kind),
    async rebuildGpu(next) {
      await sky.rebuildGpu(next);
      await road.rebuildGpu(next);
      sphere.rebuildGpu(next);
      trackside.rebuildGpu(next);
    },
    dispose() {
      unsubscribe();
      overcast.dispose();
      road.dispose();
      fireworks.dispose();
      skylights.dispose();
      gates.dispose();
      trackside.dispose();
      flags.dispose();
      structures.dispose();
      neon.dispose();
      fountains.dispose();
      sphere.dispose();
      city.dispose();
      backdrop.dispose();
      sun.dispose();
      sky.dispose();
      band.dispose();
      scene.clear();
    },
  };
  city.setDensity(deps.tier.density);
  fireworks.setDensity(deps.tier.particles);
  skylights.setDensity(deps.tier.particles);
  return world;
};
