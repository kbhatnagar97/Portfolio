// Run with: node --test home/shop/bag.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CURRENCIES, PAYS, SEEN, SHELVES, STARTS } from './catalogue.js';
import {
  PARTS, add, change, convert, emptyBag, fromAddress, given, groups, hangsOn, included, isEmpty, leftAlone, letter, lines, listText, mailto,
  mend, missing, money, nowGiven, partOf, pays, priceText, restore, takeOut, toAddress, totals, unitOf, withStart,
} from './bag.js';

const CODES = Object.keys(CURRENCIES);
const EMPTY = emptyBag();
const full = (start) => PARTS.reduce((bag, part) => add(bag, part.id), withStart(EMPTY, start).bag);
const needsMet = (bag) => Object.keys(bag.parts).every((id) => given(bag).has(id) || missing(bag, id).length === 0);
const sum = (bag, key) => lines(bag).reduce((all, line) => all + line[key], 0);

test('the price list holds together', () => {
  const ids = PARTS.map((part) => part.id);
  assert.equal(new Set(ids).size, ids.length, 'a part id is used twice');
  for (const part of PARTS) {
    for (const other of [...(part.needs || []), ...(part.has || [])]) assert.ok(partOf(other), `${part.id} names ${other}, which is no part`);
    for (const pay of part.pays || []) assert.ok(PAYS[pay], `${part.id} pays ${pay}, which is not in PAYS`);
    if (part.seen) assert.ok(SEEN[part.seen], `${part.id} is seen at ${part.seen}, which is not in SEEN`);
    for (const start of part.only || []) assert.ok(STARTS.some((one) => one.id === start), `${part.id} is only for ${start}`);
    const prices = part.sizes ? part.sizes.map((size) => unitOf(part, size.id)) : [unitOf(part)];
    for (const { once, monthly } of prices) assert.ok(once + monthly > 0 && once * monthly === 0, `${part.id} needs one price`);
  }
  for (const start of STARTS) {
    assert.ok(start.price > 0, `${start.id} has no price`);
    for (const id of start.has || []) assert.ok(partOf(id), `${start.id} has ${id}, which is no part`);
    if (start.like) assert.ok(SEEN[start.like], `${start.id} is like ${start.like}, which is not in SEEN`);
  }
  assert.ok(SHELVES.every((shelf) => shelf.parts.length > 0));
});

test('every part goes in with everything it needs', () => {
  for (const part of PARTS) {
    const needed = missing(EMPTY, part.id), bag = add(EMPTY, part.id);
    assert.deepEqual(Object.keys(bag.parts).sort(), [...needed, part.id].sort(), part.id);
    assert.ok(needsMet(bag), `${part.id} is in the bag without its needs`);
    assert.equal(missing(bag, part.id).length, 0);
    const once = [...needed, part.id].reduce((all, id) => all + unitOf(partOf(id)).once, 0);
    assert.equal(totals(bag).once, once, `${part.id} and its needs cost ${once}`);
  }
});

test('needs are followed all the way down, deepest first', () => {
  assert.deepEqual(missing(EMPTY, 'market'), ['pay', 'store', 'login', 'roles']);
  assert.deepEqual(missing(EMPTY, 'widget'), ['pwa', 'login', 'stores']);
  assert.deepEqual(missing(add(EMPTY, 'login'), 'chat'), []);
});

test('nothing ends up in the bag without its needs, whatever the start', () => {
  for (const start of [null, ...STARTS.map((one) => one.id)]) {
    const bag = full(start);
    assert.ok(needsMet(bag), `start ${start}`);
    for (const id of given(bag).keys()) assert.ok(!lines(bag).some((line) => line.id === id), `${id} is given and paid for`);
  }
});

test('taking out a needed part names and removes what hangs on it', () => {
  for (const part of PARTS) {
    const bag = full(null), { bag: after, gone } = takeOut(bag, part.id);
    assert.deepEqual(gone, hangsOn(bag, part.id));
    assert.ok(!after.parts[part.id] && gone.every((id) => !after.parts[id]), part.id);
    assert.ok(needsMet(after), `after ${part.id} left, a part lacks its needs`);
    const free = given(after); // what another part brings may stay, and so may what hangs on it
    for (const other of PARTS) if ((other.needs || []).includes(part.id)) assert.ok(gone.includes(other.id) || free.has(other.id) || free.has(part.id), `${other.id} needs ${part.id}`);
  }
  const bag = add(add(EMPTY, 'blog'), 'article');
  assert.deepEqual(hangsOn(bag, 'cms').sort(), ['article', 'blog']);
  assert.deepEqual(hangsOn(bag, 'article'), []);
});

