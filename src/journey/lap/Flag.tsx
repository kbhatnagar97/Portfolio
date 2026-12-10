import { useEffect, useRef } from 'react';
import { reducedMotion } from '../scroll';

const SHADES = 24;
const tone = (base: readonly number[], k: number) => `rgb(${base.map((c) => Math.round(c * k)).join(' ')})`;
// a palette per square colour, darkest fold to brightest crest, so a frame allocates no colour strings
const PALETTE = [[243, 239, 231], [16, 18, 26]].map((base) => Array.from({ length: SHADES }, (_, i) => tone(base, 0.5 + (0.62 * i) / (SHADES - 1))));
const SQUARE = 85; // the squares' rough size on screen, px
const SUB = 2; // facets along each side of a square, so a fold curves through it instead of kinking at its edge
const TOP = 0.07; // the cloth's top edge, as a share of the canvas height

interface ICloth {
  w: number;
  h: number;
  /** Squares across, one hanging off each side so the waving edges never show. */
  cols: number;
  rows: number;
  xs: Float32Array;
  ys: Float32Array;
}

const clothFor = (w: number, h: number): ICloth => {
  const cols = Math.min(20, Math.max(8, Math.round(w / SQUARE) + 2));
  const cell = w / (cols - 2);
  const rows = cell > 0 ? Math.ceil((h * (1 - TOP)) / cell) + 2 : 0;
  const size = (rows * SUB + 1) * (cols * SUB + 1);
  return { w, h, cols, rows, xs: new Float32Array(size), ys: new Float32Array(size) };
};

/** Draws the waving checkered cloth at time t (seconds). */
const paint = (ctx: CanvasRenderingContext2D, cloth: ICloth, t: number) => {
  const { w, h, cols, rows, xs, ys } = cloth;
  const across = cols * SUB;
  const down = rows * SUB;
  const cell = w / (cols - 2);
  const step = cell / SUB;
  const amp = Math.min(w, h) * 0.035;
  for (let j = 0; j <= down; j++) {
    for (let i = 0; i <= across; i++) {
      const x = i * step - cell;
      const y = h * TOP + j * step;
      // folds run across the cloth and drift as the wind gusts; the left edge is held still, like a flag on its pole
      const phase = x * 0.011 + y * 0.0035 - t * 2.6;
      const hold = 0.35 + (0.65 * i) / across;
      const k = j * (across + 1) + i;
      xs[k] = x + Math.cos(phase) * amp * 0.3 * hold;
      ys[k] = y + (Math.sin(phase) + 0.35 * Math.sin(phase * 2.1 + 1.3)) * amp * hold;
    }
  }
  ctx.clearRect(0, 0, w, h);
  ctx.lineWidth = 1;
  for (let j = 0; j < down; j++) {
    for (let i = 0; i < across; i++) {
      const a = j * (across + 1) + i;
      const b = a + 1;
      const c = a + across + 2;
      const d = a + across + 1;
      // a facet leaning down to the right faces the light less: its shade follows the fold's slope
      const slope = (ys[b] - ys[a]) / step;
      const lit = Math.max(0, Math.min(SHADES - 1, Math.round((0.5 - slope * 2.2) * (SHADES - 1))));
      const colour = PALETTE[(Math.floor(i / SUB) + Math.floor(j / SUB)) % 2][lit];
      ctx.fillStyle = colour;
      // the stroke seals the hairline seams antialiasing leaves between facets of one square
      ctx.strokeStyle = colour;
      ctx.beginPath();
      ctx.moveTo(xs[a], ys[a]);
      ctx.lineTo(xs[b], ys[b]);
      ctx.lineTo(xs[c], ys[c]);
      ctx.lineTo(xs[d], ys[d]);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
  }
};

/** The checkered flag that rises over the end of the lap when no 3D view waves its own. It waves only while on screen. */
const Flag = () => {
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const el = canvas.current;
    const ctx = el?.getContext('2d');
    if (!el || !ctx) return;
    let cloth = clothFor(0, 0);
    let raf = 0;
    let inView = false;
    const still = reducedMotion();

    const size = () => {
      const dpr = Math.min(devicePixelRatio || 1, 1.5);
      cloth = clothFor(el.clientWidth, el.clientHeight);
      el.width = Math.round(cloth.w * dpr);
      el.height = Math.round(cloth.h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      paint(ctx, cloth, performance.now() / 1000);
    };
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      paint(ctx, cloth, now / 1000);
    };
    // a mounted 3D view draws the flag in its scene
    const covered = () => !!el.closest('.lap')?.querySelector(':scope > .lap__stage[data-view="3d"]');
    const run = (want: boolean) => {
      const on = want && !covered();
      if (on === !!raf || still) return;
      if (on) raf = requestAnimationFrame(frame);
      else {
        cancelAnimationFrame(raf);
        raf = 0;
      }
    };
    const resize = new ResizeObserver(size);
    const sight = new IntersectionObserver(([e]) => {
      inView = e.isIntersecting;
      run(inView && !document.hidden);
    });
    const onVisibility = () => run(inView && !document.hidden);
    resize.observe(el);
    sight.observe(el);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      run(false);
      resize.disconnect();
      sight.disconnect();
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  return (
    <div className='flag' aria-hidden='true'>
      <canvas ref={canvas} className='flag__cloth' />
    </div>
  );
};

export default Flag;
