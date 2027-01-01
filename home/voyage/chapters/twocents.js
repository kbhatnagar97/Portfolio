// Two Cents Daily: one question a day, and a side taken. The camera pulls far back from Mitthu's pink world until the cream one hangs beside it, flies into that, and one huge copper coin
// turns to face the lens and stands there on its edge. The lens runs along its reeded edge and across the struck 2, then the coin tips over like a table
// and the day's film stands up on it, large, in a paper theatre.
import * as THREE from 'three';
import { APPS } from '../../data.js';
import { createRoom } from '../engine/room.js';
import { createTrack } from '../engine/track.js';
import { clamp, createSpring, lerp, rng, seg, smoother } from '../engine/clock.js';
import { HALF, RADIUS, REEDS, createCoin } from './twocents/coin.js';
import { createStage } from './twocents/stage.js';

const APP = APPS.find((app) => app.id === 'twocents');
const DEG = Math.PI / 180;
const TIP = [1.14, 1.46], TABLE = -1.6; // when the coin falls over, and how far down it comes to lie
const STANDS = 1.1; // until here it can be flipped
const FLIP = 1.25; // seconds a flip lasts
// how far the coin has turned on its edge, in degrees: 0 shows heads to the front
const TURN = createTrack([{ t: -0.3, turn: -90 }, { t: 0.06, turn: 16, rest: true }, { t: 0.3, turn: -8 }, { t: 0.6, turn: 6 }, { t: 0.74, turn: 20 }, { t: 0.96, turn: 196, rest: true }, { t: TIP[0], turn: 180, rest: true }], 'turn', 0);
// A beat's own looks, set on the beat itself the first time it shows
const dress = (el, rules) => {
  if (el.dataset.dressed) return;
  el.dataset.dressed = 1;
  for (const [what, css] of Object.entries(rules)) for (const part of what === 'self' ? [el] : el.querySelectorAll(what)) part.style.cssText += css;
};