test('what comes with the start costs nothing extra', () => {
  for (const start of STARTS) {
    const alone = withStart(EMPTY, start.id).bag;
    assert.deepEqual(totals(alone), { once: start.price, monthly: 0, things: 1 });
    for (const id of start.has || []) {
      assert.equal(given(alone).get(id), 'start');
      assert.deepEqual(add(alone, id), alone, `${id} was added to ${start.id} although it comes with it`);
      assert.equal(missing(alone, id).length, 0);
    }
    for (const part of PARTS) for (const need of part.needs || []) if ((start.has || []).includes(need)) assert.ok(!missing(alone, part.id).includes(need));
  }
});

test('a part chosen before the start stops costing once the start brings it', () => {
  const before = add(EMPTY, 'cms');
  assert.equal(totals(before).once, 2100);
  const { bag } = withStart(before, 'site');
  assert.equal(totals(bag).once, 13500);
  assert.ok(included(bag).some((one) => one.id === 'cms' && one.by === 'start'));
  assert.equal(totals(withStart(bag, 'page').bag).once, 5900 + 2100);
});

test('a part that brings another makes it free, and a part for one start is free with the others', () => {
  const both = add(add(EMPTY, 'logo'), 'guide');
  assert.equal(totals(both).once, 7600);
  assert.equal(given(both).get('logo'), 'guide');
  const phone = add(withStart(EMPTY, 'app').bag, 'native');
  assert.deepEqual(missing(phone, 'widget'), [], 'an app built for the phone is in the stores already');
  assert.equal(totals(add(withStart(EMPTY, 'own').bag, 'speed')).once, 850 + 1700);
  assert.equal(totals(add(withStart(EMPTY, 'site').bag, 'speed')).once, 13500);
});

test('a new start that brings less gets the needs added and says which', () => {
  const inApp = add(withStart(EMPTY, 'app').bag, 'chat');
  assert.deepEqual(Object.keys(inApp.parts), ['chat']);
  const { bag, added } = withStart(inApp, 'page');
  assert.deepEqual(added, ['login']);
  assert.ok(needsMet(bag));
  assert.deepEqual(mend(bag).added, []);
});

test('totals add up, once and every month', () => {
  for (const start of [null, ...STARTS.map((one) => one.id)]) {
    const bag = full(start), { once, monthly, things } = totals(bag);
    assert.equal(once, sum(bag, 'once'));
    assert.equal(monthly, sum(bag, 'monthly'));
    assert.equal(things, lines(bag).length);
    assert.equal(groups(bag).reduce((all, group) => all + group.lines.length, 0), things);
  }
  const bag = change(change(add(add(withStart(EMPTY, 'page').bag, 'extra'), 'care'), 'extra', { count: 3 }), 'care', { size: 'full' });
  assert.deepEqual(totals(bag), { once: 5900 + 3 * 850, monthly: 850, things: 3 });
});

test('sizes and counts stay inside what the part allows', () => {
  assert.equal(add(EMPTY, 'extra', { count: 500 }).parts.extra.count, 40);
  assert.equal(add(EMPTY, 'extra', { count: -3 }).parts.extra.count, 1);
  assert.equal(add(EMPTY, 'cms', { count: 9 }).parts.cms.count, 1);
  assert.equal(add(EMPTY, 'care').parts.care.size, 'light');
  assert.equal(add(EMPTY, 'care', { size: 'nothing' }).parts.care.size, 'light');
  assert.equal(change(EMPTY, 'extra', { count: 2 }), EMPTY);
});

test('other currencies are round, never zero and never NaN', () => {
  for (const code of [...CODES, 'XXX', undefined]) {
    for (const part of PARTS) {
      const { once, monthly } = unitOf(part), shown = convert(once + monthly, code);
      assert.ok(Number.isInteger(shown) && shown > 0, `${part.id} in ${code} is ${shown}`);
      assert.match(money(shown, code), /^[£$€₹][\d,]+$/);
    }
    const bag = full('world'), all = totals(bag, code);
    assert.equal(all.once, lines(bag, code).reduce((sum, line) => sum + line.once, 0));
    assert.doesNotMatch(priceText(all, code), /NaN|undefined/);
  }
  assert.equal(convert(4030, 'USD'), 5100);
  assert.equal(money(convert(850, 'GBP')), '£850');
  assert.equal(money(NaN), '£0');
  assert.equal(convert(undefined, 'USD'), 0);
  assert.equal(priceText({ once: 2100, monthly: 1700 }), '£2,100 and £1,700 a month');
});

