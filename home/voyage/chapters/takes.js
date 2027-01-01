// What I write. A sentence from each of four posts runs as a long line of light, up out of the gold, round the road past its picture,
// and on into the black hole of the last page, where their letters come apart into its grains.
import * as THREE from 'three';
import { POSTS } from '../../content.js';
import { during, seg, smooth } from '../engine/clock.js';
import { COUNT, HOLE, STATIONS, createWay } from './takes/way.js';
import { createRibbons } from './takes/ribbons.js';
import { createPrints, printAt } from './takes/prints.js';

const STAY = 0.44, FIRST_AT = 0.16; // screens of scroll for each post, and when the lens rests on the first
const HOLD = [0.14, 0.16]; // the lens stands still at a picture from so long before its moment to so long after
const restAt = (j) => FIRST_AT + STAY * j;
const LEAVE = restAt(COUNT - 1) + HOLD[1]; // when the lens lets go of the last picture and the way home begins
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const when = (date) => { const [year, month] = date.split('-'); return `LinkedIn, ${MONTHS[month - 1]} ${year}`; };

// how the lens stands at a picture: it drifts a little nearer while you read. Measured from the picture's place on the road, for a picture on the right.
// The picture fills its half of the screen from top to bottom, the words and the line of light have the other half
const VIEW = { from: [-0.38, 0.3, 5.78], to: [-0.14, 0.33, 5.42], look: [1.0, 0.3, 0] };
const LIFTS = [0, 0.1, -0.06, 0.05], ROLL = 2; // no two pictures are met at quite the same height
const TALL = { shift: 0.485, up: 0.09, fov: 0.9 }; // on a tall screen the picture stands in the middle, over the words
const seenFrom = ([x, y, z], j) => [STATIONS[j].side * x, y + LIFTS[j], z + STATIONS[j].z];
const stops = STATIONS.flatMap(({ side }, j) => {
  const look = seenFrom(VIEW.look, j), same = { look, fov: 32, shift: [0, 0], tallShift: [-side * TALL.shift, TALL.up], tallFov: TALL.fov };
  return [{ t: restAt(j) - HOLD[0], at: seenFrom(VIEW.from, j), roll: -side * ROLL, ...same }, { t: restAt(j) + HOLD[1], at: seenFrom(VIEW.to, j), roll: -side * ROLL * 0.4, ...same }];
});

// the styles of this chapter's own words, loaded once
const styles = () => {
  if (document.querySelector('link[data-chapter="takes"]')) return;
  const link = Object.assign(document.createElement('link'), { rel: 'stylesheet', href: new URL('./takes.css', import.meta.url).href });
  link.dataset.chapter = 'takes';
  document.head.append(link);
};

