// The rows of the price list. Each one shows where it stands: free to add, in the bag, part of the start, or waiting for another part.
// A view is what the shop knows right now: { bag, code, asking, choice(id) }.
import { escape } from '../voyage/pages/html.js';
import { add, convert, given, hangsOn, missing, partOf, priceText, rateNote, totals, unitOf, unitText } from './bag.js';
import { createFinder } from './find.js';

const ALL = ['', '', 'both', 'all three', 'all four', 'all five', 'all six', 'all seven', 'all eight'];
export const allOf = (n) => ALL[n] || `all ${n}`;
export const sentence = (list) => (list.length < 2 ? list.join('') : `${list.slice(0, -1).join(', ')} and ${list.at(-1)}`);
export const namesOf = (ids) => sentence(ids.map((id) => partOf(id).name));

const WHY_FREE = { start: 'Comes with your start', basics: 'Comes with every new site' };

// what adding this part would put on the bill, its needs included
function costOfAdding({ bag, code, choice }, id) {
  const before = totals(bag, code), after = totals(add(bag, id, choice(id)), code);
  return priceText({ once: after.once - before.once, monthly: after.monthly - before.monthly }, code);
}

function needsNote(needs, code) {
  const priced = needs.map((id) => [partOf(id).name, unitText(partOf(id), undefined, code)]);
  return priced.length === 1 ? `Needs ${priced[0].join(', ')}` : `Needs ${sentence(priced.map(([name, price]) => `${name} (${price})`))}`;
}

// where a part stands, with the words for its note and its button. `says` is the button's full name for a screen reader
export function standing(view, id) {
  const { bag, code, asking } = view, free = given(bag).get(id), name = partOf(id).name;
  if (free) return { kind: 'given', note: WHY_FREE[free] || `Comes with ${partOf(free).name}` };
  if (bag.parts[id]) {
    const gone = asking === id ? hangsOn(bag, id) : [];
    if (!gone.length) return { kind: 'in', label: 'Take out', says: `Take out ${name}`, act: 'out' };
    const note = `${namesOf(gone)} ${gone.length > 1 ? 'go' : 'goes'} with it.`;
    return { kind: 'asking', note, label: `Take out ${allOf(gone.length + 1)}`, says: `Take out ${name} and ${namesOf(gone)}`, act: 'out-yes', keep: true };
  }
  const needs = missing(bag, id), price = costOfAdding(view, id);
  if (!needs.length) return { kind: 'free', label: 'Add', says: `Add ${name}, ${price}`, act: 'add' };
  return { kind: 'lacking', note: needsNote(needs, code), label: `Add ${allOf(needs.length + 1)}, ${price}`, says: `Add ${name} and ${namesOf(needs)}, ${price}`, act: 'add' };
}

const keepButton = (id) => `<button class="link" type="button" data-do="out-no" data-id="${id}">Keep them</button>`;

