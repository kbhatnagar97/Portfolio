// The pieces of HTML every page is made of
import { reportButton } from '../../lib/report.js';

const MONTHS = ['', 'January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

export const RACE = '/race/', CV = '/kshitij-bhatnagar-cv.pdf', ABOUT = '/about/';
// every link opens beside the flight, so nobody loses their place on the road. A letter opens the mail app and needs no tab
export const target = (href) => (href.startsWith('mailto:') ? '' : 'target="_blank" rel="noopener"');

export const escape = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
export const when = (date) => { const [year, month] = date.split('-'); return `${MONTHS[+month]} ${year}`; };

export const link = (url, label, kind = '') => (url ? `<a class="press ${kind}" href="${escape(url)}" ${target(url)}>${escape(label)}</a>` : '');
export const go = (to, label, kind = 'quiet') => `<button class="press ${kind}" type="button" data-go="${escape(to)}">${escape(label)}</button>`;
export const ways = (...items) => { const all = items.flat().filter(Boolean).join(''); return all && `<p class="ways">${all}</p>`; };

export const list = (items) => (items?.length ? `<ul class="plain">${items.map((s) => `<li>${escape(s)}</li>`).join('')}</ul>` : '');
export const tags = (items) => (items?.length ? `<p class="tags">${items.map(escape).join(', ')}</p>` : '');
export const figures = (rows) => `<dl class="figures">${rows.map(([figure, line]) => `<div><dt>${escape(figure)}</dt><dd>${escape(line)}</dd></div>`).join('')}</dl>`;
export const picture = (src, alt) => `<img class="picture" src="${src}" alt="${escape(alt)}" loading="lazy">`;

export const heading = (title, lead, more = '') => `
  <header class="part first">
    <h1 id="page-name" tabindex="-1">${escape(title)}</h1>
    <p class="lead">${escape(lead)}</p>
    ${more}
  </header>`;
export const part = (at, html) => `<section class="part" id="at-${escape(at)}" tabindex="-1">${html}</section>`;
export const onward = (id, name) => `
  <footer class="part last">
    <button class="onward" type="button" data-go="${id}"><small>Next</small>${escape(name)}</button>
    <p class="ways"><button class="press quiet" type="button" data-back>Back to where you were</button>${reportButton('press quiet')}</p>
  </footer>`;
