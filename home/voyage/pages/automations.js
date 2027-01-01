// Every step of all five workflows
import { FLOW } from '../../content.js';
import { escape, figures, go, heading, list, onward, part, ways } from './html.js';

const KINDS = { trigger: 'Starts it', source: 'Reads', rule: 'Rule', ai: 'AI thinks', human: 'My yes', output: 'Makes', drop: 'Drops' };
const total = FLOW.reduce((sum, f) => sum + f.nodes.length, 0);

const workflow = (f) => `
  <p class="label">Runs ${escape(f.cadence)}</p>
  <h2>${escape(f.name)}</h2>
  <p class="lead">${escape(f.tagline)}.</p>
  ${figures(f.stats.map((s) => [s.value.toLocaleString('en-US'), s.label]))}
  ${list([`Starts: ${f.glance.trigger}`, `Gives me: ${f.glance.output}`, `Runs on: ${f.glance.runsOn}`, `Saves: ${f.glance.saves}`])}
  <h3>Every step, ${f.nodes.length} in all</h3>
  <ol class="steps">${f.nodes.map((n) => `<li><b>${escape(n.label)}</b><small>${escape(KINDS[n.kind])}</small><p>${escape(n.body || n.sub)}</p></li>`).join('')}</ol>`;

export const automationsPage = {
  name: 'Automations', chapter: 'robots',
  html: () => heading('Automations', 'Small robots run my day while I build.', `<p>${FLOW.length} workflows, ${total} steps. Nothing posts or spends without my yes.</p>${ways(FLOW.map((f) => go('automations/' + f.id, f.name)))}`)
    + FLOW.map((f) => part(f.id, workflow(f))).join('') + onward('cases', 'Case studies'),
};
