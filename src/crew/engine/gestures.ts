import { press, travel, type ICursor } from './cursor';
import { contrast, curveOf, fontOf, grade, radiusOf, tokenOf } from './inspect';
import { chipWidth, put, putChip, size } from './layer';
import { clamp, easeBack, easeInOut, easeOut, lerp, wait, type IStep, type TGesture } from './motion';
import { readChars, readFacts, readGap, readInner, readLines, readTargets, type IText, type ITask, type TKind } from './plan';

// One gesture per task kind. Times are nominal milliseconds; the crew's tempo divides them.

export interface ITally {
  boxes: number;
  chars: number;
  copies: number;
  checks: number;
}

// everything a gesture draws or changes goes through here, so a gesture cut short leaves nothing behind
export interface IKit {
  c: ICursor;
  phone: boolean;
  tally: ITally;
  mark(kind: string, text?: string): HTMLElement;
  chip(text: string, x: number, y: number): HTMLElement;
  // fades the mark after ms of real time, even once the gesture has moved on
  linger(el: HTMLElement, ms: number): void;
  // keeps the mark until its section ships
  keep(el: HTMLElement): void;
  style(el: HTMLElement, property: string, value: string): void;
  token(el: HTMLElement, token: string): void;
}

type TGestureOf = (k: IKit, task: ITask) => TGesture;

const px = (n: number) => `${Math.round(n)}px`;
const dims = (w: number, h: number) => `${Math.round(w)} × ${Math.round(h)}`;

// a staircase that shows every line above the caret, the caret's own line up to x, and nothing below it
const stairs = (t: IText, line: number, x: number) => {
  const l = t.lines[line];
  const prev = t.lines[line - 1];
  const next = t.lines[line + 1];
  const top = prev ? (prev.bottom + l.top) / 2 : l.top - 60;
  const bottom = next ? (l.bottom + next.top) / 2 : l.bottom + 60;
  const w = t.right + 80;
  return `polygon(-80px -80px, ${w}px -80px, ${w}px ${top}px, ${x}px ${top}px, ${x}px ${bottom}px, -80px ${bottom}px)`;
};

// a crosshair drags a selection from corner to corner, its size chip counting as it goes
function* drag(k: IKit, x: number, y: number, w: number, h: number, ms: number): Generator<IStep, HTMLElement[], void> {
  const sel = k.mark('box');
  put(sel, x, y);
  size(sel, 0, 0);
  const label = k.chip(dims(0, 0), x, y);
  yield* press(k.c, 70);
  yield {
    ms,
    tick: (q) => {
      const e = easeInOut(q);
      size(sel, w * e, h * e);
      k.c.x = x + w * e;
      k.c.y = y + h * e;
      label.textContent = dims(w * e, h * e);
      putChip(label, k.c.x + 14, k.c.y + 16);
    },
  };
  return [sel, label];
}

const frame: TGestureOf = function* (k, task) {
  const { el, box } = task.piece;
  yield* travel(k.c, box.x, box.y, Math.min(box.w, box.h));
  const radius = radiusOf(el);
  const [sel, label] = yield* drag(k, box.x, box.y, box.w, box.h, clamp(260 + 0.22 * Math.hypot(box.w, box.h), 320, 760));
  k.token(el, 'framed');
  if (radius) {
    label.textContent += ` · radius ${px(radius)}`;
    // a longer label is kept on screen again
    putChip(label, box.x + box.w + 14, box.y + box.h + 16);
  }
  k.tally.boxes++;
  k.linger(sel, 240);
  k.linger(label, 1000);
  yield wait(60);
};

// step and repeat: a ghost of the master's box is dragged to where the copy goes
const dup: TGestureOf = function* (k, task) {
  const { el, box, master } = task.piece;
  const from = master?.box ?? box;
  const gx = Math.min(24, from.w / 3);
  const gy = Math.min(24, from.h / 3);
  yield* travel(k.c, from.x + gx, from.y + gy, Math.min(from.w, from.h));
  const ghost = k.mark('ghost');
  size(ghost, box.w, box.h);
  put(ghost, from.x, from.y);
  ghost.style.borderRadius = px(master ? radiusOf(master.el) : 0);
  yield* press(k.c, 70);
  yield {
    ms: clamp(180 + Math.hypot(box.x - from.x, box.y - from.y) * 0.32, 240, 600),
    tick: (q) => {
      const e = easeInOut(q);
      const x = lerp(from.x, box.x, e);
      const y = lerp(from.y, box.y, e);
      put(ghost, x, y);
      k.c.x = x + gx;
      k.c.y = y + gy;
    },
  };
  k.token(el, 'framed');
  k.tally.boxes++;
  k.tally.copies++;
  k.linger(ghost, 120);
  // the space the copy keeps from the one before it, as laid out
  const across = box.x >= from.x + from.w - 1 && Math.abs(box.y - from.y) < 8;
  const length = across ? box.x - (from.x + from.w) : box.y - (from.y + from.h);
  if (length >= 1) {
    const line = k.mark('measure');
    line.classList.add(across ? 'is-x' : 'is-y');
    const x = across ? from.x + from.w : box.x + 28;
    const y = across ? box.y + Math.min(box.h, from.h) / 2 : from.y + from.h;
    put(line, across ? x : x - 4, across ? y - 4 : y);
    size(line, across ? length : 9, across ? 9 : length);
    k.linger(line, 800);
    k.linger(k.chip(px(length), across ? x + length / 2 - 14 : x + 10, across ? y + 8 : y + length / 2 - 9), 800);
  }
  yield wait(60);
};

