// Every car texture is drawn on a canvas at build time: the polar wheel atlas with its blur bands and the Pirelli
// sidewall, the carbon twill, Max's helmet, the steering wheel's display, and the car number art the
// livery's decals read. Brand marks come from the registry; a canvas that waits for them or for the fonts is drawn
// again when they arrive, so nothing holds up the load.
import { CanvasTexture, ClampToEdgeWrapping, LinearFilter, RepeatWrapping, SRGBColorSpace } from 'three';
import type { TBrandId } from '../brands';
import { loadMarks, paintMark } from '../brands/decal';
import type { IDecalRect } from '../brands/decal';
import type { IBuildJob, ILoadQuality } from '../contracts';
import { CAR_NUMBER, COLOURS } from './spec';
import { FACE_RADIUS } from './wheels';

export const css = (hex: number) => `#${hex.toString(16).padStart(6, '0')}`;
const NAVY = css(COLOURS.navy);
const RED = css(COLOURS.red);
const TCAM = css(COLOURS.tcam);
const WHITE = '#ffffff';
export const FONT = '"Geist", "Helvetica Neue", Arial, sans-serif';

export const canvas = (width: number, height: number) => {
  const c = document.createElement('canvas');
  c.width = width;
  c.height = height;
  const ctx = c.getContext('2d');
  if (!ctx) throw new Error('2d canvas unavailable');
  return { c, ctx };
};

const texture = (c: HTMLCanvasElement, load: ILoadQuality, repeat = false) => {
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = load.anisotropy;
  t.wrapS = t.wrapT = repeat ? RepeatWrapping : ClampToEdgeWrapping;
  return t;
};

/** Side of a square texture at this load quality: halved below full detail, never above the tier's cap. */
const sized = (full: number, load: ILoadQuality) => Math.min(load.maxTexture, load.carDetail >= 1 ? full : full / 2);

// Wheel atlas: three bands (sharp, blurred, ring); each band holds the face (polar by radius) below the tread.

export const WHEEL_BANDS = 3;
export const WHEEL_PAD = 0.03; // share of a band left above and below its content

/** Canvas row of band b at band coordinate v (0 at the hub, 0.5 at the face edge, 1 across the tread). */
const bandY = (b: number, v: number, height: number) =>
  (1 - (b + WHEEL_PAD + v * (1 - 2 * WHEEL_PAD)) / WHEEL_BANDS) * height;

/** Specks of tread graining: colour and strength. */
const GRAIN = [
  ['#ffffff', 0.025],
  ['#ffffff', 0.045],
  ['#000000', 0.025],
  ['#000000', 0.045],
] as const;

// Pirelli's 2026 sidewall (replica spec b, refs/pirelli-2026-medium-slick.jpg), clockwise: P ZERO, dashes growing into
// a chequer, PIRELLI turned to read at the bottom, dashes, a chequer. Painted white once the fonts are ready; the shader
// colours it by compound. The registry's Pirelli file is the boxed logo, not the sidewall's bare logotype, so the word is
// set in type with the long P's bar over it. Millimetres on the tyre.
const SIDEWALL = { r: 0.299, word: 92, logo: 74, dash: 24, square: 22, slant: 0.32 };