export default {
  id: 'takes', name: 'What I write', early: 0.1, late: 3.7, // the grains go on falling into the hole for as long as the last page is open
  stills: [restAt(0), restAt(1), restAt(3)],
  camera: [
    { t: -0.74, at: [10, -112, 36], look: [2, -84, 16], fov: 38, roll: 5, tallFov: 1 },
    { t: -0.45, at: [24, -60, 42], look: [1, -96, 10], fov: 40, roll: -4, tallFov: 1 },
    { t: -0.3, at: [10, -24, 33], look: [0.6, -3, 2], fov: 36, roll: -1, tallFov: 1 }, // looking up at the row of pictures, with him flying to it
    { t: -0.16, at: [3.6, -8, 25], look: [0.4, 0.2, -4], fov: 34, roll: 2, tallShift: [0, 0.05], tallFov: 1 },
    ...stops,
    { t: 2, at: [0.3, 1.9, -112], look: [0.1, 0.9, -150], fov: 36, roll: 0, shift: [0, 0], tallShift: [0, 0], tallFov: 1 },
  ],
  suit: [
    { t: -0.74, at: [3.5, -96, 25], turn: [-150, 20, 8], size: 0.62, pose: 'fly', lamps: 8 },
    { t: -0.45, at: [17, -70, 34], turn: [-140, 24, -6], size: 0.62, pose: 'chase' },
    { t: -0.3, at: [8.6, -26.5, 27.5], turn: [-160, 30, -4], size: 0.62, pose: 'fly' },
    { t: -0.14, at: [-0.6, -3, 12], turn: [-170, 30, 4], size: 0.6, pose: 'fly' },
    // he waits in the empty half, between the words and the line of light
    ...STATIONS.flatMap(({ side, z }, j) => [-HOLD[0], HOLD[1]].map((off, n) => ({ t: restAt(j) + off, at: [-side * (2.45 - n * 0.2), 0.8 + LIFTS[j] + n * 0.12, z - 2.3], turn: [side * 35, 4, side * 5], size: 0.56, pose: j % 2 ? 'reach' : 'float' }))),
    { t: 2, at: [-1.0, 1.3, -118.5], turn: [180, 58, 6], size: 0.6, pose: 'fly' },
  ],
  spark: [
    { t: -0.74, at: [2.5, -86, 23], power: 1.2, big: 0.08 },
    { t: -0.45, at: [8, -46, 24], power: 1.2, big: 0.07 },
    { t: -0.14, at: [-0.3, -1, 8], power: 1.1, big: 0.05 },
    ...STATIONS.flatMap(({ side, z }, j) => [-HOLD[0], HOLD[1]].map((off, n) => ({ t: restAt(j) + off, at: [side * (0.15 - n * 0.2), 1.2 + LIFTS[j] - n * 0.15, z - 0.8], power: 1, big: 0.045 }))),
    { t: 2, at: [0.2, 1.0, -138], power: 1.3, big: 0.07 },
  ],
  air: [
    { t: -0.9, top: '#0a0c26', low: '#030309', mist: '#3a2c86', misty: 0.7, stars: 1, ink: '#f4f1ea', accent: '#f0b457', dust: 0.6, dustA: '#ffc978', dustB: '#9fb8ff', dustSolid: 0, room: 34, glow: 0.14, dim: 0.34, sun: [-0.3, -0.8, 0.5], sunTint: '#ffd9a8', sunPower: 2.8, fill: 0.5, rim: '#2a1a08', mirror: 0 },
    { t: 0, top: '#0c0b25', low: '#040309', mist: '#4a2f7e', misty: 0.75, room: 24, dust: 0.7, sun: [-0.5, 0.5, 0.7], sunTint: '#ffe9d0', sunPower: 3, fill: 0.55 },
    { t: 1.2, top: '#140c22', low: '#06030a', mist: '#7a3566', misty: 0.85, sun: [-0.4, 0.4, 0.2], sunTint: '#ffdcb4', sunPower: 3 },
    { t: 2, top: '#190d16', low: '#070305', mist: '#8f4034', misty: 0.9, room: 30, dust: 0.8, dustA: '#ffb066', dustB: '#ffe2c0', sun: [0.1, 0.3, -1], sunTint: '#ffc48a', sunPower: 3.2, fill: 0.5, rim: '#331a08' },
  ],
  lens: [
    { t: -0.74, focus: 'suit', opening: 0.012, blur: 0.02 },
    { t: -0.42, focus: 'suit', opening: 0.012, blur: 0.02 },
    { t: -0.16, focus: printAt(STATIONS[0]), opening: 0.006, blur: 0.02 }, // the row of pictures is seen sharp from the way up
    // the picture is what has to be sharp. The line of light keeps its own letters clear
    ...STATIONS.flatMap((station, j) => { const focus = printAt(station); return [{ t: restAt(j) - HOLD[0], focus, opening: 0.012, blur: 0.02 }, { t: restAt(j) + HOLD[1], focus, opening: 0.012, blur: 0.02 }]; }),
    { t: 2, focus: 'suit', opening: 0.004, blur: 0.02 },
  ],
  words: POSTS.slice(0, COUNT).map((post, j) => ({
    at: [restAt(j) - HOLD[0] + 0.01, restAt(j) + HOLD[1] + 0.01], in: 0.06, out: 0.05, place: STATIONS[j].side > 0 ? 'tl' : 'tr', phone: 'b', enter: 'up', leave: 'up', className: 'takes-note',
    parts: [['label', when(post.date)], ['say', post.title], ['actions', [{ label: 'Read it on LinkedIn', href: post.url, quiet: true }]]],
  })),
  marks: [
    { at: [LEAVE + 0.06, 3.05], on: HOLE.toArray(), side: 'r', reach: 54, phone: true, lines: (ctx, live) => ['the black hole', `${live.toHole.toFixed(1)} radii away`] },
  ],

  async build({ stock, small, act }) {
    styles();
    const scene = new THREE.Scene(), posts = POSTS.slice(0, COUNT), way = createWay();
    const ribbons = createRibbons({ texts: posts.map((p) => p.hook), way, small }), prints = await createPrints({ stock, posts });
    scene.environment = stock.room({ top: 3.2, side: 1.8, amb: '#2a2530', warm: '#ffe6c8' });
    scene.environmentIntensity = 0.8;
    const key = new THREE.DirectionalLight('#ffe6c8', 1.6);
    key.position.set(-3, 5, 6);
    scene.add(ribbons.group, prints.group, key);
    const here = new THREE.Vector3(), right = new THREE.Vector3(), found = new Array(COUNT).fill(0);
    let over = null;
    const live = {
      scene, toHole: 0,
      set(c, ctx) {
        here.copy(ctx.camera.position).applyMatrix4(ctx.inverse);
        live.toHole = here.distanceTo(HOLE);
        for (let j = 0; j < COUNT; j++) found[j] = during(c, restAt(j) - HOLD[0] - 0.1, restAt(j) - HOLD[0], restAt(j) + HOLD[1], restAt(j) + HOLD[1] + 0.1);
        ribbons.quiet.y = 0;
        for (let j = 0; j < COUNT; j++) if (found[j] > ribbons.quiet.y) ribbons.quiet.set(ctx.tall ? 0 : -STATIONS[j].side, found[j]);
        right.setFromMatrixColumn(ctx.camera.matrixWorld, 0).transformDirection(ctx.inverse);
        ribbons.set(ctx, here, right, found, c < 3.4 ? 1 : 0, 1 - 0.6 * smooth(seg(c, 2.9, 3.5))); // once the hole is near, its own light leads
        prints.group.visible = c < 2.8;
        over = null;
        if (prints.group.visible && c > -0.2) { const hit = ctx.ptr.over(prints.solids, ctx.camera); over = hit ? prints.list.find((p) => p.one === hit.object.parent) : null; }
        prints.set(ctx, here, over, 1 - smooth(seg(c, -0.1, 0.02))); // the whole row is lit when it is first seen from the way up
        if (ctx.tall) ctx.lens.opening *= 0.3; // on a tall screen the picture is smaller and further off, and has to stay sharp beside its line
      },
      over: () => !!over,
      press() { if (!over) return false; act({ href: over.post.url }); return true; },
    };
    return live;
  },
};
