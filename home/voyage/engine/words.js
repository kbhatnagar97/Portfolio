// The words. They are real text on top of the picture, so they stay sharp, can be read aloud, selected and pressed.
// A chapter lists its beats, each with its place on that chapter's clock:
//   { at: [0.2, 1.4], place: 'l', phone: 'b', enter: 'left', leave: 'up', by: 'letter', ink: '#fff',
//     parts: [['huge', 'Falling'], ['say', 'One sentence.'], ['actions', [{ label: 'Open its page', page: 'hapnin' }, { label: 'Visit', href: 'https://…' }]]] }
// place: tl t tr l c r bl b br.   enter, leave: up down left right near far turn fade.   by: letter word line all.
// parts: huge title say small label figure html actions.   A beat may also bring set(k, element, ctx), called each picture while it is on screen.
import { clamp, easeOut, easeOutLong, easeIn, seg } from './clock.js';

const WAYS = {
  up: [0, 1.05, 0, 0, 0], down: [0, -1.05, 0, 0, 0], left: [1.4, 0, 0, 0, 0], right: [-1.4, 0, 0, 0, 0],
  near: [0, 0, 1.5, 0, 14], far: [0, 0, -0.55, 0, 10], turn: [0, 0.5, 0, 38, 0], fade: [0, 0, 0, 0, 0],
};
const MASKED = new Set(['up', 'down']); // these rise out of a line, as if the page were cut there

const make = (tag, name, text) => Object.assign(document.createElement(tag), { className: name, ...(text !== undefined && { textContent: text }) });

// a text cut into the pieces that move one after another. Readers of the page hear it whole
function split(text, by) {
  const pieces = [], lines = text.split('\n').map((line) => {
    const row = make('span', 'row');
    for (const [i, word] of line.split(' ').entries()) {
      if (i) row.append(' ');
      const box = make('span', 'word');
      for (const piece of by === 'letter' ? [...word] : [word]) { const el = make('span', 'bit', piece); box.append(el); pieces.push(el); }
      row.append(box);
    }
    return row;
  });
  return { lines, pieces: by === 'line' ? lines : pieces };
}

