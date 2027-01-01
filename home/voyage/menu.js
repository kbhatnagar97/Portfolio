// The way to everywhere: every stop on the road, every page, and the links out. The scene goes on behind it.
import { PROFILE } from '../content.js';
import { reportButton } from '../lib/report.js';
import { SECTIONS } from './pages/book.js';
import { ABOUT, CV, RACE, escape, target } from './pages/html.js';

const stop = (one, i) => `<li><button type="button" data-stop="${one.id}"><i>${String(i + 1).padStart(2, '0')}</i>${escape(one.name)}</button></li>`;
const page = ([id, { name }]) => `<li><button type="button" data-page="${id}">${escape(name)}</button></li>`;
const out = (label, href) => `<li><a href="${href}" ${target(href)}>${escape(label)}</a></li>`;

export function createMenu({ plan, open, goTo, opened }) {
  const dialog = document.querySelector('#menu'), inside = dialog.querySelector('#menu-inside'), button = document.querySelector('#map');
  inside.innerHTML = `
    <section><h2>The way</h2><ol class="stops">${plan.map(stop).join('')}</ol></section>
    <section><h2>Read more</h2><ul>${Object.entries(SECTIONS).map(page).join('')}</ul></section>
    <section><h2>Elsewhere</h2><ul>${out('Race through my career', RACE)}${out('My longer story', ABOUT)}${out('My CV', CV)}${out('Write to me', 'mailto:' + PROFILE.email)}${PROFILE.links.map((l) => out(l.label, l.href)).join('')}${out('Privacy', '/privacy/')}${out('Credits', '/home/credits.txt')}</ul></section>`;
  inside.insertAdjacentHTML('beforebegin', reportButton('menu-report')); // Beside Close, in sight without a scroll.

  const mark = (id) => inside.querySelectorAll('[data-stop]').forEach((el) => { if (el.dataset.stop === id) el.setAttribute('aria-current', 'true'); else el.removeAttribute('aria-current'); });
  button.addEventListener('click', () => { mark(dialog.dataset.here); dialog.showModal(); opened(); });
  dialog.addEventListener('click', (e) => {
    const el = e.target.closest('button, a');
    if (el || e.target === dialog) dialog.close();
    if (el?.dataset.stop) goTo(el.dataset.stop); else if (el?.dataset.page) open(el.dataset.page);
  });
  return { at(id) { dialog.dataset.here = id; } };
}
