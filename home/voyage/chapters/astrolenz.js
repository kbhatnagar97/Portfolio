// Astrolenz. Up out of Hapnin's cream world into an indigo one, where a brass armillary sphere holds today's real sky:
// the planets stand on the zodiac band where they stand this minute. The lens goes in past the turning rings, along the engraved degrees, and out again.
import { APPS } from '../../data.js';
import { createRoom } from '../engine/room.js';
import * as THREE from 'three';
import { createSpring, drift } from '../engine/clock.js';
import { reading } from './astrolenz/ephemeris.js';
import { createInstrument, place } from './astrolenz/instrument.js';
import { STAR_COUNT } from './astrolenz/globe.js';

const APP = APPS.find((app) => app.id === 'astrolenz');
const NOW = reading(new Date());
const RAD = Math.PI / 180;
const CLOSE_UP = { at: 1.45, degrees: -42 }; // the moment the lens is nearest, and where round the instrument that is
const TURN_A_SCREEN = -0.5; // how far the cage turns while one screen is scrolled, in radians
const DAY = 86400000;
const says = (id) => { const r = NOW[id]; return `${Math.floor(r.deg)}° in ${r.name}`; };
// how far the Moon goes in a day, worked out from where it will be tomorrow
const moonADay = (((reading(new Date(Date.now() + DAY)).moon.lon - NOW.moon.lon) % 360) + 360) % 360;
const HAPNIN = [0, -146.5, 30]; // the middle of the world below, in this chapter's measure
const SUIT_SPOT = [-1.1, -1.25, 3.5];
const SIGNS = { color: '#30288c', font: 'Instrument Serif', style: 'italic', weight: 400, tracking: 0.02 }; // the twelve signs, written small and far behind the name

