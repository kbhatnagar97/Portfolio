// Client work. One long table in a bright studio and a slow walk along it, past five jobs, each as the one object that says what the job was.
// The objects hold still. What moves is the walk, the names on the far side, loose paper, and the shadows of a window.
import * as THREE from 'three';
import { CASES } from '../../data.js';
import { createRoom } from '../engine/room.js';
import { clamp, damp, seg, smooth } from '../engine/clock.js';
import { TOP } from './cases/cases-kit.js';
import { createStudio } from './cases/cases-studio.js';
import { createStrip } from './cases/cases-strip.js';
import { createSheet } from './cases/cases-sheet.js';
import { createFlaps } from './cases/cases-flaps.js';
import { createScale } from './cases/cases-scale.js';
import { createCalendar } from './cases/cases-calendar.js';

const STEP = 8, X = CASES.map((_, i) => (i - (CASES.length - 1) / 2) * STEP); // where along the table each job stands
const SUN = [-5.5, 6.2, 6.4];
const WALKER = 0.36, STAND = TOP + 0.47; // the astronaut walks along the front of the table, small beside the things on it
const MAKERS = [createStrip, createSheet, createFlaps, createScale, createCalendar];
const SEEN = [[0.04, 0.4], [0.56, 0.86], [1.36, 1.68], [1.96, 2.24], [2.42, 2.72]]; // when each job's words are on
const FLAPS_TURN = [1.0, 1.36], CALENDAR_NEAR = 2.1; // the flap board turns while you walk from the ledger to it
const WHOLE = 24, GONE = 100; // from farther out than the first the whole table shows, with its shadows left as they are; from the second on the things on it are too small to draw
const NAME_NEAR = 2.6, NAME_FAR = 5.6, NAME_WIDE = 10.5; // a name is there while the walk is this near its job, and never wider than this
const TALL = { tallFov: 1.56, tallShift: [0, 0.02] }, ASIDE = [0.13, 0]; // on a wide screen each job stands right of the middle, and its words left
const LINE = 22; // letters in one line of a sentence beside a job

// a sentence cut into short lines, since words on the page never wrap by themselves
const lines = (text) => text.split(' ').reduce((rows, word) => { const last = rows.at(-1); if (last && `${last} ${word}`.length <= LINE) rows[rows.length - 1] = `${last} ${word}`; else rows.push(word); return rows; }, []).join('\n');
const beat = (job, i) => ({ at: SEEN[i], in: 0.1, out: 0.08, place: 'l', phone: 'b', enter: 'up', leave: 'up', parts: [['label', `${job.name}. ${job.kind}`], ['say', lines(job.now)], ['actions', [{ label: 'Read the case', page: 'cases', at: job.id, quiet: true }]]] });

