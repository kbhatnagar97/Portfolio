import { ABOUT, esc, OG, OG_ALT, PERSON_ID, SITE, WEBSITE_ID } from './core';
import { A, AWARDS, CERTIFICATES, EARLY, monthLabel, monthOf, P, personNode, POSTS, PROJECTS, ROLES, SITE_CREATED, SKILL_TOOLS, type TCredential } from './facts';
import { imageSize } from './image-size';
import { DISPLAY_FONT, page, type TPageShell } from './shell';

// Build time only: /about/, the page that says more than the home, in the first person. Visual first: the promotion
// ladder, the tools ranked by use, the way I work as a strip, a wall of credentials and the latest LinkedIn posts. Each
// fact appears once, and the employer is named once, in the hero, since every rung of the ladder is at the same company.

// #region Hero
const LINKEDIN = P.links.find((l) => l.label === 'LinkedIn')?.href ?? P.links[0].href;
const SECTIONS: [id: string, label: string][] = [
  ['career', 'Career'],
  ['skills', 'Skills'],
  ['how', 'How I work'],
  ['credentials', 'Credentials'],
  ['posts', 'LinkedIn'],
];

const hero = () => {
  const [first, ...rest] = P.name.split(' ');
  return `<section class="ab-hero">
<div class="ab-hero__text">
<p class="eyebrow">About</p>
<h1 class="display ab-hero__name"><span>${esc(first)}</span> <span>${esc(rest.join(' '))}</span></h1>
<p class="ab-hero__role"><span>${esc(P.role)}, ${esc(P.company)}</span><span>${esc(P.location)}</span></p>
<blockquote class="ab-hero__quote"><p>“${esc(P.intro)}”</p></blockquote>
<p class="ab-hero__by">${esc(A.byline)}</p>
<nav class="ab-jump" aria-label="On this page"><ul>${SECTIONS.map(([id, label]) => `<li><a class="pill" href="#${id}">${esc(label)}</a></li>`).join('')}</ul></nav>
</div>
<figure class="ab-hero__pic"><img src="${esc(P.photo)}" srcset="/images/kshitij-bhatnagar.jpg 480w, ${esc(P.photo)} 1170w" sizes="(min-width: 960px) 40vw, 100vw" alt="${esc(A.imageAlt)}" width="1170" height="1170" fetchpriority="high" decoding="async" /></figure>
</section>`;
};
// #endregion

// #region Career: the promotion ladder, each rung as wide as the time spent on it
// a rung shorter than this still gets room for its title
const MIN_MONTHS = 10;
interface IWin {
  readonly figure: string;
  readonly line: string;
}
const WINS: Record<string, IWin | undefined> = A.career.wins;

/** One result: the figure large, what it changed under it. */
const win = (w: IWin, extra = '') => `<p class="win${extra}"><b>${esc(w.figure)}</b> ${esc(w.line)}</p>`;

