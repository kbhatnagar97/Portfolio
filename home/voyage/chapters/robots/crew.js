// The five who do the work: one robot for each automation, told apart by paint, tool, number and the way it stands.
// Every word on them comes from FLOWS in data.js.
import { FLOWS } from '../../../data.js';

// parts: the step of the automation each opened part stands for, by the id of its node: pack, head, cover, hand, core
const CREW = [
  { flow: 'linkedin-newsroom', call: 'Newsroom', accent: '#2463c9', shell: '#efece5', helmet: '#efece5', lamp: '#3aa0ff', wear: 0.3, tool: 'mast', warn: ['NOTHING POSTS', 'WITHOUT MY YES'], parts: ['tick', 'jev', 'rules', 'publish', 'collect'], stance: { lean: 0.5, headTilt: -0.08, elbow: 0.3, seed: 1 } },
  { flow: 'first-to-apply', call: 'First to Apply', accent: '#e2571c', shell: '#efece5', helmet: '#e2571c', lamp: '#ffb04a', wear: 0.5, tool: 'slate', warn: ['APPLIES ONLY', 'ON MY TAP'], parts: ['tick', 'jev', 'priority', 'phone', 'poll'], stance: { lean: -0.6, headTilt: 0.1, elbow: 0.5, armOut: 0.05, seed: 2 } },
  { flow: 'inbox-triage', call: 'Inbox Triage', accent: '#1f8a4c', shell: '#e9ece4', helmet: '#e9ece4', lamp: '#4fe08a', wear: 0.4, tool: 'tray', warn: ['BUZZES ONLY', 'WHEN IT NEEDS ME'], parts: ['gmail', 'claude', 'sheet', 'alert', 'backfill'], stance: { lean: 0.2, headTilt: 0, elbow: 0.24, seed: 3 } },
  { flow: 'claude-watchdog', call: 'Watchdog', accent: '#f2b632', shell: '#33363b', helmet: '#33363b', lamp: '#ffb347', wear: 0.75, tool: 'beacon', warn: ['TAPS ME WHEN', 'A CHAT NEEDS ME'], parts: ['scan', 'nudge', 'detect', 'alert', 'hooks'], stance: { lean: -0.3, headTilt: -0.16, elbow: 0.4, armOut: 0.08, seed: 4 } },
  { flow: 'trading-lab', call: 'Trading Lab', accent: '#c99a4a', shell: '#1d2a45', helmet: '#1d2a45', lamp: '#ffd98a', wear: 0.55, tool: 'gauge', warn: ['PAPER MONEY', 'ONLY'], parts: ['clock', 'claude', 'rulebook', 'report', 'atlas'], stance: { lean: 0.4, headTilt: 0.06, elbow: 0.34, seed: 5 } },
];

export const crew = CREW.map((member, i) => {
  const flow = FLOWS.find((f) => f.id === member.flow), label = (id) => flow.nodes.find((n) => n.id === id).label;
  return { ...member, number: String(i + 1).padStart(2, '0'), name: flow.name, line: flow.line, steps: flow.steps, labels: member.parts.map(label) };
});
