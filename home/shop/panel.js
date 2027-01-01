// The bag as HTML: the panel with its receipt, the bar a phone shows at the bottom, and the place where the bag is sent.
// A view is { bag, code, asking, emptying, sent, toast, email, link }.
import { escape } from '../voyage/pages/html.js';
import { groups, hangsOn, included, isEmpty, mailto, money, pays, priceText, rateNote, totals } from './bag.js';
import { allOf, namesOf } from './rows.js';
import { CURRENCIES } from './catalogue.js';

const things = (n) => `${n} ${n === 1 ? 'thing' : 'things'}`;
const NO_START = 'A start is still missing.';
const CURRENCY_NAMES = { GBP: 'Pounds', USD: 'Dollars', EUR: 'Euros', INR: 'Rupees' };

// the small switch between pounds, dollars, euros and rupees
export const moneyHtml = (code = 'GBP') => `<div class="money" role="group" aria-label="Currency">${Object.entries(CURRENCIES).map(([id, { sign }]) => `
  <button type="button" data-do="money" data-id="${id}" data-key="money:${id}" aria-pressed="${id === code}" aria-label="${CURRENCY_NAMES[id] || id}">${sign}</button>`).join('')}</div>`;

// ---- the receipt ----

const stepper = (line) => `<span class="line-count">
  <button class="step" type="button" data-do="minus" data-id="${line.id}" data-key="minus:${line.id}" aria-label="Fewer of ${escape(line.name)}"${line.count <= 1 ? ' disabled' : ''}>&minus;</button>
  <span class="count-n">${line.count}</span>
  <button class="step" type="button" data-do="plus" data-id="${line.id}" data-key="plus:${line.id}" aria-label="More of ${escape(line.name)}"${line.count >= line.most ? ' disabled' : ''}>+</button></span>`;

function askHtml({ bag }, line) {
  const gone = hangsOn(bag, line.id);
  return `<span class="line-ask">${escape(namesOf(gone))} ${gone.length > 1 ? 'go' : 'goes'} with it.
    <button class="link" type="button" data-do="out-yes" data-id="${line.id}" data-key="out:${line.id}">Take out ${allOf(gone.length + 1)}</button>
    <button class="link" type="button" data-do="out-no" data-id="${line.id}" data-key="keep:${line.id}">Keep them</button></span>`;
}

function lineHtml(view, line) {
  const isStart = line.shelf === 'start', asking = view.asking === line.id && !isStart && hangsOn(view.bag, line.id).length > 0;
  const out = `<button class="line-out" type="button" data-do="${isStart ? 'out-start' : 'out'}" data-id="${line.id}" data-key="out:${line.id}" aria-label="Take out ${escape(line.name)}">&times;</button>`;
  return `<li class="bag-line"${asking ? ' data-asking' : ''}>
    <span class="line-name">${escape(line.name)}${line.size ? `<i><span class="vh">, </span>${escape(line.size)}</i>` : ''}</span>
    ${line.most > 1 ? stepper(line) : ''}
    <span class="line-cost">${priceText(line, view.code)}</span>
    ${asking ? askHtml(view, line) : out}</li>`;
}

const groupHtml = (view, group) => `<div class="bag-group"><div class="bag-gh">${escape(group.name)}</div>
  <ul class="bag-lines">${group.lines.map((line) => lineHtml(view, line)).join('')}</ul></div>`;

function withHtml(bag) {
  const free = included(bag);
  return free.length ? `<div class="bag-with"><span class="bag-gh">Comes with it</span>${free.map((one) => escape(one.name)).join(', ')}</div>` : '';
}

const payHtml = (pay) => `<li><span class="pay-name">${escape(pay.name)}</span> ${escape(pay.say)}.
  <a class="out" href="${escape(pay.from)}" target="_blank" rel="noopener" aria-label="${escape(pay.name)}: their prices">Their prices</a></li>`;

function othersHtml(bag) {
  const others = pays(bag);
  if (!others.length) return '';
  return `<div class="bag-group others"><div class="bag-gh">Paid to others, not in the total</div><ul class="bag-pays">${others.map(payHtml).join('')}</ul></div>`;
}

const warnHtml = () => `<div class="bag-warn">${NO_START}
  <button class="link" type="button" data-do="to-start" data-key="to-start">Choose a start</button></div>`;

function bodyHtml(view) {
  const { bag } = view;
  if (isEmpty(bag)) return '<div class="bag-none">Nothing in it yet. Choose a start, or add a part.</div>';
  return `${bag.start ? '' : warnHtml()}${groups(bag, view.code).map((group) => groupHtml(view, group)).join('')}${withHtml(bag)}${othersHtml(bag)}`;
}

// ---- the totals and what can be done with the bag ----

