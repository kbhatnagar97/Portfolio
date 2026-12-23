// createMonacoWorld: Monaco around the short lap on a bright evening. Composes the sky, sun, land and sea, the city, the
// landmarks and the road into the one scene the integration draws (the far band first through its own projection,
// then a depth reset, then the track world in haze), plus the race's token gates and fireworks over the harbour.
import { Color, FogExp2, Scene, Vector2, Vector3 } from 'three';
import { GRADE } from '../surface';
import { createOvercast, type IOvercastLook } from '../overcast';
import type { ILightProbe, ITokenField, IWorld, TCreateWorld } from '../../contracts';
import { onMoment, type IMoment } from '../../game/moments';
import { TUNNEL } from '../../track/monaco/data';
import { medalFor, type TMedal } from '../../game/medal';
import { createFarBand, type IFarBand } from '../far';
import { createFireworks, SHELLS } from '../fireworks';
import { createFinale, createFrameSpots, type IFinaleVolley } from '../frame';
import type { IPlace } from '../place';
import { createTokenGates } from '../tokens';
import { createBackdrop, HAZE } from './backdrop';
import { createChunkSet } from './chunks';
import { createCity } from './city';
import { createFacades } from './facade';
import { createLandmarks } from './landmarks';
import { createRoad } from './road';
import { createShade } from './shade';
import { createSite } from './site';
import { createSky } from './sky';
import { createSun } from './sun';

// Most volleys burst at spots of the camera's frame, so every visitor sees them on any screen: x and y from -1 to 1
// across its width and height, out metres away. The grid camera faces the start straight; a combo's goes up over the road.
const START = [
  { out: 170, x: -0.4, y: 0.55 },
  { out: 190, x: 0.5, y: 0.55 },
] as const;
const COMBO = { out: 150, x: 0, y: 0.45 } as const;
// Out of the tunnel, against the city ahead: the sky over the harbour on the left is the low sun's bright haze, where
// added sparks vanish. Casino Square gets none: from its narrow streets a burst is behind a facade or above the frame.
const TUNNEL_EXIT = { out: 240, x: 0.2, y: 0.35 } as const;
// The descent to Mirabeau is the lap's quietest stretch: a close, high volley there bursts in the sky between the roofs.
const MIRABEAU_SHOW = { beforeM: 40, spot: { out: 90, x: -0.2, y: 0.58 } } as const;
// The flag volleys go up beforeM metres before the line and burst ahead of the car as it closes on it, at places past
// the line over the pit exit and the far side of the straight: lap s, metres to the driver's left, height above ground.
const FLAG = {
  beforeM: 200,
  harbour: { s: 30, d: -45, up: 48 },
  city: { s: 80, d: 25, up: 42 },
} as const;
// After the flag the camera settles into a low orbit of the stopped car (car/camera.ts FINISH), the harbour behind it:
// the finale bursts big and close in the open sky above, then beside the result card once it shows. The orbit pans
// right, carrying each burst leftward across the frame, so the later ones start at the edge.
const FINALE: readonly IFinaleVolley[] = [
  { afterS: 0.3, out: 120, x: 0.35, y: 0.55 },
  { afterS: 0.9, out: 120, x: -0.4, y: 0.6 },
  { afterS: 1.6, out: 130, x: 0.05, y: 0.68 },
  { afterS: 3.5, out: 140, x: 0.85, y: 0.7 },
  { afterS: 5.5, out: 140, x: -0.5, y: 0.72 },
];
const FINALE_SHELLS = 9;
// Seen from Monaco's narrow streets, a burst in the far band would vanish behind any facade drawn after the depth reset,
// even one beyond it: the sparks draw after the street instead, still in the opaque list, hidden only by what is nearer.
const STREET_ORDER = 1;
// saturated shells only: white sparks vanish against an evening sky and pale facades
const MONACO_COLOURS = [SHELLS.red, SHELLS.gold, SHELLS.magenta];
const TEAM_COLOURS = [SHELLS.red, SHELLS.yellow, SHELLS.blue]; // the RB22's colours
const MEDAL_COLOURS: Readonly<Record<TMedal, readonly (typeof SHELLS)[keyof typeof SHELLS][]>> = {
  gold: [SHELLS.gold, SHELLS.yellow, SHELLS.red],
  silver: [SHELLS.cyan, SHELLS.blue, SHELLS.magenta],
  bronze: [SHELLS.red, SHELLS.gold, SHELLS.magenta],
};
// a grey sea sky, a little cool, with the light spread over all of it
const OVERCAST: IOvercastLook = { haze: new Color(0.36, 0.4, 0.45), cloud: new Color(0.42, 0.45, 0.5), shade: new Color(0.15, 0.17, 0.21), density: 7 };
const WARM = new Vector3(1.12, 1.04, 0.94);
const COOL = new Vector3(1.02, 1.03, 1.04);
const CROSSING_M = 40; // a step longer than this is a cut or a rewind, not driving past

