// The whole career, role by role, then every award, and where it all started
import { CREDS, EARLY, EDU, LEAD, PROFILE, RESULTS, ROLE, WINS } from '../../content.js';
import { RACE, escape, figures, heading, link, list, onward, part, picture, ways, when } from './html.js';

const STUDY_PICTURES = ['VIT degree', 'Teaching assistant certificate', 'SPIE membership certificate'];

const rows = (items) => `<ul class="rows">${items.map(([name, small, line]) => `<li><b>${escape(name)}</b><small>${escape(small)}</small><p>${escape(line)}</p></li>`).join('')}</ul>`;
const early = () => `
  <h2>College and first jobs</h2>
  <p class="lead">2016 to 2020.</p>
  <h3>Summer jobs</h3>${rows(EARLY.map((job) => [job.COMPANY, job.DURATION, `${job.ROLE}. ${job.FOCUS}.`]))}
  <h3>Built at college</h3>${rows(PROFILE.collegeProjects.map((p) => [p.title, `${p.year}, ${p.tech}`, p.body]))}`;
const role = (r) => {
  const win = WINS[r.POSITION];
  return `<h2>${escape(r.POSITION)}</h2><p class="lead">${escape(r.COMPANY)}, ${escape(r.DURATION)}.</p>${win ? figures([[win.figure, win.line]]) : ''}${list(r.ACHIEVEMENTS)}`;
};
const lead = () => `<h2>${escape(LEAD.title)}</h2><p class="lead">From ${escape(LEAD.from)}.</p>${figures([[LEAD.win.figure, LEAD.win.line]])}<h3>Results along the way</h3>${figures(RESULTS.map((r) => [r.figure, r.line]))}`;
const awards = () => `
  <h2>Awards and certificates</h2>
  <p class="lead">${CREDS.length} of them, newest first.</p>
  <ul class="awards">${[...CREDS].reverse().map((c) => `<li id="at-${c.id}" tabindex="-1">${picture(c.pic, c.title)}<div><b>${escape(c.title)}</b><small>${escape(c.issuer)}, ${when(c.date)}</small><p>${escape(c.line)}</p>${ways(c.verify && link(c.verify, 'Verify it', 'quiet'))}</div></li>`).join('')}</ul>`;
const study = () => `
  <h2>Where I studied</h2>
  ${EDU.map((e) => `<h3>${escape(e.institution)}</h3><p>${escape([e.degree, e.duration].join(', '))}.${e.grade ? ` ${escape(e.grade)}.` : ''}${e.minor ? ` ${escape(e.minor)}.` : ''}</p>`).join('')}
  <h3>Leading things at college</h3>${list(PROFILE.leadership)}
  <div class="papers">${EDU.flatMap((e) => e.certificates || []).map((src, i) => picture(src, STUDY_PICTURES[i] || 'Certificate')).join('')}${picture('home/img/e-power.webp', 'Power plant internship certificate')}</div>`;

// oldest first, the way the road runs. Being tech lead is a part of the second engineer role
const [three, two, one, intern] = ROLE;
export const careerPage = {
  name: 'Career', chapter: 'career',
  html: () => heading('Career', 'From circuits to products people use.', `<p>Since ${when(PROFILE.careerStart)} at ${escape(PROFILE.company)}: from intern to ${escape(PROFILE.role)}.</p>${ways(link(RACE, 'Race through it'))}`)
    + part('early', early()) + part('role-3', role(intern)) + part('role-2', role(one)) + part('role-1', role(two)) + part('lead', lead()) + part('role-0', role(three))
    + part('awards', awards()) + part('study', study()) + onward('quote', 'Get a quote'),
};
