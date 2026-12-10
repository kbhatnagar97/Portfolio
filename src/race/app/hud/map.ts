import type { ITrack } from '../../contracts';

/** The lap from above for the HUD's map: an SVG path and the points the player's dot steps along. */
export interface ITrackMap {
  readonly width: number; // viewBox
  readonly height: number;
  readonly path: string;
  readonly samples: number;
  readonly points: Float32Array; // x, y per sample in lap order, the first on the start line
}

const SAMPLES = 180;
const SIZE = 100;
const PAD = 4;

const fixed = (value: number) => Math.round(value * 10) / 10;

/** Built once per race page: world x to the right and world z down, as a camera high above would see it. */
export const trackMap = (track: ITrack): ITrackMap => {
  const { x, z, count } = track.tables;
  const points = new Float32Array(SAMPLES * 2);
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (let i = 0; i < SAMPLES; i++) {
    const at = Math.min(count - 1, Math.floor((i / SAMPLES) * track.length));
    points[i * 2] = x[at];
    points[i * 2 + 1] = z[at];
    minX = Math.min(minX, x[at]);
    maxX = Math.max(maxX, x[at]);
    minZ = Math.min(minZ, z[at]);
    maxZ = Math.max(maxZ, z[at]);
  }
  const scale = (SIZE - PAD * 2) / Math.max(maxX - minX, maxZ - minZ, 1);
  const width = fixed((maxX - minX) * scale + PAD * 2);
  const height = fixed((maxZ - minZ) * scale + PAD * 2);
  for (let i = 0; i < SAMPLES; i++) {
    points[i * 2] = fixed((points[i * 2] - minX) * scale + PAD);
    points[i * 2 + 1] = fixed((points[i * 2 + 1] - minZ) * scale + PAD);
  }
  const path = `M${Array.from({ length: SAMPLES }, (_, i) => `${points[i * 2]} ${points[i * 2 + 1]}`).join('L')}Z`;
  return { width, height, path, samples: SAMPLES, points };
};