const drawSidewall = (ctx: CanvasRenderingContext2D, w: number, h: number) => {
  const r = SIDEWALL.r;
  /** Draws in millimetres about (u, r): x along the turn, y inward; a mark across the seam lands on both sides. */
  const at = (u: number, turned: boolean, draw: () => void) => {
    for (const wrap of [-1, 0, 1]) {
      ctx.save();
      ctx.translate((u + wrap) * w, bandY(0, (0.5 * r) / FACE_RADIUS, h));
      ctx.scale(w / (2 * Math.PI * r * 1000), (h * (1 - 2 * WHEEL_PAD)) / (WHEEL_BANDS * 2 * FACE_RADIUS * 1000));
      if (turned) ctx.rotate(Math.PI);
      draw();
      ctx.restore();
    }
  };
  /** A slanted bar centred on y: the italic lean of every Pirelli mark. */
  const bar = (x: number, y: number, length: number, height: number) => {
    const lean = (SIDEWALL.slant * height) / 2;
    ctx.moveTo(x - lean, y + height / 2);
    ctx.lineTo(x - lean + length, y + height / 2);
    ctx.lineTo(x + lean + length, y - height / 2);
    ctx.lineTo(x + lean, y - height / 2);
    ctx.closePath();
  };
  ctx.fillStyle = WHITE;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  at(0.25, false, () => {
    ctx.transform(1, 0, -SIDEWALL.slant, 1, 0, 0);
    ctx.font = `800 ${SIDEWALL.word}px ${FONT}`;
    ctx.fillText('P ZERO', 0, SIDEWALL.word * 0.06);
  });
  at(0.75, true, () => {
    ctx.transform(1, 0, -SIDEWALL.slant, 1, 0, 0);
    ctx.font = `800 ${SIDEWALL.logo}px ${FONT}`;
    const width = ctx.measureText('PIRELLI').width;
    const cap = SIDEWALL.logo * 0.36; // half the cap height of the face
    ctx.fillText('PIRELLI', 0, SIDEWALL.logo * 0.06);
    // the long P: its top stroke runs on over the rest of the word
    ctx.fillRect(-width / 2 + SIDEWALL.logo * 0.08, -cap - SIDEWALL.logo * 0.16, width * 0.94, SIDEWALL.logo * 0.11);
  });
  for (const start of [0.39, 0.89]) {
    at(start, false, () => {
      ctx.beginPath();
      let x = 0;
      for (let k = 0; k < 9; k++) {
        const length = 8 + 4.5 * k;
        bar(x, 0, length, SIDEWALL.dash);
        x += length + 14;
      }
      const q = SIDEWALL.square;
      for (let col = 0; col < 4; col++) bar(x + col * q + (col % 2 ? SIDEWALL.slant * q : 0), col % 2 ? -q / 2 : q / 2, q, q);
      ctx.fill();
    });
  }
};

