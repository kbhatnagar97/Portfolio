// The road's procedural maps: asphalt colour and its normal map from one seeded stone field, and the chain link of
// the debris fences as a coverage mask. The asphalt maps are built a few rows at a time inside timed load jobs and
// keep their pixels, so a restored context uploads them again as they are; the fence canvas lives only while it uploads.
import {
  Color,
  DataTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  NoColorSpace,
  RepeatWrapping,
  RGBAFormat,
  SRGBColorSpace,
  UnsignedByteType,
  type ColorSpace,
  type WebGLRenderer,
} from 'three';
import { createCanvasTexture } from '../canvas';
import { createRandom } from '../random';
import type { ITask } from './slices';

const ASPHALT_PX = 512; // over a 2.5 m tile: 5 mm a texel, so the aggregate reads as 10 to 20 mm stones
const ASPHALT_BASE = new Color('#5a5b5d');
/** The asphalt map's mean linear value, for shaders that reuse its grain on other surfaces. */
export const ASPHALT_MEAN = ASPHALT_BASE.r;
const NORMAL_STRENGTH = 2.2;
const FENCE_PX = 256;
const FENCE_DIAMONDS = 8; // across one 0.6 m tile: openings of about 75 mm
const STONES = [
  { count: 14000, radius: 1.6 },
  { count: 26000, radius: 0.9 },
] as const;
const STONES_PER_UNIT = 2000;
const ROWS_PER_UNIT = 32;

const asphaltMap = (colorSpace: ColorSpace, anisotropy: number) => {
  const texture = new DataTexture(new Uint8Array(ASPHALT_PX * ASPHALT_PX * 4), ASPHALT_PX, ASPHALT_PX, RGBAFormat, UnsignedByteType);
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.magFilter = LinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = anisotropy;
  texture.colorSpace = colorSpace;
  return texture;
};

/** Wire coverage in the green channel, opaque, so each mip level holds the mesh's true share of wire (an alpha map). */
const drawFence = (ctx: CanvasRenderingContext2D, size: number) => {
  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, size, size);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 1.8; // about 4 mm wire
  const pitch = size / FENCE_DIAMONDS;
  ctx.beginPath();
  // two families of diagonals; running each one pitch past the edges keeps the tile seamless
  for (let k = -FENCE_DIAMONDS; k <= FENCE_DIAMONDS; k++) {
    ctx.moveTo(k * pitch, 0);
    ctx.lineTo(k * pitch + size, size);
    ctx.moveTo(k * pitch + size, 0);
    ctx.lineTo(k * pitch, size);
  }
  ctx.stroke();
};