// two guides pulled in from the margins snap to the section's content edges and stay until it ships
const guide: TGestureOf = function* (k, task) {
  if (k.phone) return;
  const { el, box } = task.piece;
  const inner = readInner(el);
  // mid screen when the section allows it, always within the section
  const y = clamp(scrollY + innerHeight / 2, box.y + 60, box.y + box.h - 60);
  const pulls = [
    [inner.left - 56, inner.left, `padding ${px(inner.pad)}`],
    [inner.right + 56, inner.right, `width ${px(inner.width)}`],
  ] as const;
  for (const [from, to, text] of pulls) {
    yield* travel(k.c, from, y, 24);
    const line = k.mark('guide');
    size(line, 1, box.h);
    put(line, from, box.y);
    k.keep(line);
    yield* press(k.c, 60);
    yield {
      ms: 340,
      tick: (q) => {
        const x = lerp(from, to, easeOut(q));
        put(line, x, box.y);
        k.c.x = x;
      },
    };
    line.classList.add('is-snapped');
    const chip = k.chip(text, to < inner.right ? to + 10 : to - 10, y + 14);
    if (to >= inner.right) putChip(chip, to - chipWidth(chip) - 10, y + 14);
    yield wait(140);
    line.classList.remove('is-snapped');
    k.linger(chip, 900);
  }
};

const RAMP = [18, 24, 32, 40, 48, 64, 80, 96, 120];

// typed small, then stepped up through the type scale to its real size, the way a designer tries sizes
const type: TGestureOf = function* (k, task) {
  const { el, box } = task.piece;
  const t = readChars(el);
  if (!t.ends.length) return;
  const real = t.size;
  const small = Math.min(1, 18 / real);
  const first = t.lines[0];
  yield* travel(k.c, box.x + first.left * small, box.y + first.bottom * small, 24);
  k.style(el, 'transform-origin', '0 0');
  k.style(el, 'transform', `scale(${small})`);
  k.style(el, 'clip-path', stairs(t, 0, first.left));
  k.token(el, 'typing');
  const caret = k.mark('caret');
  for (let i = 0; i < t.ends.length; i++) {
    const l = t.lines[t.lineOf[i]];
    k.style(el, 'clip-path', stairs(t, t.lineOf[i], t.ends[i]));
    put(caret, box.x + t.ends[i] * small, box.y + l.top * small);
    size(caret, 2, (l.bottom - l.top) * small);
    k.c.x = box.x + t.ends[i] * small + 3;
    k.c.y = box.y + l.bottom * small;
    const ch = t.chars[i];
    yield wait(38 + ((i * 7) % 17) - 8 + (ch === ' ' ? 24 : /[,.:;!?]/.test(ch) ? 90 : 0));
  }
  k.tally.chars += t.ends.length;
  k.linger(caret, 0);
  const left = Math.min(...t.lines.map((l) => l.left));
  const last = t.lines[t.lines.length - 1];
  const sel = k.mark('box');
  const label = k.chip(px(real * small), 0, 0);
  // the selection hugs the text and its handle carries the cursor as the size steps up
  const hug = (s: number) => {
    const x = box.x + left * s;
    const y = box.y + first.top * s;
    const w = (t.right - left) * s;
    const h = (last.bottom - first.top) * s;
    put(sel, x, y);
    size(sel, w, h);
    k.c.x = x + w;
    k.c.y = y + h;
    // beside the last line, clear of the copy that usually sits below a heading; under it when the screen has no room
    if (x + w + 16 + chipWidth(label) <= scrollX + innerWidth - 24) putChip(label, x + w + 16, y + h - 20);
    else putChip(label, x + w - chipWidth(label), y + h + 8);
  };
  hug(small);
  let from = small;
  for (const step of [...RAMP.filter((s) => s > 18.5 && s < real - 0.5), real]) {
    const a = from;
    const b = step / real;
    label.textContent = px(step);
    yield {
      ms: step === real ? 150 : 70,
      tick: (q) => {
        const s = lerp(a, b, easeOut(q));
        k.style(el, 'transform', `scale(${s})`);
        hug(s);
      },
    };
    from = b;
  }
  label.textContent = fontOf(el);
  hug(1);
  yield wait(90);
  k.linger(sel, 200);
  k.linger(label, 1100);
};

