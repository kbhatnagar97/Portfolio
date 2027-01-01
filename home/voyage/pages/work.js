// All the projects, each with its story
import { WORK } from '../../content.js';
import { WORK_ID } from './app.js';
import { escape, go, heading, link, list, onward, part, tags, ways } from './html.js';

const live = WORK.filter((w) => w.live).length;
const appOf = (id) => Object.keys(WORK_ID).find((app) => WORK_ID[app] === id);

const index = () => `<ul class="index">${WORK.map((w) => `<li><button type="button" data-go="work/${w.id}">${escape(w.name)}</button><small>${w.live ? 'live' : ''}</small></li>`).join('')}</ul>`;
const project = (w) => `
  <p class="label">${escape(w.category)}. ${escape(w.status)}, ${escape(w.year)}.</p>
  <h2>${escape(w.name)}</h2>
  <p class="lead">${escape(w.tagline)}</p>
  <p>${escape(w.summary)}</p>
  ${ways(w.live && link(w.url, 'Open it'), appOf(w.id) && go(appOf(w.id), 'Its own page'))}
  ${list(w.highlights)}
  <details><summary>Why, and how I built it</summary>${w.spark ? `<p>${escape(w.spark)}</p>` : ''}<p>${escape(w.build)}</p>${list(w.architecture)}${tags(w.stack)}</details>`;

export const workPage = {
  name: 'All projects', chapter: 'all',
  html: () => heading(`${WORK.length} built`, `${live} are live.`, index()) + WORK.map((w) => part(w.id, project(w))).join('') + onward('automations', 'Automations'),
};
