// ContextBridge. Sideways out of the indigo world into a yellow one, where one long suspension bridge runs from edge to edge and beyond.
// The lens travels along it, low and near: a chat leaves one AI's screen at one tower as small lit capsules and lands on another AI's screen at the other.
import { APPS } from '../../data.js';
import * as THREE from 'three';
import { createRoom } from '../engine/room.js';
import { painted } from '../../lib/painted.js';
import { drift } from '../engine/clock.js';
import { STARTED, CARRIED } from '../../lib/apps/devices.js';
import { createBridge, cableHeight, RAIL, SPAN } from './contextbridge/bridge.js';
import { createCapsules, ENDS } from './contextbridge/capsules.js';
import { bubblesOf, createPanel, PANEL } from './contextbridge/panels.js';

const APP = APPS.find((app) => app.id === 'contextbridge');
const OFF = -6; // the bridge's middle, left of the room's middle, so that the road ends at the far tower
const B = (x, y, z) => [x + OFF, y, z]; // a place on the bridge, in the room's measure
const onCable = (x, lift = 0.25) => B(x, cableHeight(x) + lift, SPAN.wide + 0.1);
const FLOOR = -8.5, PUSH_A_SCREEN = 2.2; // how far one screen of scroll carries the capsules
const TALK = [...STARTED.talk, ...CARRIED.talk.slice(0, 3)], LINES = TALK.map(([, line]) => line); // the lines that cross, in the order they are said
const SCREEN = { from: ENDS.from + 0.6, to: ENDS.to - 0.6, turn: 0.2 }; // where the two screens stand, and how far each faces the lens
const SEAT = B(SCREEN.to + 0.5, PANEL.foot + PANEL.high + 0.9, PANEL.z); // on top of the far screen
const PLUCK = 0.03; // how hard a passing capsule rings the string over it

const BANKS = { high: 3, low: 4 };

// kept as it always was: its numbers go to the card as they are, and it is not sharpened at a slant
const mistPicture = () => Object.assign(painted(256, 64, (c) => {
  const fade = c.createRadialGradient(128, 32, 2, 128, 32, 128);
  fade.addColorStop(0, 'rgba(255,248,214,0.9)'); fade.addColorStop(0.5, 'rgba(255,244,200,0.35)'); fade.addColorStop(1, 'rgba(255,244,200,0)');
  c.setTransform(1, 0, 0, 0.25, 0, 24);
  c.fillStyle = fade; c.fillRect(0, -96, 256, 256);
}, { color: false }), { anisotropy: 1 });

function createMist() {
  const g = new THREE.Group(), map = mistPicture();
  const banks = Array.from({ length: BANKS.high + BANKS.low }, (_, i) => {
    const bank = new THREE.Mesh(new THREE.PlaneGeometry(26, 5), new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, opacity: 0.5, toneMapped: false }));
    // some stand behind the truss, the rest lie deep under the road, where the way out goes
    if (i < BANKS.high) bank.position.set(OFF + (i % 3 - 1) * 7, -1.9 - i * 0.8, -1.5 - i * 2.2); else bank.position.set(OFF + (i % 3 - 1) * 7, -4.6 - (i % 4) * 0.9, 1.6 - (i - BANKS.high) * 1.4);
    g.add(bank);
    return { bank, x: bank.position.x };
  });
  return { g, set(t) { banks.forEach(({ bank, x }, i) => { bank.position.x = x + drift(t * 0.12, i) * 4; bank.material.opacity = 0.42 + 0.14 * drift(t * 0.3, i + 9); }); } };
}

