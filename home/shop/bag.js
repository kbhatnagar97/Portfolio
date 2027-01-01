// The bag on the quote page, without any page in it: what is in it, what comes with what, what is still missing,
// what it costs, how it travels in an address, and the letter that sends it.
// A bag is { start, parts: { id: { count, size } } }. No function here changes a bag: each gives back a new one.
import { CURRENCIES, PAYS, RATES_FROM, SHELVES, STARTS } from './catalogue.js';

export const PARTS = SHELVES.flatMap((shelf) => shelf.parts.map((part) => ({ ...part, shelf: shelf.id })));
const PART = new Map(PARTS.map((part) => [part.id, part]));
const START = new Map(STARTS.map((start) => [start.id, start]));
const BASICS = 'basics'; // why a part costs nothing: every new site has it already

export const partOf = (id) => PART.get(id) || null;
export const startOf = (id) => START.get(id) || null;
export const emptyBag = () => ({ start: null, parts: {} });
export const isEmpty = (bag) => !bag.start && !Object.keys(bag.parts).length;

// ---- what comes with what ----

// every part that costs nothing extra, with the reason: 'start', the id of the part that brings it, or 'basics'
export function given(bag) {
  const from = new Map();
  const take = (ids, by) => {
    for (const id of ids || []) {
      if (from.has(id)) continue;
      from.set(id, by);
      take(PART.get(id).has, by);
    }
  };
  take(START.get(bag.start)?.has, 'start');
  for (const id of Object.keys(bag.parts)) if (!from.has(id)) take(PART.get(id).has, id);
  if (bag.start) for (const part of PARTS) if (part.only && !part.only.includes(bag.start) && !from.has(part.id)) from.set(part.id, BASICS);
  return from;
}

// the parts that have to go in before this one works, deepest first, without those already there
export function missing(bag, id) {
  const free = given(bag), found = [];
  const look = (one) => {
    for (const need of PART.get(one)?.needs || []) {
      if (bag.parts[need] || free.has(need) || found.includes(need)) continue;
      look(need);
      found.push(need);
    }
  };
  look(id);
  return found;
}

// ---- putting in and taking out ----

const clamp = (n, low, high) => Math.min(high, Math.max(low, Math.round(Number(n)) || low));
const sizeOf = (part, size) => part.sizes?.find((one) => one.id === size) || part.sizes?.[0];

function entry(part, { count, size } = {}) {
  const made = { count: part.each ? clamp(count, 1, part.most || 99) : 1 };
  if (part.sizes) made.size = sizeOf(part, size).id;
  return made;
}

// the part goes in with everything it needs. A part that comes with the start stays out: it is there already
export function add(bag, id, choice = {}) {
  const part = PART.get(id);
  if (!part || given(bag).has(id)) return bag;
  const parts = { ...bag.parts };
  for (const need of missing(bag, id)) parts[need] = entry(PART.get(need));
  parts[id] = entry(part, { ...bag.parts[id], ...choice });
  return { ...bag, parts };
}

const lacks = (bag, free, id) => (PART.get(id).needs || []).some((need) => !bag.parts[need] && !free.has(need));

// the bag without this part, and the parts that had to leave with it because they hung on it
export function takeOut(bag, id) {
  const parts = { ...bag.parts }, gone = [];
  delete parts[id];
  const next = { ...bag, parts };
  for (let looking = true; looking;) {
    looking = false;
    const free = given(next);
    for (const other of Object.keys(parts)) {
      if (free.has(other) || !lacks(next, free, other)) continue;
      delete parts[other];
      gone.push(other);
      looking = true;
    }
  }
  return { bag: next, gone };
}
export const hangsOn = (bag, id) => takeOut(bag, id).gone;

// every part gets the needs it lacks. Says which ones had to be added
export function mend(bag) {
  let next = bag;
  const added = [];
  for (const id of Object.keys(bag.parts)) {
    if (given(next).has(id)) continue;
    for (const need of missing(next, id)) {
      next = { ...next, parts: { ...next.parts, [need]: entry(PART.get(need)) } };
      added.push(need);
    }
  }
  return { bag: next, added };
}

// another start may bring less than the last one did, so the needs are mended afterwards
export const withStart = (bag, id) => mend({ ...bag, start: START.has(id) ? id : null });

// puts back what one step took: the start it removed, the parts that left, and without the parts it brought in.
// It is laid over the bag as it is now, so whatever was added since stays
export function restore(bag, { start = bag.start, back = {}, drop = [] }) {
  const kept = Object.entries(bag.parts).filter(([id]) => !drop.includes(id));
  return mend({ start, parts: { ...Object.fromEntries(kept), ...back } }).bag;
}

