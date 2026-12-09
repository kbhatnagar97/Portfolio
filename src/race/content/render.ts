// Build time only: the race page's static HTML, written from the chapters and the copy. vite.race.config.ts calls the
// exports in Node, so nothing here may touch the DOM.
import profile from '../../content/profile.json';
import { CREW_PATH } from '../../crew/meta';
import { esc } from '../../html/core';
import type { IChapter, IChapterItem } from '../contracts';
import copy from './copy.json';
import { fill } from './fill';
import { DEBRIEF_ID, DEBRIEF_MOUNT_ID } from './ids';
import { CAREER, CHAPTERS, RIVALS } from './rivals';

const INTRO = copy.intro;
const DOSSIER = copy.dossier;
const SPEC = copy.spec;
const FOOTER = copy.footer;
// the copyright holder named in public/race/credits.txt
const TRACK_AUTHOR = 'Tomislav Bacinger';
const CREDITS_HREF = '/race/credits.txt';
const CONTACT_LINKS: readonly string[] = ['LinkedIn', 'GitHub'];

const element = (tag: string, className: string, text: string) => `<${tag} class="${className}">${esc(text)}</${tag}>`;
const anchor = (className: string, href: string, label: string) => `<a class="${className}" href="${esc(href)}">${esc(label)}</a>`;
const mailto = `mailto:${profile.email}`;

const profileLink = (label: string) => {
  const found = profile.links.find((link) => link.label === label);
  if (!found) throw new Error(`race page: profile.json has no "${label}" link`);
  return anchor('race-footer__link', found.href, found.label);
};

/** Names where an item's link leads, so the link reads on its own. */
const linkLabel = (href: string) => {
  if (href.startsWith('/case-studies/')) return DOSSIER.openCase;
  if (href.startsWith('/projects/')) return DOSSIER.openProject;
  if (href.startsWith('/about/')) return DOSSIER.openAbout;
  return DOSSIER.openHome;
};

const item = ({ id, title, tag, line, label, href }: IChapterItem) =>
  [
    `<li class="dossier__item" data-item="${esc(id)}">`,
    element('strong', 'dossier__item-title', title),
    ` ${element('span', 'dossier__item-tag', tag)}`,
    element('p', 'dossier__item-body', line),
    label ? element('span', 'dossier__label', label) : '',
    `<p class="dossier__links">${anchor('dossier__link', href, linkLabel(href))}</p>`,
    '</li>',
  ].join('');

const chapterSection = (chapter: IChapter, n: number) => {
  const rival = RIVALS[CHAPTERS.indexOf(chapter)];
  const kicker = fill(DOSSIER.chapter, { n, total: CAREER.length, number: rival.number, code: rival.code });
  return [
    `<section class="dossier__section" id="${esc(chapter.anchor)}" aria-labelledby="${esc(chapter.anchor)}-title">`,
    element('p', 'dossier__section-kicker', kicker),
    `<h3 class="dossier__section-title" id="${esc(chapter.anchor)}-title">${esc(chapter.title)}</h3>`,
    element('p', 'dossier__section-note', `${chapter.years} · ${chapter.line}`),
    `<ul class="dossier__list">${chapter.items.map(item).join('')}</ul>`,
    '</section>',
  ].join('');
};

const specRow = ({ label, value, line }: (typeof SPEC.rows)[number]) =>
  `<li class="dossier__item">${element('strong', 'dossier__item-title', label)} ${element('span', 'dossier__item-tag', value)}${element('p', 'dossier__item-body', line)}</li>`;

const specPart = ({ name, line }: (typeof SPEC.parts)[number]) =>
  `<li class="dossier__item">${element('strong', 'dossier__item-title', name)}${element('p', 'dossier__item-body', line)}</li>`;

const specSection = () =>
  [
    '<section class="dossier__section" id="car" aria-labelledby="car-title">',
    element('p', 'dossier__section-kicker', SPEC.kicker),
    `<h3 class="dossier__section-title" id="car-title">${esc(SPEC.title)}</h3>`,
    element('p', 'dossier__section-note', SPEC.lede),
    element('h4', 'dossier__group-title', SPEC.numbers),
    `<ul class="dossier__list">${SPEC.rows.map(specRow).join('')}</ul>`,
    element('h4', 'dossier__group-title', SPEC.systems),
    `<ul class="dossier__list">${SPEC.parts.map(specPart).join('')}</ul>`,
    '</section>',
  ].join('');

/** The hero over the pinned canvas: title, one sentence, the skip link and the scroll cue; index.html adds the Start slot. */
export const renderIntro = (): string =>
  [
    element('h1', 'race-intro__title', INTRO.title),
    element('p', 'race-intro__lede', INTRO.lede),
    // mount points [data-skip] at the debrief once one exists
    `<a class="race-intro__skip" href="#dossier" data-skip>${esc(INTRO.skip)}</a>`,
    `<p class="race-intro__cue" aria-hidden="true"><svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M8 2v11M3 8.5l5 5 5-5"/></svg>${esc(INTRO.cue)}</p>`,
  ].join('\n');