// without a start the bag cannot be sent, and the button says so and leads to the starts
const sendLink = ({ bag, code, email, link }, key) => (bag.start
  ? `<a class="press send" data-do="send" data-key="${key}" href="${escape(mailto(bag, { to: email, code, link }))}">Send me this bag</a>`
  : `<button class="press send" type="button" data-do="to-start" data-key="${key}">Choose a start to send</button>`);

const emptyHtml = (emptying) => (emptying
  ? `<span class="ask">Empty the whole bag?
      <button class="link" type="button" data-do="empty-yes" data-key="empty">Yes, empty it</button>
      <button class="link" type="button" data-do="empty-no" data-key="empty-no">No</button></span>`
  : '<button class="link" type="button" data-do="empty" data-key="empty">Empty the bag</button>');

const sumLine = (name, key, amount, code) => `<div class="sum"><span class="sum-name">${name}</span>
  <span class="sum-n" data-sum="${key}"${amount ? '' : ' data-none'}>${amount ? money(amount, code) : 'Nothing'}</span></div>`;

function sumHtml(view) {
  const { bag, code } = view, { once, monthly } = totals(bag, code);
  return `${sumLine('Once', 'once', once, code)}${sumLine('Every month', 'monthly', monthly, code)}
    <div class="sum-foot">${moneyHtml(code)}<span class="tax">Before tax. ${rateNote(code)}</span></div>
    <div class="bag-acts">${sendLink(view, 'send')}
      <button class="link" type="button" data-do="copy-link" data-key="copy-link">Copy the link</button>${emptyHtml(view.emptying)}</div>${view.sent ? noMailHtml(view) : ''}`;
}

// Nobody can tell whether a mail app answered, so whoever pressed Send is shown the other way too
const noMailHtml = ({ email }) => `<div class="send-mail">No mail app opened?
  <button class="link" type="button" data-do="copy-list" data-key="copy-list-2">Copy the list</button> and write to <span class="mail">${escape(email)}</span></div>`;

// what just happened, with a way to take it back. It stands in the bag, where the change was made
export const toastHtml = ({ toast }) => (toast ? `<span>${escape(toast.text)}</span>${toast.acts.map((act) => `
  <button class="link" type="button" data-do="${act.do}" data-key="toast:${act.do}">${act.label}</button>`).join('')}` : '');

export function panelHtml(view) {
  const { things: count } = totals(view.bag, view.code);
  return `<div class="bag-top"><h2 class="bag-h" tabindex="-1" data-key="title">Your bag</h2><span class="bag-n">${count ? things(count) : 'Empty'}</span>
      <button class="link bag-close" type="button" data-do="close-bag" data-key="close">Close</button></div>
    <div class="bag-body">${bodyHtml(view)}</div>
    <div class="toast"${view.toast ? '' : ' hidden'}>${toastHtml(view)}</div>
    ${isEmpty(view.bag) ? `<div class="bag-sum"><div class="sum-foot">${moneyHtml(view.code)}</div></div>` : `<div class="bag-sum">${sumHtml(view)}</div>`}`;
}

// ---- the bar at the bottom of a phone ----

// a bag with only monthly parts shows that sum alone, never "£0"
function barSum(once, monthly, code) {
  const month = `<span data-sum="monthly">${money(monthly, code)}</span> a month`;
  if (!once) return `<span class="bar-sum">${month}</span>`;
  return `<span class="bar-sum"><span data-sum="once">${money(once, code)}</span>${monthly ? ` <i>and ${month}</i>` : ''}</span>`;
}

export function barHtml({ bag, code }) {
  if (isEmpty(bag)) return '<span class="bar-n">Your bag is empty</span><span class="bar-go" data-quiet>Bag</span>';
  const { once, monthly, things: count } = totals(bag, code);
  return `<span class="bar-n">${things(count)}</span>${barSum(once, monthly, code)}<span class="bar-go">Open the bag</span>`;
}

// ---- step 3 on the page ----

function saying({ bag, code }) {
  if (isEmpty(bag)) return 'Your bag is empty. Choose a start above.';
  const all = totals(bag, code), sum = priceText(all, code);
  return `${things(all.things)}${sum ? `, ${sum.replace(' and ', ' once and ')}${all.monthly ? '' : ' once'}` : ''}. ${bag.start ? '' : NO_START}`;
}

export const sendHtml = (view) => `<div class="send-say">${escape(saying(view))}</div>
  <div class="send-acts">${sendLink(view, 'send-2')}
    <button class="press quiet" type="button" data-do="copy-link" data-key="copy-link-2">Copy the link</button>
    <button class="press quiet" type="button" data-do="copy-list" data-key="copy-list">Copy the list</button></div>
  <div class="send-mail">No mail app? Write to <span class="mail">${escape(view.email)}</span>
    <button class="link" type="button" data-do="copy-mail" data-key="copy-mail">Copy the address</button></div>`;
