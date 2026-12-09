import type { TRole } from '../roles';

// The build plan, read from the page itself: every [data-sec] is a section the ship cursor signs off, every [data-p]
// element is a piece, and each token in data-p is one task.

export type TKind = 'frame' | 'dup' | 'guide' | 'type' | 'write' | 'place' | 'paint' | 'measure' | 'ease' | 'focus' | 'check' | 'ship';

const STAGE: Record<TKind, number> = {
  frame: 0,
  dup: 0,
  guide: 0,
  type: 1,
  write: 1,
  place: 1,
  paint: 2,
  measure: 2,
  ease: 2,
  focus: 3,
  check: 3,
  ship: 4,
};

const OWNER: Record<TKind, TRole> = {
  frame: 'layout',
  dup: 'layout',
  guide: 'grid',
  measure: 'grid',
  type: 'type',
  write: 'copy',
  paint: 'colour',
  place: 'media',
  ease: 'motion',
  focus: 'access',
  check: 'checks',
  ship: 'ship',
};

// the token each kind leaves on its element, which the blueprint styles read
export const DONE: Record<TKind, string> = {
  frame: 'framed',
  dup: 'framed',
  type: 'typed',
  write: 'written',
  place: 'placed',
  paint: 'painted',
  ship: 'shipped',
  guide: '',
  measure: '',
  ease: '',
  focus: '',
  check: '',
};

// what other work waits for; guides, measures, easing, rings and stamps only decorate
const BLOCKING = new Set<TKind>(['frame', 'dup', 'type', 'write', 'place', 'paint']);
// these read a finished box, so they also wait for everything inside it
const AFTER_INSIDE = new Set<TKind>(['measure', 'focus', 'ease']);

export interface IBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

export type TState = 'idle' | 'running' | 'done';

export interface ITask {
  kind: TKind;
  role: TRole;
  piece: IPiece;
  deps: ITask[];
  after: ITask[];
  waiting: number;
  state: TState;
}

export interface IPiece {
  el: HTMLElement;
  section: ISection;
  parent: IPiece | null;
  children: IPiece[];
  master: IPiece | null;
  tasks: ITask[];
  // page coordinates, measured in batches and never inside the loop
  box: IBox;
  unlocked: boolean;
}

export interface ISection {
  el: HTMLElement;
  root: IPiece;
  pieces: IPiece[];
  tasks: ITask[];
  // guides and other marks that stay until the section ships
  marks: HTMLElement[];
}

export interface IPlan {
  sections: ISection[];
  pieces: IPiece[];
  tasks: ITask[];
}

const isKind = (token: string): token is TKind => token in STAGE;

const descendants = (p: IPiece): IPiece[] => p.children.flatMap((c) => [c, ...descendants(c)]);

