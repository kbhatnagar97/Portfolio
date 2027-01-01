// Five jobs for other people, with the numbers
import { CASE, METHOD } from '../../content.js';
import { escape, figures, go, heading, link, onward, part, picture, tags, ways } from './html.js';

const capital = (s) => s[0].toUpperCase() + s.slice(1);
const study = (c) => `
  <p class="label">${escape(c.kicker)}</p>
  <h2>${escape(c.title)}</h2>
  <p class="lead">${escape(c.deck)}</p>
  ${picture(`home/img/case-${c.slug}.webp`, c.title)}
  <p>${escape(c.client)}. ${escape(c.role)}, ${escape(c.year)}.</p>
  ${figures(c.impact.map((q) => [q.value, `${capital(q.label)} ${capital(q.kind)}.`]))}
  ${c.summary.map((p) => `<p>${escape(p)}</p>`).join('')}
  ${ways(link(`/case-studies/${c.slug}/`, 'The full case study'), c.links.map((l) => link(l.href, 'Open ' + l.label, 'quiet')))}
  <details><summary>Made with</summary>${tags(c.stack)}</details>`;
const method = () => `<h2>How I take a problem apart</h2><ol class="steps">${METHOD.map((m) => `<li><b>${escape(m.step)}</b><p>${escape(m.text)}</p></li>`).join('')}</ol>`;

export const casesPage = {
  name: 'Case studies', chapter: 'cases',
  html: () => heading('Case studies', 'Five jobs for other people, with the numbers.', ways(CASE.map((c) => go('cases/' + c.slug, c.title)), go('cases/method', 'How I work it out')))
    + CASE.map((c) => part(c.slug, study(c))).join('') + part('method', method()) + onward('career', 'Career'),
};
