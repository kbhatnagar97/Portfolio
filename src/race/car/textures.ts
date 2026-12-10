// Every car texture is drawn on a canvas at build time (nothing is downloaded): the polar wheel atlas with its blur
// bands, the carbon twill, the helmet design, the steering wheel's face plate and display, and the car number the
// livery paints on the nose and the fin.
import { CanvasTexture, ClampToEdgeWrapping, LinearFilter, RepeatWrapping, SRGBColorSpace } from 'three';
import type { IBuildJob, ILoadQuality } from '../contracts';
import { CAR_NUMBER, COLOURS } from './spec';
import { FACE_RADIUS } from './wheels';

export const css = (hex: number) => `#${hex.toString(16).padStart(6, '0')}`;
const NAVY = css(COLOURS.navy);
const RED = css(COLOURS.red);
const YELLOW = css(COLOURS.yellow);
const TCAM = css(COLOURS.tcam);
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

const drawWheelFace = (ctx: CanvasRenderingContext2D, w: number, h: number) => {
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
  // sidewall: two 150 degree arcs in the soft compound's colour, so rotation reads at low speed
  for (let k = 0; k < 2; k++) fill(RED, 0.298, 0.312, k / 2 + 1 / 24, (k + 1) / 2 - 1 / 24);
  fill(NAVY, 0.235, 0.25); // lip ring; the shader paints it in the car's own colour
  fill('#111214', 0.095, 0.235); // satin black cover
  fill('#24272d', 0.05, 0.095); // anodised hub well
  ctx.fillStyle = '#121418';
  for (let k = 0; k < 6; k++) {
    ctx.beginPath();
    ctx.arc(((k + 0.5) / 6) * w, y(0.072), Math.max(2, (y(0.064) - y(0.08)) * 0.6), 0, Math.PI * 2);
    ctx.fill();
  }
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

/**
 * Our own helmet design: a navy shell, a yellow band around the crown line edged in red, and a red stripe over the top
 * front to back. u runs around (0 left, 0.25 front, 0.5 right, 0.75 back), v from chin to crown.
 */
const helmet = (load: ILoadQuality) => {
  const size = load.carDetail >= 1 ? 512 : 256;
  const { c, ctx } = canvas(size, size);
  const y = (v: number) => (1 - v) * size;
  ctx.fillStyle = NAVY;
  ctx.fillRect(0, 0, size, size);
  ctx.fillStyle = YELLOW;
  ctx.fillRect(0, y(0.62), size, y(0.56) - y(0.62));
  ctx.fillStyle = RED;
  ctx.fillRect(0, y(0.635), size, y(0.62) - y(0.635));
  for (const u of [0.25, 0.75]) {
    const g = ctx.createLinearGradient(0, y(1), 0, y(0.66));
    g.addColorStop(0, RED);
    g.addColorStop(1, '#b01a2e');
    ctx.fillStyle = g;
    ctx.fillRect((u - 0.03) * size, y(1), 0.06 * size, y(0.66) - y(1));
  }
  ctx.fillStyle = '#0b0f1e';
  ctx.fillRect(0, y(0.08), size, y(0) - y(0.08));
  const t = texture(c, load);
  t.wrapS = RepeatWrapping;
  return t;
};

// Steering wheel: the face plate labels and the live display (gdd 13.2).

export const FACE_SIZE = [512, 384] as const;
export const BUTTONS = ['N', 'PIT', 'RADIO', 'OVERTAKE', 'BOOST', 'BRAKE', 'DIFF', 'MODE'] as const;

/**
 * Button and rotary layout on the face plate, in plate units (x right, y up, both 0..1). The labelled buttons come
 * first, in BUTTONS order, in two columns at the plate's edges, so no label sits under a rotary.
 */
export const FACE_LAYOUT = {
  buttons: [
    [0.1, 0.78],
    [0.9, 0.78],
    [0.1, 0.62],
    [0.9, 0.62],
    [0.1, 0.46],
    [0.9, 0.46],
    [0.1, 0.3],
    [0.9, 0.3],
    [0.38, 0.1],
    [0.62, 0.1],
    [0.24, 0.2],
    [0.76, 0.2],
  ],
  rotaries: [
    [0.25, 0.34],
    [0.75, 0.34],
    [0.42, 0.25],
    [0.58, 0.25],
    [0.2, 0.08],
    [0.8, 0.08],
  ],
} as const;

const face = (load: ILoadQuality, fontsReady: Promise<unknown>) => {
  const [w, h] = FACE_SIZE;
  const { c, ctx } = canvas(w, h);
  const g = ctx.createLinearGradient(0, 0, w, h);
  g.addColorStop(0, '#1d1f24');
  g.addColorStop(1, '#121317');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = 'rgba(255,255,255,0.05)';
  for (let x = -h; x < w; x += 6) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + h, h);
    ctx.stroke();
  }
  const t = texture(c, load);
  void fontsReady.then(() => {
    ctx.fillStyle = 'rgba(238,242,250,0.85)';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `600 ${Math.round(h * 0.045)}px ${FONT}`;
    BUTTONS.forEach((label, i) => {
      const [x, y] = FACE_LAYOUT.buttons[i];
      ctx.fillText(label, x * w, (1 - y) * h - h * 0.075);
    });
    ctx.font = `500 ${Math.round(h * 0.03)}px ${FONT}`;
    for (const [x, y] of FACE_LAYOUT.rotaries) {
      for (let k = 0; k < 8; k++) {
        const a = Math.PI * (0.75 + (k / 7) * 1.5);
        ctx.fillText(String(k + 1), x * w + Math.cos(a) * h * 0.085, (1 - y) * h - Math.sin(a) * h * 0.085);
      }
    }
    t.needsUpdate = true;
  });
  return t;
};

