// The same road as an ordinary page, for devices that cannot draw 3D: every chapter in its own colors with its words and buttons, and the pages behind them.
// ?plain shows it on any device. retry: for one that could draw it and ran out of memory, a way back to the flight
import { STORY } from './story.js';
import { pageOf } from './pages/book.js';
import { REPORT, openReport } from '../lib/report.js';

const make = (tag, name, text) => Object.assign(document.createElement(tag), { className: name, textContent: text ?? '' });
const TAGS = { huge: 'h2', title: 'h2' };

export function showPlain(films, { retry } = {}) {
  const dialog = document.querySelector('#page'), words = dialog.querySelector('#page-words'), root = make('main', 'plain-road');
  const open = (id, at) => {
    const page = pageOf(id);
    if (!page) return;
    words.innerHTML = page.html(true);
    films.fill(words);
    if (!dialog.open) dialog.showModal();
    page.opened?.(words);
    dialog.scrollTop = 0;
    if (at) words.querySelector('#at-' + CSS.escape(at))?.scrollIntoView();
  };
  const button = ({ label, href, page, at, to }) => {
    if (href) return Object.assign(make('a', 'press', label), { href }, href.startsWith('mailto') ? {} : { target: '_blank', rel: 'noopener' });
    const el = Object.assign(make('button', 'press', label), { type: 'button' });
    el.addEventListener('click', () => (page ? open(page, at) : document.getElementById('plain-' + to)?.scrollIntoView({ behavior: 'smooth' })));
    return el;
  };
  if (retry) {
    const note = make('section', 'retry'), again = Object.assign(make('button', 'press', 'Try the flight again'), { type: 'button' });
    again.addEventListener('click', retry);
    note.append(make('p', 'say', 'This device ran out of memory for the flight. Here is the same journey as a page.'), again);
    root.append(note);
  }
  for (const { chapter } of STORY) {
    const section = make('section', ''), { top, low, ink, accent } = chapter.world || {}, parts = (chapter.words || []).flatMap((beat) => beat.parts);
    section.id = 'plain-' + chapter.id;
    if (top) { section.style.background = `linear-gradient(${top}, ${low})`; for (const [name, color] of [['--ink', ink], ['--accent', accent], ['--under', low]]) section.style.setProperty(name, color); }
    for (const [kind, content] of parts) {
      if (kind === 'actions') { const row = make('div', 'actions'); row.append(...content.filter((a) => a.href || a.page || a.to).map(button)); section.append(row); } else if (typeof content === 'string' && kind !== 'html') section.append(make(TAGS[kind] || 'p', kind, content.replaceAll('\n', ' ')));
    }
    if (!section.querySelector('h2') && section.firstChild?.textContent !== chapter.name) section.prepend(make('h2', 'title', chapter.name));
    root.append(section);
  }
  const end = make('section', 'retry'), report = Object.assign(make('button', 'press quiet', REPORT), { type: 'button' });
  report.addEventListener('click', openReport);
  end.append(report);
  root.append(end);
  document.documentElement.classList.add('plain');
  for (const id of ['road', 'stage', 'veil', 'over', 'hello']) document.getElementById(id)?.remove();
  document.body.prepend(root);
  document.documentElement.style.cssText = '--aside: 1; --under: #0b0c12';
  dialog.style.setProperty('--shown', 1);
  dialog.querySelector('#page-back').addEventListener('click', () => dialog.close());
  words.addEventListener('click', (e) => {
    const onward = e.target.closest('[data-go]');
    if (onward) open(...onward.dataset.go.split('/')); else if (e.target.closest('[data-back]')) dialog.close();
  });
}
