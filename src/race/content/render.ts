// Build time only (gdd 9.7, 10.1 and 10.5): the race page's static HTML, written from the content JSON and the copy.
// vite.race.config.ts calls the four exports in Node, so nothing here may touch the DOM or import content/index.ts.
import about from '../../content/about.json';
import achievements from '../../content/achievements.json';
import automations from '../../content/automations.json';
import buskers from '../../content/cases/buskers.json';
import drawingTransmittal from '../../content/cases/drawing-transmittal.json';
import flippTripp from '../../content/cases/flipp-tripp.json';
import postAura from '../../content/cases/post-aura.json';
import therapyPractice from '../../content/cases/therapy-practice.json';
import professional from '../../content/professional.json';
import profile from '../../content/profile.json';
import projects from '../../content/projects.json';
import { esc } from '../../html/core';
import { AWARD_COUNT, LIVE_COUNT, PROJECT_COUNT, YEARS_EXPERIENCE } from '../../site/stats';
import chips from './chips.json';
import copy from './copy.json';
import { fill } from './fill';

type TChip = (typeof chips)[number];
type TProject = (typeof projects)[number];

interface ISection {
  readonly id: string;
  readonly title: string;
  readonly kicker?: string;
  readonly groups?: readonly string[];
}

interface ILine {
  readonly text: string;
  /** A figure shown in bold before the text. */
  readonly value?: string;
  /** Provenance, shown after the text. */
  readonly label?: string;
}

interface IItem {
  readonly chip?: TChip;
  readonly title: string;
  readonly tag?: string;
  readonly lines?: readonly (string | ILine)[];
  readonly links?: readonly string[];
}

interface IEducation {
  readonly institution: string;
  readonly duration: string;
  readonly degree: string;
  readonly minor?: string;
  readonly grade?: string;
}

interface ICase {
  readonly slug: string;
  readonly title: string;
  readonly kicker: string;
  readonly status: string;
  readonly deck: string;
  readonly impact: readonly { readonly value: string; readonly label: string; readonly kind: string }[];
  /** The id of the project this case is also listed as. */
  readonly project?: string;
}

interface IAutomation {
  readonly id: string;
  readonly name: string;
  readonly cadence: string;
  readonly tagline: string;
  readonly stats: readonly { readonly value: number; readonly label: string }[];
  readonly note?: string;
}

const FIRST = copy.firstScreen;
const DOSSIER = copy.dossier;
const FOOTER = copy.footer;
const SECTIONS: readonly ISection[] = DOSSIER.sections;
const PROVENANCE: Readonly<Partial<Record<string, string>>> = copy.radio.labels;
const ROLE_CLAIM = copy.radio.labels.roleClaim;
// in lap order
const CASES: readonly ICase[] = [drawingTransmittal, postAura, flippTripp, buskers, therapyPractice];
const AUTOMATIONS: readonly IAutomation[] = automations;
const STATS = { projects: PROJECT_COUNT, live: LIVE_COUNT, years: YEARS_EXPERIENCE, awards: AWARD_COUNT };
// the copyright holder named in public/race/credits.txt
const TRACK_AUTHOR = 'Tomislav Bacinger';
// gdd 9.7: the Interfaces proof repeats the role figures, so it carries their label
const ROLE_CLAIM_SKILLS: readonly string[] = ['interfaces'];
// its description holds only the credential number, which stays off the page (gdd 9.7)
const AWARD_WITHOUT_DESCRIPTION = 'Lean Six Sigma Green Belt';
const CONTACT_LINKS: readonly string[] = ['LinkedIn', 'GitHub'];