export interface IDisplay {
  readonly texture: CanvasTexture;
  draw(gear: number, kmh: number, throttle: number, brake: number): void;
}

/** The wheel's screen: big gear, speed and pedal bars. Strings are built once, so drawing never allocates. */
const display = (load: ILoadQuality, fontsReady: Promise<unknown>): IDisplay => {
  const { c, ctx } = canvas(256, 148);
  const t = texture(c, load);
  t.minFilter = LinearFilter;
  t.generateMipmaps = false;
  const gears = ['N', '1', '2', '3', '4', '5', '6', '7', '8'];
  const speeds = Array.from({ length: 401 }, (_, i) => String(i));
  const gearFont = `700 92px ${FONT}`;
  const speedFont = `600 26px ${FONT}`;
  let ready = false;
  void fontsReady.then(() => {
    ready = true;
  });
  return {
    texture: t,
    draw(gear, kmh, throttle, brake) {
      ctx.fillStyle = '#05070b';
      ctx.fillRect(0, 0, c.width, c.height);
      ctx.fillStyle = '#2bd46a';
      ctx.fillRect(8, c.height - 14, (c.width / 2 - 12) * throttle, 6);
      ctx.fillStyle = RED;
      ctx.fillRect(c.width / 2 + 4, c.height - 14, (c.width / 2 - 12) * brake, 6);
      if (ready) {
        ctx.fillStyle = '#ffffff';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = gearFont;
        ctx.fillText(gears[Math.max(0, Math.min(8, gear))], c.width / 2, 62);
        ctx.font = speedFont;
        ctx.textAlign = 'right';
        ctx.fillStyle = '#cfd6e4';
        ctx.fillText(speeds[Math.max(0, Math.min(400, Math.round(kmh)))], c.width - 10, 26);
      }
      t.needsUpdate = true;
    },
  };
};

/** A car number centred in a square cell, as painted on the nose and the fin. */
export const drawNumber = (ctx: CanvasRenderingContext2D, number: number, colour: string, x: number, y: number, cell: number) => {
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = colour;
  ctx.font = `800 ${Math.round(cell * 0.72)}px ${FONT}`;
  ctx.fillText(String(number), x + cell / 2, y + cell * 0.53, cell - 12);
};

/** The car's own number on a small texture of its own, drawn once the fonts are ready: scarlet, for its white panels. */
const carNumber = (load: ILoadQuality, fontsReady: Promise<unknown>) => {
  const { c, ctx } = canvas(128, 128);
  const t = texture(c, load);
  void fontsReady.then(() => {
    drawNumber(ctx, CAR_NUMBER, css(COLOURS.scarlet), 0, 0, 128);
    t.needsUpdate = true;
  });
  return t;
};

export interface ICarTextures {
  readonly wheel: CanvasTexture;
  readonly weave: CanvasTexture;
  readonly helmet: CanvasTexture;
  readonly face: CanvasTexture;
  readonly display: IDisplay;
  readonly number: CanvasTexture;
  dispose(): void;
}

/** Draws the wheel atlas onto a square canvas: the face and tread, then its two blurred bands. */
export const drawWheelAtlas = (c: HTMLCanvasElement) => {
  const ctx = c.getContext('2d');
  if (!ctx) throw new Error('2d canvas unavailable');
  drawWheelFace(ctx, c.width, c.height);
  blurBand(c, ctx, 1, 0.09);
  blurBand(c, ctx, 2, 1);
};

/** The wheel atlas as a texture that wraps around the wheel. */
export const wheelTexture = (c: HTMLCanvasElement, load: ILoadQuality) => {
  const t = texture(c, load);
  t.wrapS = RepeatWrapping;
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
          wheel: wheelTexture(wheelAtlas.c, load),
          weave: weave(load),
          helmet: helmet(load),
          face: face(load, fontsReady),
          display: display(load, fontsReady),
          number: carNumber(load, fontsReady),
        };
        ready({
          ...all,
          dispose() {
            for (const t of [all.wheel, all.weave, all.helmet, all.face, all.display.texture, all.number]) t.dispose();
          },
        });
      },
    },
  ];
};
