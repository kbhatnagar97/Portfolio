// Every page there is, found by its address
import { appPages } from './app.js';
import { automationsPage } from './automations.js';
import { careerPage } from './career.js';
import { casesPage } from './cases.js';
import { mePage } from './me.js';
import { quotePage } from './quote.js';
import { workPage } from './work.js';

export const SECTIONS = { work: workPage, automations: automationsPage, cases: casesPage, me: mePage, career: careerPage, quote: quotePage };
const PAGES = { ...appPages, ...SECTIONS };
// chapters may also ask for a page by another name, and links from before January 2027 still use the names of the old sections
const ALSO = { case: 'cases', earth: 'orbitalspace', 'case-studies': 'cases', journey: 'career', skills: 'me', process: 'me', contact: 'quote' };

export const pageOf = (id) => { const real = ALSO[id] || id; return Object.hasOwn(PAGES, real) ? { id: real, ...PAGES[real] } : null; };
