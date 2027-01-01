// The price list as HTML, in strings: the starts, the shelves with every part, how it gets made and what comes with every site.
// The build writes it into /quote/, so it can be read without JavaScript. The flight writes it into its page. shop.js brings it to life.
import { STEPS } from '../data.js';
import { escape } from '../voyage/pages/html.js';
import { money, partOf, unitOf, unitText } from './bag.js';
import { BASICS, PAYS, SEEN, SHELVES, STARTS } from './catalogue.js';
import { moneyHtml } from './panel.js';

// every shelf has its own quiet color
const HUES = {
  pages: '#e8c98c', look: '#f0a48e', found: '#8fc7ee', talk: '#9fdcb4', people: '#c9b6f2', sell: '#f3bd63',
  book: '#f2a8ae', data: '#8fd6d0', behind: '#c5e384', safe: '#a9c9a4', apps: '#9db7ff', after: '#d9cfbf',
};
const OPEN_FIRST = SHELVES[0].id;
const DEEPEST = 2;

const items = (list, kind) => `<ul class="${kind}">${list.map((one) => `<li>${escape(one)}</li>`).join('')}</ul>`;
const outside = (url, label) => `<a class="out" href="${escape(url)}" target="_blank" rel="noopener">${escape(label)}</a>`;
// the first screen of a site he built, as a picture that leads there. They lie in public/home/img/real, named like SEEN
const shown = (kind, id, place, before = '') => `<a class="${kind}" href="${escape(place.url)}" target="_blank" rel="noopener">
  <img src="/home/img/real/${id}.jpg" alt="" width="720" height="450" loading="lazy" decoding="async">
  <span>${before}<span class="shown-name">${escape(place.name)}</span></span></a>`;
const cost = (part) => {
  const { once, monthly } = unitOf(part);
  return `<span class="cost" data-once="${once}" data-monthly="${monthly}"${part.each ? ' data-each' : ''}>${unitText(part)}</span>`;
};

// ---- the starts ----

function startHtml(start) {
  const inside = [...start.gives, ...(start.has || []).map((id) => partOf(id).name)], like = SEEN[start.like];
  return `<li class="start" data-start="${start.id}">
    <button class="start-pick" type="button" data-do="start" data-id="${start.id}" aria-pressed="false">
      <span class="start-dot" aria-hidden="true"></span>
      <span class="start-name">${escape(start.name)}</span>
      <span class="cost" data-once="${start.price}" data-monthly="0">${money(start.price)}</span>
      <span class="start-line">${escape(start.line)}</span>
    </button>
    ${like ? shown('start-like', start.like, like, 'One I built: ') : ''}
    <details class="start-more" open><summary>What is in it</summary>${items(inside, 'start-in')}</details>
  </li>`;
}

// ---- the parts ----

// The parts of a shelf as a family: a part that needs another one on the same shelf stands right under it, one step in.
// With two such needs it stands under the deeper one. Otherwise the order of the price list is kept
export function shelfOrder(shelf) {
  const here = new Map(shelf.parts.map((part) => [part.id, part])), depths = new Map();
  const deeper = (deep, one) => (!deep || depthOf(one) > depthOf(deep) ? one : deep);
  const parentOf = (part) => (part.needs || []).filter((id) => here.has(id)).map((id) => here.get(id)).reduce(deeper, null);
  function depthOf(part) {
    if (!depths.has(part.id)) { const parent = parentOf(part); depths.set(part.id, parent ? 1 + depthOf(parent) : 0); }
    return depths.get(part.id);
  }
  const under = (parent) => shelf.parts.filter((part) => parentOf(part) === parent).flatMap((part) => [{ part, depth: depthOf(part) }, ...under(part)]);
  return under(null);
}

const sizesHtml = (part) => `<fieldset class="sizes"><legend class="fact-name">Choose a size</legend>${part.sizes.map((size, i) => `
  <label class="size"><input type="radio" name="size-${part.id}" value="${size.id}" data-size="${part.id}"${i ? '' : ' checked'}>
    <span class="size-name">${escape(size.name)}</span><span class="size-line">${escape(size.line)}</span>
    <span class="cost" data-once="${size.price || 0}" data-monthly="${size.monthly || 0}">${unitText(part, size.id)}</span></label>`).join('')}</fieldset>`;

const countHtml = (part) => `<div class="count" data-count="${part.id}"><span class="fact-name">How many</span>
  <button class="step" type="button" data-do="minus" data-id="${part.id}" aria-label="Fewer of ${escape(part.name)}">&minus;</button>
  <output class="count-n" aria-live="off">1</output>
  <button class="step" type="button" data-do="plus" data-id="${part.id}" aria-label="More of ${escape(part.name)}">+</button>
  <span class="count-sum"></span></div>`;