// Content record to chip id, mapped by hand (gdd 9.7). Records are keyed the way research/portfolio-map.md keys them:
// projects by name, so a content id never decides what is shown. A row or a chip missing here fails the build.
const RECORD_CHIPS: Readonly<Partial<Record<string, string>>> = {
  profile: 'profile',
  'role:Software Engineer II': 'role-se2',
  'role:Software Engineer I': 'role-se1',
  'role:Intern': 'role-intern',
  'early:Ericsson India': 'early-ericsson',
  'early:Government of India': 'early-gov-india',
  'skill:interfaces': 'skill-interfaces',
  'skill:3d-data': 'skill-3d-data',
  'skill:ai': 'skill-ai',
  'skill:shipping': 'skill-shipping',
  how: 'how-i-work',
  'award:4× Spot Awards': 'award-spot',
  'award:Long Term Service Honors': 'award-service',
  'award:Loyalty Certificate': 'award-loyalty',
  'award:Excellence Award': 'award-excellence',
  'award:Lean Six Sigma Green Belt': 'cert-six-sigma',
  'award:Neural Networks & Deep Learning': 'cert-neural-networks',
  'education:VIT University': 'edu-vit',
  'education:The Shri Ram School': 'edu-shri-ram',
  'before:collegeProjects': 'before-software',
  'before:leadership': 'campus-roles',
  'project:OrbitalSpace': 'build-orbitalspace',
  'project:Astrolenz': 'build-astrolenz',
  'project:VideoNote': 'build-videonote',
  'project:ContextBridge': 'build-contextbridge',
  'project:Hapnin': 'build-hapnin',
  'project:MoneyMap': 'build-moneymap',
  'project:Jetstream': 'build-jetstream',
  'project:Gaussian Visualizer': 'build-gaussian-visualizer',
  'project:Habit Tracker': 'build-habit-tracker',
  'project:Off the Bench': 'build-off-the-bench',
  'project:Two Cents Daily': 'build-two-cents-daily',
  'project:My Life': 'build-my-life',
  'project:Jarvis': 'build-jarvis',
  'project:Voice Copilot': 'build-voice-copilot',
  'project:Event Check-in': 'build-event-check-in',
  'project:FARsight': 'build-farsight',
  'project:DevTo Growth': 'build-devto-growth',
  'project:Hackerman': 'build-hackerman',
  'project:Dev Automations Kit': 'build-dev-automations-kit',
  'case:drawing-transmittal': 'case-drawing-ledger',
  'case:post-aura': 'case-post-aura',
  'case:flipp-tripp': 'case-flipp-tripp',
  'case:buskers': 'case-buskers',
  'case:therapy-practice': 'case-therapy-practice',
  'automation:linkedin-newsroom': 'auto-linkedin-newsroom',
  'automation:first-to-apply': 'auto-first-to-apply',
  'automation:inbox-triage': 'auto-inbox-triage',
  'automation:claude-watchdog': 'auto-claude-watchdog',
  'automation:trading-lab': 'auto-trading-lab',
};

const chipOf = (record: string): TChip => {
  const id = RECORD_CHIPS[record];
  const chip = chips.find((c) => c.id === id);
  if (!chip) throw new Error(`race dossier: the record "${record}" has no chip (RECORD_CHIPS gives ${id ?? 'nothing'})`);
  return chip;
};

/** gdd 9.7: one row per chip, so a chip left out or shown twice stops the build. */
const assertOneRowPerChip = (html: string) => {
  const rows = [...html.matchAll(/ data-chip="([^"]*)"/g)].map((match) => match[1]);
  const wrong = chips.map((chip) => ({ id: chip.id, count: rows.filter((id) => id === chip.id).length })).filter(({ count }) => count !== 1);
  if (wrong.length) throw new Error(`race dossier: each chip needs exactly one row, but ${wrong.map(({ id, count }) => `${id} has ${count}`).join(', ')}`);
};

// #region Markup

const element = (tag: string, className: string, text: string) => `<${tag} class="${className}">${esc(text)}</${tag}>`;
const anchor = (className: string, href: string, label: string) => `<a class="${className}" href="${esc(href)}">${esc(label)}</a>`;
const link = (href: string, label: string) => anchor('dossier__link', href, label);
const links = (all: readonly string[]) => (all.length ? `<p class="dossier__links">${all.join(' ')}</p>` : '');
const note = (text: string) => element('p', 'dossier__section-note', text);

const STATE = '<span class="dossier__state" data-state hidden></span>';
const chipAttribute = (chip?: TChip) => (chip ? ` data-chip="${esc(chip.id)}"` : '');

const line = (entry: string | ILine) => {
  const { text, value, label }: ILine = typeof entry === 'string' ? { text: entry } : entry;
  // a unit that opens the text belongs to the figure: "93.1% labelled right"
  const figure = value ? `<strong>${esc(value)}</strong>${text.startsWith('%') ? '' : ' '}` : '';
  const provenance = label ? ` ${element('span', 'dossier__label', label)}` : '';
  return `<p class="dossier__item-body">${figure}${esc(text)}${provenance}</p>`;
};

const item = ({ chip, title, tag, lines = [], links: itemLinks = [] }: IItem) =>
  [
    `<li class="dossier__item"${chipAttribute(chip)}>`,
    element('strong', 'dossier__item-title', title),
    tag ? ` ${element('span', 'dossier__item-tag', tag)}` : '',
    ...lines.map(line),
    chip ? STATE : '',
    links(itemLinks),
    '</li>',
  ].join('');

const list = (items: readonly string[]) => `<ul class="dossier__list">${items.join('')}</ul>`;

