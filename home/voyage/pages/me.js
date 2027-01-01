// What he does, with the proof, and how he works with AI
import { CLAUDE, HOW, PROFILE, WORK } from '../../content.js';
import { ABOUT, CV, escape, figures, go, heading, link, list, onward, part, tags, ways } from './html.js';

const { steps, decides, labels, gate } = HOW.strip;
const who = (i) => (i < decides ? labels[0] : i === steps.length - 1 ? gate : labels[1]);
// the voice project was once called "hinge"
const projectOf = (id) => WORK.find((w) => w.id === id.replace('hinge', 'voice'));

const skill = (s) => `
  <h2>${escape(s.title)}</h2>
  <p class="lead">${escape(s.body)}</p>
  ${list(s.proof)}
  <h3>Tools</h3>${tags(s.tools)}
  <h3>See it in</h3>${ways(s.projects.map(projectOf).filter(Boolean).map((w) => go('work/' + w.id, w.name)))}`;
const how = () => `
  <h2>${escape(CLAUDE.title)}</h2>
  <p class="lead">${escape(HOW.quote)}</p>
  <p>${escape(CLAUDE.summary)}</p>
  ${figures(CLAUDE.stats.map((s) => [s.value, s.label]))}
  <h3>Who does what</h3>
  <ol class="steps">${steps.map((s, i) => `<li><b>${escape(s)}</b><small>${escape(who(i))}</small></li>`).join('')}</ol>`;

export const mePage = {
  name: 'About me', chapter: 'me',
  html: () => heading(PROFILE.name, PROFILE.intro, `<p>${escape(PROFILE.role)}, ${escape(PROFILE.company)}. ${escape(PROFILE.location)}.</p>${ways(link(CV, 'My CV'), link(ABOUT, 'My longer story', 'quiet'))}`)
    + PROFILE.skills.map((s) => part(s.id, skill(s))).join('') + part('how', how()) + onward('career', 'Career'),
};