export function createWords(root, { act, calm }) {
  const beats = [], sections = new Map();

  const partOf = ([kind, content], beat, moving) => {
    if (kind === 'actions') {
      const row = make('div', 'actions');
      for (const a of content) {
        const el = make(a.href ? 'a' : 'button', 'press' + (a.quiet ? ' quiet' : ''), a.label);
        if (a.href) Object.assign(el, { href: a.href }, a.href.startsWith('mailto:') ? {} : { target: '_blank', rel: 'noopener' }); else { el.type = 'button'; el.addEventListener('click', () => (a.act ? a.act(el) : act(a))); }
        if (a.say) el.setAttribute('aria-label', a.say);
        row.append(el);
      }
      moving.push({ pieces: [row], span: 0.6, soft: true });
      return row;
    }
    if (kind === 'html') {
      const el = make('div', 'html');
      if (content instanceof Node) el.append(content); else el.innerHTML = content;
      moving.push({ pieces: [el], span: 0.6, soft: true });
      return el;
    }
    const el = make(kind === 'huge' ? 'h2' : 'p', kind), by = beat.by || (kind === 'huge' || kind === 'title' ? 'letter' : kind === 'say' ? 'word' : 'line'), { lines, pieces } = split(content, calm ? 'line' : by);
    const heard = make('span', 'unseen', content.replaceAll('\n', ' ')), seen = make('span', 'seen');
    seen.setAttribute('aria-hidden', 'true');
    seen.append(...lines);
    el.append(heard, seen);
    moving.push({ pieces, span: 0.5, soft: kind !== 'huge' && kind !== 'title' && kind !== 'figure' });
    return el;
  };

  const move = (part, k, [x, y, z, turn, blur], leaving, masked) => {
    const n = part.pieces.length, wait = n > 1 ? 0.55 : 0;
    part.pieces.forEach((el, i) => {
      const own = clamp((k - (i / Math.max(1, n - 1)) * wait) / (1 - wait)), off = leaving ? easeIn(own) : 1 - (part.soft ? easeOut(own) : easeOutLong(own));
      const s = el.style;
      if (off <= 0) { s.transform = ''; s.opacity = ''; s.filter = ''; return; }
      const sign = leaving ? -1 : 1, far = part.soft ? 0.5 : 1;
      s.transform = `translate(${(x * off * sign * far).toFixed(3)}em, ${(y * off * sign * far).toFixed(3)}em)${turn ? ` rotate(${(turn * off * sign).toFixed(1)}deg)` : ''}${z ? ` scale(${Math.max(0.01, 1 + z * off * (leaving ? 1.2 : 1)).toFixed(3)})` : ''}`;
      s.opacity = masked && !part.soft ? '' : (1 - off).toFixed(3);
      s.filter = blur && !calm ? `blur(${(blur * off).toFixed(1)}px)` : '';
    });
  };

  return {
    beats,
    add(chapter, list) {
      const section = make('section', 'chapter');
      section.dataset.chapter = chapter;
      section.hidden = true;
      sections.set(chapter, section);
      root.append(section);
      for (const beat of list) {
        const el = make('div', `beat at-${beat.place || 'c'} phone-${beat.phone || beat.place || 'c'} ${beat.className || ''}`), moving = [], enter = beat.enter || 'up', leave = beat.leave || enter;
        el.append(...beat.parts.map((part) => partOf(part, beat, moving)));
        if (beat.ink) el.style.setProperty('--ink', beat.ink);
        el.classList.toggle('masked', MASKED.has(enter) && MASKED.has(leave));
        el.inert = true;
        section.append(el);
        beats.push({ ...beat, chapter, el, moving, enter, leave, state: 'away' });
      }
    },
    // clocks: chapter id to its clock, for the chapters on screen
    set(clocks, ctx) {
      // Only the words of these chapters are laid out. The page's colors change with every picture, and then the browser works out the look of every word again:
      // with all of them laid out, Safari held on to megabytes more for each second of scrolling
      for (const [chapter, section] of sections) if (section.hidden !== !(chapter in clocks)) section.hidden = !section.hidden;
      for (const b of beats) {
        const c = clocks[b.chapter], [from, to] = b.at, first = b.in ?? 0.32, last = b.out ?? 0.26;
        // the opening words arrive by themselves, not by scrolling
        const arrived = b.arrive ? b.arrive(ctx) : c === undefined ? 0 : seg(c, from, from + first), left = c === undefined ? 0 : seg(c, to - last, to);
        const on = c !== undefined && c > from - (b.arrive ? 9 : 0) && c < to && arrived > 0;
        if (!on) { if (b.state !== 'away') { b.state = 'away'; b.el.classList.remove('on'); b.el.inert = true; } continue; }
        if (b.state === 'away') { b.el.classList.add('on'); b.el.inert = false; b.state = 'new'; }
        const still = calm || (arrived >= 1 && left <= 0);
        if (calm) { b.el.style.opacity = Math.min(arrived > 0.5 ? 1 : 0, left < 0.5 ? 1 : 0); } else if (!still || b.state !== 'still') {
          const leaving = left > 0, way = WAYS[leaving ? b.leave : b.enter], masked = b.el.classList.contains('masked');
          for (const [i, part] of b.moving.entries()) { const wait = b.moving.length > 1 ? (i / b.moving.length) * 0.4 : 0; move(part, leaving ? left : clamp((arrived - wait) / (1 - wait)), way, leaving, masked); }
        }
        b.state = still ? 'still' : 'moving';
        b.set?.(clamp((c - from) / (to - from)), b.el, ctx);
      }
    },
  };
}
