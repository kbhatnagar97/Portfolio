// Run with: node --test home/shop/
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PARTS, partOf } from './bag.js';
import { SHELVES } from './catalogue.js';
import { createFinder } from './find.js';
import { shelfOrder } from './shelves.js';

const findParts = createFinder();
const found = (text) => [...findParts(text)];

test('the words people type find the part they mean', () => {
  const MEANT = {
    seo: ['seo'], 'search engine optimization': ['seo'], google: ['seo', 'maps'], 'found on google': ['seo', 'maps'],
    login: ['login'], signup: ['login'], register: ['login'], account: ['login'], 'sign in': ['login', 'logins', 'twostep', 'company'],
    chat: ['chat', 'direct'], dm: ['direct'], forum: ['forum'], community: ['forum'],
    stripe: ['pay'], checkout: ['pay'], card: ['pay'], payments: ['pay'],
    shop: ['store'], ecommerce: ['store'], 'e-commerce': ['store'], cart: ['store'],
    cms: ['cms'], editor: ['cms'], calendar: ['booking'], appointment: ['booking'], booking: ['booking', 'deposit'],
    chatbot: ['helper'], analytics: ['stats'], animation: ['motion'], accessibility: ['access'], membership: ['member', 'subs'],
    api: ['api'], pwa: ['pwa'], ios: ['native', 'stores'], gdpr: ['privacy'], translation: ['lang'], hosting: ['domain', 'cloud'],
    faq: ['faq'], shipping: ['delivery'], returns: ['delivery'], coupon: ['codes'], testimonials: ['reviews'], careers: ['jobs'], sms: ['logins'],
    configurator: ['configure'], 'augmented reality': ['room'], inventory: ['store'], landing: ['landing'], video: ['film', 'cuts'], pricing: ['calc'],
  };
  for (const [typed, ids] of Object.entries(MEANT)) for (const id of ids) assert.ok(found(typed).includes(id), `"${typed}" does not find ${partOf(id).name}`);
});

test('a name that says it comes before the small print, and a word is matched from its start', () => {
  assert.ok(!found('booking').includes('stats'), 'Visitor numbers only mentions a booking');
  for (const id of found('ai')) assert.match(partOf(id).name + ' ' + id, /\bAI\b|answers|helper/, partOf(id).name);
  assert.ok(found('ai').length < 12);
  assert.deepEqual(found('BOOKING  calendar'), ['booking']);
});

test('no search shows everything, and a word nobody knows finds nothing', () => {
  for (const nothing of ['', '   ', '!!', undefined, null]) assert.equal(findParts(nothing), null);
  assert.equal(findParts('zzzz').size, 0);
  assert.ok(found('zzzz payments').includes('pay'), 'one known word is enough when not all of them fit');
  for (const part of PARTS) assert.ok(found(part.name).includes(part.id), part.name);
});

test('on a shelf, a part stands right under the part it needs', () => {
  for (const shelf of SHELVES) {
    const rows = shelfOrder(shelf);
    assert.deepEqual(rows.map((row) => row.part.id).sort(), shelf.parts.map((part) => part.id).sort(), shelf.id);
    rows.forEach(({ part, depth }, at) => {
      const near = (part.needs || []).filter((id) => shelf.parts.some((other) => other.id === id));
      assert.equal(depth > 0, near.length > 0, `${part.id} stands in without a need on its shelf, or the other way round`);
      if (!depth) return;
      const parent = rows.slice(0, at).findLast((row) => row.depth < depth);
      assert.ok(parent && parent.depth === depth - 1 && near.includes(parent.part.id), `${part.id} stands under ${parent?.part.id}`);
    });
  }
  const sell = shelfOrder(SHELVES.find((shelf) => shelf.id === 'sell')).map((row) => row.part.id);
  assert.equal(sell[sell.indexOf('store') - 1], 'subs');
  assert.ok(sell.indexOf('market') > sell.indexOf('store') && sell.indexOf('market') < sell.indexOf('codes'));
});