const drawWheelFace = (ctx: CanvasRenderingContext2D, w: number, h: number, sidewall: boolean) => {
  const y = (r: number) => bandY(0, (0.5 * r) / FACE_RADIUS, h);
  const fill = (colour: string, r0: number, r1: number, u0 = 0, u1 = 1) => {
    ctx.fillStyle = colour;
    ctx.fillRect(u0 * w, y(r1), (u1 - u0) * w, y(r0) - y(r1));
  };
  const top = bandY(0, 1, h);
  ctx.fillStyle = '#17181b';
  ctx.fillRect(0, top, w, bandY(0, 0, h) - top);
  // tread: worn slick rubber with faint graining, light and dark specks at two strengths, one path each
  for (const [colour, alpha] of GRAIN) {
    ctx.globalAlpha = alpha;
    ctx.fillStyle = colour;
    ctx.beginPath();
    for (let i = 0; i < 350; i++) ctx.rect(Math.random() * w, bandY(0, 0.5 + Math.random() * 0.5, h), 2 + Math.random() * 8, 1);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  fill('#1b1c1f', 0.25, FACE_RADIUS);
  if (sidewall) drawSidewall(ctx, w, h);
  fill(NAVY, 0.235, 0.25); // lip ring; the shader paints it in the car's own colour
  fill('#111214', 0.095, 0.235); // the black annular cover
  // the open centre: ten spokes of the rim in the dark behind the cover, where the brakes glow through
  fill('#07080a', 0.05, 0.095);
  ctx.fillStyle = '#2c3037';
  for (let k = 0; k < 10; k++) ctx.fillRect(((k + 0.35) / 10) * w, y(0.095), w / 33, y(0.05) - y(0.095));
  // the single centre nut, fluorescent so it reads at a glance: the hexagon's radius at each angle u
  fill('#16181c', 0, 0.05);
  ctx.fillStyle = TCAM;
  ctx.beginPath();
  ctx.moveTo(0, y(0));
  for (let x = 0; x <= w; x++) {
    const sector = ((x / w) * Math.PI * 2) % (Math.PI / 3);
    ctx.lineTo(x, y(0.04 / Math.cos(sector - Math.PI / 6)));
  }
  ctx.lineTo(w, y(0));
  ctx.fill();
  fill('#16181c', 0, 0.014);
};

/**
 * Motion blur along u (the wheel's angle) for band b: a box of `share` of a turn, rounded up to a power of two pixels,
 * made by averaging the band with itself shifted 1, 2, 4... pixels round the turn. The canvas does the arithmetic,
 * so nothing is read back; a share of 1 smears the face to rings.
 */
const blurBand = (c: HTMLCanvasElement, ctx: CanvasRenderingContext2D, b: number, share: number) => {
  const w = c.width;
  const from = Math.round(bandY(0, 1, c.height));
  const to = Math.round(bandY(b, 1, c.height));
  const rows = Math.round(bandY(0, 0, c.height)) - from;
  let box = 2;
  while (box < share * w) box *= 2;
  // the sharp band turned back by half the box, so that the blur stays centred on it
  const back = box / 2;
  ctx.drawImage(c, back, from, w - back, rows, 0, to, w - back, rows);
  ctx.drawImage(c, 0, from, back, rows, w - back, to, back, rows);
  const copy = canvas(w, rows);
  ctx.globalAlpha = 0.5;
  for (let shift = 1; shift < box; shift *= 2) {
    copy.ctx.drawImage(c, 0, to, w, rows, 0, 0, w, rows);
    ctx.drawImage(copy.c, 0, 0, w - shift, rows, shift, to, w - shift, rows);
    ctx.drawImage(copy.c, w - shift, 0, shift, rows, 0, to, shift, rows);
  }
  ctx.globalAlpha = 1;
};

/** 2x2 twill tile; the carbon shader projects it along the dominant axis. */
export const weave = (load: ILoadQuality) => {
  const size = load.carDetail >= 1 ? 256 : 128;
  const { c, ctx } = canvas(size, size);
  const tows = 16;
  const cell = size / tows;
  for (let i = 0; i < tows; i++) {
    for (let j = 0; j < tows; j++) {
      const along = ((i + j) >> 1) % 2 === 0;
      const g = ctx.createLinearGradient(i * cell, j * cell, along ? (i + 1) * cell : i * cell, along ? j * cell : (j + 1) * cell);
      g.addColorStop(0, along ? '#2b2d33' : '#16171b');
      g.addColorStop(0.5, along ? '#3a3d44' : '#202227');
      g.addColorStop(1, along ? '#24262b' : '#121316');
      ctx.fillStyle = g;
      ctx.fillRect(i * cell, j * cell, cell, cell);
    }
  }
  return texture(c, load, true);
};

// Max's Las Vegas 2026 helmet (replica spec c.2): a shimmering deep blue shell, silver swooshes rising to the back, the
// Dutch red, white and blue lines over the crown, blue Ford ovals on the temples, the Red Bull emblem on the sides and
// the back. u runs around (0 left, 0.25 front, 0.5 right, 0.75 back), v from chin to crown; seen from outside, u runs
// leftward, so marks are drawn mirrored. The lion on the crown has no file and is left out.
const HELMET_MM = { around: 830, up: 300 }; // the shell's girth and its chin to crown arc
const HELMET_MARKS = ['ford', 'red-bull-bulls'] as const satisfies readonly TBrandId[];
const HELMET_LOGOS = [
  { id: 'ford', u: 0.1, v: 0.6, width: 70 },
  { id: 'ford', u: 0.4, v: 0.6, width: 70 },
  { id: 'red-bull-bulls', u: 0, v: 0.36, width: 125 },
  { id: 'red-bull-bulls', u: 0.5, v: 0.36, width: 125 },
  { id: 'red-bull-bulls', u: 0.75, v: 0.5, width: 115 },
] as const;

const helmet = (load: ILoadQuality) => {
  const w = sized(1024, load);
  const h = w / 2;
  const { c, ctx } = canvas(w, h);
  const y = (v: number) => (1 - v) * h;
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, '#22348f');
  g.addColorStop(0.55, '#14215e');
  g.addColorStop(1, '#0b1238');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  ctx.globalAlpha = 0.22;
  ctx.fillStyle = '#c9ced6';
  ctx.beginPath();
  for (let i = 0; i < 2400; i++) ctx.rect(Math.random() * w, Math.random() * h, 1.5, 1.5);
  ctx.fill();
  ctx.globalAlpha = 1;
  // silver swooshes, one a side, from low at the front to high at the back
  ctx.fillStyle = '#c9ced6';
  for (const [centre, toFront] of [[0, 1], [0.5, -1]] as const) {
    for (const wrap of [-1, 0, 1]) {
      ctx.beginPath();
      for (let k = 0; k <= 32; k++) {
        const t = k / 32;
        const x = (centre + wrap + toFront * (0.2 - 0.42 * t)) * w;
        ctx.lineTo(x, y(0.3 + 0.32 * t * t + 0.05 * (1 - t)));
      }
      for (let k = 32; k >= 0; k--) {
        const t = k / 32;
        const x = (centre + wrap + toFront * (0.2 - 0.42 * t)) * w;
        ctx.lineTo(x, y(0.3 + 0.32 * t * t - 0.012 * (1 - t)));
      }
      ctx.fill();
    }
  }
  // the Dutch lines round the crown, lowest over the visor and rising toward the back
  ([['#c8102e', 0.715], [WHITE, 0.7], ['#1e3fc8', 0.685]] as const).forEach(([colour, v]) => {
    ctx.beginPath();
    for (let k = 0; k <= 64; k++) {
      const u = k / 64;
      ctx.lineTo(u * w, y(v + 0.06 * (1 - Math.cos(2 * Math.PI * (u - 0.25))) * 0.5));
    }
    ctx.strokeStyle = colour;
    ctx.lineWidth = h * 0.016;
    ctx.stroke();
  });
  ctx.fillStyle = '#080c22';
  ctx.fillRect(0, y(0.08), w, y(0) - y(0.08));
  const t = texture(c, load);
  t.wrapS = RepeatWrapping;
  void loadMarks(HELMET_MARKS).then((images) => {
    for (const logo of HELMET_LOGOS) {
      const image = images.get(logo.id);
      if (!image) continue;
      const height = logo.width / (image.naturalWidth / (image.naturalHeight || 1) || 2);
      for (const wrap of [-1, 0, 1]) {
        ctx.save();
        ctx.translate((logo.u + wrap) * w, y(logo.v));
        ctx.scale(-w / HELMET_MM.around, h / HELMET_MM.up);
        paintMark(ctx, image, { id: logo.id, pad: 0 }, -logo.width / 2, -height / 2, logo.width, height);
        ctx.restore();
      }
    }
    t.needsUpdate = true;
  });
  return t;
};