const careerSection = (today: string) => {
  const now = monthOf(today);
  const rungs = [...ROLES].reverse().map((r, i) => {
    const [from, to] = r.DURATION.split(' to ');
    const start = monthOf(from);
    const end = to === 'Present' ? now : monthOf(to);
    return { role: r.POSITION, start, end, from, level: i + 1, win: WINS[r.POSITION] };
  });
  const lead = A.career.lead;
  const leadAt = monthOf(lead.from);
  const top = rungs[rungs.length - 1];
  const rung = (x: (typeof rungs)[number]) => {
    const isNow = x === top;
    const leadHere = leadAt >= x.start && leadAt < x.end;
    const at = leadHere ? Math.round(((leadAt - x.start) / (x.end - x.start)) * 100) : 0;
    return `<li class="rung${isNow ? ' rung--now' : ''}" style="--grow:${Math.max(x.end - x.start, MIN_MONTHS)};--level:${x.level}${leadHere ? `;--at:${at}%` : ''}">
<div class="rung__text"><span class="rung__date">${esc(x.from)}${isNow ? ' <b>Now</b>' : ''}</span><h3 class="rung__role">${esc(x.role)}</h3>${x.win ? win(x.win) : ''}</div>
${leadHere ? `<div class="rung__lead"><span class="rung__date">${esc(lead.from)}</span><h3 class="rung__role">${esc(lead.title)}</h3>${win(lead.win)}</div>\n` : ''}<div class="rung__bar" aria-hidden="true"></div>
</li>`;
  };
  const [school] = P.education;
  const minor = 'minor' in school && school.minor ? `, ${school.minor[0].toLowerCase()}${school.minor.slice(1)}` : '';
  const early: [years: string, place: string, what: string, grade?: string][] = [
    [school.duration, school.institution, `${school.degree}${minor}`, 'grade' in school ? school.grade : undefined],
    ...EARLY.map((e): [string, string, string] => [e.DURATION.match(/\d{4}/)?.[0] ?? '', e.COMPANY, e.FOCUS]),
  ];
  return `<section id="career" class="ab-sec">
<header class="ab-head"><p class="eyebrow">01</p><h2>From intern to ${esc(top.role)}</h2></header>
<ol class="ladder">
${rungs.map(rung).join('\n')}
</ol>
<h3 class="ab-sub">${esc(A.career.resultsTitle)}</h3>
<ul class="results">
${A.career.results.map((r) => `<li>${win(r, ' win--big')}</li>`).join('\n')}
</ul>
<h3 class="ab-sub">Before 2020</h3>
<ul class="early">
${early.map(([years, place, what, grade]) => `<li><span class="early__y">${esc(years)}</span><span class="early__p">${esc(place)}</span><span class="early__w">${esc(what)}${grade ? ` <span class="tag">${esc(grade)}</span>` : ''}</span></li>`).join('\n')}
</ul>
</section>`;
};
// #endregion

// #region Skills: the tools ranked by how many of my builds use them, a different view from the race's pit stop
const TOOL_BARS = 10;

const skillsSection = () => {
  const ranked = SKILL_TOOLS.map((tool) => ({ tool, uses: PROJECTS.filter((p) => p.stack.includes(tool)).length }))
    .filter((x) => x.uses > 0)
    .sort((a, b) => b.uses - a.uses)
    .slice(0, TOOL_BARS);
  const most = ranked[0].uses;
  return `<section id="skills" class="ab-sec">
<header class="ab-head"><p class="eyebrow">02</p><h2>Tools I reach for</h2></header>
<p class="ab-lede">Counted across the ${PROJECTS.length} products and automations I have built.</p>
<ol class="bars">
${ranked.map((x) => `<li style="--w:${(x.uses / most).toFixed(3)}"><span class="bars__k">${esc(x.tool)}</span><span class="bars__bar" aria-hidden="true"></span><span class="bars__n">${x.uses}</span></li>`).join('\n')}
</ol>
</section>`;
};
// #endregion

// #region How I work: the steps I decide, the steps agents do, then the gate only I open
const howSection = () => {
  const s = A.howStrip;
  const groups = [s.steps.slice(0, s.decides), s.steps.slice(s.decides)];
  const group = (steps: string[], i: number) => {
    const first = i ? s.decides : 0;
    return `<div class="strip__g strip__g--${i ? 'agents' : 'me'}" style="--n:${steps.length}">
<p class="strip__l">${esc(s.labels[i])}</p>
<ol class="strip__steps" start="${first + 1}">${steps.map((t, k) => `<li><span aria-hidden="true">${String(first + k + 1).padStart(2, '0')}</span>${esc(t)}</li>`).join('')}</ol>
</div>`;
  };
  return `<section id="how" class="ab-sec">
<header class="ab-head"><p class="eyebrow">03</p><h2>How I work</h2></header>
<div class="strip">
${groups.map(group).join('\n')}
<p class="strip__gate"><span>${esc(s.gate)}</span></p>
</div>
<blockquote class="ab-quote"><p>${esc(A.howQuote)}</p></blockquote>
</section>`;
};
// #endregion

// #region Credentials: a wall of thumbnails, each opening the certificate large in a popover, no script needed
const yearOf = (c: TCredential) => c.date.slice(0, 4);
const issuerOf = (c: TCredential) => (c.kind === 'certificate' ? c.issuer : '');
const sheetId = (c: TCredential) => `cred-${c.id}`;
const verifyLink = (c: TCredential, cls: string) => (c.verify ? `<a class="${cls}" href="${esc(c.verify)}" rel="noopener">Verify</a>` : '');