export const createRoadTextures = (anisotropy: number) => {
  const size = ASPHALT_PX;
  const asphalt = asphaltMap(SRGBColorSpace, anisotropy);
  const asphaltNormal = asphaltMap(NoColorSpace, anisotropy);
  const fence = createCanvasTexture({ width: FENCE_PX, height: FENCE_PX, srgb: false, anisotropy, draw: (ctx, w) => drawFence(ctx, w) });

  /** The maps' work in small units for timed load jobs: stones, rows of colour and height, rows of normals, uploads. */
  const tasks = (renderer: WebGLRenderer): ITask[] => {
    const heights = new Float32Array(size * size); // each stone's dome, 0 between stones
    const shades = new Float32Array(size * size); // each stone's mineral brightness, 0 between stones
    const bumps = new Float32Array(size * size); // heights with fine grit, for the normal map
    const stoneRandom = createRandom(11);
    const toneRandom = createRandom(7);
    const gritRandom = createRandom(13);
    const radii = STONES.flatMap(({ count, radius }) => Array<number>(count).fill(radius));
    const colour = asphalt.image.data as Uint8Array;
    const normal = asphaltNormal.image.data as Uint8Array;
    const base = ASPHALT_BASE.clone().convertLinearToSRGB();
    const wrap = (i: number) => (i + size) % size;

    const stamp = (radius: number) => {
      const [cx, cy] = [stoneRandom() * size, stoneRandom() * size];
      const r = radius * (0.6 + 0.8 * stoneRandom());
      const shade = 0.75 + 0.6 * stoneRandom();
      for (let y = Math.floor(cy - r); y <= Math.ceil(cy + r); y++) {
        for (let x = Math.floor(cx - r); x <= Math.ceil(cx + r); x++) {
          const t = 1 - ((x - cx) ** 2 + (y - cy) ** 2) / (r * r);
          if (t <= 0) continue;
          const o = wrap(y) * size + wrap(x);
          const h = Math.sqrt(t);
          if (h > heights[o]) {
            heights[o] = h;
            shades[o] = shade;
          }
        }
      }
    };
    const rows = (k: number, each: (o: number, x: number, y: number) => void) => {
      for (let y = k * ROWS_PER_UNIT; y < (k + 1) * ROWS_PER_UNIT; y++) for (let x = 0; x < size; x++) each(y * size + x, x, y);
    };
    const upload = (texture: DataTexture) => {
      texture.needsUpdate = true;
      renderer.initTexture(texture);
    };
    return [
      {
        units: Math.ceil(radii.length / STONES_PER_UNIT),
        unit: (k) => {
          for (let i = k * STONES_PER_UNIT; i < Math.min(radii.length, (k + 1) * STONES_PER_UNIT); i++) stamp(radii[i]);
        },
      },
      {
        // binder between the stones is darker; each stone is lighter or darker by its mineral
        units: size / ROWS_PER_UNIT,
        unit: (k) =>
          rows(k, (o) => {
            const tone = (shades[o] > 0 ? shades[o] : 0.8) * (0.88 + 0.24 * toneRandom());
            colour[o * 4] = Math.min(255, base.r * 255 * tone);
            colour[o * 4 + 1] = Math.min(255, base.g * 255 * tone);
            colour[o * 4 + 2] = Math.min(255, base.b * 255 * tone);
            colour[o * 4 + 3] = 255;
            bumps[o] = heights[o] * 0.8 + gritRandom() * 0.2;
          }),
      },
      {
        // tangent space normals from the bumps; rows run with v, as a data texture is not flipped
        units: size / ROWS_PER_UNIT,
        unit: (k) =>
          rows(k, (o, x, y) => {
            const nx = (bumps[y * size + wrap(x - 1)] - bumps[y * size + wrap(x + 1)]) * NORMAL_STRENGTH;
            const ny = (bumps[wrap(y - 1) * size + x] - bumps[wrap(y + 1) * size + x]) * NORMAL_STRENGTH;
            const inv = 1 / Math.sqrt(nx * nx + ny * ny + 1);
            normal[o * 4] = (nx * inv * 0.5 + 0.5) * 255;
            normal[o * 4 + 1] = (ny * inv * 0.5 + 0.5) * 255;
            normal[o * 4 + 2] = (inv * 0.5 + 0.5) * 255;
            normal[o * 4 + 3] = 255;
          }),
      },
      { units: 3, unit: (k) => (k === 0 ? upload(asphalt) : k === 1 ? upload(asphaltNormal) : fence.upload(renderer)) },
    ];
  };

  return {
    asphalt,
    asphaltNormal,
    fence: fence.texture,
    fenceSize: FENCE_PX,
    tasks,
    /** After a context restore the asphalt maps still hold their pixels; only the fence canvas draws again. */
    rebuildGpu(renderer: WebGLRenderer) {
      asphalt.needsUpdate = true;
      asphaltNormal.needsUpdate = true;
      fence.upload(renderer);
    },
    dispose() {
      asphalt.dispose();
      asphaltNormal.dispose();
      fence.dispose();
    },
  };
};

export type TRoadTextures = ReturnType<typeof createRoadTextures>;