export default {
  id: 'astrolenz', name: 'Astrolenz', early: 0.1, late: 0.4,
  world: { top: '#1b1548', low: '#0b0820', ink: '#f4e9c8', accent: '#e9b949', light: false },
  stills: [0.3, 1.45, 2.3],
  camera: [
    // up and back out of the cream world, until both worlds hang in the sky, then into the indigo one
    { t: -0.88, at: [8, -132, 72], look: [0, -124, 20], fov: 40, roll: 3, shift: [0, 0], tallShift: [0, 0], tallFov: 1 },
    { t: -0.56, at: [64, -78, 215], look: [0, -73, 15], fov: 56, roll: 5, tallFov: 1.25 },
    { t: -0.27, at: [30, -22, 108], look: [0, -3, 0], fov: 44, roll: -3, tallFov: 1.1 },
    { t: 0, at: [0.4, 0.6, 11.3], look: [0, 0, 0], fov: 32, roll: 0, shift: [0.17, 0], tallShift: [0, 0.12], tallFov: 1.12, rest: true },
    { t: 0.5, at: [0.1, 0.7, 10.9], look: [0, 0, 0], fov: 32, roll: 0, shift: [0.17, 0], tallShift: [0, 0.12], tallFov: 1.12 },
    // in past the turning rings to the band, and along its degrees to where Mars stands
    { t: 0.95, at: place(-80, 5.4, 1.7), look: place(-45, 2.0, 0.3), fov: 30, roll: -3, shift: [0, 0], tallShift: [0, 0], tallFov: 0.9 },
    { t: 1.22, at: place(-68, 4.3, 0.85), look: place(-50, 2.3, 0.3), fov: 30, roll: -4, tallShift: [-0.22, 0], tallFov: 0.72 },
    { t: 1.45, at: place(-55, 4.25, 0.8), look: place(-43, 2.3, 0.34), fov: 30, roll: -3, tallShift: [-0.22, 0], tallFov: 0.72, rest: true },
    { t: 1.62, at: place(-49, 4.2, 0.82), look: place(-40, 2.3, 0.36), fov: 30, roll: -2, tallShift: [-0.22, 0], tallFov: 0.72 },
    { t: 1.85, at: place(-28, 3.9, 1.55), look: place(-48, 1.9, 0.3), fov: 30, roll: 3, shift: [0, 0], tallShift: [0, 0], tallFov: 0.9 },
    // out again to see it whole, on one half of the screen
    { t: 2.25, at: [-0.4, 0.5, 10.2], look: [0, 0, 0], fov: 33, roll: 0, shift: [0.2, 0], tallShift: [0, 0.13], tallFov: 1.05, rest: true },
    { t: 2.55, at: [-0.2, 0.4, 10], look: [0, 0, 0], fov: 33, roll: 0, shift: [0.2, 0], tallShift: [0, 0.13], tallFov: 1.05 },
    { t: 2.8, at: [2.8, 0.1, 7.9], look: [4.3, -0.1, -0.3], fov: 38, roll: 3, shift: [0, 0], tallShift: [0, 0], tallFov: 1 },
  ],
  suit: [
    { t: -0.95, at: [1.6, -141.2, 30.4], turn: [180, 20, 8], size: 0.62, pose: 'fly', lamps: 2 },
    { t: -0.82, at: [2.5, -122, 27], turn: [190, 16, 2], size: 3, pose: 'fly', lamps: 2 },
    { t: -0.56, at: [5, -78, 22], turn: [200, 10, -6], size: 3.4, pose: 'fly', lamps: 2 },
    { t: -0.14, at: [6.5, -3, 38], turn: [185, 40, 6], size: 1.0, pose: 'chase', lamps: 3 },
    // he hangs before the lower rings, nearer to the lens than the instrument, where both a wide and a tall screen still hold him
    { t: -0.03, at: SUIT_SPOT, turn: [-150, 0, 6], size: 0.5, pose: 'float', lamps: 3 },
    { t: 0.9, at: [-1.25, -1.1, 3.6], turn: [-140, 4, -4], size: 0.5, pose: 'reach' },
    { t: 2.3, at: [-1.15, -0.4, 3.6], turn: [-150, 0, 4], size: 0.5, pose: 'float' },
    { t: 2.55, at: [2.6, -1.7, 4.6], turn: [-110, 20, 6], size: 0.5, pose: 'fly' },
    { t: 2.8, at: [7.5, 0.6, 1.2], turn: [-90, 50, 8], size: 0.62, pose: 'fly' },
  ],
  spark: [
    { t: -0.95, at: [1.2, -138, 30], power: 1.2, big: 0.07 },
    { t: -0.56, at: [3, -62, 18], power: 1.5, big: 0.5 },
    { t: -0.14, at: [4.5, -0.5, 30], power: 1.3, big: 0.1 },
    { t: 0.12, at: [-3.9, 2.6, 1.2], power: 1, big: 0.05 },
    { t: 1.0, at: place(-60, 3.2, 1.3), power: 1, big: 0.04 },
    { t: 1.45, at: place(-36, 2.9, 1.05), power: 1.1, big: 0.03 },
    { t: 2.25, at: [3.4, 1.9, 1.6], power: 1, big: 0.05 },
    { t: 2.8, at: [10, 0.4, 0.5], power: 1.3, big: 0.07 },
  ],
  air: [
    { t: -0.6, sun: [-0.5, 0.6, 0.6], sunTint: '#ffffff', sunPower: 3.2, room: 60, dust: 0.5 },
    { t: 0, sun: [-0.5, 0.7, 0.6], sunTint: '#ffffff', sunPower: 3.2, room: 26, dust: 0.6 },
  ],
  lens: [
    { t: -0.9, focus: 'suit', opening: 0.004, blur: 0.02 },
    { t: -0.5, focus: HAPNIN, opening: 0.001, blur: 0.01 },
    { t: 0, focus: [0, 0, 1.2], opening: 0.006, blur: 0.02 },
    { t: 0.95, focus: place(-44, 2.42, 0.2), opening: 0.014, blur: 0.025 },
    { t: 1.45, focus: place(-43, 2.3, 0.3), opening: 0.016, blur: 0.03 },
    { t: 1.85, focus: place(-45, 2.2, 0.3), opening: 0.014, blur: 0.025 },
    { t: 2.25, focus: [0, 0, 1.2], opening: 0.006, blur: 0.02 },
  ],
  words: [
    { at: [0.06, 0.68], place: 'l', phone: 'b', enter: 'up', leave: 'up', className: 'astrolenz-line', parts: [['title', 'An astrologer\nthat shows\nits work.']] },
    { at: [2.0, 2.7], place: 'l', phone: 'b', enter: 'up', leave: 'left', parts: [['say', 'A real birth chart,\nboth palms, and an AI\nyou can ask.'], ['actions', [{ label: 'Visit astrolenz.com', href: APP.url }, { label: 'How I built it', page: 'astrolenz', quiet: true }]]] },
  ],
  marks: [
    { at: [1.27, 1.74], side: 'r', reach: 60, phone: true, on: (out, ctx, live) => out.copy(live.body.mars.at), lines: () => [`Mars ${says('mars')}`, 'where it stands today'] },
    { at: [2.08, 2.66], side: 'l', reach: 150, on: (out, ctx, live) => out.copy(live.body.moon.at), lines: () => [`Moon ${says('moon')}`, `${moonADay.toFixed(1)}° further tomorrow`] },
    { at: [2.14, 2.66], side: 'r', reach: 80, on: (out, ctx, live) => out.copy(live.pole), lines: (ctx, live) => [`${live.stars} stars`, 'in their real places'] },
  ],

  async build({ stock, small }) {
    if (!document.querySelector('link[href$="astrolenz.css"]')) document.head.append(Object.assign(document.createElement('link'), { rel: 'stylesheet', href: new URL('./astrolenz.css', import.meta.url).href }));
    const room = createRoom({ stock, small, reach: 3.7, from: [-3.5, 7, 5.5], keyPower: 3, shadow: 0.62, power: 1.35, studio: { top: 5.2, side: 2.8, amb: '#4a4470', warm: '#fff0d8', cool: '#cdd8ff' },
      rows: [{ text: 'Astrolenz', high: 3.3, at: [0, 0.2, -7.4], glide: [5.5, -5.5], over: [0, 2.8], color: '#4338b4' },
        { text: 'Aries   Taurus   Gemini   Cancer   Leo   Virgo', high: 0.8, at: [0, 4.3, -13], glide: [-7, 7], over: [0, 2.8], speed: 0.09, ...SIGNS },
        { text: 'Libra   Scorpio   Sagittarius   Capricorn   Aquarius   Pisces', high: 0.8, at: [0, -4.4, -13], glide: [9, -9], over: [0, 2.8], speed: 0.07, ...SIGNS }] });
    const instrument = createInstrument({ small, readings: NOW, clear: 'mars' });
    room.scene.add(room.light(instrument.root));
    const body = Object.fromEntries(instrument.bodies.map((b) => [b.id, b])), gyro = createSpring({ hertz: 0.55, damping: 0.3, eager: 0.6, size: 2 }), goal = [0, 0], pole = new THREE.Vector3();
    const facing = CLOSE_UP.degrees * RAD - NOW.mars.lon * RAD; // the turn that brings Mars to the lens
    let flick = 0;
    const onGlobe = (ctx) => ctx.ptr.over([instrument.globe.glass], ctx.camera);
    const live = {
      scene: room.scene, body, pole, stars: STAR_COUNT,
      set(c, ctx) {
        const { t, dt, ptr } = ctx;
        room.set(c, ctx);
        // the gimbals follow the hand as a gyroscope does: late, and swinging past
        flick *= Math.exp(-dt * 0.5);
        goal[0] = 0.5 + t * 0.06 + flick + ptr.sx * 1.3 * ptr.awake;
        goal[1] = 0.45 * Math.sin(t * 0.21) - ptr.sy * 0.9 * ptr.awake;
        const [swing, tip] = gyro.step(goal, dt);
        instrument.set({ turn: facing + TURN_A_SCREEN * (c - CLOSE_UP.at) + drift(t * 0.4, 3) * 0.05, swing, tip, spin: t * 0.11, t });
        for (const b of instrument.bodies) instrument.whereIs(b, ctx.inverse);
        instrument.globe.glass.getWorldPosition(pole).applyMatrix4(ctx.inverse);
        pole.y += instrument.globe.radius * 0.8;
      },
      // a press on the globe sets it spinning
      press(ctx) { if (!onGlobe(ctx)) return false; flick += 2.6; return true; },
      over: (ctx) => !!onGlobe(ctx),
    };
    return live;
  },
};
