import { CanvasTexture, LinearMipmapLinearFilter, NoColorSpace, RepeatWrapping, SRGBColorSpace, type WebGLRenderer } from 'three';
import type { IBuildJob } from '../contracts';

/** Paints one part of the picture; parts are independent, so each can be a load job of its own. */
export type TDraw = (ctx: CanvasRenderingContext2D, width: number, height: number, part: number) => void;

export interface ICanvasTextureOptions {
  readonly width: number;
  readonly height: number;
  readonly srgb: boolean; // colour maps are sRGB; data and normal maps stay linear
  readonly anisotropy: number;
  readonly draw: TDraw; // seeded, so a redraw after a context loss paints the same pixels
  readonly parts?: number; // 1 unless the picture paints in independent parts, a load job each
  readonly opaque?: boolean; // no alpha: the upload then skips unpremultiplying every pixel on the CPU
  readonly label?: string; // the load jobs' label
}

export interface ICanvasTexture {
  readonly texture: CanvasTexture;
  jobs(renderer: WebGLRenderer): IBuildJob[]; // a part a job, then the upload, which frees the canvas memory
  upload(renderer: WebGLRenderer): void; // every part at once, as after a context loss
  dispose(): void;
}

/** A procedural texture whose canvas only exists while it is painted and uploaded (about 4 MB saved per 1024 px map). */
export const createCanvasTexture = (options: ICanvasTextureOptions): ICanvasTexture => {
  const { parts = 1, label = 'textures' } = options;
  const canvas = document.createElement('canvas');
  const texture = new CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.anisotropy = options.anisotropy;
  texture.colorSpace = options.srgb ? SRGBColorSpace : NoColorSpace;
  let ctx: CanvasRenderingContext2D | null = null;
  const paint = (part: number) => {
    if (!ctx) {
      canvas.width = options.width;
      canvas.height = options.height;
      ctx = canvas.getContext('2d', { alpha: !options.opaque });
      if (!ctx) throw new Error('2d canvas unavailable');
    }
    options.draw(ctx, options.width, options.height, part);
  };
  const upload = (renderer: WebGLRenderer) => {
    texture.needsUpdate = true;
    renderer.initTexture(texture);
    canvas.width = canvas.height = 0;
    ctx = null;
  };
  return {
    texture,
    jobs: (renderer) => [
      ...Array.from({ length: parts }, (_, part) => ({ label, weight: 1, run: () => paint(part) })),
      { label, weight: 1, run: () => upload(renderer) },
    ],
    upload(renderer) {
      for (let part = 0; part < parts; part++) paint(part);
      upload(renderer);
    },
    dispose() {
      texture.dispose();
    },
  };
};