export default {
  id: 'cases', name: 'Client work', early: 0.1, late: 0.4,
  world: { top: '#f2ece2', low: '#ddd2c2', ink: '#1b1712', accent: '#b8402a', light: true, size: 36 },
  stills: [0.2, 0.86, 1.5, 2.1, 2.58],
  camera: [
    { t: -0.8, at: [-96, 12, 80], look: [-50, 0, 0], fov: 40, roll: -5, shift: [0, 0] },
    { t: -0.45, at: [-58, 6, 46], look: [-18, 0, 0], fov: 37, roll: -3, shift: [0, 0] },
    { t: -0.16, at: [-29, 1.8, 18], look: [X[0], -0.1, 0], fov: 34, roll: 0, shift: [0.04, 0] },
    { t: 0, at: [X[0] - 0.7, 0.45, 8.5], look: [X[0] + 0.1, -0.2, 0.4], fov: 32, roll: 0, shift: ASIDE, ...TALL },
    { t: 0.38, at: [X[0] + 0.9, 0.4, 7.9], look: [X[0] + 0.5, -0.25, 0.4], fov: 32, shift: ASIDE, ...TALL },
    { t: 0.6, at: [X[1] - 0.4, 0.9, 7.7], look: [X[1], 0.15, 0], fov: 32, shift: ASIDE, ...TALL },
    { t: 0.82, at: [X[1] + 0.3, 0.9, 7.4], look: [X[1] + 0.1, 0.15, 0], fov: 32, shift: ASIDE, ...TALL },
    { t: 1.0, at: [X[1] + 1.15, 1.05, 4.5], look: [X[1] + 1.2, 0.3, -0.3], fov: 30, roll: -1.5, shift: [0, 0], tallFov: 1.1, tallShift: [0, 0] },
    { t: 1.14, at: [X[1] + 1.5, 1.0, 4.8], look: [X[1] + 1.3, 0.3, -0.3], fov: 30, roll: 0, shift: [0, 0], tallFov: 1.1, tallShift: [0, 0] },
    { t: 1.38, at: [X[2] - 0.3, 0.55, 7.9], look: [X[2], 0.3, 0], fov: 32, shift: ASIDE, ...TALL },
    { t: 1.68, at: [X[2] + 0.6, 0.5, 7.5], look: [X[2] + 0.1, 0.3, 0], fov: 32, shift: ASIDE, ...TALL },
    { t: 2.0, at: [X[3] - 0.2, 0.8, 7.8], look: [X[3], 0.25, 0], fov: 32, shift: ASIDE, ...TALL },
    { t: 2.24, at: [X[3] + 0.9, 0.7, 7.4], look: [X[3] + 0.2, 0.25, 0], fov: 32, shift: ASIDE, ...TALL },
    { t: 2.52, at: [X[4] - 0.5, 0.5, 6.6], look: [X[4] - 0.3, 0.2, 0.3], fov: 31, shift: ASIDE, ...TALL },
    { t: 2.8, at: [X[4] + 0.8, 3.3, 11.6], look: [X[4] - 1.4, 1.7, 0], fov: 36, roll: 3, shift: [0, 0], tallFov: 1.3, tallShift: [0, 0] },
  ],
  suit: [
    { t: -0.85, at: [-92, 9, 68], turn: [109, 62, 10], size: 0.62, pose: 'chase', lamps: 8 },
    { t: -0.62, at: [-70, 7.6, 57], turn: [112, 60, 6], size: 0.62, pose: 'fly' },
    { t: -0.4, at: [-45, 4.2, 33], turn: [114, 56, 4], size: 0.62, pose: 'chase' },
    { t: -0.16, at: [-23, 2.0, 10], turn: [118, 40, 0], size: 0.56, pose: 'chase' },
    { t: 0.06, at: [X[0] - 3.1, STAND, 2.0], turn: [40, 0, 0], size: WALKER, pose: 'stand' },
    { t: 0.38, at: [X[0] - 2.2, STAND, 2.1], turn: [60, 0, 0], size: WALKER, pose: 'reach' },
    { t: 0.62, at: [X[1] - 3.3, STAND, 1.2], turn: [40, 0, 0], size: WALKER, pose: 'stand' },
    { t: 0.84, at: [X[1] - 2.9, STAND, 1.2], turn: [50, 0, 0], size: WALKER, pose: 'wave' },
    { t: 1.05, at: [X[1] - 1.0, STAND, 1.2], turn: [80, 0, 0], size: WALKER, pose: 'float' },
    { t: 1.42, at: [X[2] - 3.4, STAND, 1.2], turn: [40, 0, 0], size: WALKER, pose: 'stand' },
    { t: 1.68, at: [X[2] - 2.8, STAND, 1.2], turn: [50, 0, 0], size: WALKER, pose: 'reach' },
    { t: 2.02, at: [X[3] - 3.3, STAND, 1.2], turn: [40, 0, 0], size: WALKER, pose: 'stand' },
    { t: 2.24, at: [X[3] - 2.7, STAND, 1.2], turn: [55, 0, 0], size: WALKER, pose: 'reach' },
    { t: 2.52, at: [X[4] - 3.3, STAND, 1.2], turn: [40, 0, 0], size: WALKER, pose: 'wave' },
    { t: 2.8, at: [X[4] - 2.6, 3.9, 2.6], turn: [170, -50, 0], size: 0.5, pose: 'fly' },
  ],
  spark: [
    { t: -0.8, at: [-78, 6, 54], power: 1.2, big: 0.09 },
    { t: -0.45, at: [-40, 3, 26], power: 1.2, big: 0.07 },
    { t: -0.16, at: [-20, 2.2, 6], power: 1.2, big: 0.06 },
    { t: 0.1, at: [X[0] - 2.4, 2.3, 1.2], power: 1, big: 0.045 },
    { t: 0.62, at: [X[1] - 2.5, 2.5, 1.0], power: 1, big: 0.04 },
    { t: 1.05, at: [X[1] + 2.25, 0.75, 0.0], power: 1, big: 0.03 },
    { t: 1.42, at: [X[2] - 2.7, 2.5, 0.8], power: 1, big: 0.045 },
    { t: 2.02, at: [X[3] - 2.6, 2.6, 0.9], power: 1, big: 0.045 },
    { t: 2.5, at: [X[4] - 2.6, 2.5, 1.0], power: 1.1, big: 0.045 },
    { t: 2.8, at: [X[4] - 1.8, 6.6, 1.6], power: 1.3, big: 0.07 },
  ],
  air: [{ t: -0.7, sunPower: 1.7 }, { t: 0, sun: [-0.5, 0.6, 0.6], sunTint: '#fff1dc', sunPower: 2.4, room: 26, dust: 0.45 }],
  lens: [
    { t: -0.8, focus: 'suit', opening: 0.004, blur: 0.02 },
    { t: -0.3, focus: 'suit', opening: 0.004, blur: 0.02 },
    { t: 0, focus: [X[0], 0, 0.6], opening: 0.014, blur: 0.022 },
    { t: 0.4, focus: [X[0] + 0.4, 0, 1.0], opening: 0.014, blur: 0.022 },
    { t: 0.62, focus: [X[1], 0.2, 0], opening: 0.014, blur: 0.022 },
    { t: 1.0, focus: [X[1] + 1.2, 0.3, -0.3], opening: 0.02, blur: 0.026 },
    { t: 1.14, focus: [X[1] + 1.2, 0.3, -0.3], opening: 0.02, blur: 0.026 },
    { t: 1.4, focus: [X[2], 0.4, 0], opening: 0.014, blur: 0.022 },
    { t: 2.0, focus: [X[3] - 0.2, 0.4, 0.75], opening: 0.014, blur: 0.022 },
    { t: 2.52, focus: [X[4] - 0.7, 0.2, 0.4], opening: 0.016, blur: 0.024 },
    { t: 2.8, focus: [X[4] - 0.6, 1.2, 0.4], opening: 0.006, blur: 0.02 },
  ],
  words: CASES.map(beat),
  marks: [
    { at: [SEEN[0][0], SEEN[0][1]], on: [X[0] + 0.3, TOP + 0.9, 1.5], side: 'r', reach: 70, lines: (ctx, live) => [`clip ${live.things[0].clip} of 10 tagged`, '0 failed'] },
    { at: [0.9, 1.2], on: [X[1] + 1.75, 0.95, -0.55], side: 'r', reach: 50, lines: (ctx, live) => [`${live.things[1].rows} of 9 rows written`, `${live.things[1].stamps} approved by the lead`] },
    { at: [SEEN[2][0], SEEN[2][1]], on: [X[2] + 1.75, TOP + 0.3, 0.3], side: 'b', reach: 44, lines: (ctx, live) => [`${live.things[2].settled} of ${live.things[2].total} flaps`, 'have settled'] },
    { at: [SEEN[3][0], SEEN[3][1]], on: [X[3] + 0.75, TOP + 0.1, 0.9], side: 'r', reach: 54, lines: (ctx, live) => [`beam ${live.things[3].lean.toFixed(1)}° toward 2018`, `${live.things[3].lighter.toFixed(2)} MB lighter today`] },
    { at: [SEEN[4][0], SEEN[4][1]], on: [X[4] - 1.15, TOP + 0.15, 0.5], side: 'r', reach: 40, lines: (ctx, live) => { const far = live.things[4].day - 3; return [`${live.things[4].day} August 2026`, far < 0 ? `${-far} days before the first commit` : `${far} days after the first commit`]; } },
  ],

  async build({ stock, small, films, act }) {
    const names = CASES.map((job, i) => ({ text: job.name, high: 2.3, at: [X[i], 1.55, -5.6], glide: [0, 0], over: [0, 2.8], speed: 0.02, color: '#cbb99b', stretch: 'condensed' }));
    const room = createRoom({ stock, small, rows: names, studio: { top: 5.2, side: 2.6, amb: '#8a8378' }, power: 0.9, key: '#fff1dc', keyPower: 2.7, from: SUN, shadow: 0.6, reach: 8 });
    for (const row of room.lines) row.mesh.scale.setScalar(Math.min(1, NAME_WIDE / row.wide));
    const studio = createStudio();
    room.scene.add(studio.group);
    const things = await Promise.all(MAKERS.map((make, i) => make({ job: CASES[i], small, films, stock })));
    // what the pointer can press: one unseen box around each job
    const boxes = things.map((thing, i) => {
      thing.group.position.x = X[i];
      room.scene.add(room.light(thing.group));
      const box = new THREE.Mesh(new THREE.BoxGeometry(5, 3.6, 3.4));
      box.position.set(X[i], TOP + 1.8, 0.2);
      box.visible = false;
      box.userData.job = CASES[i];
      room.scene.add(box);
      return box;
    });
    const eye = new THREE.Vector3();
    let warm = 0, unlit = false;
    // far away the shadows go with the rest. Back again they are painted once, also from where they are otherwise left as they are
    room.sun.userData.drop = () => { room.sun.dispose(); unlit = true; };
    const under = (ctx) => ctx.ptr.over(boxes, ctx.camera)?.object.userData.job;
    return {
      scene: room.scene, things,
      set(c, ctx) {
        room.set(c, ctx);
        eye.copy(ctx.camera.position).applyMatrix4(ctx.inverse);
        const x = clamp(eye.x, -26, 26);
        // the names hang back a little as you walk, so they pass more slowly than the table
        for (let i = 0; i < room.lines.length; i++) { const row = room.lines[i], far = Math.abs(x - X[i]); row.mesh.position.x += (x - X[i]) * 0.3; row.u.amount.value = 1 - smooth(seg(far, NAME_NEAR, NAME_FAR)); row.mesh.visible = far < NAME_FAR; }
        room.sun.position.set(x + SUN[0], SUN[1], SUN[2]);
        room.sun.target.position.set(x, TOP, 0);
        studio.set(ctx, x);
        warm = damp(warm, ctx.ptr.awake, 4, ctx.dt);
        // only the things near the walker are drawn; from far outside the whole table shows
        const whole = eye.z > WHOLE, gone = eye.length() > GONE;
        for (let i = 0; i < things.length; i++) things[i].group.visible = !gone && (whole || Math.abs(x - X[i]) < 13);
        room.sun.shadow.autoUpdate = !whole || unlit;
        unlit = false;
        things[0].set(ctx, warm);
        things[1].set(ctx);
        things[2].set(ctx, warm, seg(c, FLAPS_TURN[0], FLAPS_TURN[1]));
        things[3].set(ctx, warm);
        things[4].set(ctx, warm, c > CALENDAR_NEAR);
      },
      press(ctx) { const job = under(ctx); if (job) act({ page: 'cases', at: job.id }); return !!job; },
      over: (ctx) => !!under(ctx),
    };
  },
};
