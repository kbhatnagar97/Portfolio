import profileJson from '../content/profile.json';
import { esc, GA_MEASUREMENT_ID, OG, PERSON_ID, personRef, SITE, WEBSITE_ID } from './core';
import { crumbs, page, siteFoot } from './shell';

// Build time only: /privacy/. Every sentence must stay true to what the pages load; recheck it whenever a tag, font or host changes.

const P = profileJson;
const PATH = '/privacy/';
const TITLE = `Privacy | ${P.name}`;
const DESCRIPTION = 'What kshitijbhatnagar.com collects: Google Analytics 4, Google Fonts, hosting, the optional race board and what an email link shares. How to opt out.';
const UPDATED = '2026-12-09';
const UPDATED_LABEL = '9 December 2026';
const OPT_OUT = 'https://tools.google.com/dlpage/gaoptout';
const PARTNER_SITES = 'https://policies.google.com/technologies/partner-sites';

const out = (href: string) => `<a href="${href}" rel="noopener">${href.replace('https://', '')}</a>`;
const sec = (id: string, title: string, paragraphs: string[]) => `<section id="${id}" class="sec">
<h2>${esc(title)}</h2>
${paragraphs.map((p) => `<p>${p}</p>`).join('\n')}
</section>`;

// the buttons work through the analytics tag, so they only appear on a build that carries it
const choice = GA_MEASUREMENT_ID
  ? `<div class="cta"><button class="pill" type="button" data-consent="granted">Accept analytics cookies</button><button class="pill" type="button" data-consent="denied">Reject analytics cookies</button></div>`
  : '';

