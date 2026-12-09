import profileJson from '../content/profile.json';
import { esc, GA_MEASUREMENT_ID, OG, PERSON_ID, personRef, SITE, WEBSITE_ID } from './core';
import { crumbs, page, siteFoot } from './shell';

// Build time only: /privacy/. Every sentence must stay true to what the pages load; recheck it whenever a tag, font or host changes.

const P = profileJson;
const PATH = '/privacy/';
const TITLE = `Privacy | ${P.name}`;
const DESCRIPTION = 'What kshitijbhatnagar.com collects when you visit: Google Analytics 4, Google Fonts, hosting and what an email link shares. How to opt out.';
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
  `This is the personal site of ${esc(P.name)} in ${esc(P.location)}. This page covers every page on kshitijbhatnagar.com, including the One lap of Monaco game and the Gaussian Visualizer.`,
  `The site has no accounts and no payments. Questions about this page go to <a href="mailto:${esc(P.email)}">${esc(P.email)}</a>.`,
])}
${sec('analytics', 'Google Analytics', [
  'This site uses Google Analytics 4, a service by Google, to count visits.',
  'It sets two cookies in your browser, _ga and _ga_&lt;id&gt;, where &lt;id&gt; is the measurement ID of this site. They tell one browser from another and do not hold your name.',
  'It collects the pages you view, the buttons and links you tap, your device and browser, and your approximate location, such as your city and country.',
  'I use this to understand which pages help people. The site runs no ads and never allows advertising cookies. Event data is kept for 14 months.',
  'No account details are sent to Google Analytics, because this site has no accounts. Nothing you type into a page is sent either, including the numbers you enter in a calculator or in the Gaussian Visualizer.',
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
  'The site keeps a few settings in the local storage of your browser: your sound setting, whether you have seen the hint on the side canvas, and your cookie choice. The One lap of Monaco game also keeps your progress there: the items you collected, your lap times and best lap, and your sound, camera and graphics settings. They stay on your device.',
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