/** A chip that stands for a whole group, such as the campus roles, marks the group as its row. */
const group = (title: string, body: string, chip?: TChip) =>
  `<div class="dossier__group"${chipAttribute(chip)}>${element('h4', 'dossier__group-title', title)}${chip ? STATE : ''}${body}</div>`;

// #endregion

// #region Links

const mailto = `mailto:${profile.email}`;
const copyEmailButton = () => `<button type="button" class="dossier__link" data-copy-email="${esc(profile.email)}">${esc(DOSSIER.copyEmail)}</button>`;

/** The link back to where the chip's record is told in full, named for what waits there. */
const chipLink = (chip: TChip) => {
  const label = chip.kind === 'case' ? DOSSIER.openCase : chip.kind === 'automation' ? DOSSIER.openStory : DOSSIER.openAbout;
  return link(chip.link, label);
};

// the same rule as slugOf in site/data.ts, which Node cannot import
const storyHref = (project: TProject) => `/projects/${project.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')}/`;

const projectById = (id: string): TProject => {
  const project = projects.find((p) => p.id === id);
  if (!project) throw new Error(`race dossier: no project with the id "${id}" in projects.json`);
  return project;
};

const profileLink = (label: string) => {
  const found = profile.links.find((l) => l.label === label);
  if (!found) throw new Error(`race dossier: profile.json has no "${label}" link`);
  return link(found.href, found.label);
};

// #endregion

// #region Dossier sections

const statLines = () => FIRST.stats.map((template) => fill(template, STATS));

const profileSection = () => {
  const chip = chipOf('profile');
  return list([
    item({
      chip,
      title: profile.name,
      tag: profile.headline,
      lines: [FIRST.lede, statLines().join(', ')],
      links: [link(mailto, profile.email), copyEmailButton(), ...profile.links.map((l) => link(l.href, l.label)), chipLink(chip)],
    }),
  ]);
};

// a figure in an achievement is stated for the role, with no public source
const achievement = (text: string): ILine => ({ text, label: /\d/.test(text) ? ROLE_CLAIM : undefined });

const experienceSection = ([atEmployer, before]: readonly string[]) => {
  const roles = professional.ROLES.map((role) => {
    const chip = chipOf(`role:${role.POSITION}`);
    return item({ chip, title: role.POSITION, tag: role.DURATION, lines: role.ACHIEVEMENTS.map(achievement), links: [chipLink(chip)] });
  });
  const early = professional.EARLY_EXPERIENCE.map((job) => {
    const chip = chipOf(`early:${job.COMPANY}`);
    return item({ chip, title: job.COMPANY, tag: job.DURATION, lines: [`${job.ROLE}, ${job.FOCUS}`], links: [chipLink(chip)] });
  });
  return note(DOSSIER.roleClaim) + group(atEmployer, list(roles)) + group(before, list(early));
};

const skillsSection = () =>
  list(
    profile.skills.map((skill) => {
      const chip = chipOf(`skill:${skill.id}`);
      const label = ROLE_CLAIM_SKILLS.includes(skill.id) ? ROLE_CLAIM : undefined;
      return item({
        chip,
        title: skill.title,
        lines: [skill.body, ...skill.proof.map((text) => ({ text, label })), skill.tools.join(', ')],
        links: [...skill.projects.map(projectById).map((project) => link(storyHref(project), project.name)), chipLink(chip)],
      });
    }),
  );

const howSection = () => {
  const chip = chipOf('how');
  return list([item({ chip, title: about.howQuote, lines: [about.howHeWorks, about.howProcess], links: [chipLink(chip)] })]);
};

const awardsSection = () =>
  list(
    achievements.map((award) => {
      const chip = chipOf(`award:${award.TITLE}`);
      const lines = award.TITLE === AWARD_WITHOUT_DESCRIPTION ? [] : [award.DESCRIPTION];
      return item({ chip, title: award.TITLE, tag: award.SUBTITLE, lines, links: [chipLink(chip)] });
    }),
  );

const educationSection = () =>
  list(
    profile.education.map((school: IEducation) => {
      const chip = chipOf(`education:${school.institution}`);
      const lines = [[school.degree, school.minor, school.grade].filter(Boolean).join(', ')];
      return item({ chip, title: school.institution, tag: school.duration, lines, links: [chipLink(chip)] });
    }),
  );

const beforeSoftwareSection = ([collegeProjects, campusRoles]: readonly string[]) => {
  const built = chipOf('before:collegeProjects');
  const led = chipOf('before:leadership');
  const builds = profile.collegeProjects.map((p) => item({ title: p.title, tag: p.year, lines: [p.body, p.tech] }));
  const roles = profile.leadership.map((title) => item({ title }));
  return group(collegeProjects, list(builds) + links([chipLink(built)]), built) + group(campusRoles, list(roles) + links([chipLink(led)]), led);
};