export function createRows(root) {
  const rows = new Map([...root.querySelectorAll('[data-part]')].map((el) => [el.dataset.part, {
    el, cost: el.querySelector('.item-row .cost'), note: el.querySelector('[data-note]'), button: el.querySelector('.add'),
    open: el.querySelector('.item-open'), count: el.querySelector('[data-count]'), sizes: [...el.querySelectorAll('[data-size]')],
  }]));
  const shelves = [...root.querySelectorAll('[data-shelf]')].map((el) => ({
    el, head: el.querySelector('.shelf-head'), inBag: el.querySelector('[data-in]'), parts: el.querySelector('[data-parts]'),
  }));
  const found = root.querySelector('[data-found]');
  const findParts = createFinder();
  let openBefore = null; // the shelves that were open before someone searched

  const setOpen = (el, head, isOpen) => { el.toggleAttribute('data-open', isOpen); head.setAttribute('aria-expanded', String(isOpen)); };

  function paintNote(row, id, state) {
    const key = `${state.kind}|${state.note || ''}`;
    if (row.note.dataset.key === key) return;
    row.note.dataset.key = key;
    row.note.innerHTML = state.note ? `<span>${escape(state.note)}</span>${state.keep ? keepButton(id) : ''}` : '';
  }

  function paintCount(row, part, chosen, code) {
    const unit = unitOf(part, chosen.size), [minus, plus] = row.count.querySelectorAll('.step');
    const sum = { once: convert(unit.once, code) * chosen.count, monthly: convert(unit.monthly, code) * chosen.count };
    row.count.querySelector('.count-n').textContent = chosen.count;
    row.count.querySelector('.count-sum').textContent = chosen.count > 1 ? `${chosen.count} for ${priceText(sum, code)}` : '';
    minus.disabled = chosen.count <= 1;
    plus.disabled = chosen.count >= (part.most || 99);
  }

  function paintRow(row, id, view) {
    const part = partOf(id), state = standing(view, id), chosen = view.choice(id), unit = unitOf(part, chosen.size);
    row.el.dataset.state = state.kind;
    Object.assign(row.cost.dataset, { once: unit.once, monthly: unit.monthly });
    paintNote(row, id, state);
    row.button.dataset.do = state.act || 'add';
    row.button.hidden = state.kind === 'given';
    // a button that is saying "Added" keeps saying it until its time is up
    if (!('flash' in row.button.dataset) && state.label) row.button.textContent = state.label;
    if (state.says) row.button.setAttribute('aria-label', state.says);
    for (const radio of row.sizes) radio.checked = radio.value === (chosen.size || part.sizes[0].id);
    if (row.count) paintCount(row, part, chosen, view.code);
  }

  function paintShelves({ bag }) {
    const free = given(bag);
    for (const { el, inBag } of shelves) {
      const inside = [...el.querySelectorAll('[data-part]')].filter((item) => bag.parts[item.dataset.part] && !free.has(item.dataset.part)).length;
      inBag.textContent = inside ? `, ${inside} in the bag` : '';
      el.toggleAttribute('data-has', inside > 0);
    }
  }

  function paintCosts(code) {
    for (const el of root.querySelectorAll('.cost')) {
      const sum = { once: convert(el.dataset.once, code), monthly: convert(el.dataset.monthly, code) };
      el.textContent = priceText(sum, code) + ('each' in el.dataset ? ' each' : '');
    }
  }

  function paintStarts({ bag, code }) {
    for (const el of root.querySelectorAll('[data-start]')) {
      const chosen = el.dataset.start === bag.start;
      el.toggleAttribute('data-chosen', chosen);
      el.querySelector('.start-pick').setAttribute('aria-pressed', String(chosen));
    }
    for (const el of root.querySelectorAll('[data-do="money"]')) el.setAttribute('aria-pressed', String(el.dataset.id === code));
    root.toggleAttribute('data-started', !!bag.start);
    root.querySelector('[data-rate]').textContent = rateNote(code);
  }

  function showFound(query, count) {
    if (!query) found.textContent = '';
    else found.textContent = count ? `${count} ${count === 1 ? 'part' : 'parts'} found` : `Nothing found for "${query}". Try another word.`;
  }

  // while someone searches, a shelf shows only what was found, says "1 of 10 parts" and stands open
  function showShelf({ el, head, parts }, searching) {
    const all = Number(parts.dataset.parts), shown = el.querySelectorAll('[data-part]:not([hidden])').length;
    parts.textContent = searching ? `${shown} of ${all} parts` : `${all} parts`;
    el.hidden = !shown;
    setOpen(el, head, searching ? shown > 0 : openBefore ? openBefore.includes(el) : el.hasAttribute('data-open'));
  }

  return {
    paint(view) {
      for (const [id, row] of rows) paintRow(row, id, view);
      paintShelves(view);
      paintStarts(view);
      paintCosts(view.code);
    },
    // shows only the parts the search finds, and opens the shelves they are on. Gives back how many there are
    find(text) {
      const hits = findParts(text), searching = !!hits;
      if (searching && !openBefore) openBefore = shelves.filter(({ el }) => el.hasAttribute('data-open')).map(({ el }) => el);
      for (const [id, row] of rows) row.el.hidden = searching && !hits.has(id);
      for (const shelf of shelves) showShelf(shelf, searching);
      if (!searching) openBefore = null;
      root.toggleAttribute('data-finding', searching);
      showFound(text.trim(), hits?.size);
      return hits ? hits.size : rows.size;
    },
    toggleShelf(id) {
      const shelf = shelves.find(({ el }) => el.dataset.shelf === id);
      if (shelf) setOpen(shelf.el, shelf.head, !shelf.el.hasAttribute('data-open'));
    },
    toggleItem(id) {
      const row = rows.get(id);
      if (row) setOpen(row.el, row.open, !row.el.hasAttribute('data-open'));
    },
    costOf: (id) => rows.get(id)?.cost,
    buttonOf: (id) => rows.get(id)?.button,
  };
}