function seenHtml(part) {
  const place = SEEN[part.seen];
  if (!place) return '';
  return `<div class="fact"><span class="fact-name">See it working</span>${place.url ? shown('seen', part.seen, place) : escape(place.name)}</div>`;
}
const needsHtml = (part) => (part.needs ? `<div class="fact fact-needs"><span class="fact-name">Needs</span>${part.needs.map((id) => escape(partOf(id).name)).join(', ')}</div>` : '');
const paysHtml = (part) => (part.pays || []).map((key) => `<div class="fact fact-said"><span class="fact-name">Paid to another company</span>
  ${escape(PAYS[key].name)}: ${escape(PAYS[key].say)}. ${outside(PAYS[key].from, 'Their prices')}</div>`).join('');

function partHtml({ part, depth }) {
  return `<li class="item" data-part="${part.id}" data-depth="${Math.min(DEEPEST, depth)}">
    <div class="item-row">
      <button class="item-open" type="button" data-do="more" data-id="${part.id}" aria-expanded="false" aria-controls="more-${part.id}">
        <span class="item-name">${escape(part.name)}</span><span class="item-line">${escape(part.line)}</span>
      </button>
      ${cost(part)}
      <button class="add" type="button" data-do="add" data-id="${part.id}">Add</button>
    </div>
    <div class="item-note" data-note></div>
    <div class="item-more" id="more-${part.id}">
      ${items(part.gives, 'gets')}
      ${part.sizes ? sizesHtml(part) : ''}${part.each ? countHtml(part) : ''}
      ${needsHtml(part)}${seenHtml(part)}${paysHtml(part)}
    </div>
  </li>`;
}

function shelfHtml(shelf) {
  const open = shelf.id === OPEN_FIRST;
  return `<div class="shelf" data-shelf="${shelf.id}" style="--hue:${HUES[shelf.id] || '#d9cfbf'}"${open ? ' data-open' : ''}>
    <button class="shelf-head" type="button" data-do="shelf" data-id="${shelf.id}" aria-expanded="${open}" aria-controls="shelf-${shelf.id}">
      <span class="shelf-name">${escape(shelf.name)}</span>
      <span class="shelf-count"><span data-parts="${shelf.parts.length}">${shelf.parts.length} parts</span><span class="shelf-in" data-in></span></span>
      <span class="shelf-sign" aria-hidden="true"></span>
    </button>
    <ul class="shelf-list" id="shelf-${shelf.id}">${shelfOrder(shelf).map(partHtml).join('')}</ul>
  </div>`;
}

// ---- the pieces of the page ----

const step = (number, name, line) => `<h2 class="shop-h"><span class="shop-no">Step ${number}</span>${name}</h2><div class="shop-sub">${line}</div>`;

const startsHtml = () => `<section class="shop-step" id="at-start" tabindex="-1">
  ${step(1, 'Choose a start', 'Pick the one closest to what you want. You can change it later.')}
  <button class="link to-parts" type="button" data-do="to-parts">Or go straight to the parts</button>
  <div class="start-ask">Choose a start. Then the bag can be sent.</div>
  <ul class="starts">${STARTS.map(startHtml).join('')}</ul></section>`;

const shelvesHtml = () => `<section class="shop-step" id="at-parts" tabindex="-1">
  ${step(2, 'Add what it should do', 'Every part has its price. Some need another part first, and say so.')}
  <div class="tools">
    <label class="find"><span class="find-name">Find a part</span><input type="search" data-find placeholder="chat, booking, payments" autocomplete="off" spellcheck="false"></label>
    ${moneyHtml()}
  </div>
  <div class="rate" data-rate></div>
  <div class="found" data-found></div>
  <div class="shelves">${SHELVES.map(shelfHtml).join('')}</div></section>`;

const sendHtml = (email) => `<section class="shop-step" id="at-send" tabindex="-1">
  ${step(3, 'Send me the bag', 'I write back with the list, the price and the date.')}
  <div class="send" data-send><a class="press" href="mailto:${escape(email)}">Write to ${escape(email)}</a></div></section>`;

const madeHtml = () => `<section class="shop-step" id="at-making" tabindex="-1">
  <h2 class="shop-h">How it gets made</h2>
  <ol class="made">${STEPS.map((one) => `<li><span class="made-name">${escape(one.name)}</span><span class="made-who">${one.who === 'Both' ? 'Both of us' : escape(one.who)}</span>
    <span class="made-line">${escape(one.line)}</span></li>`).join('')}</ol>
  <h2 class="shop-h second">With every new site</h2>
  ${items(BASICS, 'basics')}</section>`;

const TITLE = `<header class="shop-top"><div class="shop-label">Prices</div><h1 class="shop-title">What a website costs</h1>
  <div class="shop-lead">Choose a start. Add what it should do. Send me the bag.</div></header>`;

const SKIPS = `<div class="skips"><button class="link" type="button" data-do="to-parts">Go to the parts</button>
  <button class="link" type="button" data-do="to-bag">Go to your bag</button></div>`;

/** The whole shop. title: with its own headline, for the page that stands alone. calm: for a visitor who asked for no motion. */
export const shopHtml = ({ email, title = false, calm = false }) => `<div id="shop" data-email="${escape(email)}"${calm ? ' data-calm' : ''}>
  ${SKIPS}${title ? TITLE : ''}${startsHtml()}${shelvesHtml()}${sendHtml(email)}${madeHtml()}</div>`;