const projectRow = (project: TProject) => {
  const alsoCase = CASES.some((c) => c.project === project.id);
  const alsoAutomation = AUTOMATIONS.some((a) => a.id === project.id);
  // gdd 9.7: a project told again as a case study or an automation leaves its chip to that row
  const chip = alsoCase || alsoAutomation ? undefined : chipOf(`project:${project.name}`);
  return item({
    chip,
    title: project.name,
    tag: project.live ? 'Live' : project.status,
    lines: [project.tagline],
    links: [
      ...(project.live ? [link(project.url, DOSSIER.openLive)] : []),
      link(storyHref(project), DOSSIER.openStory),
      // the address itself is the label: the copy has no words for a repository link
      ...(project.repo ? [link(project.repo, project.repo.replace(/^https:\/\//, ''))] : []),
      ...(alsoCase ? [link('#case-studies', DOSSIER.alsoCase)] : []),
      ...(alsoAutomation ? [link('#automations', DOSSIER.alsoAutomation)] : []),
    ],
  });
};

const projectsSection = ([live, privateAndResearch, openSource]: readonly string[]) => {
  const groupOf = (project: TProject) => {
    if (project.live) return live;
    if (project.status === 'Open source') return openSource;
    if (project.status === 'Private' || project.status === 'Research') return privateAndResearch;
    throw new Error(`race dossier: the project "${project.name}" has the status "${project.status}", which fits no group`);
  };
  const rows = projects.map((project) => ({ title: groupOf(project), row: projectRow(project) }));
  return [live, privateAndResearch, openSource].map((title) => group(title, list(rows.filter((r) => r.title === title).map((r) => r.row)))).join('');
};

const provenanceLabel = (study: ICase, kind: string) => {
  const label = PROVENANCE[kind];
  if (!label) throw new Error(`race dossier: the case "${study.slug}" has an impact of the kind "${kind}", which the copy has no label for`);
  return label;
};

const caseStudiesSection = () => {
  const rows = CASES.map((study) => {
    const chip = chipOf(`case:${study.slug}`);
    return item({
      chip,
      // a case that is also a project goes by the project's name, as it does on the lap
      title: study.project ? projectById(study.project).name : study.title,
      tag: study.kicker,
      lines: [study.status, study.deck, ...study.impact.map(({ value, label, kind }) => ({ value, text: label, label: provenanceLabel(study, kind) }))],
      links: [chipLink(chip)],
    });
  });
  return note(DOSSIER.provenance) + list(rows) + links([link('/case-studies/', DOSSIER.allCases)]);
};

const automationsSection = () =>
  list(
    AUTOMATIONS.map((automation) => {
      const chip = chipOf(`automation:${automation.id}`);
      // en-IN grouping, as the home page shows these numbers
      const stats = automation.stats.map(({ value, label }) => ({ value: value.toLocaleString('en-IN'), text: label }));
      return item({
        chip,
        title: automation.name,
        tag: automation.cadence,
        lines: [automation.tagline, ...stats, ...(automation.note ? [automation.note] : [])],
        links: [chipLink(chip)],
      });
    }),
  );

const contactSection = () =>
  list([
    item({
      title: DOSSIER.contactTitle,
      // gdd 9.7: the address is text of its own, so it survives print
      lines: [profile.email],
      links: [link(mailto, FIRST.emailButton), copyEmailButton(), ...CONTACT_LINKS.map(profileLink)],
    }),
  ]);

const footerLines = () => [FOOTER.fanMade, FOOTER.employer, fill(FOOTER.trackCredit, { author: TRACK_AUTHOR }), FOOTER.built];
const CREDITS_HREF = '/race/credits.txt';
const ABOUT_HREF = '/about/';

const aboutPageSection = () =>
  list([item({ title: DOSSIER.aboutTrack, lines: footerLines(), links: [link(CREDITS_HREF, FOOTER.credits), link(ABOUT_HREF, FOOTER.about)] })]);

const SECTION_BODY: Readonly<Partial<Record<string, (groups: readonly string[]) => string>>> = {
  profile: profileSection,
  experience: experienceSection,
  skills: skillsSection,
  how: howSection,
  awards: awardsSection,
  education: educationSection,
  'before-software': beforeSoftwareSection,
  projects: projectsSection,
  'case-studies': caseStudiesSection,
  automations: automationsSection,
  contact: contactSection,
  'about-page': aboutPageSection,
};

const section = ({ id, title, kicker, groups = [] }: ISection) => {
  const body = SECTION_BODY[id];
  if (!body) throw new Error(`race dossier: the copy lists a section "${id}" that render.ts cannot write`);
  return [
    `<section class="dossier__section" id="${esc(id)}">`,
    kicker ? element('p', 'dossier__section-kicker', kicker) : '',
    element('h3', 'dossier__section-title', title),
    body(groups),
    '</section>',
  ].join('');
};

// #endregion

// #region The four parts of the page

/** The first screen's text (gdd 10.1): name, employer and the four numbers, readable before any script runs. */
export const renderIntro = (): string => {
  const strong = Object.fromEntries(Object.entries(STATS).map(([name, value]) => [name, `<strong>${value}</strong>`]));
  return [
    element('p', 'race-intro__eyebrow', FIRST.eyebrow),
    element('h1', 'race-intro__name', FIRST.name),
    element('p', 'race-intro__lede', FIRST.lede),
    `<ul class="race-intro__stats">${FIRST.stats.map((template) => `<li>${fill(esc(template), strong)}</li>`).join('')}</ul>`,
    `<div class="race-intro__actions">${anchor('race-intro__dossier', '#dossier', FIRST.dossierButton)} ${anchor('race-intro__email', mailto, FIRST.emailButton)}</div>`,
    element('p', 'race-intro__note', fill(FIRST.note, { chips: chips.length })),
  ].join('\n');
};

/** Everything inside #dossier (gdd 9.7): the whole portfolio as text, one row per chip. */
export const renderDossier = (): string => {
  const html = [
    `<button type="button" class="dossier__back" data-back-to-lap hidden>${esc(DOSSIER.backToLap)}</button>`,
    [
      '<header class="dossier__head">',
      element('p', 'dossier__kicker', DOSSIER.kicker),
      `<h2 class="dossier__title" id="dossier-title">${esc(DOSSIER.title)}</h2>`,
      element('p', 'dossier__lede', DOSSIER.lede),
      `<button type="button" data-print>${esc(DOSSIER.savePdf)}</button>`,
      '</header>',
    ].join(''),
    ...SECTIONS.map(section),
  ].join('\n');
  assertOneRowPerChip(html);
  return html;
};

export const renderFooter = (): string =>
  [
    ...footerLines().map((text) => element('p', 'race-footer__line', text)),
    anchor('race-footer__credits', CREDITS_HREF, FOOTER.credits),
    anchor('race-footer__about', ABOUT_HREF, FOOTER.about),
    anchor('race-footer__about', '/privacy/', 'Privacy'),
  ].join('');

/** Every string main.ts and lights-test.ts may show (gdd 10.1): they import no content, so the page carries it. */
export const renderTemplates = (): string => {
  const notice = (text: string) => element('p', 'race-notice', text);
  const buttons = (...pairs: readonly (readonly [act: string, label: string])[]) =>
    `<div class="race-notice__actions">${pairs.map(([act, label]) => `<button type="button" class="race-notice__button" data-act="${act}">${esc(label)}</button>`).join(' ')}</div>`;
  // every poster result also offers the start lights
  const lights = ['lights', copy.lightsTest.button] as const;
  const load = ['load', FIRST.loadAnyway] as const;
  const all: Readonly<Record<string, string>> = {
    start: `<button type="button" class="race-start__button" data-act="start" disabled>${esc(FIRST.startButton)}</button>`,
    loading: esc(FIRST.startProgress),
    'crashed-once': notice(FIRST.crashedOnce),
    reduced: element('p', 'race-notice__title', FIRST.reducedMotionTitle) + notice(FIRST.reducedMotionBody) + buttons(['calm', FIRST.reducedMotionButton]),
    'no-webgl2': notice(FIRST.noWebgl) + buttons(lights),
    software: notice(FIRST.software) + buttons(load, lights),
    poster: buttons(load, lights),
    crashed: notice(FIRST.crashedTwice) + buttons(load, lights),
    'load-error': notice(FIRST.loadError) + buttons(['reload', FIRST.retry], lights),
    stale: notice(FIRST.stale) + buttons(['reload', FIRST.reload], lights),
    lost: buttons(['reload', copy.errors.tryAgain], lights),
    copied: esc(DOSSIER.copied),
    lamps: esc(copy.lightsTest.lamps),
    'lights-out': esc(copy.lightsTest.out),
    reaction: esc(copy.lightsTest.result),
    early: esc(copy.lightsTest.early),
  };
  return Object.entries(all)
    .map(([id, html]) => `<template id="race-tpl-${id}">${html}</template>`)
    .join('\n');
};

// #endregion
