// the road: every section, how long it is in screens of scroll, and its tempo. Add an app to APPS and the road grows.
import { APPS } from './data.js';
export const TURN = 0.62, STOP = 1.25;
export const PLAN = [
  { id: 'hole', name: 'Orbit', len: 1.35, bpm: 72, still: [0.2] },
  { id: 'apps', name: 'Apps', len: APPS.length * STOP, bpm: 96, still: APPS.map((_, i) => (i + 0.55) * STOP) },
  { id: 'all', name: 'All projects', len: 1.5, bpm: 108, still: [0.75] },
  { id: 'robots', name: 'Automations', len: 4.4, bpm: 126, still: [1.75, 3.7] },
  { id: 'cases', name: 'Case studies', len: 3.6, bpm: 84, still: [0.4, 1.1, 1.8, 2.6, 3.3] },
  { id: 'me', name: 'What I do', len: 2.2, bpm: 100, still: [0.25, 0.7, 1.15, 1.6, 2.05] },
  { id: 'career', name: 'Career', len: 3.2, bpm: 116, still: [0.3, 0.9, 1.4, 1.9, 2.4, 2.75] },
  { id: 'proof', name: 'Awards', len: 1.5, bpm: 135, still: [0.75] },
  { id: 'takes', name: 'LinkedIn', len: 0.9, bpm: 90, still: [0.45] },
  { id: 'quote', name: 'Build yours', len: 2.8, bpm: 120, still: [0.4, 1.7] },
  { id: 'process', name: 'How it goes', len: 2.6, bpm: 105, still: [2.4] },
  { id: 'end', name: 'Contact', len: 1.5, bpm: 140, still: [1.4] },
];
{ let s = 0; PLAN.forEach((p, i) => { p.i = i; p.at = s; s += p.len + (i < PLAN.length - 1 ? TURN : 0); }); }
export const AT = Object.fromEntries(PLAN.map((p) => [p.id, p.at])), LEN = Object.fromEntries(PLAN.map((p) => [p.id, p.len])), TOTAL = PLAN.at(-1).at + PLAN.at(-1).len;
export const where = (p) => { let i = PLAN.findLastIndex((q) => q.at <= p + 1e-6); if (i < 0) i = 0; const v = p - PLAN[i].at; return { i, v, k: i < PLAN.length - 1 && v > PLAN[i].len ? (v - PLAN[i].len) / TURN : 0 }; };