// copy goes in a line at a time: one sweep per line and a quick carriage return
const write: TGestureOf = function* (k, task) {
  const { el, box } = task.piece;
  const t = readLines(el);
  if (!t.lines.length) return;
  const first = t.lines[0];
  yield* travel(k.c, box.x + first.left, box.y + first.bottom, 24);
  k.style(el, 'clip-path', stairs(t, 0, first.left));
  k.token(el, 'writing');
  const caret = k.mark('caret');
  for (let i = 0; i < t.lines.length; i++) {
    const l = t.lines[i];
    size(caret, 2, l.bottom - l.top);
    if (i > 0) {
      const p = t.lines[i - 1];
      yield {
        ms: 90,
        tick: (q) => {
          const e = easeInOut(q);
          k.c.x = box.x + lerp(p.right, l.left, e);
          k.c.y = box.y + lerp(p.bottom, l.bottom, e);
        },
      };
    }
    yield {
      ms: clamp(l.chars * 12, 90, 1100),
      tick: (q) => {
        const x = lerp(l.left, l.right, q);
        k.style(el, 'clip-path', stairs(t, i, x));
        put(caret, box.x + x, box.y + l.top);
        k.c.x = box.x + x + 3;
        k.c.y = box.y + l.bottom;
      },
    };
    k.tally.chars += l.chars;
  }
  k.linger(caret, 0);
};

// the picture lands once it has decoded, so it never pops in half drawn
const place: TGestureOf = function* (k, task) {
  const { el, box } = task.piece;
  const img = el.querySelector('img');
  let ready = !img;
  if (img) {
    img.loading = 'eager';
    img.decode().then(
      () => (ready = true),
      () => (ready = true),
    );
  }
  yield* travel(k.c, box.x, box.y, 40);
  const [sel, label] = yield* drag(k, box.x, box.y, box.w, box.h, clamp(240 + 0.18 * Math.hypot(box.w, box.h), 300, 620));
  yield { ms: 40, until: () => ready };
  k.token(el, 'placed');
  if (img?.naturalWidth) {
    label.textContent = `img ${dims(img.naturalWidth, img.naturalHeight)} · ${getComputedStyle(img).objectFit}`;
    putChip(label, box.x + box.w + 14, box.y + box.h + 16);
  }
  k.linger(sel, 240);
  k.linger(label, 1000);
  yield wait(120);
};

// a drop of the token's colour, with its name and value as the stylesheet has them
const paint: TGestureOf = function* (k, task) {
  const { el, box } = task.piece;
  const x = box.x + Math.min(box.w / 2, 48);
  const y = box.y + box.h / 2;
  yield* travel(k.c, x, y, Math.min(box.w, box.h));
  const token = tokenOf(el);
  if (token) {
    const swatch = k.mark('swatch');
    const dot = document.createElement('b');
    dot.style.background = token.value;
    swatch.append(dot, `${token.name} ${token.value}`);
    putChip(swatch, x + 16, y + 18);
    k.linger(swatch, 1000);
  }
  yield* press(k.c);
  const ripple = k.mark('ripple');
  k.token(el, 'painted');
  yield {
    ms: 420,
    tick: (q) => {
      put(ripple, x, y, ` scale(${0.3 + 1.6 * easeOut(q)})`);
      ripple.style.opacity = String(1 - q);
    },
  };
  yield wait(80);
};

// a dimension line across the space, labelled with the CSS that makes it when that accounts for all of it
const measure: TGestureOf = function* (k, task) {
  const gap = readGap(task.piece.el);
  if (!gap) return;
  yield* travel(k.c, gap.x, gap.y, 24);
  const line = k.mark('measure');
  line.classList.add(gap.vertical ? 'is-y' : 'is-x');
  yield* press(k.c, 60);
  yield {
    ms: clamp(160 + gap.length * 0.8, 200, 460),
    tick: (q) => {
      const length = gap.length * easeOut(q);
      put(line, gap.vertical ? gap.x - 4 : gap.x, gap.vertical ? gap.y : gap.y - 4);
      size(line, gap.vertical ? 9 : length, gap.vertical ? length : 9);
      k.c.x = gap.vertical ? gap.x : gap.x + length;
      k.c.y = gap.vertical ? gap.y + length : gap.y;
    },
  };
  const chip = k.chip(gap.rule, gap.vertical ? gap.x + 12 : gap.x + gap.length / 2 - 20, gap.vertical ? gap.y + gap.length / 2 - 9 : gap.y + 10);
  yield wait(100);
  k.linger(line, 900);
  k.linger(chip, 900);
};

