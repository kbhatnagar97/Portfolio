import type { IRole, TRole } from '../roles';
import { layer } from './layer';
import { clamp, smoother, wait, type TGesture } from './motion';

// A crew cursor: a short nose on the hot spot, a helmet in the role's colour and stripe, and a tool glyph that shows
// while it works. Colour is never the only cue: stripe, glyph and name tag differ per role too.

export interface ICursor {
  role: IRole;
  index: number;
  el: HTMLElement;
  // the hot spot in page coordinates, and its speed in px per second
  x: number;
  y: number;
  vx: number;
  vy: number;
  lean: number;
  out: boolean;
  named: boolean;
  idle: number;
}

const GLYPH: Record<TRole, string> = {
  layout: 'M0 2.6V0h2.6M5.4 0H8v2.6M8 5.4V8H5.4M2.6 8H0V5.4',
  grid: 'M2 0v8M6 0v8M0 4h8',
  type: 'M.5 1h7M4 1v6.5',
  copy: 'M0 1.5h8M0 4h8M0 6.5h5',
  colour: 'M4 .6S1.2 3.8 1.2 5.3a2.8 2.8 0 0 0 5.6 0C6.8 3.8 4 .6 4 .6Z',
  media: 'M.5 1h7v6H.5zM.5 6 3 3.5l2 2 1-1L7.5 6',
  motion: 'M.5 7.5C3.5 7.5 4 .5 7.5.5',
  access: 'M4 1a3 3 0 1 1 0 6 3 3 0 0 1 0-6M4 3.4v1.2',
  checks: 'M.8 4.2 3 6.4l4.2-4.8',
  ship: 'M1.2 8V.6M1.2 1h5.6L5.4 3l1.4 2H1.2',
};

const STRIPE: Record<TRole, string> = {
  layout: 'M9 18.5h15',
  grid: 'M12.5 9.5v11M15.5 9.5v11',
  type: 'M9 12.5h4',
  copy: 'M10.5 20 21 9.5',
  colour: 'M11 18.5h.01M15 18.5h.01M19 18.5h.01',
  media: 'M9 16.5h15M9 19.5h15',
  motion: 'M9.5 16l2.5 2.5 2.5-2.5 2.5 2.5 2.5-2.5',
  access: 'M16.5 9v12',
  checks: 'M10 16.5h3v3h-3zM16 16.5h3v3h-3zM13 13.5h3v3h-3z',
  ship: 'M9 19.5h15',
};

const svg = (role: TRole) =>
  `<svg class="cursor__svg" viewBox="0 0 32 28" width="32" height="28">` +
  `<path class="cursor__nose" d="M1.5 1.5 11 5.6 5.6 11Z"/>` +
  `<g transform="rotate(-10 16.5 15)"><rect class="cursor__shell" x="7" y="8" width="19" height="14" rx="5"/>` +
  `<path class="cursor__stripe" d="${STRIPE[role]}"/><rect class="cursor__visor" x="15" y="11" width="9" height="3.6" rx="1.8"/></g>` +
  `<g class="cursor__badge"><circle cx="26" cy="22" r="5.6"/><path transform="translate(22 18)" d="${GLYPH[role]}"/></g></svg>`;

export const createCursor = (role: IRole, index: number): ICursor => {
  const el = document.createElement('div');
  el.className = 'cursor is-home';
  el.style.setProperty('--c', role.colour);
  el.innerHTML = `${svg(role.id)}<span class="cursor__label">${role.id}</span>`;
  layer.append(el);
  return { role, index, el, x: 0, y: 0, vx: 0, vy: 0, lean: 0, out: false, named: false, idle: 0 };
};

// leans into horizontal speed like a body would, and settles in about 120 ms
export const draw = (c: ICursor, dt: number) => {
  const lean = clamp(c.vx / 140, -c.role.lean, c.role.lean);
  c.lean += (lean - c.lean) * (1 - Math.exp(-dt / 120));
  c.el.style.transform = `translate3d(${c.x - 1}px, ${c.y - 1}px, 0) rotate(${c.lean.toFixed(2)}deg)`;
};

const nameTimers = new WeakMap<ICursor, number>();

// a later call restarts the clock, so the name never drops early
export const showName = (c: ICursor, ms: number) => {
  clearTimeout(nameTimers.get(c));
  c.el.classList.add('is-named');
  nameTimers.set(c, window.setTimeout(() => c.el.classList.remove('is-named'), ms));
};

// Fitts's law with the role's own constants, on one gentle arc that bends to the role's side
export function* travel(c: ICursor, x: number, y: number, target = 40): TGesture {
  // a cursor far off screen starts from the nearest edge, where the trip is seen
  const edge = innerHeight + 80;
  if (c.y < scrollY - edge || c.y > scrollY + innerHeight + edge) c.y = c.y < scrollY ? scrollY - 60 : scrollY + innerHeight + 60;
  const x0 = c.x;
  const y0 = c.y;
  const d = Math.hypot(x - x0, y - y0);
  if (d < 2) {
    c.x = x;
    c.y = y;
    return;
  }
  const ms = clamp(c.role.a + c.role.b * Math.log2(1 + d / clamp(target, 24, 160)), 160, 900);
  const bend = Math.min(72, d * 0.09) * (c.index % 2 ? 1 : -1);
  const mx = (x0 + x) / 2 - ((y - y0) / d) * bend;
  const my = (y0 + y) / 2 + ((x - x0) / d) * bend;
  yield {
    ms,
    tick: (k) => {
      const e = smoother(k);
      const u = 1 - e;
      c.x = u * u * x0 + 2 * u * e * mx + e * e * x;
      c.y = u * u * y0 + 2 * u * e * my + e * e * y;
    },
  };
}

export function* press(c: ICursor, ms = 90): TGesture {
  c.el.classList.add('is-pressed');
  yield wait(ms);
  c.el.classList.remove('is-pressed');
}
