// The crew's drawing layer: one aria-hidden node over the page in page coordinates, so cursors and marks stay glued
// to what they mark with no per frame scroll work. It holds nothing focusable.

export const layer = document.createElement('div');
layer.className = 'crew-layer';
layer.setAttribute('aria-hidden', 'true');

export const put = (el: HTMLElement, x: number, y: number, extra = '') => {
  el.style.transform = `translate3d(${x}px, ${y}px, 0)${extra}`;
};

export const size = (el: HTMLElement, w: number, h: number) => {
  el.style.width = `${Math.max(0, w)}px`;
  el.style.height = `${Math.max(0, h)}px`;
};

// a new mark waits outside the clipped layer until its gesture places it
export const mark = (kind: string, colour: string, text?: string) => {
  const el = document.createElement('div');
  el.className = `mark mark--${kind}`;
  el.style.setProperty('--c', colour);
  el.style.transform = 'translate3d(-999px, -999px, 0)';
  if (text !== undefined) el.textContent = text;
  layer.append(el);
  return el;
};

const chips: HTMLElement[] = [];
let chipCap = 4;

export const setChipCap = (n: number) => {
  chipCap = n;
};

const forget = (el: HTMLElement) => {
  const i = chips.indexOf(el);
  if (i >= 0) chips.splice(i, 1);
};

export const fade = (el: HTMLElement) => {
  forget(el);
  if (!el.isConnected || el.classList.contains('is-fading')) return;
  el.classList.add('is-fading');
  setTimeout(() => el.remove(), 400);
};

export const drop = (el: HTMLElement) => {
  forget(el);
  el.remove();
};

// inspector chips print measured CSS; too many at once is noise, so the oldest goes first
export const chip = (colour: string, text: string) => {
  const el = mark('chip', colour, text);
  chips.push(el);
  while (chips.length > chipCap) fade(chips[0]);
  return el;
};

// Geist Mono at 11px is about 6.7px a character; chips are kept inside the viewport without a layout read
export const chipWidth = (el: HTMLElement) => (el.textContent?.length ?? 0) * 6.7 + 26;

// inside the viewport across, and never above the top of the page, where the layer clips
export const putChip = (el: HTMLElement, x: number, y: number) => {
  put(el, Math.round(Math.max(scrollX + 8, Math.min(x, scrollX + innerWidth - chipWidth(el) - 24))), Math.round(Math.max(4, y)));
};

export const clear = () => {
  chips.length = 0;
  for (const el of [...layer.children]) if (el.classList.contains('mark')) el.remove();
};
