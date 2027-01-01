// Mitthu, the parrot from the Hindi app, as his app draws him. He flies out of his pink world to meet us, leads us in, and then stands huge in the middle of it:
// the lens goes to his eye, he says hello and the word settles beside him, the camera goes once all the way round him while he opens his wings, and he says goodbye.
import * as THREE from 'three';
import { APPS } from '../../data.js';
import { Brain } from '../../lib/mitthu/brain.js';
import { createRoom } from '../engine/room.js';
import { createLettering } from '../engine/lettering.js';
import { during, lerp, rng, seg, smooth } from '../engine/clock.js';
import { createMitthu } from '../cast/mitthu-bird.js';
import { FLOOR, HIGH, WHEN, createActing } from './mitthu/acting.js';
import { HINDI, SAYINGS, createSpeech } from './mitthu/speech.js';
import { createPerch } from './mitthu/perch.js';

let stage = null; // the built chapter, for the words that hang on things in it
// A beat's own looks, set on the beat itself the first time it shows
const dress = (el, rules) => {
  if (el.dataset.dressed) return;
  el.dataset.dressed = 1;
  for (const [what, css] of Object.entries(rules)) for (const part of what === 'self' ? [el] : el.querySelectorAll(what)) part.style.cssText += css;
};
const APP = APPS.find((app) => app.id === 'mitthu');
const UNIT = HIGH / 3.62, MIDDLE = [0, FLOOR + 1.86 * UNIT, 0];
// his left eye, the one the lens visits: the front of the ball, and the way it faces
const EYE = [0.37 * UNIT + 0.555 * 0.4 * UNIT, FLOOR + 2.24 * UNIT + 0.02 * 0.4 * UNIT, 0.36 * UNIT + 0.832 * 0.4 * UNIT], EYE_WAY = [0.555, 0.02, 0.832];
const beforeEye = (far, [x, y, z] = [0, 0, 0]) => EYE.map((v, i) => v + EYE_WAY[i] * far + [x, y, z][i]);
const OTHER_EYE = [-EYE[0], EYE[1], EYE[2]]; // his right eye, the one a lens on his right side sees
const MOUTH = [0, 1.9, 1.02], WING_TIP = [-1.95, 1.5, 0]; // his beak and the tip of his right wing, in his own units
const HELLO = [-2.95, 0.95, 1.2], AGAIN = [-3.05, 1.45, 1.0]; // where the two words stand
const SEEN = [-1.02, 3.42]; // before he takes off he is a speck behind two skins, and after this the next world's skin has swallowed him: he is not painted then
const HELLO_TALL = [0, 2.66, 0.4], AGAIN_TALL = [0, 3.2, 0.5]; // on a phone there is only room above him
const BEHIND = { at: [0, 0.5, 12], glide: [9, -9], over: [1.6, 2.4], shown: [1.62, 1.8, 2.28, 2.4] }; // the words that stand in front of him, for the lens that goes round his back

