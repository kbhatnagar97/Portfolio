// The rain sky every venue shares: low cloud painted once, the first time a wet race is chosen, on a small panorama
// that hides the clear sky, with the haze drawn in and the key light mostly gone. Dry puts back what was there.
import { DataTexture, DataUtils, EquirectangularReflectionMapping, HalfFloatType, LinearFilter, type Color, type FogExp2, type Scene } from 'three';
import { onWeather, weather } from '../fx/weather';

export interface IOvercastLook {
  readonly haze: Color; // linear radiance at the horizon, and the fog
  readonly cloud: Color; // the cloud's lit folds overhead
  readonly shade: Color; // and its dark ones
  readonly density: number; // of the fog, times the dry one
}

const WIDTH = 256;
const HEIGHT = 128;

const hash = (x: number, y: number) => {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return n - Math.floor(n);
};

/** Value noise that wraps every period cells across, so the panorama has no seam. */
const noise = (x: number, y: number, period: number) => {
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = x - x0;
  const fy = y - y0;
  const u = fx * fx * (3 - 2 * fx);
  const v = fy * fy * (3 - 2 * fy);
  const at = (i: number, j: number) => hash((((x0 + i) % period) + period) % period, y0 + j);
  return (at(0, 0) * (1 - u) + at(1, 0) * u) * (1 - v) + (at(0, 1) * (1 - u) + at(1, 1) * u) * v;
};

const paint = ({ haze, cloud, shade }: IOvercastLook) => {
  const data = new Uint16Array(WIDTH * HEIGHT * 4);
  for (let j = 0; j < HEIGHT; j++) {
    const up = Math.max(0, Math.sin(((j + 0.5) / HEIGHT - 0.5) * Math.PI)); // sine of the elevation
    const stretch = 7 * (1 - up * 0.75); // folds pack together toward the horizon
    const clear = Math.min(1, up / 0.32) ** 0.7;
    for (let i = 0; i < WIDTH; i++) {
      let fold = 0;
      for (let k = 0, size = 8, share = 0.5; k < 4; k++, size *= 2, share *= 0.5) fold += share * noise((i / WIDTH) * size, stretch * 2 ** k + k * 17 + up * 3, size);
      const lit = Math.min(1, Math.max(0, (fold - 0.28) * 2.4));
      const o = (j * WIDTH + i) * 4;
      (['r', 'g', 'b'] as const).forEach((channel, c) => {
        const folds = shade[channel] + (cloud[channel] - shade[channel]) * lit;
        data[o + c] = DataUtils.toHalfFloat(haze[channel] + (folds - haze[channel]) * clear);
      });
      data[o + 3] = DataUtils.toHalfFloat(1);
    }
  }
  const texture = new DataTexture(data, WIDTH, HEIGHT);
  texture.type = HalfFloatType;
  texture.mapping = EquirectangularReflectionMapping;
  texture.minFilter = LinearFilter;
  texture.magFilter = LinearFilter;
  texture.needsUpdate = true;
  return texture;
};

/** Follows the page's weather; apply is told whether it rains, for the lights and whatever else the venue owns. */
export const createOvercast = (scene: Scene, look: IOvercastLook, apply: (wet: boolean) => void) => {
  const fog = scene.fog as FogExp2;
  const dry = { haze: fog.color.clone(), density: fog.density, background: scene.background };
  let sky: DataTexture | null = null;
  const stop = onWeather(() => {
    const wet = weather.kind === 'wet';
    if (wet) sky ??= paint(look);
    scene.background = wet ? sky : dry.background;
    fog.color.copy(wet ? look.haze : dry.haze);
    fog.density = dry.density * (wet ? look.density : 1);
    apply(wet);
  });
  return {
    dispose() {
      stop();
      sky?.dispose();
    },
  };
};