test('undo puts back what was taken, on top of what was added since', () => {
  const before = add(EMPTY, 'market'), { bag: after, gone } = takeOut(before, 'pay');
  assert.deepEqual(gone.sort(), ['market', 'store']);
  const back = Object.fromEntries(['pay', ...gone].map((id) => [id, before.parts[id]]));
  const undone = restore(add(after, 'faq'), { back });
  assert.equal(totals(undone).once, totals(before).once + 450);
  assert.ok(undone.parts.faq && undone.parts.market && needsMet(undone));
  const emptied = restore(add(EMPTY, 'faq'), { start: 'site', back: add(EMPTY, 'extra', { count: 3 }).parts });
  assert.deepEqual([emptied.start, emptied.parts.extra.count, !!emptied.parts.faq], ['site', 3, true]);
  // a start change is taken back: the old start returns and the part it forced in leaves, unless something still needs it
  const inSite = add(withStart(EMPTY, 'site').bag, 'blog'), { bag: inPage, added } = withStart(inSite, 'page');
  assert.deepEqual(added, ['cms']);
  assert.deepEqual(restore(inPage, { start: 'site', drop: added }), inSite);
  assert.ok(restore(inPage, { start: null, drop: added }).parts.cms, 'the blog still needs it');
});

test('a start that brings parts says which paid ones are free now, and a brought part that nothing needs is named', () => {
  const before = add(add(EMPTY, 'forum'), 'faq'), { bag } = withStart(before, 'app');
  assert.deepEqual(nowGiven(before, bag).sort(), ['login', 'profile']);
  assert.deepEqual(nowGiven(bag, withStart(bag, 'page').bag), []);
  const booked = add(EMPTY, 'deposit'), { bag: after } = takeOut(booked, 'booking');
  assert.deepEqual(Object.keys(after.parts), ['pay']);
  assert.deepEqual(leftAlone(after, ['pay', 'booking']), ['pay']);
  assert.deepEqual(leftAlone(add(after, 'codes'), ['pay']), []);
});