export const createMonacoWorld: TCreateWorld = (deps) => {
  const { track, renderer, load } = deps;
  let tier = deps.tier;
  const scene = new Scene();
  const band = createFarBand();
  const site = createSite(track);
  const shade = createShade(track);
  const chunks = createChunkSet(track.length);
  const reach = { value: tier.far };
  const time = { value: 0 }; // game time, for the token gates and the fireworks
  const facades = createFacades(load.anisotropy, band);
  const sky = createSky({ renderer, load, scene });
  const sun = createSun(tier);
  const landmarks = createLandmarks({ track, site, shade, facades, chunks, reach, band, anisotropy: load.anisotropy, maxTexture: load.maxTexture });
  const land = createBackdrop({ site, shade, load, renderer, band, isGarden: landmarks.isGarden });
  const city = createCity({ track, site, shade, facades, chunks, reach, band, isReserved: landmarks.isReserved });
  const road = createRoad(deps);
  // in the camera's own projection rather than the band's; the sparks' places are worked out in the shader, so their
  // bounds would cull them wrongly
  const street: IFarBand = {
    ...band,
    add: (object) => {
      object.frustumCulled = false;
    },
    patch: () => undefined,
  };
  const fireworks = createFireworks(street, time);
  fireworks.points.renderOrder = STREET_ORDER;
  const headingAt = (s: number) => track.tables.heading[Math.min(track.tables.count - 1, Math.floor(track.wrap(s)))];
  // the gates read only these two of a place (notes/monaco.md asks tokens.ts to say so in its parameter type)
  const lapPlace: Pick<IPlace, 'point' | 'heading'> = { point: (s, d, out) => track.toWorld(s, d, out), heading: headingAt };
  const gates = createTokenGates(lapPlace, time);

  scene.fog = new FogExp2(0xffffff, HAZE);
  scene.fog.color.copy(sky.horizon);
  scene.add(band.reset, fireworks.points, sun.root, land.root, city.near, city.far, landmarks.root, road.root, gates.mesh);

  // The planned places, worked out when fired and written in place, so firing allocates nothing.
  const at = new Vector3();
  const over = ({ s, d, up }: { readonly s: number; readonly d: number; readonly up: number }) => {
    track.toWorld(s, d, at);
    return at.setY(Math.max(at.y, 0) + up);
  };
  let carS = 0;
  const eye = new Vector3(0, 0, 1e6);
  const frame = createFrameSpots();
  const inFrame = frame.at;
  let field: Readonly<ITokenField> | null = null;
  const medal = (): TMedal | null => {
    if (!field) return null;
    let taken = 0;
    for (let k = 0; k < field.tokens.length; k++) taken += field.taken[k];
    return medalFor(taken, field.tokens.length);
  };
  // every other shell wears the medal's colours; a lap with no medal keeps the team's throughout
  const finale = createFinale(frame, FINALE, (k, spot) => {
    const earned = k % 2 === 0 ? medal() : null;
    fireworks.volley(spot, FINALE_SHELLS, 30, 1.2, earned ? MEDAL_COLOURS[earned] : TEAM_COLOURS);
  });
  const celebrate = (moment: Readonly<IMoment>) => {
    switch (moment.kind) {
      case 'start':
        finale.stop();
        for (const spot of START) fireworks.volley(inFrame(spot), 6, 60, 2.5, MONACO_COLOURS);
        break;
      case 'combo':
        fireworks.volley(inFrame(COMBO), 2, 30, 0.4, TEAM_COLOURS);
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
  // a volley as the player's car passes each planned place, once a lap
  const mirabeau = track.corners.find((corner) => corner.id === 'mirabeau');
  const passes = [
    ...(mirabeau ? [{ s: mirabeau.markerS - MIRABEAU_SHOW.beforeM, fire: () => fireworks.volley(inFrame(MIRABEAU_SHOW.spot), 6, 60, 2, MONACO_COLOURS) }] : []),
    { s: TUNNEL.to, fire: () => fireworks.volley(inFrame(TUNNEL_EXIT), 6, 70, 2, MONACO_COLOURS) },
    {
      s: track.length - FLAG.beforeM,
      fire: () => {
        fireworks.volley(over(FLAG.harbour), 5, 40, 1.2, MONACO_COLOURS);
        fireworks.volley(over(FLAG.city), 5, 40, 1.2, TEAM_COLOURS);
      },
    },
  ];

  const balance = new Vector3();
  const overcast = createOvercast(scene, OVERCAST, (wet) => {
    sun.dim(wet ? 0.14 : 1, wet ? 1.5 : 1);
    sky.light = wet ? 0.7 : 1;
    balance.copy(wet ? COOL : WARM);
    GRADE.uRich.value = wet ? 0.95 : 1.14;
  });

  const probe: ILightProbe = { sun: 1, sky: 1, tunnel: 0 };
  const drawing = new Vector2();
  const showChunks = (force: boolean) => {
    if (chunks.update(eye, reach.value) || force) {
      city.show(chunks.visible, tier.density);
      landmarks.show(chunks.visible, tier.density);
    }
  };
  // painted on canvases that are freed once uploaded, so a lost context paints them again
  const canvases = [...facades.canvases, ...landmarks.canvases];

  const world: IWorld = {
    scene,
    showTokens(next) {
      field = next;
      gates.show(next);
    },
    jobs: () => [
      ...sky.jobs(),
      ...canvases.flatMap((canvas) => canvas.jobs(renderer)),
      ...site.jobs(),
      ...landmarks.layoutJobs(),
      ...city.layoutJobs(),
      ...road.jobs(),
      ...shade.jobs(),
      ...road.shadeJobs(shade.sunAt),
      ...city.finishJobs(),
      ...landmarks.finishJobs(),
      ...land.jobs(),
      { label: 'city', weight: 1, run: () => showChunks(true) },
    ],
    update(camera, pose, timeS) {
      time.value = timeS;
      shade.lightAt(pose.s, pose.d, probe);
      // the eye opens up in the tunnel
      GRADE.uGrade.value.copy(balance).multiplyScalar(1 + 0.45 * probe.tunnel);
      band.follow(camera);
      sun.follow(pose.position);
      sky.setTunnel(probe.tunnel, headingAt(pose.s), pose.s);
      eye.copy(camera.position);
      frame.follow(camera);
      showChunks(false);
      land.update(timeS);
      road.update(camera, timeS);
      gates.update();
      if (Math.abs(track.delta(carS, pose.s)) < CROSSING_M) {
        for (const pass of passes) if (track.delta(pass.s, carS) < 0 && track.delta(pass.s, pose.s) >= 0) pass.fire();
      }
      carS = pose.s;
      finale.update(timeS);
      fireworks.update(camera, timeS, renderer.getDrawingBufferSize(drawing).y);
    },
    setTier(next) {
      tier = next;
      reach.value = next.far;
      facades.setReach(next.far, next.density);
      sun.setTier(next);
      land.setTier(next);
      road.setTier(next);
      fireworks.setDensity(next.particles);
      showChunks(true);
    },
    lightAt: (s, d, out) => shade.lightAt(s, d, out),
    setStartLights: (lit) => road.setStartLights(lit),
    signal: (kind) => road.signal(kind),
    async rebuildGpu(next) {
      await sky.rebuildGpu(next);
      for (const canvas of canvases) canvas.upload(next);
      await road.rebuildGpu(next);
    },
    dispose() {
      unsubscribe();
      overcast.dispose();
      gates.dispose();
      fireworks.dispose();
      road.dispose();
      city.dispose();
      landmarks.dispose();
      land.dispose();
      facades.dispose();
      sun.dispose();
      sky.dispose();
      band.dispose();
      scene.clear();
    },
  };
  facades.setReach(tier.far, tier.density);
  land.setTier(tier);
  fireworks.setDensity(tier.particles);
  return world;
};