/** The debrief section under the stage: hidden until a finish, when the overlay renders into its mount. */
export const renderDebrief = (): string =>
  [
    `<section id="${DEBRIEF_ID}" class="race-debrief" aria-labelledby="${DEBRIEF_ID}-title" tabindex="-1" hidden>`,
    `<h2 id="${DEBRIEF_ID}-title" class="race-debrief__title">${esc(copy.debrief.heading)}</h2>`,
    `<div id="${DEBRIEF_MOUNT_ID}" class="race-debrief__body"></div>`,
    '</section>',
  ].join('');

/** Everything inside #dossier: the 11 chapters in career order with every item, then the car. */
export const renderDossier = (): string =>
  [
    `<button type="button" class="dossier__back" data-back-to-lap hidden>${esc(DOSSIER.back)}</button>`,
    [
      '<header class="dossier__head">',
      element('p', 'dossier__kicker', DOSSIER.kicker),
      `<h2 class="dossier__title" id="dossier-title">${esc(DOSSIER.title)}</h2>`,
      element('p', 'dossier__lede', DOSSIER.lede),
      element('p', 'dossier__lede', DOSSIER.labels),
      `<button type="button" data-print>${esc(DOSSIER.savePdf)}</button>`,
      '</header>',
    ].join(''),
    ...CAREER.map((chapter, i) => chapterSection(chapter, i + 1)),
    specSection(),
  ].join('\n');

/** Contact, then the notes every visit to the race carries. */
export const renderFooter = (): string =>
  [
    '<div class="race-footer__contact">',
    element('h2', 'race-footer__title', FOOTER.contactTitle),
    `<p class="race-footer__links">${anchor('race-footer__link', mailto, profile.email)} <button type="button" class="race-footer__link" data-copy-email="${esc(profile.email)}">${esc(FOOTER.copyEmail)}</button></p>`,
    `<p class="race-footer__links">${CONTACT_LINKS.map(profileLink).join(' ')}</p>`,
    '</div>',
    element('p', 'race-footer__line', FOOTER.fanMade),
    element('p', 'race-footer__line', FOOTER.employer),
    element('p', 'race-footer__line', fill(FOOTER.trackCredit, { author: TRACK_AUTHOR })),
    element('p', 'race-footer__line', FOOTER.built),
    `<p class="race-footer__links">${[
      anchor('race-footer__link', '/', FOOTER.home),
      anchor('race-footer__link', '/about/', FOOTER.about),
      anchor('race-footer__link', CREW_PATH, FOOTER.crew),
      anchor('race-footer__link', CREDITS_HREF, FOOTER.credits),
      anchor('race-footer__link', '/privacy/', FOOTER.privacy),
    ].join(' ')}</p>`,
  ].join('\n');

/** Every string main.ts shows in the Start slot: it imports no content, so the page carries it. */
export const renderTemplates = (): string => {
  const notice = (text: string) => element('p', 'race-notice', text);
  const button = ([act, label]: readonly [string, string]) =>
    `<button type="button" class="race-notice__button" data-act="${act}">${esc(label)}</button>`;
  // without the 3D race the chapters are the page, so their link leads every poster notice
  const actions = (...pairs: readonly (readonly [string, string])[]) =>
    `<div class="race-notice__actions">${anchor('race-notice__button', '#dossier', INTRO.read)}${pairs.map(button).join('')}</div>`;
  const load = ['load', INTRO.loadAnyway] as const;
  const all: Readonly<Record<string, string>> = {
    start: `<button type="button" class="race-start__button" data-act="start" disabled>${esc(INTRO.start)}</button>`,
    loading: esc(INTRO.loading),
    'crashed-once': notice(INTRO.crashedOnce),
    reduced:
      element('p', 'race-notice__title', INTRO.reducedTitle) +
      notice(INTRO.reducedBody) +
      `<div class="race-notice__actions">${button(['calm', INTRO.reducedButton])}</div>`,
    'no-webgl2': notice(INTRO.noWebgl) + actions(),
    software: notice(INTRO.software) + actions(load),
    poster: actions(load),
    crashed: notice(INTRO.crashedTwice) + actions(load),
    'load-error': notice(INTRO.loadError) + actions(['reload', INTRO.retry]),
    stale: notice(INTRO.stale) + actions(['reload', INTRO.reload]),
    lost: actions(['reload', INTRO.tryAgain]),
    copied: esc(INTRO.copied),
  };
  return Object.entries(all)
    .map(([id, html]) => `<template id="race-tpl-${id}">${html}</template>`)
    .join('\n');
};
