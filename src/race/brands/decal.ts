// Brand marks painted once at load into one canvas texture, the decal atlas the car, world and Monaco builders share.
// The layout comes from the registry's aspects alone, so every cell's uv is known before a single file has loaded.
import {
  CanvasTexture,
  ClampToEdgeWrapping,
  CustomBlending,
  OneFactor,
  OneMinusSrcAlphaFactor,
  SRGBColorSpace,
  type BufferGeometry,
  type MaterialParameters,
  type WebGLRenderer,
} from 'three';
import type { IBuildJob, IGpuResident, ILoadQuality } from '../contracts';
import { brand, type TBrandId } from '.';

/**
 * Spread into the material of a mark without a plate. The atlas is premultiplied, so its smaller mip levels keep white
 * marks white instead of greying them toward the transparent black round each mark; this blend undoes it on screen.
 */
export const DECAL_BLEND = {
  transparent: true,
  blending: CustomBlending,
  blendSrc: OneFactor,
  blendDst: OneMinusSrcAlphaFactor,
} as const satisfies MaterialParameters;

export interface IDecalSpec {
  readonly id: TBrandId;
  readonly key?: string; // the cell's name when one mark is painted twice, 'oracle-white'; the id when left out
  readonly tint?: string; // the mark in one flat colour, '#FFFFFF' for white on the blue body
  readonly plate?: string; // fills the cell behind the mark: a board or a number plate
  readonly aspect?: number; // the cell's width over height, wider for a board; the mark's own when left out
  readonly pad?: number; // share of the cell's height kept clear round the mark
}

/** A cell in uv, v up as three samples it: (x, y) is its lower left corner. */
export interface IDecalRect {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly aspect: number; // width over height on screen, to size the quad that shows it
}

export interface IDecalAtlas extends IGpuResident {
  readonly texture: CanvasTexture;
  rect(key: string): IDecalRect; // throws for a key the atlas was not built with
  jobs(renderer: WebGLRenderer): IBuildJob[]; // load the files, paint a cell a job, upload
}

const PAD = 0.08;

const loadImage = (url: string) =>
  new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error(`${url} did not load`));
    image.src = url;
  });

/** Loads the files of these marks; one that fails is left out with a warning, so its cell stays empty. */
export const loadMarks = async (ids: Iterable<TBrandId>): Promise<ReadonlyMap<TBrandId, HTMLImageElement>> => {
  const loaded = await Promise.all(
    [...new Set(ids)].map(async (id) => {
      try {
        return [id, await loadImage(brand(id).url)] as const;
      } catch (error) {
        console.warn(error);
        return null;
      }
    }),
  );
  return new Map(loaded.filter((entry) => entry !== null));
};

let tinter: CanvasRenderingContext2D | null = null;

/** Paints one mark into the box (x, y, w, h) of any 2D canvas: the plate, then the mark centred inside the padding. */
export const paintMark = (ctx: CanvasRenderingContext2D, image: HTMLImageElement, spec: IDecalSpec, x: number, y: number, w: number, h: number) => {
  if (spec.plate) {
    ctx.fillStyle = spec.plate;
    ctx.fillRect(x, y, w, h);
  }
  // an SVG without a size reports 0 in some browsers, so the registry's aspect stands in
  const own = image.naturalWidth > 0 && image.naturalHeight > 0 ? image.naturalWidth / image.naturalHeight : brand(spec.id).aspect;
  const pad = (spec.pad ?? PAD) * h;
  const mw = Math.min(w - 2 * pad, (h - 2 * pad) * own);
  const mh = mw / own;
  const mx = x + (w - mw) / 2;
  const my = y + (h - mh) / 2;
  if (!spec.tint) {
    ctx.drawImage(image, mx, my, mw, mh);
    return;
  }
  const tw = Math.ceil(mw);
  const th = Math.ceil(mh);
  if (!tinter) {
    tinter = document.createElement('canvas').getContext('2d');
    if (!tinter) throw new Error('2d canvas unavailable');
  }
  const t = tinter.canvas;
  if (t.width < tw || t.height < th) {
    t.width = Math.max(t.width, tw);
    t.height = Math.max(t.height, th);
  }
  tinter.globalCompositeOperation = 'copy';
  tinter.drawImage(image, 0, 0, tw, th);
  tinter.globalCompositeOperation = 'source-in';
  tinter.fillStyle = spec.tint;
  tinter.fillRect(0, 0, tw, th);
  ctx.drawImage(t, 0, 0, tw, th, mx, my, mw, mh);
};

