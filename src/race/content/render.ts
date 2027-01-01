// Build time only: the static page around the race, written from page.json and the venue registry. vite.race.config.ts
// calls the exports in Node, so nothing here may touch the DOM. The markup is the same for every venue's page: the
// stylesheet and main.ts read <html data-venue> to start the page's own game and link to the other one.
import { reportButton } from '../../../home/lib/report.js';
import { esc } from '../../html/core';
import { brand } from '../brands';
import { FAN_MADE, VENUES, type IVenueInfo } from '../venues/info';
import { fill } from './fill';
import page from './page.json';

const CREDITS_HREF = '/race/credits.txt';
const PRIVACY_HREF = '/privacy/';
const ART = { width: 170, height: 44 };

const element = (tag: string, className: string, text: string) => `<${tag} class="${className}">${esc(text)}</${tag}>`;
const round = (value: number) => Math.round(value * 10) / 10;

/** Las Vegas from above: the grid of 12 racing right, the visitor's car last on the inside row. */
const gridArt = () => {
  const cars = Array.from({ length: 12 }, (_, i) => {
    const x = 148 - Math.floor(i / 2) * 26 - (i % 2) * 12;
    const y = i % 2 ? 27 : 11;
    return `<rect class="venue__car${i === 11 ? ' is-you' : ''}" x="${x}" y="${y}" width="16" height="6" rx="3"/>`;
  });
  return cars.join('');
};

/** Monaco from above: one car on a winding street with the points it collects. */
const streetArt = () => {
  const bend = (Math.PI * 2.2) / ART.width;
  const y = (x: number) => round(22 - 12 * Math.sin(x * bend));
  const road = Array.from({ length: 35 }, (_, i) => `${i ? 'L' : 'M'}${i * 5} ${y(i * 5)}`).join('');
  const tokens = [46, 70, 94, 118, 142, 162].map((x) => `<circle class="venue__token" cx="${x}" cy="${y(x)}" r="3.4"/>`);
  return `<path class="venue__road" d="${road}"/>${tokens.join('')}<rect class="venue__car is-you" x="10" y="${y(18) - 3}" width="16" height="6" rx="3"/>`;
};

const art = (venue: IVenueInfo) =>
  `<svg class="venue__art" viewBox="0 0 ${ART.width} ${ART.height}" aria-hidden="true">${venue.mode === 'compete' ? gridArt() : streetArt()}</svg>`;

/** One game's card: the page's own game shows the Start slot that main.ts fills, the other one a link to its page. */
const venueCard = (venue: IVenueInfo) =>
  [
    `<li class="venue venue--${venue.id}" data-venue-card="${venue.id}">`,
    art(venue),
    element('p', 'venue__mode', page.modes[venue.mode]),
    element('h2', 'venue__title', venue.title),
    element('p', 'venue__line', venue.page.line),
    element('p', 'venue__short', venue.page.short),
    '<div class="venue__go">',
    `<a class="venue__play" href="${esc(venue.page.path)}">${esc(fill(page.play, { venue: venue.title }))}</a>`,
    '<div class="venue__slot" data-start-slot></div>',
    '<div class="venue__setup" data-race-setup></div>',
    '</div>',
    '</li>',
  ].join('');

const keyCap = (cap: string, spoken?: string) =>
  spoken ? `<kbd><span aria-hidden="true">${esc(cap)}</span><span class="race-sr">${esc(spoken)}</span></kbd>` : `<kbd>${esc(cap)}</kbd>`;

const keys = () =>
  page.keys
    .map(({ caps, label, ...rest }) => `<li>${caps.map((cap) => keyCap(cap, 'spoken' in rest ? rest.spoken : undefined)).join('')}<span>${esc(label)}</span></li>`)
    .join('');

/** The start screen over the hero: home link, title, the two games side by side and the controls. */
export const renderIntro = (): string => {
  const f1 = brand('f1');
  return [
    `<a class="race-home" href="/">${esc(page.home)}</a>`,
    '<div class="race-start__head">',
    `<img class="race-start__f1" src="${esc(f1.url)}" alt="${esc(f1.name)}" width="48" height="12" />`,
    element('h1', 'race-start__title', page.title),
    '</div>',
    `<ul class="venues">${[VENUES.vegas, VENUES.monaco].map(venueCard).join('')}</ul>`,
    `<noscript>${element('p', 'race-notice', page.noscript)}</noscript>`,
    `<ul class="race-keys" aria-label="${esc(page.controls)}">${keys()}</ul>`,
    element('p', 'race-touch', page.touch),
  ].join('\n');
};

/** The fan made line every game page carries, where the licences and the privacy note live, and the way to report a problem. */
export const renderFooter = (): string =>
  [
    element('p', 'race-footer__fan', FAN_MADE),
    `<p class="race-footer__links"><a href="${PRIVACY_HREF}">${esc(page.footer.privacy)}</a> <a href="${CREDITS_HREF}">${esc(page.footer.credits)}</a> ${reportButton()}</p>`,
  ].join('\n');

/** Every string main.ts shows in the Start slot: the entry imports no content, so the page carries it. */
export const renderTemplates = (): string => {
  const { notices } = page;
  const notice = (text: string) => element('p', 'race-notice', text);
  const button = (act: string, label: string) => `<button type="button" class="race-notice__button" data-act="${act}">${esc(label)}</button>`;
  const all: Readonly<Record<string, string>> = {
    start: `<button type="button" class="race-go" data-act="start" disabled><span data-label>${esc(fill(page.loading, { percent: 0 }))}</span><kbd aria-hidden="true">Space</kbd></button>`,
    'start-label': esc(page.start),
    loading: esc(page.loading),
    'crashed-once': notice(notices.crashedOnce),
    'no-webgl2': notice(notices.noWebgl),
    software: notice(notices.software) + button('load', notices.loadAnyway),
    poster: button('load', notices.loadAnyway),
    crashed: notice(notices.crashed) + button('load', notices.loadAnyway),
    'load-error': notice(notices.loadError) + button('reload', notices.retry),
    stale: notice(notices.stale) + button('reload', notices.reload),
    lost: notice(notices.loadError) + button('reload', notices.tryAgain),
  };
  return Object.entries(all)
    .map(([id, html]) => `<template id="race-tpl-${id}">${html}</template>`)
    .join('\n');
};