export default {
  id: 'twocents', name: 'Two Cents', early: 0.1, late: 0.4,
  world: { top: '#f3e8cd', low: '#dfcda4', ink: '#1c1a14', accent: '#d2452d', light: true },
  stills: [0.1, 0.98, 1.3, 1.8],
  camera: [
    { t: -0.86, at: [1.2, -15, -86], look: [0, -25.5, -138], fov: 40, roll: 3 },
    { t: -0.46, at: [-66, 4, 36], look: [-12, -10, -60], fov: 42, roll: -3 },
    { t: -0.2, at: [-30, 3, 34], look: [0, 0, 0], fov: 40, roll: -1 },
    { t: -0.07, at: [-7, 1, 17.5], look: [0, 0, 0], fov: 36, roll: 0 },
    { t: 0, at: [0.6, 0.3, 9.2], look: [0, 0, 0], fov: 32, roll: 0, shift: [0, 0], tallShift: [0, 0.04], tallFov: 1.12, rest: true },
    { t: 0.24, at: [1.2, 0.4, 8.8], look: [0, 0, 0], fov: 32, tallFov: 1.12 },
    { t: 0.5, at: [0.9, 2.75, 0.8], look: [2.0, 1.15, 0.05], fov: 26, roll: 6, tallFov: 1.3, tallShift: [0, 0] },
    { t: 0.72, at: [2.2, 2.2, 0.95], look: [2.2, 0.3, 0.05], fov: 26, roll: 2, tallFov: 1.3 },
    { t: 0.98, at: [-1.5, 0.55, 1.25], look: [0.25, 0.05, 0.12], fov: 28, roll: -3, tallFov: 1.1, rest: true },
    { t: 1.1, at: [-1.3, 0.6, 1.5], look: [0.3, 0.05, 0.1], fov: 28, tallFov: 1.1 },
    { t: 1.3, at: [0, 1.0, 8.6], look: [0, -0.2, 0], fov: 32, roll: 0, shift: [0, 0], tallFov: 1.3 },
    { t: 1.6, at: [0.2, 1.2, 7.4], look: [0, 0.2, -0.4], fov: 32, shift: [0.19, 0], tallShift: [0.03, 0.23], tallFov: 1.38, rest: true },
    { t: 1.98, at: [0.6, 1.1, 7.1], look: [0, 0.2, -0.4], fov: 32, shift: [0.19, 0], tallShift: [0.04, 0.23], tallFov: 1.38 },
    { t: 2.2, at: [0, -2.6, 8], look: [0, -4.3, -0.2], fov: 38, roll: 3, shift: [0, 0], tallShift: [0, 0.1], tallFov: 1 },
  ],
  suit: [
    { t: -0.86, at: [2.7, -16.4, -90.9], turn: [0, 62, 10], size: 0.62, pose: 'fly', lamps: 8 },
    { t: -0.46, at: [-61.2, 2.4, 30.2], turn: [150, 30, -8], size: 0.62, pose: 'chase' },
    { t: -0.2, at: [4, 1.6, 4], turn: [180, 20, 6], size: 0.62, pose: 'fly' },
    { t: 0.12, at: [3.9, -0.7, -1.5], turn: [-150, 0, 6], size: 0.59, pose: 'float' },
    { t: 0.42, at: [4.2, 4.4, -2.5], turn: [-150, 0, 0], size: 0.59, pose: 'float' }, // up and out of the way while the lens is close on the metal: half an astronaut at the edge of a macro helps nobody
    { t: 1.0, at: [4.2, 4.4, -2.5], turn: [-145, 0, -2], size: 0.59, pose: 'float' },
    { t: 1.2, at: [3.3, 1.2, -1.2], turn: [-140, 0, -4], size: 0.59, pose: 'float' },
    { t: 1.56, at: [2.9, 0.9, -1.6], turn: [-160, 0, 4], size: 0.59, pose: 'reach' },
    { t: 1.9, at: [3.2, 0.6, 1.4], turn: [-140, 0, -4], size: 0.59, pose: 'float' },
  ],
  spark: [
    { t: -0.86, at: [2.4, -15.9, -87.6], power: 1.2, big: 0.07 },
    { t: -0.46, at: [-56.5, 1.6, 25.5], power: 1.2, big: 0.07 },
    { t: -0.2, at: [2.4, 2, 3], power: 1.2, big: 0.06 },
    { t: 0.1, at: [-2.9, 1.9, -0.8], power: 1, big: 0.05 },
    { t: 1.2, at: [-3.2, 2.2, -1.2], power: 0.9, big: 0.05 },
    { t: 1.6, at: [-2.9, 1.9, -0.6], power: 0.9, big: 0.05 },
    { t: 2.0, at: [1.9, 1.5, 2], power: 1, big: 0.05 },
  ],
  air: [
    { t: -0.86, sun: [-0.5, 0.7, 0.6], sunTint: '#ffffff', sunPower: 3.2, room: 26, dust: 0.6 },
    { t: 0, sun: [-0.6, 0.6, 0.5], sunTint: '#fff6e8', sunPower: 3.2, room: 24, dust: 0.5 },
  ],
  lens: [
    { t: -0.86, focus: 'suit', opening: 0.012, blur: 0.02 },
    { t: -0.42, focus: 'suit', opening: 0.012, blur: 0.02 },
    { t: -0.22, focus: [0, 0, 0.2], opening: 0.006, blur: 0.02 },
    { t: 0, focus: [0, 0, 0.2], opening: 0.014, blur: 0.022 },
    { t: 0.3, focus: [0, 0, 0.2], opening: 0.014, blur: 0.022 },
    { t: 0.5, focus: [1.75, 1.45, 0.1], opening: 0.014, blur: 0.03 },
    { t: 0.72, focus: [2.2, 0.9, 0.1], opening: 0.014, blur: 0.03 },
    { t: 0.98, focus: [-0.2, 0.2, 0.2], opening: 0.016, blur: 0.03 },
    { t: 1.1, focus: [0.3, 0.1, 0.2], opening: 0.016, blur: 0.03 },
    { t: 1.3, focus: [0, 0, 0.2], opening: 0.012, blur: 0.022 },
    { t: 1.6, focus: [0, 0, -0.75], opening: 0.012, blur: 0.022 },
    { t: 2.2, focus: [0, -1.6, 0], opening: 0.012, blur: 0.022 },
  ],
  words: [
    { at: [1.46, 2.04], in: 0.14, out: 0.14, place: 'l', phone: 'b', enter: 'up', leave: 'up', parts: [['title', 'One question\na day, and\na side taken.'], ['small', APP.facts], ['actions', [{ label: 'Watch on YouTube', href: APP.url }, { label: 'How I built it', page: 'twocents', quiet: true }]]], set: (k, el) => dress(el, { '.title': 'font-size: clamp(34px, 4.6vw, 84px)', '.small': 'max-width: 30ch' }) },
  ],
  marks: [
    { at: [0.05, 0.3], on: [1.45, 1.45, 0.2], side: 'r', reach: 80, phone: true, lines: (ctx, live) => live.reading() },
    { at: [0.52, 0.74], on: [1.9, 1.25, 0], side: 'l', reach: 90, lines: (ctx, live) => [`${REEDS} reeds on the edge`, `light at ${live.rake().toFixed(0)}° to the face`] },
  ],

  async build({ renderer, stock, small, films }) {
    const room = createRoom({ stock, small, studio: { top: 4.4, side: 2.6, amb: '#6f6a60', warm: '#fff0dc' }, key: '#fff3e2', keyPower: 3.4, from: [-6, 4, 3], shadow: 0.55, rows: [
      { text: 'Two Cents', high: 3.3, at: [0, 0.2, -7.6], glide: [-9, 5.6], over: [-0.1, 1.5], color: '#d2452d', speed: 0.04 }, // it ends on the right, behind the film, so the words on the left stand on plain paper
      { text: 'One question a day', high: 1.5, at: [0, -3.5, -13], glide: [-12, 10], over: [-0.1, 2.2], color: '#e3d2a8', font: '"Instrument Serif"', weight: 400, style: 'italic', tracking: 0, speed: 0.08 },
    ] });
    const coin = await createCoin(renderer, { small }), stage = await createStage({ films }), tipper = new THREE.Group(), holder = new THREE.Group(), table = new THREE.Group();
    holder.add(coin.g);
    table.rotation.x = Math.PI / 2; // the stage's up is the way the coin's front face looks
    table.position.z = HALF + 0.022;
    table.add(stage.g);
    tipper.add(holder, table);
    room.scene.add(room.light(tipper));
    const fill = new THREE.PointLight('#ffd9b0', 0, 0, 1.8);
    room.scene.add(fill);

    const random = rng(21), lean = createSpring({ size: 2, hertz: 1.6, damping: 0.42 }), turned = new THREE.Euler(0, 0, 0, 'XYZ'), tilted = new THREE.Quaternion(), tilt = new THREE.Euler(), sunWay = new THREE.Vector3(), normal = new THREE.Vector3(), reach = new THREE.Sphere(new THREE.Vector3(), RADIUS), ray = new THREE.Ray(), hit = new THREE.Vector3();
    const flip = { since: 9, from: 0, to: 0, count: 0 };
    let facing = 'heads', rake = 20, tipped = 0;
    const touching = (ctx, c) => {
      if (c > STANDS || ctx.ptr.awake < 0.05) return false;
      tipper.getWorldPosition(reach.center);
      return !!ray.set(ctx.camera.position, ctx.ptr.ray).intersectSphere(reach, hit);
    };
    return {
      scene: room.scene,
      // what the coin says right now: which side it shows, and what that side stands for
      reading: () => (flip.since < FLIP ? [`flip ${flip.count}`, 'in the air'] : flip.count ? [`flip ${flip.count}: ${facing}`, facing === 'heads' ? 'side taken: yes' : 'side taken: no'] : [`showing ${facing}`, 'press it: heads says yes, tails no']),
      rake: () => rake,
      set(c, ctx) {
        const { t, dt } = ctx;
        room.set(c, ctx);
        tipped = smoother(seg(c, ...TIP));
        // ---- how it stands, turns, flips and falls ----
        const k = clamp(flip.since / FLIP), over = lerp(flip.from, flip.to, smoother(k)), jump = Math.sin(k * Math.PI);
        flip.since += dt;
        const [lx, ly] = lean.step([ctx.ptr.sx * ctx.ptr.awake, ctx.ptr.sy * ctx.ptr.awake], dt), loose = (1 - tipped * 0.85) * (1 - 0.75 * seg(c, 0.36, 0.5)); // gentle while the lens is close, or the pointer would throw it out of the picture
        const turn = TURN(c)[0] * DEG + 0.1 * Math.sin(t * 0.31) * (1 - tipped);
        holder.quaternion.setFromEuler(turned.set(over, turn, over));
        tipper.quaternion.setFromEuler(tilt.set(-tipped * Math.PI / 2, 0, 0)).multiply(tilted.setFromEuler(tilt.set(-ly * 0.22 * loose, lx * 0.34 * loose, 0)));
        tipper.position.set(0, tipped * TABLE + jump * 1.5 + 0.03 * Math.sin(t * 0.7) * (1 - tipped), 0);
        normal.set(0, 0, 1).applyQuaternion(holder.quaternion).applyQuaternion(tipper.quaternion);
        facing = Math.cos(turn) * Math.cos(over) > 0 ? 'heads' : 'tails';
        // ---- light that rakes the face, and runs over it with the pointer ----
        const sweep = 0.5 * Math.sin(t * 0.23) + ctx.ptr.sx * 0.9 * ctx.ptr.awake;
        sunWay.set(-Math.cos(sweep) * 0.86, 0.42 + Math.sin(sweep) * 0.5, 0.3 + 0.1 * Math.sin(t * 0.17)).normalize().lerp(hit.set(-0.45, 0.8, 0.5), tipped).normalize();
        room.sun.position.copy(sunWay).multiplyScalar(12);
        rake = Math.asin(Math.abs(sunWay.dot(normal))) / DEG;
        fill.position.set(2.4 + ctx.ptr.sx * 2, 1.5 + ctx.ptr.sy * 1.5, 2.6);
        fill.intensity = 5 * (1 - tipped);
        stage.set(seg(c, TIP[0] + 0.12, TIP[1] + 0.16), t);
      },
      press(ctx, c) {
        if (!touching(ctx, c) || flip.since < FLIP) return false;
        // an odd number of half turns lands on the other side
        const halves = 5 + (random() < 0.5 ? 1 : 0);
        Object.assign(flip, { since: 0, from: flip.to, to: flip.to + halves * Math.PI, count: flip.count + 1 });
        return true;
      },
      over: (ctx, c) => touching(ctx, c),
    };
  },
};
