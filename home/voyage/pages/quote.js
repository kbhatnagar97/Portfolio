// Get a quote: choose a site like the one you want, add what it should do, and send it as a letter
import { PROFILE } from '../../content.js';
import { BASICS, GROUPS, LEVELS, STEPS } from '../../data.js';
import { escape, heading, link, onward, part } from './html.js';

const PARTS = GROUPS.flatMap((group) => group.parts.map(([id, name, , price, line]) => ({ id, name, price, line })));
const PRICED = LEVELS.every((level) => level.price > 0); // until he sets his prices no amount is shown: a total of $0 would promise a free site
const money = (n) => '$' + n.toLocaleString('en-US');

// what is picked now, with the parts that come with the kind of site left out of the extras
function pickedIn(form) {
  const data = new FormData(form), level = LEVELS.find((l) => l.id === data.get('level')), parts = PARTS.filter((p) => data.getAll('part').includes(p.id) && !level.has.includes(p.id));
  return { level, parts, total: level.price + parts.reduce((sum, p) => sum + p.price, 0) };
}
const letter = ({ level, parts, total }) => `mailto:${PROFILE.email}?subject=${encodeURIComponent('A website like ' + level.like)}&body=${encodeURIComponent(
  `Hi Kshitij,\n\nI would like a website like ${level.like}.\n\n${PRICED ? `${level.name}: ${money(level.price)}\n${parts.map((p) => `${p.name}: ${money(p.price)}\n`).join('')}Total: ${money(total)}` : [level.name, ...parts.map((p) => p.name)].join('\n')}\n\nWhat I do:\nWhen I need it:\n`)}`;
const receipt = ({ level, parts, total }) => {
  const line = (name, price) => `<tr><td>${escape(name)}</td><td>${price}</td></tr>`, comesWith = level.has.map((id) => BASICS[id] || PARTS.find((p) => p.id === id).name);
  const cost = (n) => (PRICED ? money(n) : 'chosen');
  return `${line(level.name, cost(level.price))}${comesWith.map((name) => line(name, 'included')).join('')}${parts.map((p) => line(p.name, cost(p.price))).join('')}${PRICED ? line('Total', money(total)) : ''}`;
};

const kinds = () => `<fieldset class="kinds"><legend>1. A site like which one?</legend>${LEVELS.map((l, i) => `<label><input type="radio" name="level" value="${l.id}" ${i === 1 ? 'checked' : ''}><span><b>${escape(l.name)}</b><em>like ${escape(l.like)}</em>${escape(l.line)}</span></label>`).join('')}</fieldset>
  <p class="ways">${LEVELS.map((l) => link(l.url, 'See ' + l.like, 'quiet')).join('')}</p>`;
const extras = () => `<h2>2. What should it do?</h2>${GROUPS.map((group) => `<fieldset class="extras"><legend>${escape(group.name)}</legend>${group.parts.map(([id, name, , , line]) => `<label><input type="checkbox" name="part" value="${id}"><span><b>${escape(name)}</b>${escape(line)}</span></label>`).join('')}</fieldset>`).join('')}`;
const bill = () => `<h2>3. Your site</h2><table class="bill" aria-live="polite"><tbody></tbody></table><p>Two rounds of changes come with every one.${PRICED ? '' : ' Send me the list and I will reply with a price.'}</p><p class="ways"><a class="press" data-letter href="#">${PRICED ? 'Send me this quote' : 'Send me this list'}</a></p>`;
const making = () => `<h2>How it gets made</h2><ol class="steps">${STEPS.map((s) => `<li><b>${escape(s.name)}</b><small>${escape(s.who === 'Both' ? 'Both of us' : s.who)}</small><p>${escape(s.line)}</p></li>`).join('')}</ol>`;

export const quotePage = {
  name: 'Get a quote', chapter: 'end',
  html: () => heading('Get a quote', 'Pick a site you like. Add what you need.') + `<form id="quote">${part('kind', kinds())}${part('extras', extras())}${part('bill', bill())}</form>` + part('making', making()) + onward('work', 'All projects'),
  opened(words) {
    const form = words.querySelector('#quote'), table = form.querySelector('tbody'), send = form.querySelector('[data-letter]');
    const show = () => {
      const picked = pickedIn(form);
      table.innerHTML = receipt(picked);
      send.href = letter(picked);
      for (const box of form.querySelectorAll('[name=part]')) { const comes = picked.level.has.includes(box.value); box.disabled = comes; box.closest('label').classList.toggle('comes', comes); }
    };
    form.addEventListener('change', show);
    form.addEventListener('submit', (e) => e.preventDefault());
    show();
  },
};