const body = `<section class="opener">
${crumbs([[P.name, '/'], ['Privacy']])}
<h1 class="title">Privacy</h1>
<p class="deck">What this site collects when you visit, and how to say no.</p>
<p class="updated">Last updated ${UPDATED_LABEL}</p>
</section>
${sec('who', 'Who runs this site', [
  `This is the personal site of ${esc(P.name)} in ${esc(P.location)}. This page covers every page on kshitijbhatnagar.com, including the night race game and the Gaussian Visualizer.`,
  `The site has no payments. Its only account is the optional sign in for the <a href="#board">race board</a>, while that board is on. Questions about this page go to <a href="mailto:${esc(P.email)}">${esc(P.email)}</a>.`,
])}
${sec('analytics', 'Google Analytics', [
  'This site uses Google Analytics 4, a service by Google, to count visits.',
  'It sets two cookies in your browser, _ga and _ga_&lt;id&gt;, where &lt;id&gt; is the measurement ID of this site. They tell one browser from another and do not hold your name.',
  'It collects the pages you view, the buttons and links you tap, your device and browser, and your approximate location, such as your city and country.',
  'I use this to understand which pages help people. The site runs no ads and never allows advertising cookies. Event data is kept for 14 months.',
  'No account details are sent to Google Analytics: not the race board account id, not its display name. Nothing you type into a page is sent either, including the numbers you enter in a calculator or in the Gaussian Visualizer.',
  `Google explains how it uses information from sites that use its services at ${out(PARTNER_SITES)}.`,
])}
${sec('choice', 'Your choice', [
  'If you visit from the European Economic Area, the United Kingdom or Switzerland, the analytics cookies stay off unless you choose Accept on the banner. While they are off, Google Analytics still receives basic signals without cookies, such as the fact that a page was viewed.',
  'Everywhere else the cookies are on by default.',
  'Reject on the banner, or the Reject button below, stops Google Analytics from using cookies in this browser. Cookies it set before stay until they expire or you clear them. Your choice is saved in this browser and you can change it here at any time.',
  `You can also install the opt out browser add on by Google from ${out(OPT_OUT)}.`,
])}
${choice}
${sec('fonts', 'Fonts', [
  'The typefaces load from Google Fonts. To fetch them your browser contacts Google, which sees your IP address and browser details. Google Fonts sets no cookies.',
])}
${sec('hosting', 'Hosting', [
  'The site is hosted on Vercel and its domain is managed through Cloudflare. To deliver the pages and keep them secure, these services process your IP address and the pages you request, and may keep logs of those requests.',
])}
${sec('browser', 'Stored in your browser', [
  'The site keeps a few settings in the local storage of your browser: your sound setting, whether you have seen the hint on the side canvas, and your cookie choice. The night race game also keeps its data there: how many races you finished and the last ten of them (date, time, place, points, passes, contacts, top speed and driving aid), your best and fastest race, the chapters you reached, your best reaction time, your sound, camera, driving aid, motion and graphics settings, and markers that let the page offer its still version when the 3D view crashed or ran too slowly on an earlier visit. If you played the earlier lap game on this site, its saved progress may still be there too: the items you collected, your lap times and best lap. The night race never reads it, and Clear my progress in the pause menu of the race removes it along with the rest. All of this stays on your device; only a race you post to the race board leaves it. Signing in to the race board also sets one cookie, described below.',
])}
${sec('board', 'Race board', [
  'The night race game is built with a public board of the best races, which is switched on separately from the game. While the board is off, the game says the public board is not open yet, shows no sign in, sets no cookie and sends no race anywhere. Everything below applies only while the board is on.',
  `Posting to the board is optional and needs a sign in, which Google handles: the Sign in with Google button loads from accounts.google.com when you reach the board, and Google's own privacy policy at ${out('https://policies.google.com/privacy')} covers the sign in, including any cookies Google sets.`,
  'When you sign in, Google sends this site a signed token about your Google account. The site checks it and stores nothing from it except an account id made from your Google account id with a keyed hash, so the board never holds your Google account id, email address, name or photo.',
  `The board stores, with Upstash, a Redis database service: that account id, a display name (Driver and four digits until you change it), and your best race on this week's board and on the all time board, as points, race time and finishing place. A posted race also carries its other details (passes, contacts, top speed, reaction time, driving aid, game version and your distance at every second), which are checked to keep the board fair and then discarded. A marker that expires after 20 seconds limits how often races can be posted.`,
  'This is used only to rank races and show them on the board. The board is public: anyone can see the display names, points, race times and places on it.',
  `Signing in sets one cookie, race_session, holding your account id and an expiry date, signed by the site. It is sent only to the board's own address, lasts 30 days, and signing out removes it.`,
  `A week's board is deleted within five weeks after that week ends. Your display name and your all time best stay until you ask for them to be deleted.`,
  `To delete them, email <a href="mailto:${esc(P.email)}">${esc(P.email)}</a> with your display name, and your account id, display name and races are removed from the board. Without signing in, the board never receives your races.`,
])}
${sec('email', 'Email links', [
  'An email link opens your own mail app. Nothing is sent until you send the message. When you do, I receive your email address and whatever you write, and I use them only to reply to you.',
  'Google Analytics records that an email link was tapped. It never receives your address or your message.',
])}
${sec('other-sites', 'Links to other sites', ['Project and profile links lead to other sites, including my own products. Each of them has its own privacy policy.'])}`;

export const PRIVACY_URL = SITE + PATH;

export const privacyPage = (today: string) =>
  page({
    path: PATH,
    title: TITLE,
    description: DESCRIPTION,
    ogType: 'website',
    image: OG,
    imageAlt: TITLE,
    body,
    foot: siteFoot(today),
    tail: '',
    jsonld: {
      '@context': 'https://schema.org',
      '@graph': [
        {
          '@type': 'WebPage',
          '@id': PRIVACY_URL,
          url: PRIVACY_URL,
          name: TITLE,
          description: DESCRIPTION,
          inLanguage: 'en',
          dateModified: UPDATED,
          about: { '@id': PERSON_ID },
          isPartOf: { '@id': WEBSITE_ID },
        },
        personRef(),
      ],
    },
  });