// the parts that were paid for before and now come with the start
export function nowGiven(before, after) {
  const free = given(after);
  return Object.keys(before.parts).filter((id) => !given(before).has(id) && free.get(id) === 'start');
}

// of these parts, the ones still in the bag that nothing else in it needs
export function leftAlone(bag, ids) {
  const needed = new Set(Object.keys(bag.parts).flatMap((id) => PART.get(id).needs || []));
  return ids.filter((id) => bag.parts[id] && !needed.has(id));
}

export function change(bag, id, choice) {
  const part = PART.get(id);
  return part && bag.parts[id] ? { ...bag, parts: { ...bag.parts, [id]: entry(part, { ...bag.parts[id], ...choice }) } } : bag;
}

// ---- money ----

export const currencyOf = (code) => (Object.hasOwn(CURRENCIES, code) ? code : 'GBP');

// 5118.11 becomes 5100: two figures that count, and a half step between them
function sensible(amount) {
  const step = Math.max(1, 10 ** (Math.floor(Math.log10(amount)) - 1) / 2);
  return Math.max(1, Math.round(amount / step) * step);
}

export function convert(pounds, code = 'GBP') {
  const amount = Number(pounds);
  if (!(amount > 0)) return 0;
  const { rate } = CURRENCIES[currencyOf(code)];
  return rate === 1 ? amount : sensible(amount * rate);
}

export function money(amount, code = 'GBP') {
  const shown = Number.isFinite(amount) ? Math.round(amount) : 0;
  return CURRENCIES[currencyOf(code)].sign + shown.toLocaleString(currencyOf(code) === 'INR' ? 'en-IN' : 'en-GB');
}

// one small line for every currency but the pound, whose prices are the real ones
export const rateNote = (code) => (currencyOf(code) === 'GBP' ? '' : `Worked out from pounds at the rate of ${RATES_FROM}.`);

// "£2,100", "£300 a month", or both
export function priceText({ once, monthly }, code = 'GBP') {
  const parts = [once > 0 && money(once, code), monthly > 0 && `${money(monthly, code)} a month`].filter(Boolean);
  return parts.join(' and ');
}

// what one of a part costs in pounds, in the size that was chosen
export function unitOf(part, size) {
  const from = sizeOf(part, size) || part;
  return { once: from.price || 0, monthly: from.monthly || 0 };
}

// the price on a row: "£850 each", "£120 a month"
export function unitText(part, size, code = 'GBP') {
  const { once, monthly } = unitOf(part, size);
  return priceText({ once: convert(once, code), monthly: convert(monthly, code) }, code) + (part.each ? ' each' : '');
}

// ---- the receipt ----

function lineOf(part, chosen, code) {
  const unit = unitOf(part, chosen.size), count = chosen.count || 1;
  return {
    id: part.id, shelf: part.shelf, name: part.name, count, most: part.each ? part.most || 99 : 1,
    size: sizeOf(part, chosen.size)?.name || '',
    once: convert(unit.once, code) * count, monthly: convert(unit.monthly, code) * count,
  };
}

// every line that is paid for: the start first, then the parts in the order of the shelves
export function lines(bag, code = 'GBP') {
  const start = START.get(bag.start), free = given(bag);
  const first = start ? [{ id: start.id, shelf: 'start', name: start.name, count: 1, most: 1, size: '', once: convert(start.price, code), monthly: 0 }] : [];
  const paid = PARTS.filter((part) => bag.parts[part.id] && !free.has(part.id));
  return [...first, ...paid.map((part) => lineOf(part, bag.parts[part.id], code))];
}

export function totals(bag, code = 'GBP') {
  const all = lines(bag, code);
  return { once: all.reduce((sum, line) => sum + line.once, 0), monthly: all.reduce((sum, line) => sum + line.monthly, 0), things: all.length };
}

// the same lines under the names of their shelves, like a receipt
export function groups(bag, code = 'GBP') {
  const all = lines(bag, code);
  const named = [{ id: 'start', name: 'Start' }, ...SHELVES].map((shelf) => ({ id: shelf.id, name: shelf.name, lines: all.filter((line) => line.shelf === shelf.id) }));
  return named.filter((group) => group.lines.length);
}

// the names of what comes with the start and with the parts in the bag, at no price
export function included(bag) {
  return [...given(bag)].filter(([, by]) => by !== BASICS).map(([id, by]) => ({ id, name: PART.get(id).name, by }));
}

