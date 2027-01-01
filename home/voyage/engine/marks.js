// Live readings that hang on things in the scene: a thin line, and two short lines of numbers worked out from what is on the screen right now.
//   { at: [1.2, 2.4], on: [x, y, z] or (out, ctx, live) => out, side: 'r', reach: 70, lines: (ctx, live, c) => ['orbit 11.2 r', '0.21 c'], phone: true }
// on is a place in the chapter's own space. Never invent a number here: work it out, or read it from content.
import * as THREE from 'three';
import { clamp, damp, during } from './clock.js';

const SECONDS = 0.1; // how often the numbers change. Faster cannot be read
const SIDES = { r: [1, -0.5], l: [-1, -0.5], t: [0.45, -1], b: [0.45, 1] };

const LETTER = 8.5, MARGIN = 14, FOOT = 76; // pixels: how wide one letter is, what stays free at the side of the screen, and how high the line of live numbers at the bottom and two lines of a mark are together

const hang = (m, side) => {
  if (m.hung === side) return;
  const [x, y] = SIDES[side], reach = m.reach || 64, l = Math.hypot(x, y);
  m.hung = side;
  m.el.classList.toggle('side-l', side === 'l');
  m.line.style.cssText = `width:${reach}px;transform:rotate(${Math.atan2(y, x)}rad)`;
  m.note.style.transform = `translate(${(x / l) * reach}px, ${(y / l) * reach}px)`;
};

// the wanted side, or the other one where the text would run off the screen
const roomySide = (m, side, x, W) => {
  const wide = Math.abs(SIDES[side][0]) * (m.reach || 64) + 8 + Math.max(...m.said.split('\n').map((line) => line.length)) * LETTER + MARGIN;
  if (side === 'r') return x + wide > W && x - wide > 0 ? 'l' : 'r';
  return x - wide < 0 && x + wide < W ? 'r' : 'l';
};

export function createMarks(root) {
  const all = [], spot = new THREE.Vector3();
  let since = 1;
  return {
    add(one, list) {
      for (const mark of list) {
        const el = document.createElement('div'), line = document.createElement('i'), note = document.createElement('p');
        el.className = `mark${mark.phone ? '' : ' wide-only'}`;
        el.append(line, note);
        root.append(el);
        const m = { ...mark, one, el, line, note, shown: 0, said: '', hung: '' };
        hang(m, mark.side || 'r');
        all.push(m);
      }
    },
    set(clocks, ctx) {
      since += ctx.dt;
      const fresh = since >= SECONDS;
      if (fresh) since = 0;
      for (const m of all) {
        const c = clocks[m.one.id], { live } = m.one, on = c !== undefined && live && !(ctx.tall && !m.phone) ? during(c, m.at[0], m.at[0] + 0.18, m.at[1] - 0.15, m.at[1]) : 0;
        let want = on;
        if (on > 0) {
          const place = typeof m.on === 'function' ? m.on(spot, ctx, live) : spot.set(...m.on);
          if (place) { spot.applyMatrix4(m.one.matrix).project(ctx.camera); if (spot.z > 1 || Math.abs(spot.x) > 1 || Math.abs(spot.y) > 1) want = 0; } else want = 0;
          const { side = 'r' } = m, x = ((spot.x + 1) * ctx.W) / 2, y = ((1 - spot.y) * ctx.H) / 2;
          if (want > 0 && (side === 'r' || side === 'l')) hang(m, roomySide(m, side, x, ctx.W));
          if (y + SIDES[side][1] * (m.reach || 64) * 0.9 > ctx.H - FOOT) want = 0; // it would lie on the line at the bottom
          if (want > 0) m.el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
        }
        const before = m.shown;
        m.shown = on > 0 ? Math.min(on, damp(m.shown, want, 10, ctx.dt)) : 0;
        if (m.shown < 0.004) m.shown = 0;
        if (m.shown !== before) { m.el.style.opacity = m.shown.toFixed(3); m.el.style.visibility = m.shown ? 'visible' : 'hidden'; m.el.style.setProperty('--drawn', clamp(m.shown * 1.6).toFixed(3)); }
        if (m.shown && (fresh || !m.said)) { const text = m.lines(ctx, live, c).join('\n'); if (text !== m.said) m.note.textContent = m.said = text; }
      }
    },
  };
}
