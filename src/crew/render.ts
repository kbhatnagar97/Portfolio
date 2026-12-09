import chipsJson from '../race/content/chips.json';
import { esc } from '../html/core';
import { ROLES } from './roles';

// Build time only: the /crew/ page body, prerendered from the audited chips so every fact on it has one source.
// data-p lists the crew's tasks for an element (see engine/plan.ts); the page is complete without them.

interface IChip {
  id: string;
  kind: string;
  title: string;
  tag: string;
  radio: string;
  link: string;
}

const CHIPS: readonly IChip[] = chipsJson;
const BY_ID = new Map(CHIPS.map((c) => [c.id, c]));

const PRODUCT_SHOTS: Record<string, string> = {
  'build-orbitalspace': '/media/orbitalspace.jpg',
  'build-astrolenz': '/media/astrolenz.jpg',
  'build-videonote': '/media/learn.jpg',
  'build-contextbridge': '/media/context-bridge.jpg',
  'build-hapnin': '/media/hapnin.jpg',
  'build-jetstream': '/media/jetstream.jpg',
};
const MORE_LIVE = ['build-moneymap', 'build-gaussian-visualizer', 'build-habit-tracker', 'build-off-the-bench', 'build-two-cents-daily'];
const CASES = ['case-drawing-ledger', 'case-post-aura', 'case-flipp-tripp', 'case-buskers', 'case-therapy-practice'];
const AUTOMATIONS = ['auto-linkedin-newsroom', 'auto-first-to-apply', 'auto-inbox-triage', 'auto-claude-watchdog', 'auto-trading-lab'];
const MORE_BUILDS = [
  'build-my-life',
  'build-jarvis',
  'build-voice-copilot',
  'build-event-check-in',
  'build-farsight',
  'build-devto-growth',
  'build-hackerman',
  'build-dev-automations-kit',
];
const SKILLS = ['skill-interfaces', 'skill-3d-data', 'skill-ai', 'skill-shipping'];
const CAREER = ['role-se2', 'role-se1', 'role-intern', 'early-ericsson', 'early-gov-india', 'edu-vit', 'edu-shri-ram'];
const RECOGNITION = ['award-spot', 'award-excellence', 'award-service', 'award-loyalty', 'cert-six-sigma', 'cert-neural-networks'];
// the hero numbers: each must appear in its chip's own words, or it is dropped
const STATS: [chip: string, value: string, label: string][] = [
  ['profile', '2020', 'Shipping since'],
  ['award-spot', '4', 'Spot Awards'],
  ['role-se2', '5+', 'Juniors mentored'],
  ['skill-interfaces', '40%', 'Dev time cut by a component library'],
];
// the profile chip names the employer once; the two engineer roles carry it here
const EMPLOYER: Record<string, string> = { 'role-se2': 'HashedIn by Deloitte', 'role-se1': 'HashedIn by Deloitte' };
const NUMBER_WORDS = ['Zero', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve'];

const problems: string[] = [];

const pick = (ids: readonly string[]) =>
  ids.flatMap((id) => {
    const chip = BY_ID.get(id);
    if (!chip) problems.push(`chip ${id} is missing from src/race/content/chips.json, so the crew page leaves it out`);
    return chip ? [chip] : [];
  });

const count = (n: number) => NUMBER_WORDS[n] ?? String(n);

// a number with no letter or digit after it ("5G" is a name, not a figure)
const FACT = /\$?\d(?:[\d,.]*\d)?(?:%\+?|\+)?(?![\w])/g;
const hasFact = (s: string) => s.search(FACT) >= 0;

const t = (s: string) => `<span class="t">${esc(s)}</span>`;
const factText = (s: string) => `<span class="t">${esc(s).replace(FACT, (m) => `<span class="fact" data-fact>${m}</span>`)}</span>`;
const p = (tokens: string) => (tokens ? ` data-p="${tokens}"` : '');
// the checks cursor stamps every figure and names the chip it came from
const checked = (s: string, tokens: string, chip: string) => (hasFact(s) ? `${p([tokens, 'check'].filter(Boolean).join(' '))} data-src="${chip}"` : p(tokens));
const line = (cls: string, chip: string, s: string, tokens = 'write') => `<p class="${cls}"${checked(s, tokens, chip)}>${factText(s)}</p>`;
// "Title, 2020 to 2022: the rest" reads as "The rest" under a title and a date
const lead = (s: string) => {
  const rest = s.replace(/^[^:]{0,60}:\s/, '');
  return rest.charAt(0).toUpperCase() + rest.slice(1);
};
const status = (tag: string) => tag.split(' · ').pop() ?? tag;
const tone = (tag: string) => (/^live$/i.test(tag) ? 'live' : /pre launch|pending|research/i.test(tag) ? 'soon' : 'quiet');

const kicker = (index: string, label: string) => `<p class="kicker"${p('write')}>${t(`${index} / ${label}`)}</p>`;
const heading = (cls: string, text: string, chip = '') => `<h2 class="title" id="${cls}-title"${checked(text, 'type', chip)}>${factText(text)}</h2>`;
// each section is labelled by its heading; data-name labels it on the ship cursor's sign off
const open = (cls: string, id: string, sec: string, name: string) =>
  `<section class="${cls}" id="${id}" data-sec="${sec}" data-name="${name}"${p('guide')} aria-labelledby="${cls}-title">`;
// the master of a list is built piece by piece; the rest are duplicated from it
const nth = (i: number, master: string, copy: string) => (i === 0 ? master : copy);
// data-tok names the design token a paint gesture drops in, so its chip can read the live value
const tok = (name: string) => ` data-tok="${name}"`;

const header = () => `<header class="top" data-sec="top" data-name="Header"${p('frame')}>
  <a class="top__mark" href="/" aria-label="Kshitij Bhatnagar, home">
    <span class="top__logo"${p('frame')} aria-hidden="true">${t('KB')}</span>
    <span class="top__name"${p('write')}>${t('Kshitij Bhatnagar')}</span>
  </a>
  <nav class="top__nav" aria-label="On this page"${p('write focus')}>
    <a href="#products">${t('Products')}</a>
    <a href="#case-studies">${t('Case studies')}</a>
    <a href="#automations">${t('Automations')}</a>
    <a href="#career">${t('Career')}</a>
  </nav>
  <a class="top__about pill" href="/about/"${p('frame')}>${t('About')}</a>
</header>`;

const hero = () => {
  const profile = BY_ID.get('profile');
  const stats = STATS.filter(([id, value]) => {
    const chip = BY_ID.get(id);
    const found = !!chip && `${chip.title} ${chip.radio}`.includes(value);
    if (!found) problems.push(`hero number ${value} is not in chip ${id}, so it is left out`);
    return found;
  });
  return `${open('hero', 'top', 'hero', 'Intro')}
  <p class="kicker"${p('write')}>${t('Kshitij Bhatnagar · Software engineer')}</p>
  <h1 class="hero__title" id="hero-title"${p('type measure')}>${t('My work,')} <span class="hero__accent"${p('paint')}${tok('--gold')}>${t('built while you scroll.')}</span></h1>
  ${profile ? line('hero__lede', 'profile', profile.radio) : ''}
  <div class="hero__actions"${p('focus')}>
    <a class="pill pill--solid" href="#products"${p('frame paint ease')}${tok('--text')}>${t('See the products')}</a>
    <a class="pill" href="/about/"${p('dup')}>${t('About Kshitij')}</a>
  </div>
  <dl class="stats"${p('frame measure')}>
    ${stats
      .map(([id, value, label], i) => `<div class="stat"${p(nth(i, 'frame', 'dup'))}><dt>${t(label)}</dt><dd${checked(value, 'type', id)}>${factText(value)}</dd></div>`)
      .join('\n    ')}
  </dl>
</section>`;
};

const how = () => {
  const chip = BY_ID.get('how-i-work');
  const [first, ...rest] = (chip?.radio ?? '').split('. ');
  return `${open('how', 'how', 'how', 'How I work')}
  ${kicker('01', 'How I work')}
  <h2 class="title how__title" id="how-title"${p('type')}>${t(`${first}.`)} <span class="how__accent"${p('paint')}${tok('--gold')}>${t(rest.join('. '))}</span></h2>
  <p class="how__lede"${p('write')}>${t('With motion on, ten cursors build this page from its real HTML, one job each.')}</p>
  <ul class="roster"${p('measure')}>
    ${ROLES.map(
      (role, i) =>
        `<li class="role" style="--c:${role.colour}"${p(nth(i, 'frame paint', 'dup'))}${tok('--c')}><span class="role__dot" aria-hidden="true"></span><span class="t"><b>${role.id}</b> ${esc(role.job)}</span></li>`,
    ).join('\n    ')}
  </ul>
</section>`;
};

const shot = (src: string, alt: string) =>
  `<div class="shot"${p('place')}><img src="${src}" alt="${esc(alt)}" width="1280" height="800" loading="lazy" decoding="async" /></div>`;

// rows past the first arrive whole, the way a pasted copy does
const row = (c: IChip, i: number) => `<li class="row"${p(nth(i, 'frame', 'dup'))}>
      <h4 class="row__title"${p(nth(i, 'type', ''))}><a href="${esc(c.link)}">${t(c.title)}</a></h4>
      ${line('row__line', c.id, c.radio, nth(i, 'write', ''))}
      <p class="status status--${tone(c.tag)}">${t(c.tag)}</p>
    </li>`;

const products = () => {
  const featured = pick(Object.keys(PRODUCT_SHOTS));
  const more = pick(MORE_LIVE);
  const live = CHIPS.filter((c) => c.kind === 'build' && c.tag === 'Live').length;
  return `${open('products', 'products', 'products', 'Products')}
  ${kicker('02', 'Products')}
  ${heading('products', `${count(live)} products, all live.`)}
  <ul class="cards"${p('measure focus')}>
    ${featured
      .map(
        (c, i) => `<li class="card"${p(nth(i, 'frame ease', 'dup'))}>
      ${shot(PRODUCT_SHOTS[c.id], `Screenshot of ${c.title}`)}
      <p class="status status--${tone(c.tag)}"${p(nth(i, 'paint', ''))}${nth(i, tok('--live'), '')}>${t(c.tag)}</p>
      <h3 class="card__title"${p('type')}><a href="${esc(c.link)}">${t(c.title)}</a></h3>
      ${line('card__line', c.id, c.radio)}
    </li>`,
      )
      .join('\n    ')}
  </ul>
  <h3 class="sub"${p('write')}>${t('More live products')}</h3>
  <ul class="rows"${p('measure focus')}>
    ${more.map(row).join('\n    ')}
  </ul>
</section>`;
};

const cases = () => {
  const list = pick(CASES);
  return `${open('cases', 'case-studies', 'cases', 'Case studies')}
  ${kicker('03', 'Case studies')}
  ${heading('cases', `${count(list.length)} case studies.`)}
  <ul class="cases__grid"${p('measure focus')}>
    ${list
      .map((c, i) => {
        const slug = c.link.split('/').filter(Boolean).pop() ?? '';
        return `<li class="card card--case"${p(nth(i, 'frame ease', 'dup'))}>
      ${shot(`/case-studies/${slug}/media/poster.webp`, `Poster for the ${c.title} case study`)}
      <p class="status status--${tone(status(c.tag))}"${p(nth(i, 'paint', ''))}${nth(i, tok('--gold'), '')}>${t(status(c.tag))}</p>
      <h3 class="card__title"${p('type')}><a href="${esc(c.link)}">${t(c.title)}</a></h3>
      ${line('card__line', c.id, c.radio)}
    </li>`;
      })
      .join('\n    ')}
  </ul>
</section>`;
};

const automations = () => {
  const list = pick(AUTOMATIONS);
  return `${open('autos', 'automations', 'automations', 'Automations')}
  ${kicker('04', 'Automations')}
  ${heading('autos', `${count(list.length)} automations on a clock.`)}
  <ol class="board"${p('frame measure focus')}>
    ${list
      .map(
        (c, i) => `<li class="auto"${p(nth(i, 'frame', 'dup'))}>
      <p class="auto__when"${p(nth(i, 'paint', ''))}${nth(i, tok('--live'), '')}>${t(c.tag)}</p>
      <h3 class="auto__title"${p(nth(i, 'type', ''))}><a href="${esc(c.link)}">${t(c.title)}</a></h3>
      ${line('auto__line', c.id, c.radio, nth(i, 'write', ''))}
    </li>`,
      )
      .join('\n    ')}
  </ol>
</section>`;
};

const builds = () => {
  const list = pick(MORE_BUILDS);
  const quiet = list.filter((c) => c.tag === 'Private').length;
  return `${open('builds', 'builds', 'builds', 'More builds')}
  ${kicker('05', 'More builds')}
  ${heading('builds', `${count(list.length)} more builds${quiet * 2 > list.length ? ', most of them private' : ''}.`)}
  <ul class="minis"${p('measure focus')}>
    ${list
      .map(
        (c, i) => `<li class="mini"${p(nth(i, 'frame', 'dup'))}>
      <p class="mini__tag"${p(nth(i, 'paint', ''))}${nth(i, tok('--faint'), '')}>${t(c.tag)}</p>
      <h3 class="mini__title"${p(nth(i, 'type', ''))}><a href="${esc(c.link)}">${t(c.title)}</a></h3>
      ${line('mini__line', c.id, c.radio, nth(i, 'write', ''))}
    </li>`,
      )
      .join('\n    ')}
  </ul>
</section>`;
};

const skills = () => {
  const list = pick(SKILLS);
  return `${open('skills', 'skills', 'skills', 'Skills')}
  ${kicker('06', 'Skills')}
  ${heading('skills', `${count(list.length)} things I do well.`)}
  <ul class="skillset"${p('measure focus')}>
    ${list
      .map(
        (c, i) => `<li class="skill"${p(nth(i, 'frame', 'dup'))}>
      <h3 class="skill__title"${p(nth(i, 'type', ''))}><a href="${esc(c.link)}">${t(c.title)}</a></h3>
      ${line('skill__line', c.id, lead(c.radio), nth(i, 'write', ''))}
    </li>`,
      )
      .join('\n    ')}
  </ul>
</section>`;
};

const career = () => {
  const steps = pick(CAREER);
  const awards = pick(RECOGNITION);
  const profile = BY_ID.get('profile');
  const since = profile?.radio.match(/since ([A-Z][a-z]+ \d{4})/)?.[1];
  return `${open('career', 'career', 'career', 'Career')}
  ${kicker('07', 'Career')}
  ${heading('career', since ? `Shipping since ${since}.` : 'Career.', 'profile')}
  <ol class="timeline"${p('measure focus')}>
    ${steps
      .map(
        (c, i) => `<li class="step"${p(nth(i, 'frame', 'dup'))}>
      <p class="step__when">${t(EMPLOYER[c.id] ? `${c.tag} · ${EMPLOYER[c.id]}` : c.tag)}</p>
      <h3 class="step__title"${p(nth(i, 'type', ''))}><a href="${esc(c.link)}">${t(c.title)}</a></h3>
      ${line('step__line', c.id, lead(c.radio), nth(i, 'write', ''))}
    </li>`,
      )
      .join('\n    ')}
  </ol>
  <h3 class="sub"${p('write')}>${t('Recognition')}</h3>
  <ul class="awards"${p('measure')}>
    ${awards.map((c, i) => `<li class="award"${checked(c.title, nth(i, 'frame', 'dup'), c.id)}>${factText(c.title)}<span class="award__by">${t(c.tag)}</span></li>`).join('\n    ')}
  </ul>
</section>`;
};

const footer = () => `<footer class="end" data-sec="end" data-name="Footer" aria-label="Build receipt and site links">
  <section class="receipt"${p('frame')} aria-labelledby="receipt-title" data-receipt hidden>
    <h2 class="receipt__title" id="receipt-title"${p('type')}>${t('Build receipt')}</h2>
    <dl class="receipt__rows">
      <div><dt>${t('Tasks done')}</dt><dd data-r="tasks">0</dd></div>
      <div><dt>${t('Time')}</dt><dd data-r="time">0 s</dd></div>
      <div><dt>${t('Peak crew')}</dt><dd data-r="crew">0 of ${ROLES.length}</dd></div>
    </dl>
    <p class="receipt__note" data-r="note">0 boxes drawn, 0 characters typed, 0 copies made, 0 checks passed.</p>
    <p class="receipt__honest">The cursors are animation. Every word, number and link on this page was in its HTML from the first byte.</p>
    <div class="receipt__actions">
      <button class="pill pill--solid" type="button" data-act="replay">Replay the build</button>
      <a class="pill" href="#top">Back to the top</a>
    </div>
  </section>
  <p class="end__note" data-noscript-note>With JavaScript and motion on, ten cursors build this page while you scroll.</p>
  <p class="credit"${p('write focus')}><span class="t">Inspired by <a href="https://califa.github.io/swarm-site/">Swarm by Joel Califa</a>. The engine, crew, palette and choreography here are original.</span></p>
  <nav class="end__links" aria-label="Site">
    <a href="/">Home</a>
    <a href="/about/">About</a>
    <a href="/race/">The race</a>
    <a href="/privacy/">Privacy</a>
  </nav>
  <p class="end__fine">Personal site, not sponsored or endorsed by HashedIn by Deloitte.</p>
</footer>`;

export const renderCrew = () => {
  problems.length = 0;
  const html = [
    header(),
    '<main id="main" tabindex="-1">',
    hero(),
    how(),
    products(),
    cases(),
    automations(),
    builds(),
    skills(),
    career(),
    '</main>',
    footer(),
  ].join('\n');
  return { html, problems: [...problems] };
};