// He is painted as one picture at one depth: a little in front of his middle, toward the camera. The lens is set there, so he is sharp from crest to claw
const SKIN = 0.55 * UNIT;
const shot = ({ t, at, ...rest }) => {
  const d = at.map((v, i) => v - MIDDLE[i]), far = Math.hypot(...d);
  return { camera: { t, at, ...rest }, focus: MIDDLE.map((v, i) => v + (d[i] / far) * SKIN) };
};
const SHOTS = [
  { t: 0, at: [0.8, 0.45, 8.3], look: [0, 0.05, 0], fov: 32, roll: 0, shift: [0, 0], tallShift: [0, 0.03], tallFov: 1.02, rest: true, opening: 0.016 },
  { t: 0.3, at: [1.0, 0.45, 8.0], look: [0, 0.05, 0], fov: 32, opening: 0.016 },
  { t: 0.58, at: beforeEye(1.62), look: beforeEye(-0.06), fov: 25, roll: -2, tallFov: 0.62, tallShift: [0, 0], rest: true, opening: 0.03 },
  { t: 0.92, at: beforeEye(1.5, [0.1, 0.03, -0.12]), look: beforeEye(-0.06), fov: 25, roll: 1, tallFov: 0.62, tallShift: [0, 0], opening: 0.03 },
  { t: 1.2, at: [-1.8, 0.4, 8.8], look: [0, 0.1, 0], fov: 32, roll: 0, shift: [0.19, 0], tallShift: [0, 0.08], tallFov: 1.16, rest: true, opening: 0.014 },
  { t: 1.54, at: [-2.3, 0.4, 8.6], look: [0, 0.1, 0], fov: 32, shift: [0.19, 0], tallShift: [0, 0.08], tallFov: 1.16, opening: 0.014 },
  // once round him, never nearer than his open wings are wide
  { t: 1.76, at: [-7.0, 0.9, 1.6], look: [0, 0.3, 0], fov: 30, roll: 3, shift: [0, 0], tallShift: [0, 0], tallFov: 1, opening: 0.02 },
  { t: 1.87, at: [-5.4, 0.9, -5.3], look: [0, 0.25, 0], fov: 31, roll: 1, opening: 0.02 },
  { t: 1.98, at: [0.6, 0.8, -7.9], look: [0, 0.2, 0], fov: 32, roll: 0, opening: 0.02 },
  { t: 2.09, at: [5.7, 0.9, -5.3], look: [0, 0.2, 0], fov: 32, roll: -2, opening: 0.02 },
  { t: 2.2, at: [7.2, 0.9, -0.4], look: [0, 0.2, 0], fov: 32, roll: -3, shift: [0, 0], opening: 0.02 },
  { t: 2.31, at: [5.9, 0.7, 5.5], look: [0, 0.15, 0], fov: 33, roll: -1, shift: [0.1, 0], opening: 0.016 },
  { t: 2.42, at: [1.3, 0.35, 8.4], look: [0, 0.15, 0], fov: 33, roll: 0, shift: [0.2, 0], tallShift: [0, 0], tallFov: 1.05, rest: true, opening: 0.012 },
  { t: 2.6, at: [1.2, 0.35, 8.25], look: [0, 0.15, 0], fov: 33, roll: 0, shift: [0.2, 0], tallShift: [0, 0], tallFov: 1.05, opening: 0.012 },
].map(({ opening, ...key }) => ({ ...shot(key), opening }));