// Steering wheel: the live display (gdd 13.2).

export interface IDisplay {
  readonly texture: CanvasTexture;
  /** place is the race position, 0 when there is none to show (the collect game). */
  draw(gear: number, kmh: number, throttle: number, brake: number, place: number): void;
}

const MAX_PLACE = 20;

/** The wheel's screen: big gear, speed, race position and pedal bars. Strings are built once, so drawing never allocates. */
const display = (load: ILoadQuality, fontsReady: Promise<unknown>): IDisplay => {
  const { c, ctx } = canvas(256, 148);
  const t = texture(c, load);
  t.minFilter = LinearFilter;
  t.generateMipmaps = false;
  const gears = ['N', '1', '2', '3', '4', '5', '6', '7', '8'];
  const speeds = Array.from({ length: 401 }, (_, i) => String(i));
  const places = Array.from({ length: MAX_PLACE + 1 }, (_, i) => `P${i}`);
  const gearFont = `700 92px ${FONT}`;
  const smallFont = `700 26px ${FONT}`;
  let ready = false;
  void fontsReady.then(() => {
    ready = true;
  });
  return {
    texture: t,
    draw(gear, kmh, throttle, brake, place) {
      ctx.fillStyle = '#05070b';
      ctx.fillRect(0, 0, c.width, c.height);
      ctx.fillStyle = '#2bd46a';
      ctx.fillRect(8, c.height - 14, (c.width / 2 - 12) * throttle, 6);
      ctx.fillStyle = RED;
      ctx.fillRect(c.width / 2 + 4, c.height - 14, (c.width / 2 - 12) * brake, 6);
      if (ready) {
        ctx.fillStyle = WHITE;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = gearFont;
        ctx.fillText(gears[Math.max(0, Math.min(8, gear))], c.width / 2, 66);
        ctx.font = smallFont;
        ctx.textAlign = 'right';
        ctx.fillStyle = '#cfd6e4';
        ctx.fillText(speeds[Math.max(0, Math.min(400, Math.round(kmh)))], c.width - 10, 24);
        if (place > 0) {
          ctx.textAlign = 'left';
          ctx.fillStyle = css(COLOURS.gold);
          ctx.fillText(places[Math.min(MAX_PLACE, Math.round(place))], 10, 24);
        }
      }
      t.needsUpdate = true;
    },
  };
};

/** A car number centred in a square cell, as painted on the rivals' noses and fins. */
export const drawNumber = (ctx: CanvasRenderingContext2D, number: number, colour: string, x: number, y: number, cell: number) => {
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = colour;
  ctx.font = `800 ${Math.round(cell * 0.72)}px ${FONT}`;
  ctx.fillText(String(number), x + cell / 2, y + cell * 0.53, cell - 12);
};

/** The car's number art for the livery's decals: the nose plate in the left half, the fin's number in the right. */
export interface INumberArt {
  readonly texture: CanvasTexture;
  readonly plate: IDecalRect;
  readonly fin: IDecalRect;
}

const NUMBER_LEAN = 0.32; // the panels' and figures' italic