// grab, pull and let go: the element springs back while the chip shows the page's own curve
const ease: TGestureOf = function* (k, task) {
  if (k.phone) return;
  const { el, box } = task.piece;
  const x = box.x + Math.min(box.w / 2, 120);
  const y = box.y + 18;
  yield* travel(k.c, x, y, 40);
  const [x1, y1, x2, y2] = curveOf(el);
  const chip = k.mark('curve');
  chip.innerHTML = `<svg viewBox="0 0 34 34"><path d="M2 32L32 2" class="is-base"/><path d="M2 32C${2 + x1 * 30} ${32 - y1 * 30} ${2 + x2 * 30} ${32 - y2 * 30} 32 2"/></svg>`;
  chip.append(`cubic-bezier(${[x1, y1, x2, y2].join(', ')})`);
  putChip(chip, x + 18, y + 16);
  yield* press(k.c, 80);
  const pull = (dy: number) => {
    k.style(el, 'translate', `0 ${dy}px`);
    k.c.y = y + dy;
  };
  yield { ms: 200, tick: (q) => pull(16 * easeOut(q)) };
  yield { ms: 620, tick: (q) => pull(16 * (1 - easeBack(q))) };
  k.linger(chip, 900);
};

// keyboard order and contrast: a ring and a Tab number per stop, then the ratio of the first stop's text
const focus: TGestureOf = function* (k, task) {
  const targets = readTargets(task.piece.el).filter((t) => t.box.w > 0);
  for (const [i, { box: b, radius }] of targets.entries()) {
    yield* travel(k.c, b.x + b.w - 8, b.y + b.h - 6, Math.min(b.w, b.h));
    const ring = k.mark('ring');
    put(ring, b.x - 4, b.y - 4);
    size(ring, b.w + 8, b.h + 8);
    ring.style.borderRadius = px(radius + 4);
    // above the stop, or below it when the stop sits at the top of the page
    const tag = k.chip(`Tab ${i + 1}`, b.x - 4, b.y - 28 < 4 ? b.y + b.h + 8 : b.y - 28);
    yield* press(k.c, 60);
    yield wait(100);
    k.linger(ring, 700);
    k.linger(tag, 700);
  }
  const first = targets[0];
  if (!first) return;
  const last = targets[targets.length - 1].box;
  k.linger(k.chip(grade(contrast(first.el)), last.x, last.y + last.h + 10), 1200);
  k.tally.checks++;
  yield wait(120);
};

// every figure is stamped, then the chip names the content entry it came from
const check: TGestureOf = function* (k, task) {
  const facts = readFacts(task.piece.el);
  for (const f of facts) {
    yield* travel(k.c, f.x + f.w + 2, f.y + f.h * 0.35, Math.max(24, f.w));
    yield* press(k.c, 70);
    const stamp = k.mark('stamp');
    stamp.innerHTML = '<svg viewBox="0 0 10 10"><path d="M2 5.2 4.2 7.3 8 2.8"/></svg>';
    yield { ms: 140, tick: (q) => put(stamp, f.x + f.w - 4, f.y - 12, ` scale(${lerp(1.5, 1, easeOut(q))})`) };
    k.tally.checks++;
    k.linger(stamp, 1600);
  }
  const source = task.piece.el.closest<HTMLElement>('[data-src]')?.dataset.src;
  const last = facts[facts.length - 1];
  if (source && last) k.linger(k.chip(`source chips.json · ${source}`, last.x, last.y + last.h + 8), 1100);
  yield wait(80);
};

// the ship cursor signs a section off at its top right, which is open space; a strip as short as the header is signed
// just under its rule, and a section whose top has scrolled away is signed where the reader is
const ship: TGestureOf = function* (k, task) {
  const { el, box } = task.piece;
  const inner = readInner(el);
  const corner = box.y + 24;
  const seen = corner > scrollY + 64 && corner < scrollY + innerHeight - 140;
  const y = box.h < 140 ? box.y + box.h + 22 : seen ? corner : clamp(scrollY + 110, corner, box.y + box.h - 24);
  const x = Math.min(inner.right, scrollX + innerWidth - 48) - 16;
  yield* travel(k.c, x, y, 40);
  const name = el.dataset.name ? ` · ${el.dataset.name}` : '';
  const tag = k.mark('ship', `Ship${name}`);
  // right aligned to the cursor, whatever the label's width
  put(tag, Math.round(x - 12), Math.round(y - 12), ' translateX(-100%)');
  yield* press(k.c, 110);
  tag.classList.add('is-lit');
  tag.textContent = `Shipped${name}`;
  k.token(el, 'shipped');
  yield wait(260);
  k.linger(tag, 1100);
};

export const GESTURES: Record<TKind, TGestureOf> = { frame, dup, guide, type, write, place, paint, measure, ease, focus, check, ship };