/** Moves a geometry's 0..1 uvs onto one cell, so a plane shows just that mark. */
export const toCell = <T extends BufferGeometry>(geometry: T, rect: IDecalRect): T => {
  const uv = geometry.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) uv.setXY(i, rect.x + uv.getX(i) * rect.w, rect.y + uv.getY(i) * rect.h);
  uv.needsUpdate = true;
  return geometry;
};

interface ICell {
  readonly x: number;
  readonly y: number;
  readonly w: number;
}

/** First fit, widest first, rows of one height; null when the cells do not fit in side by side. */
const layout = (aspects: readonly number[], side: number, gutter: number, h: number): ICell[] | null => {
  const order = aspects.map((_, i) => i).sort((a, b) => aspects[b] - aspects[a]);
  const rows: number[] = [];
  const cells: ICell[] = [];
  for (const i of order) {
    const w = Math.ceil(h * aspects[i]);
    if (w > side) return null;
    let row = rows.findIndex((used) => used + w <= side);
    if (row < 0) {
      row = rows.push(0) - 1;
      if (rows.length * (h + gutter) - gutter > side) return null;
    }
    cells[i] = { x: rows[row], y: row * (h + gutter), w };
    rows[row] += w + gutter;
  }
  return cells;
};

/**
 * The marks in one texture, sized by the load quality: 2048 px on High, 1024 on Medium, 512 on Low. Rows share the
 * tallest height that fits, at most a quarter of the side, and the texture is only as tall as its rows.
 */
export const createDecalAtlas = (specs: readonly IDecalSpec[], load: ILoadQuality, label = 'brand marks'): IDecalAtlas => {
  if (!specs.length) throw new Error(`the ${label} atlas has no marks`);
  const side = load.carDetail < 0.5 ? load.maxTexture / 2 : load.maxTexture;
  const gutter = Math.max(2, side / 256); // keeps a neighbour out of the cell at the smaller mip levels
  const aspects = specs.map((spec) => spec.aspect ?? brand(spec.id).aspect);
  const total = aspects.reduce((sum, a) => sum + a, 0);
  let h = Math.floor(Math.min(side / 4, Math.sqrt((side * side) / total)));
  let cells = layout(aspects, side, gutter, h);
  while (!cells && h > 4) {
    h -= Math.max(1, Math.floor(h / 50));
    cells = layout(aspects, side, gutter, h);
  }
  if (!cells) throw new Error(`${specs.length} marks do not fit a ${side} px atlas`);
  const height = Math.ceil((Math.max(...cells.map((c) => c.y)) + h) / 4) * 4;

  const rects = new Map<string, IDecalRect>();
  specs.forEach((spec, i) => {
    const key = spec.key ?? spec.id;
    if (rects.has(key)) throw new Error(`two marks share the key ${key}`);
    const { x, y, w } = cells[i];
    rects.set(key, { x: x / side, y: 1 - (y + h) / height, w: w / side, h: h / height, aspect: w / h });
  });

  const canvas = document.createElement('canvas');
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = load.anisotropy;
  texture.wrapS = texture.wrapT = ClampToEdgeWrapping;
  texture.premultiplyAlpha = true;
  let ctx: CanvasRenderingContext2D | null = null;
  let images: ReadonlyMap<TBrandId, HTMLImageElement> = new Map();

  const paint = (i: number) => {
    if (!ctx) {
      canvas.width = side;
      canvas.height = height;
      ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('2d canvas unavailable');
    }
    const image = images.get(specs[i].id);
    const { x, y, w } = cells[i];
    if (image) paintMark(ctx, image, specs[i], x, y, w, h);
  };
  // the canvas only lives while it is painted and uploaded: up to 16 MB saved on High
  const upload = (renderer: WebGLRenderer) => {
    texture.needsUpdate = true;
    renderer.initTexture(texture);
    canvas.width = canvas.height = 0;
    ctx = null;
  };

  return {
    texture,
    rect(key) {
      const rect = rects.get(key);
      if (!rect) throw new Error(`no mark ${key} in the ${label} atlas`);
      return rect;
    },
    jobs: (renderer) => [
      {
        label,
        weight: specs.length / 2,
        run: async () => {
          images = await loadMarks(specs.map((spec) => spec.id));
        },
      },
      ...specs.map((_, i) => ({ label, weight: 1, run: () => paint(i) })),
      { label, weight: 1, run: () => upload(renderer) },
    ],
    rebuildGpu(renderer) {
      specs.forEach((_, i) => paint(i));
      upload(renderer);
    },
    dispose() {
      texture.dispose();
      images = new Map();
    },
  };
};