/** The number panel centred on (x, y): a white parallelogram leaning like the figures, red italic figures edged in `edge`. */
const numberPanel = (ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, edge: string) => {
  ctx.save();
  ctx.translate(x, y);
  ctx.transform(1, 0, -NUMBER_LEAN, 1, 0, 0);
  ctx.fillStyle = WHITE;
  ctx.fillRect(-w / 2, -h / 2, w, h);
  const size = h * 0.92;
  ctx.font = `800 ${Math.round(size)}px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.lineWidth = h * 0.06;
  ctx.strokeStyle = edge;
  ctx.strokeText(String(CAR_NUMBER), 0, size * 0.05, w * 0.9);
  ctx.fillStyle = css(COLOURS.scarlet);
  ctx.fillText(String(CAR_NUMBER), 0, size * 0.05, w * 0.9);
  ctx.restore();
};

// The RB22's number (replica spec a.4, refs rb22-*): a slanted white panel with red figures, on the nose inside a dark
// oval in a thin white ring, on the engine cover by the fin on its own.
const numberArt = (load: ILoadQuality, fontsReady: Promise<unknown>): INumberArt => {
  const w = sized(1024, load);
  const h = w / 2;
  const { c, ctx } = canvas(w, h);
  const t = texture(c, load);
  t.premultiplyAlpha = true;
  const plate = { w: w / 2, h: h * 0.625 };
  const fin = { x: w / 2, w: w / 2, h: h / 2 };
  void fontsReady.then(() => {
    const dark = css(COLOURS.fleck);
    ctx.beginPath();
    ctx.ellipse(plate.w / 2, plate.h / 2, plate.w * 0.46, plate.h * 0.44, 0, 0, Math.PI * 2);
    ctx.fillStyle = dark;
    ctx.fill();
    ctx.lineWidth = plate.h * 0.035;
    ctx.strokeStyle = WHITE;
    ctx.stroke();
    numberPanel(ctx, plate.w / 2, plate.h / 2, plate.w * 0.54, plate.h * 0.6, dark);
    numberPanel(ctx, fin.x + fin.w / 2, fin.h / 2, fin.w * 0.62, fin.h * 0.9, WHITE);
    t.needsUpdate = true;
  });
  return {
    texture: t,
    plate: { x: 0, y: 1 - plate.h / h, w: plate.w / w, h: plate.h / h, aspect: plate.w / plate.h },
    fin: { x: fin.x / w, y: 1 - fin.h / h, w: fin.w / w, h: fin.h / h, aspect: fin.w / fin.h },
  };
};

export interface ICarTextures {
  readonly wheel: CanvasTexture;
  readonly weave: CanvasTexture;
  readonly helmet: CanvasTexture;
  readonly display: IDisplay;
  readonly art: INumberArt;
  dispose(): void;
}

/** Draws the wheel atlas onto a square canvas: the face and tread, then its two blurred bands; the sidewall's type needs the fonts. */
export const drawWheelAtlas = (c: HTMLCanvasElement, sidewall = false) => {
  const ctx = c.getContext('2d');
  if (!ctx) throw new Error('2d canvas unavailable');
  drawWheelFace(ctx, c.width, c.height, sidewall);
  blurBand(c, ctx, 1, 0.09);
  blurBand(c, ctx, 2, 1);
};

/** The wheel atlas as a texture that wraps around the wheel, drawn again with its sidewall once the fonts are ready. */
export const wheelTexture = (c: HTMLCanvasElement, load: ILoadQuality, fontsReady: Promise<unknown>) => {
  const t = texture(c, load);
  t.wrapS = RepeatWrapping;
  void fontsReady.then(() => {
    drawWheelAtlas(c, true);
    t.needsUpdate = true;
  });
  return t;
};

/** Load jobs that draw the car's textures: the wheel atlas, then the rest; the last one hands the set to `ready`. */
export const textureJobs = (load: ILoadQuality, fontsReady: Promise<unknown>, ready: (textures: ICarTextures) => void): IBuildJob[] => {
  const size = sized(1024, load);
  const wheelAtlas = canvas(size, size);
  return [
    {
      label: 'wheel texture',
      weight: 1,
      run: () => drawWheelAtlas(wheelAtlas.c),
    },
    {
      label: 'car textures',
      weight: 1,
      run: () => {
        const all = {
          wheel: wheelTexture(wheelAtlas.c, load, fontsReady),
          weave: weave(load),
          helmet: helmet(load),
          display: display(load, fontsReady),
          art: numberArt(load, fontsReady),
        };
        ready({
          ...all,
          dispose() {
            for (const t of [all.wheel, all.weave, all.helmet, all.display.texture, all.art.texture]) t.dispose();
          },
        });
      },
    },
  ];
};