export const scan = (): IPlan => {
  const plan: IPlan = { sections: [], pieces: [], tasks: [] };
  const byEl = new Map<Element, IPiece>();

  for (const el of document.querySelectorAll<HTMLElement>('[data-sec]')) {
    const section = { el, pieces: [], tasks: [], marks: [] } as unknown as ISection;
    for (const node of [el, ...el.querySelectorAll<HTMLElement>('[data-p]')]) {
      const p: IPiece = { el: node, section, parent: null, children: [], master: null, tasks: [], box: { x: 0, y: 0, w: 0, h: 0 }, unlocked: false };
      for (let up = node === el ? null : node.parentElement; up && !p.parent; up = up === el ? null : up.parentElement) p.parent = byEl.get(up) ?? null;
      p.parent?.children.push(p);
      byEl.set(node, p);
      section.pieces.push(p);
      plan.pieces.push(p);
      const kinds = (node.dataset.p ?? '').split(' ').filter(isKind);
      if (node === el) kinds.push('ship');
      for (const kind of kinds) {
        const task: ITask = { kind, role: OWNER[kind], piece: p, deps: [], after: [], waiting: 0, state: 'idle' };
        p.tasks.push(task);
        section.tasks.push(task);
        plan.tasks.push(task);
      }
    }
    section.root = byEl.get(el) as IPiece;
    plan.sections.push(section);
  }

  // a duplicate copies the nearest earlier sibling that is itself a piece
  for (const p of plan.pieces) {
    if (!p.tasks.some((t) => t.kind === 'dup')) continue;
    let sibling = p.el.previousElementSibling;
    while (sibling && !byEl.has(sibling)) sibling = sibling.previousElementSibling;
    p.master = sibling ? (byEl.get(sibling) ?? null) : null;
  }

  for (const task of plan.tasks) {
    const { piece: p } = task;
    const stage = STAGE[task.kind];
    const add = (dep: ITask) => dep !== task && !task.deps.includes(dep) && task.deps.push(dep);
    if (task.kind === 'ship') {
      p.section.tasks.forEach(add);
      continue;
    }
    for (const t of p.tasks) if (STAGE[t.kind] < stage) add(t);
    // a box comes before anything inside it, and text before the colour dropped into it
    for (let up = p.parent; up; up = up.parent) {
      for (const t of up.tasks) if (BLOCKING.has(t.kind) && (STAGE[t.kind] === 0 || STAGE[t.kind] < stage)) add(t);
    }
    const inside = task.kind === 'dup' && p.master ? [p.master, ...descendants(p.master)] : AFTER_INSIDE.has(task.kind) ? descendants(p) : [];
    // a copy needs only its master's boxes, so the copies' text and images are filled in side by side, many hands at once
    const needs = (t: ITask) => BLOCKING.has(t.kind) && (task.kind !== 'dup' || STAGE[t.kind] === 0);
    for (const d of inside) for (const t of d.tasks) if (needs(t)) add(t);
  }
  for (const task of plan.tasks) {
    task.waiting = task.deps.length;
    for (const dep of task.deps) dep.after.push(task);
  }
  return plan;
};

const pageBox = (r: DOMRect): IBox => ({ x: r.left + scrollX, y: r.top + scrollY, w: r.width, h: r.height });

export const boxOf = (el: Element) => pageBox(el.getBoundingClientRect());

// the boxes never change with the build (it only changes paint), so this runs at start and after a resize
export const measure = (plan: IPlan) => {
  for (const p of plan.pieces) if (!p.tasks.some((t) => t.state === 'running')) p.box = boxOf(p.el);
};

// #region Readers, called when a gesture starts so every number it shows is current
export interface ILine {
  top: number;
  bottom: number;
  left: number;
  right: number;
  chars: number;
}

// lines and character ends are in the element's own coordinates, so they hold under a scale from its corner
export interface IText {
  lines: ILine[];
  chars: string[];
  ends: number[];
  lineOf: number[];
  size: number;
  right: number;
}

export const readChars = (el: HTMLElement): IText => {
  const origin = el.getBoundingClientRect();
  const r = document.createRange();
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  const text: IText = { lines: [], chars: [], ends: [], lineOf: [], size: parseFloat(getComputedStyle(el).fontSize) || 16, right: 0 };
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const content = node.textContent ?? '';
    for (let i = 0; i < content.length; i++) {
      r.setStart(node, i);
      r.setEnd(node, i + 1);
      const c = r.getBoundingClientRect();
      if (c.width === 0 || c.height === 0) continue;
      const top = c.top - origin.top;
      const bottom = c.bottom - origin.top;
      let line = text.lines.at(-1);
      if (!line || top >= line.bottom - (line.bottom - line.top) * 0.4) {
        line = { top, bottom, left: c.left - origin.left, right: 0, chars: 0 };
        text.lines.push(line);
      }
      line.top = Math.min(line.top, top);
      line.bottom = Math.max(line.bottom, bottom);
      line.right = Math.max(line.right, c.right - origin.left);
      line.chars++;
      text.chars.push(content[i]);
      text.ends.push(c.right - origin.left);
      text.lineOf.push(text.lines.length - 1);
      text.right = Math.max(text.right, c.right - origin.left);
    }
  }
  return text;
};

