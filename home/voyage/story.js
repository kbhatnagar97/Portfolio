// The road. Chapters in the order they come, how many screens each one lasts on its own clock, how many it takes to travel on to the next, and where in the one world it stands.
// slow: how much more the hand scrolls while it lasts, for stops with a lot to see.
// The places are far apart and in every direction, so the way on goes up, down, sideways, forward or back, never twice the same.
import hole from './chapters/hole.js';
import earth from './chapters/earth.js';
import hapnin from './chapters/hapnin.js';
import astrolenz from './chapters/astrolenz.js';
import contextbridge from './chapters/contextbridge.js';
import habit from './chapters/habit.js';
import videonote from './chapters/videonote.js';
import mitthu from './chapters/mitthu.js';
import twocents from './chapters/twocents.js';
import all from './chapters/all.js';
import robots from './chapters/robots.js';
import control from './chapters/control.js';
import cases from './chapters/cases.js';
import me from './chapters/me.js';
import career from './chapters/career.js';
import proof from './chapters/proof.js';
import takes from './chapters/takes.js';
import end from './chapters/end.js';

// one lamp on the astronaut's chest for every app, in the order you meet them
export const LAMPS = ['#3f8fe0', '#ff5338', '#e9b949', '#fbd60d', '#2fd35b', '#ff7a5c', '#14c08a', '#c9812a'];

export const STORY = [
  { chapter: hole, len: 8.6, travel: 1.2 },
  { chapter: earth, len: 4.2, travel: 0.7, place: { at: [0, 3.5, 190], yaw: 180 } },
  { chapter: hapnin, len: 2.6, travel: 1.1, slow: 1.15, place: { at: [0, 3.5, 320], yaw: 180 } },
  { chapter: astrolenz, len: 2.8, travel: 1.1, slow: 1.1, place: { at: [0, 150, 350], yaw: 180 } },
  { chapter: contextbridge, len: 2.2, travel: 1.1, slow: 1.2, place: { at: [-150, 146, 362], yaw: 150 } },
  { chapter: habit, len: 2.8, travel: 1.1, slow: 1.2, place: { at: [-160, 0, 396], yaw: 150 } },
  { chapter: videonote, len: 2.4, travel: 1.1, slow: 1.1, place: { at: [-235, -4, 526], yaw: 150 } },
  { chapter: mitthu, len: 2.6, travel: 1.1, slow: 1.1, place: { at: [-105, 34, 600], yaw: 190 } },
  { chapter: twocents, len: 2.2, travel: 1.1, slow: 1.15, place: { at: [-130, 60, 462], yaw: 190 } },
  { chapter: all, len: 3.2, travel: 1.2, slow: 1.2, place: { at: [-130, -100, 470], yaw: 190 } },
  { chapter: robots, len: 5.2, travel: 0.8, slow: 1.1, place: { at: [-104, -110, 618], yaw: 190 } },
  { chapter: control, len: 2.6, travel: 1.1, place: { at: [-80, -110, 758], yaw: 190 } },
  { chapter: cases, len: 2.8, travel: 1.1, slow: 1.35, place: { at: [-228, -110, 784], yaw: 170 } },
  { chapter: me, len: 3.2, travel: 1.1, slow: 1.2, place: { at: [-236, 36, 800], yaw: 170 } },
  { chapter: career, len: 5.8, travel: 1.1, place: { at: [-262, 0, 950], yaw: 170 } },
  { chapter: proof, len: 5, travel: 1, slow: 1.8, place: { at: [-95, 0, 980], yaw: 170 } },
  { chapter: takes, len: 2, travel: 1.2, slow: 1.2, place: { at: [-95, 150, 990], yaw: 170 } },
  { chapter: end, len: 3.6, travel: 1, place: { at: [-135, 150, 1216], yaw: 170 } },
];