export default {
  id: 'mitthu', name: 'Mitthu', early: 0.1, late: 0,
  world: { top: '#e63a90', low: '#b81467', ink: '#fff3e0', accent: '#12e0b0', light: false },
  stills: [0.1, 0.75, 1.4, 1.98, 2.52],
  camera: [
    { t: -0.78, at: [78, -25, 80], look: [30, -8, 30], fov: 44, roll: -5 },
    { t: -0.48, at: [44, -13, 50], look: [8, -1, 10], fov: 40, roll: 3 },
    { t: -0.2, at: [15, -3.5, 26], look: [0, 0, 0], fov: 35, roll: 0 },
    ...SHOTS.map((s) => s.camera),
  ],
  suit: [
    { t: -0.78, at: [73.9, -24.5, 78.4], turn: [-136, 62, 10], size: 0.62, pose: 'chase', lamps: 7 },
    { t: -0.48, at: [38.2, -12.7, 47.3], turn: [-138, 60, -8], size: 0.62, pose: 'fly' },
    { t: -0.2, at: [11.8, -3.0, 20.4], turn: [-150, 50, 6], size: 0.62, pose: 'chase' },
    { t: -0.05, at: [6.2, 1.5, 4.2], turn: [-150, 20, 6], size: 0.6, pose: 'fly' },
    { t: 0.12, at: [3.3, 1.2, -1.6], turn: [-150, 0, 6], size: 0.6, pose: 'float' },
    { t: 1.1, at: [3.9, 1.3, -1.4], turn: [-140, 0, -4], size: 0.6, pose: 'wave' },
    { t: 1.56, at: [3.8, 1.5, -1.0], turn: [-150, 0, 4], size: 0.6, pose: 'wave' },
    // he rises over the bird's head, out of the way of the lens that goes round
    { t: 1.86, at: [2.4, 3.6, -0.8], turn: [-160, 0, 0], size: 0.6, pose: 'float' },
    { t: 2.2, at: [2.0, 3.5, -1.2], turn: [-170, 0, 0], size: 0.6, pose: 'float' },
    { t: 2.42, at: [1.65, 1.45, -1.2], turn: [-170, 10, 0], size: 0.6, pose: 'wave', rest: true },
    { t: 2.6, at: [1.7, 1.55, -1.1], turn: [-180, 30, 6], size: 0.6, pose: 'fly' },
  ],
  spark: [
    { t: -0.78, at: [70.5, -22.9, 75.0], power: 1.2, big: 0.07 },
    { t: -0.48, at: [35.1, -10.9, 43.5], power: 1.2, big: 0.07 },
    { t: -0.2, at: [11.9, -2.1, 15.7], power: 1.2, big: 0.06 },
    { t: 0.12, at: [-3.4, 2.5, -1.5], power: 1, big: 0.05 },
    { t: 1.0, at: [-3.6, 2.4, -0.6], power: 0.9, big: 0.05 },
    { t: 1.56, at: [-3.2, 2.5, -1.2], power: 0.9, big: 0.05 },
    { t: 2.0, at: [-1.0, 3.0, 1.6], power: 0.9, big: 0.05 },
    { t: 2.42, at: [0.4, 2.7, 4.6], power: 1.1, big: 0.05 },
    { t: 2.6, at: [1.4, 3.2, 9.5], power: 1.3, big: 0.06 },
  ],
  air: [
    { t: -0.78, sun: [0.3, 0.7, 0.65], sunTint: '#fff4e6', sunPower: 3.2, room: 26, dust: 0.6 },
    { t: 0, sun: [0.44, 0.66, 0.62], sunTint: '#fff4e6', sunPower: 3.0, room: 24, dust: 0.7 },
  ],
  lens: [
    { t: -0.78, focus: 'suit', opening: 0.012, blur: 0.02 },
    { t: -0.3, focus: 'suit', opening: 0.012, blur: 0.02 },
    ...SHOTS.map(({ camera, focus, opening }) => ({ t: camera.t, focus, opening, blur: 0.028 })),
  ],
  words: [
    { at: [1.12, 1.6], in: 0.16, out: 0.14, place: 'bl', phone: 'b', enter: 'up', leave: 'fade', parts: [['title', 'The Hindi\nyour family\nreally speaks.'], ['small', APP.facts]], set: (k, el) => dress(el, { '.title': 'font-size: clamp(34px, 4.6vw, 84px)', '.small': 'max-width: 30ch' }) },
    { at: [1.2, 1.58], in: 0.1, out: 0.1, place: 'tl', phone: 'tl', enter: 'fade', leave: 'fade', parts: [['label', SAYINGS.hello.roman], ['say', SAYINGS.hello.english]], set: (k, el, ctx) => stage?.hang(el, 'hello', ctx) },
    { at: [2.44, 2.82], in: 0.08, out: 0.08, place: 'tl', phone: 'tl', enter: 'fade', leave: 'fade', parts: [['label', SAYINGS.again.roman], ['say', SAYINGS.again.english]], set: (k, el, ctx) => stage?.hang(el, 'again', ctx) },
    { at: [2.4, 2.82], in: 0.14, out: 0.1, place: 'bl', phone: 'b', enter: 'up', leave: 'fade', parts: [['actions', [{ label: 'Meet Mitthu', page: 'mitthu' }, { label: 'His Instagram', href: `https://instagram.com/${APP.insta}`, quiet: true }]]] },
  ],
  marks: [
    { at: [1.64, 1.9], on: OTHER_EYE, side: 'r', reach: 120, lines: (ctx, live) => [`his eyes are ${live.acting.state.off.toFixed(1)}° off the lens`, 'they follow your pointer'] },
    { at: [1.9, 2.14], on: (out, ctx, live) => live.place(WING_TIP, out), side: 'r', reach: 56, lines: (ctx, live) => [`wings ${Math.round(live.acting.state.open * 100)}% open`, `${live.span(ctx).toFixed(2)} of the screen wide`] },
  ],

  async build({ renderer, stock, small, calm, one }) {
    const room = createRoom({ stock, small, studio: { top: 3.2, side: 1.8, amb: '#8a5a70' }, key: '#fff4e6', keyPower: 2.8, from: [4.4, 6.6, 6.2], rows: [
      { text: 'Mitthu', high: 3.4, at: [0, 0.2, -7.4], glide: [7, -17], over: [-0.05, 1.12], color: '#12e0b0', speed: 0.04 },
      { text: 'नमस्ते  आप कैसे हैं?  फिर मिलेंगे!', high: 1.7, at: [0, 2.3, -12], glide: [-13, 13], over: [-0.1, 2.9], color: '#f4579f', font: HINDI, weight: 700, tracking: 0, speed: 0.08 },
      { text: 'अ आ इ ई उ ऊ ए ऐ ओ औ', high: 1.0, at: [0, -4.6, -15], glide: [12, -8], over: [-0.1, 2.9], color: '#cf1f78', font: HINDI, weight: 700, tracking: 0, speed: 0.1 },
    ] });
    const bird = await createMitthu(renderer, { most: small ? 900 : 1200, frame: one.turn, small }), acting = createActing({ bird, brain: new Brain({ calm, random: rng(11) }), calm });
    const speech = createSpeech({ small }), perch = createPerch({ top: FLOOR });
    // what he asks whoever stands in front of him, in giant letters there. Only a lens behind him sees it
    const asked = createLettering(SAYINGS.how.pieces.join(''), { high: 3, color: '#12e0b0', font: HINDI, weight: 700, tracking: 0 });
    asked.mesh.position.fromArray(BEHIND.at);
    asked.mesh.rotation.y = Math.PI;
    asked.mesh.renderOrder = -1;
    room.scene.add(room.light(perch.g), acting.root, speech.g, asked.mesh);

    const mouth = new THREE.Vector3(), toward = new THREE.Vector3(), tip = new THREE.Vector3(), other = new THREE.Vector3(), anchor = new THREE.Vector3(), reach = new THREE.Sphere(new THREE.Vector3(), 1.2 * UNIT), hit = new THREE.Vector3(), ray = new THREE.Ray();
    const hello = { out: 0, home: new THREE.Vector3(...HELLO), turn: 0.06, shown: 1 }, again = { out: 0, home: new THREE.Vector3(...AGAIN), turn: 0.1, shown: 1 };
    const touching = (ctx) => {
      if (acting.state.air > 0 || ctx.ptr.awake < 0.05) return false;
      // his head and his body are two balls for the pointer
      for (const [x, y, z, r] of [[0, 2.26, 0, 1.15], [0, 1.0, 0, 0.9]]) {
        bird.spot([x, y, z], reach.center);
        reach.radius = r * UNIT;
        if (ray.set(ctx.camera.position, ctx.ptr.ray).intersectSphere(reach, hit)) return true;
      }
      return false;
    };
    return (stage = {
      scene: room.scene, acting,
      // a place on him, given in his own units, in the chapter's space
      place: (own, out) => bird.spot(own, out).applyMatrix4(one.inverse),
      // how much of the screen his open wings span
      span(ctx) { bird.spot([1.95, 1.5, 0], tip).project(ctx.camera); bird.spot([-1.95, 1.5, 0], other).project(ctx.camera); return Math.abs(tip.x - other.x) / 2; },
      set(c, ctx) {
        room.set(c, ctx);
        bird.g.visible = c > SEEN[0] && c < SEEN[1];
        asked.u.amount.value = during(c, ...BEHIND.shown);
        asked.mesh.visible = asked.u.amount.value > 0;
        asked.mesh.position.x = BEHIND.at[0] + lerp(...BEHIND.glide, seg(c, ...BEHIND.over)) + Math.sin(ctx.t * 0.2) * 0.3;
        acting.set(c, ctx, one);
        perch.set(c, ctx, acting.state);
        // the sound goes from his beak toward whoever looks at him
        bird.spot(MOUTH, mouth).applyMatrix4(one.inverse);
        toward.copy(ctx.camera.position).applyMatrix4(one.inverse);
        hello.home.fromArray(ctx.tall ? HELLO_TALL : HELLO);
        again.home.fromArray(ctx.tall ? AGAIN_TALL : AGAIN);
        hello.out = seg(c, WHEN.talk[0] + 0.02, WHEN.talk[0] + 0.24);
        hello.shown = 1 - smooth(seg(c, WHEN.talk[1], WHEN.talk[1] + 0.1));
        again.out = seg(c, ...WHEN.again);
        again.shown = 1 - smooth(seg(c, 2.78, 2.88));
        speech.set({ t: ctx.t, talk: Math.max(acting.state.talk, seg(c, WHEN.again[0] - 0.02, WHEN.again[0] + 0.04) * (1 - seg(c, WHEN.again[1] + 0.02, WHEN.again[1] + 0.12))), mouth, toward, hello, again });
      },
      // the English under a Hindi word: real text, hung on the word in the scene
      hang(el, name, ctx) {
        dress(el, { self: 'left: 0; top: 0; gap: 2px; align-items: flex-start; text-align: left', '.say': 'font-size: clamp(28px, 3vw, 52px); line-height: 1' });
        const word = speech.words[name];
        word.g.localToWorld(anchor.set(-word.wide / 2, -word.high * 0.95, 0)).project(ctx.camera);
        el.style.transform = `translate(${(((anchor.x + 1) * ctx.W) / 2).toFixed(1)}px, ${(((1 - anchor.y) * ctx.H) / 2).toFixed(1)}px)`;
      },
      press(ctx) { if (!touching(ctx)) return false; acting.poke(); speech.pop(ctx.t); return true; },
      over: (ctx) => touching(ctx),
    });
  },
};