// what other companies charge to run this bag. Hosting for every new site, the others only when a part brings them.
// A site that exists already has its host
export function pays(bag) {
  const there = [...Object.keys(bag.parts), ...given(bag).keys()], hosted = START.get(bag.start)?.basics === false;
  const keys = new Set([...(hosted ? [] : ['hosting']), ...there.flatMap((id) => PART.get(id).pays || [])]);
  return Object.keys(PAYS).filter((key) => keys.has(key)).map((key) => ({ id: key, ...PAYS[key] }));
}

// ---- the bag as a short address: 1.site.chat.extra*3.care~full ----

const VERSION = '1', NO_START = '_', WORD = /^([a-z0-9]+)(?:\*(\d{1,3}))?(?:~([a-z0-9]+))?$/;
export const BAG_AT = 'bag=';

export function toAddress(bag) {
  if (isEmpty(bag)) return '';
  const word = ([id, { count, size }]) => id + (count > 1 ? '*' + count : '') + (size && size !== PART.get(id).sizes[0].id ? '~' + size : '');
  return [VERSION, bag.start || NO_START, ...Object.entries(bag.parts).map(word)].join('.');
}

function read(text) {
  const [version, start, ...words] = decodeURIComponent(String(text ?? '')).replace(/^#/, '').replace(BAG_AT, '').split('.');
  if (version !== VERSION) return emptyBag();
  const parts = {};
  for (const word of words) {
    const [, id, count, size] = WORD.exec(word) || [];
    if (PART.has(id)) parts[id] = entry(PART.get(id), { count, size });
  }
  return mend({ start: START.has(start) ? start : null, parts }).bag;
}

// an old or broken address gives an empty bag, never an error
export function fromAddress(text) {
  try { return read(text); } catch { return emptyBag(); }
}

// ---- the list and the letter ----

const MOST_LETTER = 1800; // mail apps cut a longer link short
const QUESTIONS = ['What I do:', 'When I need it:', 'Where you can see what I have now:'];

const lineText = (line, code) => `${line.name}${line.size ? ', ' + line.size : ''}${line.count > 1 ? ' x ' + line.count : ''}: ${priceText(line, code)}`;

// he prices in pounds, so a letter in another currency also carries the real figures
function inPounds(bag, code) {
  const real = priceText(totals(bag), 'GBP');
  return currencyOf(code) === 'GBP' || !real ? [] : [`In pounds: ${real}`, rateNote(code)];
}

function totalText(bag, code) {
  const { once, monthly } = totals(bag, code);
  return [`Once: ${money(once, code)}`, ...(monthly ? [`Every month: ${money(monthly, code)}`] : []), ...inPounds(bag, code)];
}

// the whole bag as plain text, for a message or a note
export function listText(bag, code = 'GBP') {
  const free = included(bag).map((one) => one.name), others = pays(bag).map((pay) => `${pay.name}, ${pay.say}`);
  return [
    ...groups(bag, code).flatMap((group) => [group.name.toUpperCase(), ...group.lines.map((line) => lineText(line, code)), '']),
    ...(free.length ? [`Comes with it: ${free.join(', ')}`, ''] : []),
    ...totalText(bag, code),
    ...(others.length ? ['', 'Paid to others, not in the total:', ...others] : []),
  ].join('\n');
}

function shortList(bag, code) {
  const names = lines(bag, code).map((line) => line.name + (line.size ? ` (${line.size})` : '') + (line.count > 1 ? ' x ' + line.count : ''));
  return [...totalText(bag, code), '', names.join(', ')].join('\n');
}

const shortest = (bag, code) => [...totalText(bag, code), '', `${totals(bag, code).things} things. The link holds every one of them.`].join('\n');

const letterBody = (list, link) => ['Hi Kshitij,', '', 'This is the bag I filled on your site.', '', list, '', `The bag: ${link}`, '', ...QUESTIONS, ''].join('\n');

export function letter(bag, { code = 'GBP', link = '' } = {}) {
  const start = START.get(bag.start), extras = totals(bag, code).things - (start ? 1 : 0);
  const subject = `A website: ${start ? start.name : 'no start yet'}${extras > 0 ? ` and ${extras} more` : ''}`;
  const [body, short, least] = [listText, shortList, shortest].map((list) => letterBody(list(bag, code), link));
  return { subject, body, short, shortest: least };
}

// the link that opens the mail app. When the whole list would make it too long, it carries the totals, the names and the link,
// and for a very large bag the totals and the link. A mail link wants its lines ended the long way
export function mailto(bag, { to, code = 'GBP', link = '', most = MOST_LETTER } = {}) {
  const { subject, body, short, shortest: least } = letter(bag, { code, link });
  const href = (text) => `mailto:${to}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(text.replace(/\n/g, '\r\n'))}`;
  return [body, short].map(href).find((one) => one.length <= most) || href(least);
}
