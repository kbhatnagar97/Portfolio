// createWorld: Monaco around the circuit. Composes the sky, sun, land and sea, the city, the landmarks and the
// track builder's road into the one scene the integration draws: the far band (land, sea, far city) first through
// its own 9 km projection, then a depth reset, then the track world under the tier's far plane and the haze.
import { FogExp2, Scene, Vector3 } from 'three';
import type { ILightProbe, IWorld, TCreateWorld } from '../contracts';
import { createBackdrop, HAZE } from './backdrop';
import { createChunkSet } from './chunks';
import { createCity } from './city';
import { createFacades } from './facade';
import { createFarBand } from './far';
import { createLandmarks } from './landmarks';
import { createRoad } from './road';
import { createShade } from './shade';
import { createSite } from './site';
import { createSky } from './sky';
import { createSun } from './sun';

export const createWorld: TCreateWorld = (deps) => {
  const { track, renderer, load } = deps;
  let tier = deps.tier;
  const scene = new Scene();
  const band = createFarBand();
  const site = createSite(track);
  const shade = createShade(track);
  const chunks = createChunkSet(track.length);
  const reach = { value: tier.far };
  const facades = createFacades(load.anisotropy, band);
  const sky = createSky({ renderer, load, scene });
  const sun = createSun(tier);
  const landmarks = createLandmarks({ track, site, shade, facades, chunks, reach, band, anisotropy: load.anisotropy });
  const land = createBackdrop({ site, shade, load, renderer, band, isGarden: landmarks.isGarden });
  const city = createCity({ track, site, shade, facades, chunks, reach, band, isReserved: landmarks.isReserved });
  const road = createRoad(deps);

  scene.fog = new FogExp2(0xffffff, HAZE);
  scene.fog.color.copy(sky.horizon);
  scene.add(band.reset, sun.root, land.root, city.near, city.far, landmarks.root, road.root);

  const eye = new Vector3(0, 0, 1e6);
  const probe: ILightProbe = { sun: 1, sky: 1, tunnel: 0 };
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
      shade.lightAt(pose.s, pose.d, probe);
      band.follow(camera);
      sun.follow(pose.position);
      sky.setTunnel(probe.tunnel, track.tables.heading[Math.min(track.tables.count - 1, Math.floor(track.wrap(pose.s)))], pose.s);
      eye.copy(camera.position);
      showChunks(false);
      land.update(timeS);
      road.update(camera, timeS);
    },
    setTier(next) {
      tier = next;
      reach.value = next.far;
      facades.setReach(next.far, next.density);
      sun.setTier(next);
      land.setTier(next);
      road.setTier(next);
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
  return world;
};
