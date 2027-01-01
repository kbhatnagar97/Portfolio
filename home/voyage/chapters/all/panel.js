// Real buttons laid exactly over the board's keys and lines, so a keyboard and a screen reader can do everything the pointer can.
// They are clear as glass: what is seen is the board itself.
import * as THREE from 'three';
import { KINDS, LISTS, ROWS } from './plan.js';

const make = (tag, name, text) => Object.assign(document.createElement(tag), { className: name, ...(text !== undefined && { textContent: text }) });
const domainOf = (url) => url.replace(/^https?:\/\/(www\.)?/, '').replace(/\/.*$/, '');

export function createPanel({ plan, state }) {
  const element = make('div', 'all-panel'), keys = make('div', 'all-keys'), lines = make('ol', 'all-lines'), open = make('div', 'all-open actions');
  keys.setAttribute('role', 'group');
  keys.setAttribute('aria-label', 'Show one kind of project');
  const keyButtons = plan.keys.map((k) => {
    const b = make('button', 'all-key', `${k.kind}, ${k.count} projects`);
    b.type = 'button';
    b.addEventListener('click', () => state.stage?.pick(k.kind));
    keys.append(b);
    return b;
  });
  let focus = -1, hovering = false;
  const lineButtons = Array.from({ length: ROWS }, (_, r) => {
    const item = make('li'), b = make('button', 'all-line');
    b.type = 'button';
    b.addEventListener('click', () => { const w = LISTS[state.list][r]; if (w) state.stage?.open(w); });
    b.addEventListener('focus', () => { if (b.matches(':focus-visible')) focus = r; });
    b.addEventListener('blur', () => { if (focus === r) focus = -1; });
    item.append(b);
    lines.append(item);
    return b;
  });
  const page = make('button', 'press quiet'), visit = make('a', 'press');
  page.type = 'button';
  Object.assign(visit, { target: '_blank', rel: 'noopener' });
  page.addEventListener('click', () => { const w = LISTS[state.list][state.line]; if (w) state.stage?.open(w); });
  open.append(page, visit);
  for (const type of ['pointerenter', 'focusin']) open.addEventListener(type, () => { hovering = true; });
  for (const type of ['pointerleave', 'focusout']) open.addEventListener(type, () => { hovering = false; });
  element.append(keys, lines, open);

  const a = new THREE.Vector3(), b = new THREE.Vector3();
  let listed = '', opened = null;
  // lay an element over a rectangle of the board
  const over = (el, ctx, x0, y0, x1, y1, z) => {
    const { matrix } = state.stage.one;
    a.set(x0, y1, z).applyMatrix4(matrix).project(ctx.camera);
    b.set(x1, y0, z).applyMatrix4(matrix).project(ctx.camera);
    const left = ((a.x + 1) * ctx.W) / 2, top = ((1 - a.y) * ctx.H) / 2, css = `left:${left.toFixed(1)}px;top:${top.toFixed(1)}px;width:${(((b.x + 1) * ctx.W) / 2 - left).toFixed(1)}px;height:${(((1 - b.y) * ctx.H) / 2 - top).toFixed(1)}px`;
    if (el.style.cssText !== css) el.style.cssText = css;
  };

  return {
    element,
    focused: () => focus,
    busy: () => hovering,
    set(ctx) {
      if (!state.stage) return;
      const list = LISTS[state.list];
      plan.keys.forEach((k, i) => { over(keyButtons[i], ctx, k.x - k.wide / 2, k.y - k.high / 2, k.x + k.wide / 2, k.y + k.high / 2, 0.25); keyButtons[i].setAttribute('aria-pressed', String(state.list === KINDS[i])); });
      if (listed !== state.list) {
        listed = state.list;
        lineButtons.forEach((el, r) => { const w = list[r]; el.hidden = !w; if (w) el.textContent = `${w.name}. ${w.category}, ${w.status}${w.year ? `, ${w.year}` : ''}. Open its page`; });
      }
      list.forEach((w, r) => over(lineButtons[r], ctx, plan.left, plan.rowY(r) - plan.stepY / 2, plan.right, plan.rowY(r) + plan.stepY / 2, 0.1));
      const w = list[state.line];
      if (w && w !== opened) {
        opened = w;
        page.textContent = 'Open its page';
        page.setAttribute('aria-label', `Open the page of ${w.name}`);
        visit.hidden = !w.live || !w.url;
        if (!visit.hidden) { visit.href = w.url; visit.textContent = 'Visit it'; visit.setAttribute('aria-label', `Visit ${domainOf(w.url) || w.name}`); }
      }
      const { car } = plan, top = state.stage.rideY();
      if (plan.small) over(open, ctx, state.stage.rideX(), top - car.high + 0.04, state.stage.rideX() + car.wide, top - car.high + 0.98, car.z);
      else over(open, ctx, car.x + 0.1, top - car.high - 2.4, car.x + car.wide, top - car.high - 0.25, car.z);
    },
  };
}
