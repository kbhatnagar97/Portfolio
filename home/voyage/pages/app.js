// The page of one app: its film, what it does and how it was built
import { PROFILE, WORK } from '../../content.js';
import { APPS } from '../../data.js';
import { escape, heading, link, list, onward, part, tags, ways } from './html.js';

// the same app is called one thing on the road and another in the list of projects
export const WORK_ID = { orbitalspace: 'orbitalspace', hapnin: 'hapnin', astrolenz: 'astrolenz', contextbridge: 'context-bridge', habit: 'habit-tracker', videonote: 'learn', mitthu: 'mitthu', twocents: 'youtube-growth-bot' };
const CHAPTER = { orbitalspace: 'earth' };

const letter = (app) => `mailto:${PROFILE.email}?subject=${encodeURIComponent('About ' + app.name)}`;
const film = (app, calm) => `<video data-film="${app.film}" poster="home/img/film-${app.id}.webp" aria-label="The ${escape(app.name)} film" muted loop playsinline controls ${calm ? '' : 'autoplay'}></video>`;

const html = (app, calm) => {
  const work = WORK.find((w) => w.id === WORK_ID[app.id]), after = APPS[(APPS.indexOf(app) + 1) % APPS.length];
  return heading(app.name, app.line, `<p>${escape(app.facts)}</p>${ways(link(app.url, app.id === 'twocents' ? 'Watch it' : 'Open the site'), link(`https://www.instagram.com/${app.insta}/`, 'Follow @' + app.insta, 'quiet'), link(letter(app), 'Write to me about it', 'quiet'))}`)
    + part('film', film(app, calm))
    + (work ? part('what', `<h2>What it does</h2><p>${escape(work.summary)}</p>${list(work.highlights)}`) + part('why', `<h2>Why I built it</h2><p>${escape(work.spark)}</p>`) + part('how', `<h2>How I built it</h2><p>${escape(work.build)}</p>${list(work.architecture)}<h3>Made with</h3>${tags(work.stack)}`) : '')
    + onward(after.id, after.name);
};

export const appPages = Object.fromEntries(APPS.map((app) => [app.id, { name: app.name, chapter: CHAPTER[app.id] || app.id, html: (calm) => html(app, calm) }]));
