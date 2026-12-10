#!/usr/bin/env node
// Builds public/kshitij-bhatnagar-cv.pdf from the site's own content files, so the CV never drifts from the site.
// Run after changing src/content: PLAYWRIGHT_CORE=/abs/path/to/playwright-core node scripts/cv/build.mjs
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (file) => JSON.parse(readFileSync(join(ROOT, 'src', 'content', file), 'utf8'));
const OUT_PDF = join(ROOT, 'public', 'kshitij-bhatnagar-cv.pdf');
const SITE = 'kshitijbhatnagar.com';

const profile = read('profile.json');
const { ROLES } = read('professional.json');
const projects = read('projects.json');
const credentials = read('credentials.json');

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const monthYear = (ym) => new Date(`${ym}-01T00:00:00Z`).toLocaleDateString('en-GB', { month: 'short', year: 'numeric', timeZone: 'UTC' });
const linkOf = (label) => profile.links.find((l) => l.label === label)?.href;
const bare = (url) => url.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '');

const roles = ROLES.map(
  (r) => `<div class="role"><div class="row"><b>${esc(r.POSITION)}</b><span>${esc(r.DURATION)}</span></div>
  <ul>${r.ACHIEVEMENTS.map((a) => `<li>${esc(a)}</li>`).join('')}</ul></div>`,
).join('');

const builds = projects
  .filter((p) => p.status === 'Live' && /^https?:/.test(p.url ?? ''))
  .slice(0, 6)
  .map((p) => `<li><b>${esc(p.name)}</b> ${esc(p.tagline)} <span class="url">${esc(bare(p.url))}</span></li>`)
  .join('');

const skills = profile.skills.map((s) => `<li><b>${esc(s.title)}</b> ${esc(s.tools.join(', '))}</li>`).join('');

const certs = credentials
  .filter((c) => c.kind === 'certificate')
  .reverse()
  .map((c) => `<li><b>${esc(c.title)}</b> ${esc(c.issuer)}, ${esc(monthYear(c.date))}</li>`)
  .join('');

const awards = credentials
  .filter((c) => c.kind === 'award')
  .reverse()
  .map((c) => `${esc(c.title)} ${esc(monthYear(c.date))}`)
  .join(' · ');

const education = profile.education
  .map((e) => `<li><b>${esc(e.degree)}${e.minor ? `, ${esc(e.minor)}` : ''}</b> ${esc(e.institution)}, ${esc(e.duration)}${e.grade ? `, ${esc(e.grade)}` : ''}</li>`)
  .join('');

const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${esc(profile.name)} CV</title><style>
@page{size:A4;margin:11mm 14mm}
*{box-sizing:border-box}
body{margin:0;font:9pt/1.36 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:#15171a}
h1{font-size:27pt;line-height:1;margin:0;font-weight:900;font-style:italic;letter-spacing:-.01em;text-transform:uppercase}
.role-line{font-size:11.5pt;font-weight:600;margin-top:4pt}
.contact{margin-top:5pt;color:#3c4148;font-size:9pt}
.contact span+span::before{content:"  ·  "}
.intro{margin:7pt 0 0;font-size:9.6pt}
h2{font-size:8.2pt;letter-spacing:.14em;text-transform:uppercase;margin:9pt 0 3pt;padding-bottom:2pt;border-bottom:1.5pt solid #15171a}
.row{display:flex;justify-content:space-between;gap:12pt}
.row span{color:#3c4148;white-space:nowrap}
.role{margin-bottom:3pt;break-inside:avoid}
ul{margin:2pt 0 0;padding-left:12pt}
li{margin:1pt 0}
ul.plain{list-style:none;padding-left:0}
.url{color:#1a4fd6}
.accent{color:#c8102e}
</style></head><body>
<h1>${esc(profile.name)}</h1>
<div class="role-line">${esc(profile.role)} <span class="accent">at</span> ${esc(profile.company)}</div>
<div class="contact"><span>${esc(profile.location)}</span><span>${esc(profile.email)}</span><span>${esc(bare(linkOf('LinkedIn') ?? ''))}</span><span>${esc(bare(linkOf('GitHub') ?? ''))}</span><span>${SITE}</span></div>
<p class="intro">${esc(profile.headline)}. ${esc(profile.intro)}</p>
<h2>Experience, ${esc(ROLES[0].COMPANY)}</h2>${roles}
<h2>Products I built and run</h2><ul class="plain">${builds}</ul>
<h2>Skills</h2><ul class="plain">${skills}</ul>
<h2>Certifications</h2><ul class="plain">${certs}</ul>
<h2>Awards</h2><p>${awards}</p>
<h2>Education</h2><ul class="plain">${education}</ul>
</body></html>`;

const pwPath = process.env.PLAYWRIGHT_CORE;
if (!pwPath) throw new Error('Set PLAYWRIGHT_CORE to the absolute path of a playwright-core install.');
const { chromium } = await import(pathToFileURL(join(pwPath, 'index.mjs')).href);
const browser = await chromium.launch({ args: ['--mute-audio'] });
try {
  const page = await browser.newPage();
  await page.setContent(html, { waitUntil: 'load' });
  mkdirSync(dirname(OUT_PDF), { recursive: true });
  writeFileSync(OUT_PDF, await page.pdf({ format: 'A4', printBackground: true, preferCSSPageSize: true }));
  console.log(`wrote ${OUT_PDF}`);
} finally {
  await browser.close();
}
