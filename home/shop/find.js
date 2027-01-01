// Finding a part by the words people really type. No page in it.
import { PARTS } from './bag.js';
import { SHELVES } from './catalogue.js';

// what people call a part when the price list says it in plainer words. Never shown, only searched
const ALSO = {
  cms: 'cms editor admin content', blog: 'news articles', showcase: 'portfolio projects', copy: 'copywriting content',
  jobs: 'careers hiring', faq: 'faq', landing: 'landing campaign', film: 'video', cuts: 'video reels', room: 'ar augmented reality',
  lang: 'translation translate multilingual', move: 'migration migrate redirects', gallery: 'photos images',
  configure: 'configurator customise customize', logo: 'branding', guide: 'branding identity', hero: 'animation', motion: 'animation animations', scene: '3d webgl',
  seo: 'seo google ranking', answers: 'seo llm', maps: 'local seo business', stats: 'analytics tracking',
  ads: 'pixel', split: 'ab testing experiment', form: 'contact lead', news: 'email marketing mailchimp',
  chat: 'chat support messenger', helper: 'chatbot bot assistant', helperacts: 'chatbot agent', voice: 'voice speech',
  login: 'login signup register account auth', logins: 'sms', reviews: 'testimonials', calc: 'pricing', twostep: '2fa mfa otp', company: 'sso', member: 'membership paywall',
  direct: 'chat dm messaging messenger', forum: 'forum board', notify: 'alerts',
  pay: 'stripe razorpay paypal checkout card payment', subs: 'subscription recurring membership',
  store: 'shop ecommerce commerce cart store catalog inventory', delivery: 'shipping postage returns', codes: 'coupon voucher promo', invoice: 'vat gst', tickets: 'events',
  booking: 'calendar appointment schedule reservation', map: 'maps location', find: 'search', dash: 'admin panel',
  auto: 'automation workflow', connect: 'integration crm api', api: 'api integration webhooks',
  domain: 'hosting dns', cloud: 'hosting cdn', speed: 'performance', security: 'audit', access: 'accessibility wcag',
  privacy: 'gdpr cookie consent legal', pwa: 'pwa install app', push: 'push notifications',
  stores: 'ios android', native: 'ios android mobile', care: 'maintenance support',
};
const SMALL = new Set(['a', 'an', 'and', 'by', 'for', 'i', 'in', 'is', 'it', 'me', 'my', 'of', 'on', 'the', 'to', 'with']);

const wordsOf = (text) => text.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
const SHELF = new Map(SHELVES.map((shelf) => [shelf.id, shelf.name]));
const sentencesOf = (part) => [part.line, ...part.gives].join(' ');

// a typed word finds every word that starts with it, so "book" finds "booking" and "ai" does not find "campaign"
const holds = (words, asked) => words.some((word) => word.startsWith(asked));
const idsOf = (pages) => new Set(pages.map((page) => page.id));

/**
 * Gives the search: a function from what was typed to the ids of the parts it finds, or null when nothing was asked.
 * Parts whose name says it come first and alone. Then the small print. Then any part that holds one of the words.
 */
export function createFinder() {
  const book = PARTS.map((part) => {
    const named = wordsOf(`${part.name} ${ALSO[part.id] || ''}`);
    return { id: part.id, named, all: [...named, ...wordsOf(`${sentencesOf(part)} ${SHELF.get(part.shelf)}`)] };
  });
  return (text) => search(book, text);
}

function search(book, text) {
  const typed = wordsOf(String(text ?? '')), asked = typed.some((word) => !SMALL.has(word)) ? typed.filter((word) => !SMALL.has(word)) : typed;
  if (!asked.length) return null;
  const tries = [
    (page) => asked.every((word) => holds(page.named, word)),
    (page) => asked.every((word) => holds(page.all, word)),
    (page) => asked.some((word) => holds(page.all, word)),
  ];
  for (const fits of tries) {
    const hits = book.filter(fits);
    if (hits.length) return idsOf(hits);
  }
  return new Set();
}
