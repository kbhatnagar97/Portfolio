// The dash screen: a canvas texture redrawn only when what it shows changes.
import { CanvasTexture, Color, SRGBColorSpace } from 'three';
import type { IWheelButton } from '../buttons';
import { DISPLAY_FONT, INK_FONT } from './fonts';
import { DISPLAY } from './layout';
import { canvas2d } from './textures';

export type TScreen =
  | { readonly kind: 'rest' }
  | { readonly kind: 'button'; readonly button: IWheelButton }
  /** The start lights during the dive: lit counts the red lamps, 0 to 5; span is their share of the screen's width. */
  | { readonly kind: 'lights'; readonly lit: number; readonly span: number }
  /** The visitor is turning the wheel: deg is the angle off centre, positive to the right. */
  | { readonly kind: 'steer'; readonly deg: number };

/** The steering readout's colour, the site's sun yellow. */
export const STEER_COLOUR = '#ffc21a';

const W = 1024;
const H = Math.round((W * DISPLAY.h) / DISPLAY.w);
const HEAD = 84;
const LAMPS = 5;

const inkOn = (hex: string) => {
  const c = new Color(hex);
  return 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b > 0.45 ? '#05070d' : '#ffffff';
};

export const createDisplay = (anisotropy: number) => {
  const [canvas, x] = canvas2d(W, H);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = anisotropy;

  const panel = () => {
    x.fillStyle = '#04060c';
    x.fillRect(0, 0, W, H);
    // the faint pixel columns of a real dash panel
    x.fillStyle = 'rgba(120,140,190,0.05)';
    for (let gx = 0; gx < W; gx += 8) x.fillRect(gx, 0, 1, H);
  };

  const header = (fill: string, ink: string, left: string, right: string) => {
    x.fillStyle = fill;
    x.fillRect(0, 0, W, HEAD);
    x.textBaseline = 'middle';
    x.fontStretch = 'normal';
    x.font = `700 44px ${INK_FONT}`;
    x.fillStyle = ink;
    x.textAlign = 'left';
    x.fillText(left, 30, HEAD / 2 + 2);
    x.textAlign = 'right';
    x.fillText(right, W - 30, HEAD / 2 + 2);
  };

  // state of charge on the left, deploy and harvest on the right, five boost dots along the bottom
  const gauges = (accent: string, boostDots: number) => {
    const top = HEAD + 26;
    const hgt = H - top - 70;
    x.fillStyle = 'rgba(255,255,255,0.07)';
    x.fillRect(24, top, 26, hgt);
    x.fillRect(W - 50, top, 26, hgt);
    x.fillStyle = 'rgba(170,230,60,0.7)';
    x.fillRect(24, top + hgt * 0.18, 26, hgt * 0.82);
    x.fillStyle = accent;
    x.fillRect(W - 50, top + hgt * 0.55, 26, hgt * 0.45);
    for (let i = 0; i < 5; i++) {
      x.fillStyle = i < boostDots ? '#ff3048' : 'rgba(255,48,72,0.2)';
      x.beginPath();
      x.arc(W / 2 - 96 + i * 48, H - 34, 12, 0, Math.PI * 2);
      x.fill();
    }
  };

  // the widest size up to `size` at which str fits maxW
  const fitTitle = (str: string, maxW: number, size: number) => {
    let s = size;
    x.fontStretch = 'semi-expanded';
    x.font = `italic 900 ${s}px ${DISPLAY_FONT}`;
    while (x.measureText(str).width > maxW && s > 24) {
      s -= 4;
      x.font = `italic 900 ${s}px ${DISPLAY_FONT}`;
    }
  };

  const centreLines = (title: string, sub: string, titleSize: number) => {
    x.textAlign = 'center';
    x.textBaseline = 'middle';
    x.fillStyle = '#ffffff';
    fitTitle(title, W - 220, titleSize);
    x.fillText(title, W / 2, HEAD + (H - HEAD) / 2 - 40);
    x.fontStretch = 'normal';
    x.font = `600 46px ${INK_FONT}`;
    x.fillStyle = 'rgba(226,233,248,0.9)';
    x.fillText(sub, W / 2, H - 98);
  };

  // five pods of two lamps, the lower lamp red once lit, sized so the whole gantry spans `span` of the width
  const lights = (lit: number, span: number) => {
    const pitch = Math.min((span * W) / LAMPS, (0.8 * H) / 1.86); // a pod stands 1.86 pitches tall
    const r = pitch * 0.3;
    const cy = H / 2;
    const lamp = (cx: number, y: number, on: boolean) => {
      x.fillStyle = on ? '#ff2234' : '#1a1e28';
      x.shadowColor = on ? 'rgba(255,34,52,0.85)' : 'transparent';
      x.shadowBlur = on ? r * 0.9 : 0;
      x.beginPath();
      x.arc(cx, y, r, 0, Math.PI * 2);
      x.fill();
    };
    for (let i = 0; i < LAMPS; i++) {
      const cx = W / 2 + (i - (LAMPS - 1) / 2) * pitch;
      x.shadowBlur = 0;
      x.fillStyle = '#0d1018';
      x.beginPath();
      x.roundRect(cx - pitch * 0.42, cy - r * 3.1, pitch * 0.84, r * 6.2, r * 0.8);
      x.fill();
      lamp(cx, cy - r * 1.45, false);
      lamp(cx, cy + r * 1.45, i < lit);
    }
    x.shadowBlur = 0;
  };

  // the real page as it reads in the garage: revs down the left, the gear in the middle, lap, speed and delta round it
  const rest = () => {
    const mono = (str: string, px: number, py: number, size: number, ink = '#ffffff', align: CanvasTextAlign = 'center') => {
      x.fontStretch = 'normal';
      x.font = `700 ${size}px ${INK_FONT}`;
      x.textAlign = align;
      x.textBaseline = 'middle';
      x.fillStyle = ink;
      x.fillText(str, px, py);
    };
    const DIM = '#8f9bb8';
    mono('RPM', 84, 54, 34, DIM);
    x.strokeStyle = '#aeb9d4';
    x.lineWidth = 4;
    x.strokeRect(46, 88, 76, 330);
    x.fillStyle = '#cfd8ee';
    x.fillRect(52, 340, 64, 72);
    mono('4000', 84, 458, 36);
    mono('1', 292, 88, 104);
    mono('LAP', 292, 168, 32, DIM);
    mono('0', 742, 88, 104);
    mono('KM/H', 742, 168, 32, DIM);
    x.textAlign = 'center';
    x.fillStyle = '#ffffff';
    x.fontStretch = 'semi-expanded';
    x.font = `italic 900 250px ${DISPLAY_FONT}`;
    x.fillText('N', W / 2, 300);
    mono('+0.00', 292, 330, 58, '#35e07a');
    mono('DELTA', 292, 384, 30, DIM);
    mono('100%', 760, 330, 58, '#ffc21a');
    mono('BATTERY', 760, 384, 30, DIM);
    x.fillStyle = '#ffc21a';
    x.fillRect(180, H - 84, W - 230, 62);
    mono('PRESS A BUTTON TO GO', 180 + (W - 230) / 2, H - 51, 42, '#0b0d14');
  };

  const draw = (screen: TScreen) => {
    panel();
    if (screen.kind === 'lights') {
      lights(screen.lit, screen.span);
    } else if (screen.kind === 'steer') {
      const side = screen.deg === 0 ? 'CENTRE' : screen.deg > 0 ? 'RIGHT' : 'LEFT';
      header(STEER_COLOUR, inkOn(STEER_COLOUR), 'STEER', side);
      gauges(STEER_COLOUR, Math.min(5, Math.ceil(Math.abs(screen.deg) / 20)));
      centreLines(`${Math.abs(screen.deg)}°`, 'Let go and it centres', 270);
    } else if (screen.kind === 'button') {
      const b = screen.button;
      header(b.color, inkOn(b.color), b.code, 'PRESS TO GO');
      gauges(b.color, b.code === 'REV' ? 5 : 3);
      centreLines(b.label.toUpperCase(), b.hint, 176);
    } else {
      rest();
    }
    texture.needsUpdate = true;
  };

  return { texture, draw };
};
