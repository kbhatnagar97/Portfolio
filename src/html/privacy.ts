import profileJson from '../content/profile.json';
import { esc, GA_MEASUREMENT_ID, OG, OG_ALT, PERSON_ID, personRef, SITE, WEBSITE_ID } from './core';
import { crumbs, page, type TPageShell } from './shell';

// Build time only: /privacy/. Every sentence must stay true to what the pages load; recheck it whenever a tag, font or host changes.

const P = profileJson;
const PATH = '/privacy/';
const TITLE = `Privacy | ${P.name}`;
// the analytics copy follows the measurement ID, so the page never describes a tag the build does not carry
const GA = Boolean(GA_MEASUREMENT_ID);
const DESCRIPTION = GA
  ? 'What kshitijbhatnagar.com collects: Google Analytics 4, Google Fonts, hosting, and what an email link or a problem report shares. How to opt out.'
  : 'What kshitijbhatnagar.com collects: no analytics, Google Fonts, hosting, browser storage, what an email link shares and what a problem report holds.';
const UPDATED = '2027-01-02';
const UPDATED_LABEL = '2 January 2027';
const OPT_OUT = 'https://tools.google.com/dlpage/gaoptout';
const PARTNER_SITES = 'https://policies.google.com/technologies/partner-sites';

const out = (href: string) => `<a href="${href}" rel="noopener">${href.replace('https://', '')}</a>`;
const sec = (id: string, title: string, paragraphs: string[]) => `<section id="${id}" class="sec">
<h2>${esc(title)}</h2>
${paragraphs.map((p) => `<p>${p}</p>`).join('\n')}
</section>`;

// the buttons work through the analytics tag, so they only appear on a build that carries it
const choice = `<div class="cta"><button class="pill" type="button" data-consent="granted">Accept analytics cookies</button><button class="pill" type="button" data-consent="denied">Reject analytics cookies</button></div>`;

const analytics = GA
  ? `${sec('analytics', 'Google Analytics', [
      'This site uses Google Analytics 4, a service by Google, to count visits.',
      'It sets two cookies in your browser, _ga and _ga_&lt;id&gt;, where &lt;id&gt; is the measurement ID of this site. They tell one browser from another and do not hold your name.',
      'It collects the pages you view, the buttons and links you tap, your device and browser, and your approximate location, such as your city and country.',
      'I use this to understand which pages help people. The site runs no ads and never allows advertising cookies. Event data is kept for 14 months.',
      'Nothing you type into a page is sent to Google Analytics, including the numbers you enter in a calculator or in the Gaussian Visualizer.',
      `Google explains how it uses information from sites that use its services at ${out(PARTNER_SITES)}.`,
    ])}
${sec('choice', 'Your choice', [
  'If you visit from the European Economic Area, the United Kingdom or Switzerland, the analytics cookies stay off unless you choose Accept on the banner. While they are off, Google Analytics still receives basic signals without cookies, such as the fact that a page was viewed.',
  'Everywhere else the cookies are on by default.',
  'Reject on the banner, or the Reject button below, stops Google Analytics from using cookies in this browser. Cookies it set before stay until they expire or you clear them. Your choice is saved in this browser and you can change it here at any time.',
  `You can also install the opt out browser add on by Google from ${out(OPT_OUT)}.`,
])}
${choice}`
  : sec('analytics', 'Analytics', [
      'The site runs no analytics and no ads. No analytics tag or tracking pixel loads on any page, so nothing counts your visit beyond the hosting logs described below.',
    ]);

const body = `<section class="opener">
${crumbs([[P.name, '/'], ['Privacy']])}
<h1 class="title">Privacy</h1>
<p class="deck">What this site collects when you visit, and how to say no.</p>
<p class="updated">Last updated ${UPDATED_LABEL}</p>
</section>
${sec('who', 'Who runs this site', [
  `This is the personal site of ${esc(P.name)} in ${esc(P.location)}. This page covers every page on kshitijbhatnagar.com, including the race at /race/, its two games at /race/vegas/ and /race/monaco/, and the Gaussian Visualizer.`,
  `The site has no payments and no accounts. Questions about this page go to <a href="mailto:${esc(P.email)}">${esc(P.email)}</a>.`,
])}
${analytics}
${sec('fonts', 'Fonts', [
  'Most typefaces load from Google Fonts. To fetch them your browser contacts Google, which sees your IP address and browser details. Google Fonts sets no cookies. The italic display face of the big headings is served from this site.',
])}
${sec('hosting', 'Hosting', [
  'The site is hosted on Vercel and its domain is managed through Cloudflare. To deliver the pages and keep them secure, these services process your IP address and the pages you request, and may keep logs of those requests.',
])}
${sec('browser', 'Stored in your browser', [
  `The site keeps a few things in the local storage of your browser: your sound setting, whether you have seen the hint on the side canvas${GA ? ', your cookie choice' : ''}, the bag you filled on the quote page, the currency you chose there, and your best start and your best lap time on the race page.`,
  'Each of the two race games, Las Vegas and Monaco, keeps one save there too: how many races you finished, your best race for each driving mode, weather and length, and the last ten races (day, race time, place, points, overtakes, rings taken, best combo and top speed), and your driving aid, camera, motion, race length and weather settings. Monaco also keeps the line and speed of your best lap in each driving mode, dry and wet, so you can race it as a ghost. The games also keep your sound and graphics settings, and a marker that lets the page offer its still version when the 3D view crashed or ran too slowly on an earlier visit. Saves from earlier versions of the race may still be there; the games no longer read them.',
  'All of this stays on your device until you clear the data of this site in your browser. None of it is sent anywhere.',
])}
${sec('email', 'Email links', [
  'An email link opens your own mail app. Nothing is sent until you send the message. When you do, I receive your email address and whatever you write, and I use them only to reply to you.',
  ...(GA ? ['Google Analytics records that an email link was tapped. It never receives your address or your message.'] : []),
])}
${sec('report', 'Report a problem', [
  'If you press Report a problem and send a note, I get what you wrote, the page you were on, the time and your email address if you typed one. It reaches me by email: the site passes it through my private dashboard, which runs on Cloudflare and keeps a copy, into my own Gmail inbox. Only I read it, to put the problem right.',
  'If you typed your address, I may write back to it by email, from this site\'s own address, to thank you, ask about it or ask what else you would improve. Cloudflare sends that answer. The dashboard also keeps a list of the problems, without names or your words, and a coded mark (a one way code of your address) that I have answered you, for 180 days.',
  'The site counts notes by IP address for a day at most, in memory, so that nobody can flood me. The address is not written down and does not come with the note.',
  `I delete the note and the email if you ask at <a href="mailto:${esc(P.email)}">${esc(P.email)}</a>.`,
])}
${sec('other-sites', 'Links to other sites', ['Project and profile links lead to other sites, including my own products. Each of them has its own privacy policy.'])}`;

export const PRIVACY_URL = SITE + PATH;

export const privacyPage = (shell: TPageShell) =>
  page({
    path: PATH,
    title: TITLE,
    description: DESCRIPTION,
    ogType: 'website',
    image: OG,
    imageAlt: OG_ALT,
    body,
    ...shell,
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