test('paid to others: hosting for every new site, the rest only when a part brings it', () => {
  assert.deepEqual(pays(EMPTY).map((pay) => pay.id), ['hosting']);
  assert.deepEqual(pays(withStart(EMPTY, 'own').bag).map((pay) => pay.id), []);
  assert.deepEqual(pays(add(withStart(EMPTY, 'own').bag, 'pay')).map((pay) => pay.id), ['card']);
  assert.doesNotMatch(listText(withStart(EMPTY, 'own').bag), /Paid to others/);
  assert.deepEqual(pays(add(EMPTY, 'wabot')).map((pay) => pay.id), ['hosting', 'whatsapp']);
  assert.deepEqual(pays(withStart(EMPTY, 'shop').bag).map((pay) => pay.id), ['hosting', 'card']);
  for (const pay of pays(full('world'))) assert.match(pay.from, /^https:\/\//);
});

test('an address reopens the same bag', () => {
  assert.equal(toAddress(EMPTY), '');
  assert.ok(isEmpty(fromAddress('')));
  for (const part of PARTS) {
    const bag = add(EMPTY, part.id);
    assert.deepEqual(fromAddress(toAddress(bag)), bag, part.id);
  }
  for (const start of [null, ...STARTS.map((one) => one.id)]) {
    const bag = change(change(full(start), 'extra', { count: 7 }), 'care', { size: 'steady' });
    assert.deepEqual(fromAddress('#bag=' + toAddress(bag)), bag);
    assert.match(toAddress(bag), /^[a-z0-9_.*~]+$/);
  }
  assert.equal(toAddress(change(add(withStart(EMPTY, 'site').bag, 'extra'), 'extra', { count: 3 })), '1.site.extra*3');
});

test('an old or broken address never throws', () => {
  const broken = [undefined, null, '', '#', '#bag=', '0.site.cms', '9.site', '1', '1.', '1.nothing.nothing', '1.site.chat*x~', '1._.extra*99999', '%E0%A4%A', '#bag=%',
    '1.site.<script>', '1.site.' + 'cms.'.repeat(500), 'bag=1.__proto__.constructor', '1.site.care~huge', 12, {}, [], '....', '1.site..cms'];
  for (const text of broken) {
    const bag = fromAddress(text);
    assert.ok(bag && typeof bag.parts === 'object', String(text));
    assert.ok(needsMet(bag));
    assert.doesNotThrow(() => totals(bag));
  }
  assert.deepEqual(fromAddress('1.nothing.chat'), { start: null, parts: { login: { count: 1 }, chat: { count: 1 } } });
  assert.equal(fromAddress('1._.extra*99999').parts.extra, undefined);
  assert.equal(fromAddress('1._.extra*999').parts.extra.count, 40);
  assert.equal(fromAddress('1.site.care~huge').parts.care.size, 'light');
});

test('the letter holds every line, both totals, the link and three questions', () => {
  const bag = change(add(add(add(withStart(EMPTY, 'page').bag, 'chat'), 'care'), 'extra'), 'extra', { count: 2 });
  const link = 'https://kshitijbhatnagar.com/quote/#bag=' + toAddress(bag), { subject, body } = letter(bag, { link });
  assert.equal(subject, 'A website: One great page and 4 more');
  for (const line of lines(bag)) assert.ok(body.includes(`${line.name}${line.size ? ', ' + line.size : ''}${line.count > 1 ? ' x ' + line.count : ''}: ${priceText(line)}`), line.name);
  for (const text of ['Once: £14,500', 'Every month: £120', link, 'What I do:', 'When I need it:', 'Where you can see what I have now:', 'Hosting']) assert.ok(body.includes(text), text);
  assert.doesNotMatch(body + listText(bag), /NaN|undefined|[\u2013\u2014]/);
  const href = mailto(bag, { to: 'someone@example.com', link });
  assert.match(href, /^mailto:someone@example\.com\?subject=/);
  assert.ok(decodeURIComponent(href).includes('Live chat with you: £4,300'));
  assert.ok(href.includes('%0D%0A') && !/(?<!%0D)%0A/.test(href), 'a mail link ends its lines with CR and LF');
});

test('a letter in another currency also carries the pounds and the rate date', () => {
  const bag = add(add(withStart(EMPTY, 'page').bag, 'chat'), 'care');
  const { body, short } = letter(bag, { code: 'USD' });
  for (const text of [body, short]) {
    assert.ok(text.includes('In pounds: £12,800 and £120 a month'), text);
    assert.match(text, /Worked out from pounds at the rate of \d+ \w+ \d{4}\./);
  }
  assert.doesNotMatch(letter(bag).body, /In pounds|Worked out/);
});

test('a letter too long for a mail link carries the totals, the names and the link', () => {
  const ids = ['chat', 'booking', 'deposit', 'store', 'news', 'series', 'forum', 'blog', 'showcase', 'gallery', 'faq', 'logo', 'care'];
  const bag = change(ids.reduce((all, id) => add(all, id), withStart(EMPTY, 'page').bag), 'care', { size: 'steady' });
  const link = 'https://kshitijbhatnagar.com/quote/#bag=' + toAddress(bag), to = 'someone@example.com';
  const whole = mailto(bag, { to, link, most: Infinity }), href = mailto(bag, { to, link });
  assert.ok(whole.length > 1800 && href.length <= 1800, `${whole.length} and ${href.length}`);
  const text = decodeURIComponent(href);
  for (const part of ['Once: ', 'Every month: £300', link, 'Live chat with you', 'Care, every month (Steady)', 'What I do:']) assert.ok(text.includes(part), part);
  assert.ok(!text.includes('Live chat with you: '));
  // a very large bag: the totals, how many things, and the link, which holds them all
  const all = full('world'), long = 'https://kshitijbhatnagar.com/quote/#bag=' + toAddress(all), least = decodeURIComponent(mailto(all, { to, link: long }));
  for (const part of ['Once: ', 'Every month: ', `${totals(all).things} things`, long, 'What I do:']) assert.ok(least.includes(part), part);
  assert.ok(!least.includes('Live chat with you'));
  const small = add(withStart(EMPTY, 'page').bag, 'cms');
  assert.ok(mailto(small, { to: 'someone@example.com', link: 'https://kshitijbhatnagar.com/quote/#bag=1.page.cms' }).length <= 1800);
});