export default {
  id: 'contextbridge', name: 'ContextBridge', early: 0.1, late: 0.4,
  world: { top: '#f7cf4c', low: '#e8b21a', ink: '#14110a', accent: '#14110a', light: true },
  stills: [0.3, 1.05, 1.75],
  camera: [
    // out to the side until both worlds hang there, the indigo one leaving on the left, then in along the bridge
    { t: -0.66, at: [20, 16, 160], look: [-55, 2, 38], fov: 52, roll: -4, shift: [0, 0], tallShift: [0, 0], tallFov: 1.3 },
    { t: -0.3, at: [-34, 5, 52], look: [-7, 0.5, 0], fov: 44, roll: 3, tallFov: 1.15 },
    { t: 0, at: B(-3.2, -1.35, 8.8), look: B(-4.5, 1.9, 0), fov: 38, roll: 0, tallShift: [0, -0.08], tallFov: 1, rest: true },
    { t: 0.45, at: B(-2.6, -1.25, 8.5), look: B(-3.9, 1.8, 0), fov: 38, roll: 0, tallShift: [0, -0.08], tallFov: 1 },
    // close along the girder at the middle, where the cable comes down to the road
    { t: 1.05, at: B(0, -0.5, 5.3), look: B(0.3, 0.55, 0), fov: 36, roll: 0, tallShift: [0, 0.12], tallFov: 0.86 },
    { t: 1.62, at: B(3.2, -1.25, 8.4), look: B(4.4, 1.8, 0), fov: 38, roll: 0, tallShift: [0, -0.08], tallFov: 1, rest: true },
    { t: 1.95, at: B(3.6, -1.3, 8.4), look: B(4.7, 1.7, 0), fov: 38, roll: 0, tallShift: [0, -0.08], tallFov: 1 },
    { t: 2.2, at: [-0.2, -2.6, 7.5], look: [-0.2, -4.2, -1], fov: 38, roll: 3, tallFov: 1 },
  ],
  suit: [
    { t: -0.66, at: [15, 14.4, 153.6], turn: [-70, 30, 8], size: 0.62, pose: 'fly', lamps: 3 },
    { t: -0.3, at: [-30, 4.6, 46.5], turn: [-60, 40, -6], size: 0.62, pose: 'chase', lamps: 3 },
    { t: -0.12, at: [-11.5, 2, 6], turn: [-80, 20, 0], size: 0.62, pose: 'fly' },
    { t: 0.08, at: B(-2.6, 1, 1.9), turn: [-110, 10, 6], size: 0.6, pose: 'fly', lamps: 4 },
    { t: 0.6, at: B(-0.4, 1.05, 1.9), turn: [-100, 6, -4], size: 0.6, pose: 'fly' },
    { t: 1.05, at: B(1.9, 1.3, -2.6), turn: [-100, 6, -4], size: 0.6, pose: 'fly' },
    { t: 1.62, at: SEAT, turn: [-170, 0, 0], size: 0.6, pose: 'sit' },
    { t: 1.98, at: SEAT, turn: [-170, 0, 0], size: 0.6, pose: 'sit' },
    { t: 2.2, at: [-0.6, -6, 3], turn: [-150, 60, 6], size: 0.6, pose: 'dive' },
  ],
  spark: [
    { t: -0.66, at: [8, 12, 140], power: 1.3, big: 0.4 },
    { t: -0.3, at: [-26, 4, 40], power: 1.3, big: 0.12 },
    { t: 0.08, at: onCable(-4.4), power: 1, big: 0.05 },
    { t: 0.6, at: onCable(-1.5), power: 1, big: 0.05 },
    { t: 1.1, at: onCable(2.2), power: 1, big: 0.05 },
    { t: 1.7, at: onCable(6.2), power: 1.1, big: 0.05 },
    { t: 2.2, at: [-0.3, -5.2, 2], power: 1.2, big: 0.06 },
  ],
  air: [
    { t: -0.5, sun: [-0.5, 0.7, 0.6], sunTint: '#ffffff', sunPower: 3.2, room: 60, dust: 0.5 },
    { t: 0, sun: [-0.5, 0.7, 0.6], sunTint: '#ffffff', sunPower: 3.2, room: 26, dust: 0.6 },
  ],
  lens: [
    { t: -0.66, focus: 'suit', opening: 0.003, blur: 0.02 },
    { t: 0, focus: B(-5, 0, 1), opening: 0.007, blur: 0.02 },
    { t: 1.05, focus: B(0.2, 0, 1), opening: 0.008, blur: 0.02 },
    { t: 1.6, focus: B(4.6, 0, 1), opening: 0.007, blur: 0.02 },
    { t: 2.02, focus: B(4.6, 0, 1), opening: 0.007, blur: 0.02 },
    { t: 2.2, focus: 'suit', opening: 0.004, blur: 0.02 },
  ],
  words: [
    { at: [0.05, 0.6], place: 'tr', phone: 't', enter: 'right', leave: 'left', className: 'contextbridge-line', parts: [['title', 'Start in\none AI.']] },
    { at: [1.5, 2.04], place: 'tl', phone: 't', enter: 'right', leave: 'up', className: 'contextbridge-line', parts: [['title', 'Finish in\nanother.'], ['small', APP.facts.replace('. ', '.\n')], ['actions', [{ label: 'Visit contextbridge.in', href: APP.url }, { label: 'How I built it', page: 'contextbridge', quiet: true }]]] },
  ],
  marks: [
    { at: [0.72, 1.36], side: 'r', reach: 64, phone: true, on: (out) => out.set(...onCable(1.5, -0.2)), lines: (ctx, live) => [`${live.hangers} hangers`, 'draw across them'] },
    { at: [1.56, 2.0], side: 'l', reach: 48, on: (out) => out.set(...B(SCREEN.to - PANEL.wide / 2, PANEL.foot + 0.4, PANEL.z)), lines: (ctx, live) => [`${live.capsules.carried} carried across`, 'since you came in'] },
  ],

  async build({ stock, small }) {
    if (!document.querySelector('link[href$="contextbridge.css"]')) document.head.append(Object.assign(document.createElement('link'), { rel: 'stylesheet', href: new URL('./contextbridge.css', import.meta.url).href }));
    const room = createRoom({ stock, small, reach: 13, from: [-5 + OFF, 10, 6.5], keyPower: 3.1, shadow: 0.6,
      rows: [{ text: 'ContextBridge', high: 3.1, at: [OFF + 1, 4.2, -7.2], glide: [2.5, -2.5], over: [0, 2.2], color: '#dc8f00' }] });
    room.sun.target.position.x = OFF;
    const bridge = createBridge(), capsules = createCapsules({ lines: LINES, from: STARTED.color, to: CARRIED.color, rise: PANEL.foot - RAIL.y }), mist = createMist();
    const bubbles = bubblesOf(TALK), sent = createPanel({ ...STARTED, bubbles, shown: [2, 3, 4], x: SCREEN.from, turn: SCREEN.turn, paint: bridge.paint, steel: bridge.steel }), got = createPanel({ ...CARRIED, bubbles, shown: [4, 5, 6], x: SCREEN.to, turn: -SCREEN.turn, paint: bridge.paint, steel: bridge.steel });
    bridge.g.add(capsules.g, sent.g, got.g);
    bridge.g.position.x = OFF;
    // the bridge's shadow, on a floor that is not there otherwise
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(90, 50).rotateX(-Math.PI / 2), new THREE.ShadowMaterial({ color: '#7a4a00', opacity: 0.34 }));
    floor.position.set(OFF, FLOOR, -4);
    room.scene.add(room.light(bridge.g), floor, mist.g);
    floor.receiveShadow = true;
    return {
      scene: room.scene, hangers: bridge.hangers, capsules,
      set(c, ctx) {
        room.set(c, ctx);
        bridge.set(ctx);
        capsules.set(ctx.t, c * PUSH_A_SCREEN, ctx.dt);
        for (const cap of capsules.all) bridge.pluckAt(cap.x, PLUCK);
        sent.set(capsules.out); got.set(capsules.in);
        mist.set(ctx.t);
      },
      // a press rings the strings under the hand
      press(ctx) { bridge.pluckNear(ctx.ptr.x); return true; },
    };
  },
};