const credCard = (c: TCredential) => {
  const t = imageSize(c.thumb);
  const issuer = issuerOf(c);
  return `<li class="cred">
<button class="cred__open" type="button" popovertarget="${sheetId(c)}"><img src="${esc(c.thumb)}" alt="${esc(`${c.title}, ${issuer || 'award'}, ${yearOf(c)}`)}" width="${t.w}" height="${t.h}" loading="lazy" decoding="async" /></button>
<div class="cred__meta"><h4>${esc(c.title)}</h4><p>${issuer ? `${esc(issuer)} · ` : ''}${yearOf(c)}</p>${verifyLink(c, 'cred__verify')}</div>
</li>`;
};

// the full image sits in a closed popover, so its lazy load starts only when the visitor opens it
const credSheet = (c: TCredential) => {
  const f = imageSize(c.image);
  const issuer = issuerOf(c);
  return `<div class="sheet" id="${sheetId(c)}" popover role="dialog" aria-label="${esc(c.title)}">
<img src="${esc(c.image)}" alt="${esc(`${c.title} certificate`)}" width="${f.w}" height="${f.h}" loading="lazy" decoding="async" />
<div class="sheet__meta">
<div><h4>${esc(c.title)}</h4><p class="sheet__by">${issuer ? `${esc(issuer)} · ` : ''}${monthLabel(monthOf(c.date))}</p><p>${esc(c.line)}</p></div>
<div class="sheet__acts">${verifyLink(c, 'btn btn--red btn--out')}<button class="btn" type="button" popovertarget="${sheetId(c)}" popovertargetaction="hide">Close</button></div>
</div>
</div>`;
};

const credentialsSection = () => {
  const group = (title: string, cs: TCredential[]) => `<h3 class="ab-sub">${esc(title)} <small>${cs.length}</small></h3>
<ul class="wall">
${cs.map(credCard).join('\n')}
</ul>`;
  return `<section id="credentials" class="ab-sec">
<header class="ab-head"><p class="eyebrow">04</p><h2>Credentials</h2></header>
${group('Certificates', CERTIFICATES)}
${group('Awards', AWARDS)}
${[...CERTIFICATES, ...AWARDS].map(credSheet).join('\n')}
</section>`;
};
// #endregion

// #region Latest LinkedIn posts: the newest is the big card and the only one that quotes its hook
const postsSection = () => {
  const card = (x: (typeof POSTS)[number], i: number) => {
    const s = imageSize(x.image);
    return `<li class="post${i ? '' : ' post--lead'}"><a href="${esc(x.url)}" rel="noopener">
<img src="${esc(x.image)}" alt="" width="${s.w}" height="${s.h}" loading="lazy" decoding="async" />
<span class="post__m">${monthLabel(monthOf(x.date))}</span>
<h3 class="post__t">${esc(x.title)}</h3>${i ? '' : `\n<p class="post__hook">“${esc(x.hook)}”</p>`}
</a></li>`;
  };
  return `<section id="posts" class="ab-sec">
<header class="ab-head"><p class="eyebrow">05</p><h2>Latest on LinkedIn</h2></header>
<ul class="posts">
${POSTS.map(card).join('\n')}
</ul>
<p class="ab-more"><a class="btn btn--out" href="${esc(LINKEDIN)}" rel="me noopener" data-contact="linkedin">Follow on LinkedIn</a></p>
</section>`;
};
// #endregion

export const aboutPage = (shell: TPageShell) =>
  page({
    path: '/about/',
    title: A.aboutTitle,
    description: A.aboutDescription,
    ogType: 'profile',
    image: OG,
    imageAlt: OG_ALT,
    main: 'pg about',
    head: DISPLAY_FONT,
    body: [hero(), careerSection(shell.today), skillsSection(), howSection(), credentialsSection(), postsSection()].join('\n'),
    ...shell,
    tail: '',
    jsonld: {
      '@context': 'https://schema.org',
      '@graph': [
        {
          '@type': 'ProfilePage',
          '@id': `${ABOUT}#profile`,
          url: ABOUT,
          name: A.aboutTitle,
          description: A.aboutDescription,
          inLanguage: 'en',
          dateCreated: SITE_CREATED,
          dateModified: shell.today,
          mainEntity: { '@id': PERSON_ID },
          isPartOf: { '@id': WEBSITE_ID },
          primaryImageOfPage: { '@id': `${SITE}/#portrait` },
        },
        personNode(),
      ],
    },
  });
