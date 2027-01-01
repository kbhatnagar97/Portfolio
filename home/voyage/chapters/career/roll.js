// The words of the drive: one long roll that turns as you scroll, like the credits of a film on a drum.
// Every part of the career is a block on it. A block is read while the ring is in the middle of its stretch, and rolls away as the next one begins.
import { clamp, seg, smooth, smoother } from '../../engine/clock.js';
import { LAST, STOPS, ride } from './ride.js';

const SPACING = 3.2; // from one block to the next, in drum radii: one is gone before the next comes
const EDGE = 1.36; // radians round the drum where a line is last seen

const make = (tag, name, text) => Object.assign(document.createElement(tag), { className: name, textContent: text });

export function createRoll() {
  const root = make('div', 'career-roll', ''), strip = make('div', 'strip', '');
  const blocks = STOPS.map((s, i) => {
    const block = make('section', 'stop', '');
    block.append(make('p', 'name', s.name), make('p', 'when', s.when), make('p', 'fig', s.fig), make('p', 'line', s.line), ...s.more.map((text) => make('p', 'more', text)));
    block.dataset.at = i;
    strip.append(block);
    return block;
  });
  root.append(strip);
  const lines = blocks.flatMap((block, i) => [...block.children].map((el) => ({ el, i, y: 0, shown: true })));
  let measured = '', reach = 300;

  // where every line lies on the unrolled strip, with the middle of each block a fixed step from the last
  const measure = () => {
    reach = root.clientHeight * 0.5;
    for (const line of lines) { const block = blocks[line.i]; line.y = line.i * SPACING * reach + line.el.offsetTop + line.el.offsetHeight / 2 - block.offsetHeight / 2; }
  };

  return {
    root,
    // c: the chapter's clock. Gives back which stop is being read
    set(c, ctx) {
      const key = `${ctx.W} ${ctx.H} ${document.fonts.status}`;
      if (key !== measured) { measured = key; measure(); }
      const d = ride(c).u - 0.5, i = clamp(Math.floor(d), 0, LAST - 1), f = d - i, at = (i + (f > 0 && f < 1 ? smoother(f) : f)) * SPACING * reach;
      for (const line of lines) {
        const angle = (line.y - at) / reach, gate = line.i === i ? 1 - smooth(seg(f, 0.3, 0.42)) : line.i === i + 1 ? smooth(seg(f, 0.58, 0.7)) : 0, seen = Math.abs(angle) < EDGE && gate > 0;
        if (seen !== line.shown) { line.shown = seen; line.el.style.visibility = seen ? '' : 'hidden'; }
        if (!seen) continue;
        const flat = Math.cos(angle), s = line.el.style;
        s.transform = `translate3d(${(-(1 - flat) * 22).toFixed(1)}px, ${(Math.sin(angle) * reach - (line.y - line.i * SPACING * reach)).toFixed(1)}px, 0) scaleY(${flat.toFixed(3)})`;
        s.opacity = (clamp(flat * 1.35 - 0.3) * gate).toFixed(3);
      }
      return clamp(Math.round(d), 0, LAST);
    },
  };
}