// one entry per line box with its share of the characters, for copy written a line at a time
export const readLines = (el: HTMLElement): IText => {
  const origin = el.getBoundingClientRect();
  const r = document.createRange();
  r.selectNodeContents(el);
  const lines: ILine[] = [];
  for (const c of r.getClientRects()) {
    if (c.width < 1 || c.height < 1) continue;
    const top = c.top - origin.top;
    const bottom = c.bottom - origin.top;
    const mid = (top + bottom) / 2;
    const line = lines.find((l) => mid > l.top && mid < l.bottom);
    if (line) {
      line.left = Math.min(line.left, c.left - origin.left);
      line.right = Math.max(line.right, c.right - origin.left);
      line.top = Math.min(line.top, top);
      line.bottom = Math.max(line.bottom, bottom);
    } else lines.push({ top, bottom, left: c.left - origin.left, right: c.right - origin.left, chars: 0 });
  }
  lines.sort((a, b) => a.top - b.top);
  const total = (el.textContent ?? '').replace(/\s+/g, ' ').trim().length;
  const width = lines.reduce((sum, l) => sum + (l.right - l.left), 0) || 1;
  for (const l of lines) l.chars = Math.max(1, Math.round((total * (l.right - l.left)) / width));
  return { lines, chars: [], ends: [], lineOf: [], size: 0, right: Math.max(0, ...lines.map((l) => l.right)) };
};

export interface IGap {
  x: number;
  y: number;
  length: number;
  vertical: boolean;
  // the CSS that makes the space, when it accounts for all of it
  rule: string;
}

const named = (property: string, value: string, length: number) =>
  Math.abs(parseFloat(value) - length) < 1 ? `${property} ${Math.round(length)}px` : `${Math.round(length)}px`;

// lists measure the gap between their first two items; anything else measures the space above it
export const readGap = (el: HTMLElement): IGap | null => {
  const origin = el.getBoundingClientRect();
  const style = getComputedStyle(el);
  const [a, b] = el.children;
  if (/^(UL|OL|DL)$/.test(el.tagName) && a && b) {
    const ra = a.getBoundingClientRect();
    const rb = b.getBoundingClientRect();
    if (rb.left >= ra.right + 2) {
      const length = rb.left - ra.right;
      return { x: ra.right + scrollX, y: ra.top + Math.min(ra.height, rb.height) / 2 + scrollY, length, vertical: false, rule: named('gap', style.columnGap, length) };
    }
    if (rb.top >= ra.bottom + 2) {
      const length = rb.top - ra.bottom;
      return { x: rb.left + 32 + scrollX, y: ra.bottom + scrollY, length, vertical: true, rule: named('gap', style.rowGap, length) };
    }
  }
  const before = el.previousElementSibling?.getBoundingClientRect();
  if (!before || origin.top - before.bottom < 2) return null;
  const length = origin.top - before.bottom;
  return { x: origin.left + 40 + scrollX, y: before.bottom + scrollY, length, vertical: true, rule: named('margin-top', style.marginTop, length) };
};

// the content edges of a section, where its guides go
export const readInner = (el: HTMLElement) => {
  const box = boxOf(el);
  const style = getComputedStyle(el);
  const left = parseFloat(style.paddingLeft) || 0;
  const right = parseFloat(style.paddingRight) || 0;
  return { left: box.x + left, right: box.x + box.w - right, pad: left, width: box.w - left - right };
};

export const readFacts = (el: HTMLElement) => [...el.querySelectorAll('[data-fact]')].map(boxOf);

const MAX_TARGETS = 6;

// a list rings its items, since each item's heading link covers it; anything else rings its own links
export const readTargets = (el: HTMLElement) => {
  const items = /^(UL|OL)$/.test(el.tagName) ? [...el.children] : [...el.querySelectorAll('a[href], button')];
  return items
    .filter((item): item is HTMLElement => item instanceof HTMLElement)
    .slice(0, MAX_TARGETS)
    .map((item) => ({
      box: boxOf(item),
      radius: parseFloat(getComputedStyle(item).borderTopLeftRadius) || 0,
      el: item.matches('a[href], button') ? item : (item.querySelector<HTMLElement>('a[href]') ?? item),
    }));
};
// #endregion

// data-b holds the tokens a piece has earned, which the blueprint styles read
export const addToken = (el: HTMLElement, token: string) => {
  const tokens = new Set((el.dataset.b ?? '').split(' ').filter(Boolean));
  if (tokens.has(token)) return;
  tokens.add(token);
  el.dataset.b = [...tokens].join(' ');
};

export const dropToken = (el: HTMLElement, token: string) => {
  const tokens = (el.dataset.b ?? '').split(' ').filter((t) => t && t !== token);
  el.dataset.b = tokens.join(' ');
};
