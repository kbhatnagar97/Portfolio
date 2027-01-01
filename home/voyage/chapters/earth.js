// OrbitalSpace. The spark strikes a drop of molten rock, a ring of light rolls out past us, and the drop cools into the Earth.
// We come down into orbit at sunrise, the app's layers sweep over the globe, and at the end the globe opens into a paper map with Hapnin's cities pinned on it.
import * as THREE from 'three';
import { APPS } from '../../data.js';
import { noisePicture } from '../../lib/noise.js';
import { createLettering } from '../engine/lettering.js';
import { createTrack } from '../engine/track.js';
import { clamp, damp, during, lerp, seg, smooth, smoother } from '../engine/clock.js';
import { RADIUS, createGlobe } from './earth/globe.js';
import { createBlast } from './earth/blast.js';
import { createGlare } from './earth/glare.js';
import { createArcs } from './earth/arcs.js';
import { createPins } from './earth/pins.js';
import { CITIES, QUAKES, LINKS, HAPNIN_CITIES, DIVE_INTO, MIDDLE } from './earth/places.js';

const APP = APPS.find((a) => a.id === 'orbitalspace');
const RAD = Math.PI / 180, KM = 6371 / RADIUS;
const SUN = new THREE.Vector3(0.8, 0.28, 0.53).normalize();
const STRIKE = -0.78; // the moment the spark reaches the drop
const BORN = 0.8; // the moment the Earth is whole
// the open map travels on to where Hapnin's world waits, so the dive through the paper lands inside it
const MAP_AWAY = -105.4, GOES = [3.0, 3.75];
const gone = (t) => MAP_AWAY * smoother(seg(t, ...GOES));
const along = (t, [x, y, z]) => [x, y, z + gone(t)];
// where the ring of light has come to, in the scene's measure
const front = (c) => lerp(4, 150, seg(c, STRIKE, STRIKE + 1.0) ** 1.6); // slow enough to be watched coming: it reaches the lens half a screen after the strike
const PASSED = [-0.28, -0.12]; // once it is behind the lens only its far edge is left, a thin line across the picture, so it goes out
const PASS = 9; // how deep the shell of light is as it goes through the lens, in the scene's measure
// the app's name behind the planet. A phone is too narrow for it there and would show a few cut letters, so it stands whole above the planet
const NAME = { wide: { size: 1, high: 1.2, across: [20, -17], goes: [0.78, 1.02] }, tall: { size: 0.28, high: 13.4, across: [2.6, -0.3], goes: [0.42, 0.62] } };
const SWEEPS = [1.7, 2.1, 2.5, 2.84], SWEEP = 0.3; // when each line starts across the globe, and how long it takes
// the map, once it lies open: Delhi on it, in the scene's measure from the middle of the sheet
const [, DELHI_LAT, DELHI_LON] = HAPNIN_CITIES[DIVE_INTO], DELHI = [RADIUS * (DELHI_LON - MIDDLE) * RAD, RADIUS * DELHI_LAT * RAD, RADIUS];
// the orbit at sunrise: over the night side, looking along the rim to where the sun comes up
const ORBIT = [-5.41, 4.24, -8.58], RIM = [2.2, 5.6, -3.8], RIM_MARK = [-0.05, 6.42, -2.12];
const WATCHED = { name: 'Tokyo', lat: 35.68, lon: 139.69 }; // the city one reading hangs on while the layers pass
const PAPER = { land: '#f4ebdd', sea: '#dde6e2', ink: '#1e1712', accent: '#b8402a' };

// which longitude faces us, in degrees, as the scroll goes
const facing = createTrack([{ t: -1.2, v: 20 }, { t: 0, v: 58 }, { t: 0.8, v: 76 }, { t: 1.35, v: 190 }, { t: 1.9, v: 152 }, { t: 2.9, v: 150 }], 'v', 0);

// the planet fills the screen here, so a laptop gets maps twice as fine
const mapFile = (name, small) => `home/img/earth/${name}-${small ? 2 : 4}k.webp`;

export default {
  files: (small) => ['day', 'night', 'clouds', 'height'].map((name) => mapFile(name, small)),
  id: 'earth', name: 'OrbitalSpace', early: 0.6, late: 0.55,
  stills: [0.78, 1.42, 2.3, 4.1],
  camera: [
    { t: -0.92, at: [0.5, 1.1, 96], look: [0, 0.2, 60], fov: 35, roll: 2, tallFov: 1 },
    { t: -0.62, at: [1.4, 1.9, 78], look: [0.2, 0.3, 30], fov: 34, roll: -2 },
    { t: -0.4, at: [2.0, 2.3, 66.5], look: [0.4, 0.2, 0], fov: 34, roll: -5 },
    { t: -0.2, at: [2.4, 2.0, 50], look: [0.8, 0, 0], fov: 33, roll: -1 },
    { t: 0, at: [2.6, 1.4, 31], look: [1.9, 0, 0], fov: 32, roll: 0, shift: [0, 0], tallShift: [0, 0.06], tallFov: 1 },
    { t: 0.4, at: [2.2, 1.1, 24.5], look: [1.4, -0.2, 0], fov: 32, roll: 1 },
    { t: 0.78, at: [1.2, 0.9, 21.5], look: [1.0, -0.3, 0], fov: 32, roll: 2, rest: true },
    { t: 1.08, at: [-11.0, 3.0, 4.5], look: [-1.0, 2.6, -1.0], fov: 33, roll: 6 },
    { t: 1.35, at: ORBIT, look: RIM, fov: 34, roll: 8, tallShift: [0, 0.04], tallFov: 0.9, rest: true },
    { t: 1.52, at: [-6.2, 4.2, -8.0], look: [2.0, 5.4, -3.6], fov: 34, roll: 7 },
    { t: 1.72, at: [-11.6, 2.8, 6], look: [-4, 1.5, 0], fov: 33, roll: 3 },
    { t: 1.9, at: [-7.4, 1.6, 24], look: [-5.2, 0, 0], fov: 32, roll: 0, tallShift: [-0.3, 0.1], tallFov: 1 },
    { t: 2.9, at: [-5.6, 0.9, 25.5], look: [-4.6, 0, 0], fov: 32, roll: -1, tallShift: [-0.3, 0.1], tallFov: 1 },
    { t: 3.2, at: along(3.2, [-2.2, 0.6, 30]), look: along(3.2, [-1.6, 0, 3]), fov: 33, roll: 0 },
    // while the sheet opens it also travels, so the camera is tied to it every twentieth of a screen: near enough that it covers the picture to its lower edge and the next world's rim stays behind it
    { t: 3.4, at: along(3.4, [-0.6, 1.0, 31.4]), look: along(3.4, [-0.4, 1.0, 6]), fov: 34, roll: 0, tallShift: [0, 0], tallFov: 0.56 },
    { t: 3.45, at: along(3.45, [-0.4, 1.0, 31.2]), look: along(3.45, [-0.3, 1.0, 6]), fov: 34, roll: 0 },
    { t: 3.5, at: along(3.5, [-0.25, 1.0, 31.2]), look: along(3.5, [-0.2, 1.0, 6]), fov: 34, roll: 0 },
    { t: 3.55, at: along(3.55, [-0.12, 1.0, 31.6]), look: along(3.55, [-0.1, 1.0, 6]), fov: 34, roll: 0 },
    { t: 3.62, at: along(3.62, [0, 1.0, 32.4]), look: along(3.62, [0, 1.0, RADIUS]), fov: 34, roll: 0, tallShift: [0, 0], tallFov: 0.56 },
    { t: 3.75, at: along(3.75, [0.3, -0.6, 33]), look: along(3.75, [0.1, 1.0, RADIUS]), fov: 34, roll: 0 },
    { t: 4.0, at: along(4, [1.6, -4.4, RADIUS + 9.5]), look: along(4, [0.3, 3.0, RADIUS]), fov: 34, roll: -3, tallFov: 0.64 }, // narrow enough on a phone that the sheet fills the picture to its top
    { t: 4.2, at: along(4.2, [0.9, 0.2, RADIUS + 3.6]), look: along(4.2, [DELHI[0], 3.0, RADIUS]), fov: 34, roll: -2 },
  ],
  suit: [
    { t: -0.95, at: [0.2, 0.3, 89.5], turn: [180, 62, 10], size: 0.62, pose: 'chase', lamps: 1 },
    { t: -0.62, at: [0.7, 0.4, 72], turn: [184, 58, -6], size: 0.62, pose: 'chase' },
    { t: -0.42, at: [0.9, 0.2, 62.5], turn: [176, 50, 4], size: 0.62, pose: 'chase' },
    { t: -0.3, at: [0.8, 0.3, 53.4], turn: [170, 44, 10], size: 0.62, pose: 'chase' },
    { t: -0.19, at: [1.5, 1.3, 45.6], turn: [100, 10, 70], size: 0.66, pose: 'tumble' }, // the ring has reached him and throws him back toward us
    { t: 0.08, at: [-7.6, 3.0, 9.5], turn: [-150, 0, 6], size: 1.3, pose: 'float' },
    { t: 0.8, at: [-8.0, 3.6, 7.5], turn: [-140, 4, -4], size: 1.3, pose: 'float' },
    { t: 1.08, at: [-5.2, 4.6, -2.2], turn: [-100, 0, 8], size: 0.7, pose: 'float' },
    { t: 1.2, at: [-2.1, 4.75, -6.0], turn: [-82, 4, 9], size: 0.64, pose: 'float' }, // already clear of the words when they come
    { t: 1.35, at: [-1.2, 4.65, -6.9], turn: [-70, 6, 10], size: 0.62, pose: 'reach', rest: true },
    { t: 1.68, at: [-12.2, 1.2, 5], turn: [-120, 0, 6], size: 0.8, pose: 'float' },
    { t: 1.9, at: [-6.9, -1.6, 12], turn: [-160, 0, 6], size: 0.8, pose: 'reach' },
    { t: 2.9, at: [-6.3, -1.7, 12.6], turn: [-150, 4, -4], size: 0.8, pose: 'float' },
    { t: 3.62, at: along(3.62, [-9.5, 3.4, 16]), turn: [-170, 10, 0], size: 0.9, pose: 'float' },
    { t: 4.0, at: along(4, [-0.9, 0.9, RADIUS + 3.4]), turn: [-180, 50, 10], size: 0.5, pose: 'fly' },
    { t: 4.2, at: along(4.2, [-0.5, 2.4, RADIUS + 1.3]), turn: [-180, 80, 0], size: 0.34, pose: 'dive' },
  ],
  spark: [
    { t: -0.95, at: [0, 0.4, 70], power: 1.4, big: 0.09 },
    { t: -0.82, at: [0, 0.1, 22], power: 1.8, big: 0.12 },
    { t: STRIKE, at: [0, 0, 4.2], power: 2.2, big: 0.14 },
    { t: -0.7, at: [0, 0, 4], power: 0, big: 0.1 },
    { t: -0.3, at: [-3, 1.5, 6.6], power: 0, big: 0.05 },
    { t: -0.05, at: [-8.4, 3.6, 5], power: 1, big: 0.08 },
    { t: 0.8, at: [-8.8, 5.2, -1.5], power: 1, big: 0.08 },
    { t: 1.35, at: [0.55, 5.56, -5.1], power: 1.2, big: 0.05 },
    { t: 1.65, at: [-8.5, 4, 2], power: 1, big: 0.06 },
    { t: 1.9, at: [-9.5, 2.6, 11.5], power: 1, big: 0.07 },
    { t: 2.9, at: [-8.6, 2.0, 10.5], power: 1, big: 0.07 },
    { t: 3.62, at: along(3.62, [-5, 2.4, 11]), power: 1, big: 0.07 },
    { t: 4.05, at: along(4.05, [DELHI[0], DELHI[1], RADIUS + 0.8]), power: 1.3, big: 0.03 },
    { t: 4.2, at: along(4.2, [DELHI[0], DELHI[1], RADIUS + 0.25]), power: 1.4, big: 0.02 },
  ],
  air: [
    { t: -0.9, top: '#061233', low: '#01030b', mist: '#16339a', misty: 0.24, stars: 1, ink: '#f4f1ea', accent: '#e0a33e', dust: 0.4, dustA: '#5f8dff', dustB: '#bfe0ff', room: 40, glow: 0.07, dim: 0.36, sun: SUN.toArray(), sunTint: '#fff3e2', sunPower: 3, fill: 0.45, rim: '#0a1a44', mirror: 0 },
    { t: -0.6, top: '#0a1436', low: '#02040c', misty: 0.16, sunTint: '#ffb066', sunPower: 3.4, rim: '#3a1c08', dust: 0.5, glow: 0.09 },
    { t: 0, top: '#050c26', low: '#01030a', misty: 0.1, sunTint: '#fff0dc', sunPower: 3.2, rim: '#0a1a44', dust: 0.3, glow: 0.15 },
    { t: 0.8, top: '#03071a', low: '#010207', mist: '#1a3c9c', misty: 0.1, stars: 1, sunTint: '#fff6ea', sunPower: 3.4, fill: 0.4, rim: '#12357a', dust: 0.3, room: 34, glow: 0.14, dim: 0.34 },
    { t: 1.35, top: '#02050f', low: '#010206', misty: 0.1, sunTint: '#ffe2c2', sunPower: 4.2, fill: 0.3, rim: '#8a5226', dust: 0.2, glow: 0.2, dim: 0.4 },
    { t: 1.9, top: '#030719', low: '#010207', misty: 0.18, sunTint: '#fff6ea', sunPower: 3.4, fill: 0.42, rim: '#12357a', dust: 0.22, glow: 0.14, dim: 0.34 },
    { t: 3.0, dust: 0.22, misty: 0.18, stars: 1, room: 34 },
    { t: 3.25, dust: 0.03 },
    { t: 3.8, dust: 0.03, misty: 0.05, stars: 0.6, sunTint: '#fff2e0', sunPower: 3.2, fill: 0.7, rim: '#000000', glow: 0.08, dim: 0.2 },
    { t: 4.2, dust: 0.2, room: 20, sun: [0.5, 0.75, 0.45] },
  ],
  lens: [
    { t: -0.9, focus: 'suit', opening: 0.006, blur: 0.02 },
    { t: -0.4, focus: 'suit', opening: 0.005, blur: 0.02 },
    { t: -0.12, focus: [0, 0, 0], opening: 0.003, blur: 0.02 },
    { t: 0.1, focus: [0, 0, 0], opening: 0, blur: 0.02 },
    { t: 3.7, focus: along(3.7, [0, 0, RADIUS]), opening: 0, blur: 0.02 },
    { t: 4.05, focus: along(4.05, DELHI), opening: 0.02, blur: 0.022 },
    { t: 4.2, focus: along(4.2, DELHI), opening: 0.03, blur: 0.026 },
  ],
  words: [
    { at: [1.27, 1.66], in: 0.12, place: 'tl', phone: 't', enter: 'up', leave: 'up', parts: [['label', 'OrbitalSpace'], ['say', 'The whole planet, live,\non one globe.']] },
    { at: [1.74, 2.12], place: 'l', phone: 'b', enter: 'left', leave: 'left', parts: [['label', 'Layer 1 of 3. Stratum'], ['say', 'Live temperature\nin 260 cities.']] },
    { at: [2.14, 2.52], place: 'l', phone: 'b', enter: 'left', leave: 'left', parts: [['label', 'Layer 2 of 3. Signal'], ['say', 'Every earthquake\nof magnitude 4.5 and up.']] },
    { at: [2.54, 2.9], place: 'l', phone: 'b', enter: 'left', leave: 'left', parts: [['label', 'Layer 3 of 3. Meridian'], ['say', '193 countries,\nside by side.']] },
    { at: [2.92, 3.32], place: 'bl', phone: 'b', enter: 'up', leave: 'up', parts: [['small', 'Drag the globe to turn it.'], ['actions', [{ label: 'Visit orbitalspace.in', href: APP.url }, { label: 'How I built it', page: 'orbitalspace', quiet: true }]]] },
  ],
  marks: [
    { at: [1.31, 1.62], on: RIM_MARK, side: 'r', reach: 60, lines: (ctx, live) => [`${Math.round(live.read.high * KM).toLocaleString('en')} km up`, `sun ${live.read.sunOver.toFixed(1)}° over the rim`] },
    { at: [1.95, 2.9], on: (out, ctx, live) => (live.read.citySeen ? out.copy(live.read.city) : null), side: 'r', reach: 56, lines: (ctx, live) => [WATCHED.name, live.read.citySun > 0 ? `sun ${live.read.citySun.toFixed(0)}° high` : 'night'] },
    { at: [0.7, 2.95], on: (out, ctx, live) => (live.read.touching ? out.copy(live.read.touch) : null), side: 'l', reach: 46, lines: (ctx, live) => [`${Math.abs(live.read.lat).toFixed(1)}° ${live.read.lat < 0 ? 'S' : 'N'}  ${Math.abs(live.read.lon).toFixed(1)}° ${live.read.lon < 0 ? 'W' : 'E'}`, 'under your pointer'] },
    { at: [3.85, 4.3], on: (out, ctx, live) => out.copy(live.read.delhiPin), side: 'r', reach: 60, phone: true, lines: (ctx, live) => ['Delhi', `${Math.round(live.read.overMap * KM).toLocaleString('en')} km below us`] },
  ],

  async build({ small, stock }) {
    const scene = new THREE.Scene(), noise = noisePicture();
    const map = (name, look) => stock.picture(mapFile(name, small), { wrap: true, apart: true, ...look });
    const [day, night, clouds, height] = await Promise.all([map('day'), map('night'), map('clouds', { color: false }), map('height', { color: false })]);
    const globe = createGlobe({ maps: { day, night, clouds, height }, noise, places: { cities: CITIES, quakes: QUAKES }, small, paperLand: PAPER.land, paperSea: PAPER.sea, ink: PAPER.ink, accent: PAPER.accent });
    const blast = createBlast({ small, noise }), flash = createGlare(), sunrise = createGlare(), arcs = createArcs({ cities: CITIES, links: LINKS }), pins = createPins({ cities: HAPNIN_CITIES, middle: MIDDLE, ink: PAPER.ink, accent: PAPER.accent });
    const name = createLettering('OrbitalSpace', { high: 6.2, color: '#2f7fe6', stretch: 'expanded', sharp: 420 });
    name.mesh.renderOrder = 1;
    flash.u.tint.value.set('#ffc470');
    Object.assign(sunrise.u.tight, { value: 3.2 }); Object.assign(sunrise.u.rays, { value: 0.16 });
    globe.group.add(arcs.mesh, pins.group);
    // the pins are the only things here that take ordinary light
    stock.dress(scene, { top: 3.2, side: 1.8, amb: '#8a8377', warm: '#fff0da' });
    const lamp = new THREE.DirectionalLight('#fff4e4', 2.6);
    lamp.position.set(-3, 4, 8);
    scene.add(globe.group, blast.group, flash.mesh, sunrise.mesh, name.mesh, lamp);

    const read = { high: 0, sunOver: 0, city: new THREE.Vector3(), citySeen: false, citySun: 0, touch: new THREE.Vector3(), touching: false, lat: 0, lon: 0, delhiPin: new THREE.Vector3(), overMap: 0 };
    const eye = new THREE.Vector3(), spot = new THREE.Vector3(), under = new THREE.Vector2(), far = new THREE.Vector3(), zero = new THREE.Vector3(), tint = new THREE.Color(), low = new THREE.Color('#ff7a2e'), high = new THREE.Color('#fff4e0');
    const wash = [1, 0.8, 0.52, 0];
    let dragged = 0, spin = 0, tipped = 0, own = 0, held = false, warm = 0;
    const turnable = (c) => c > 0.25 && c < 2.98;
    const touches = (ctx) => globe.under(ctx, ctx.ptr.ray, under);

    const set = (c, ctx, one) => {
      const { t, dt, camera } = ctx, born = seg(c, STRIKE, BORN), flat = smoother(seg(c, 3.0, 3.6)), paper = seg(c, 3.5, 4.0), away = gone(c);
      eye.copy(camera.position).applyMatrix4(ctx.inverse);
      const past = eye.z < away + RADIUS - 0.2 && flat > 0.99; // the camera has gone through the paper
      globe.group.visible = !past;
      scene.visible = c < 5.2;
      if (!scene.visible) return;

      // ---- the planet: how far it has formed, which way it faces, how open it lies ----
      own += dt * (turnable(c) ? 1 : 0.3);
      if (turnable(c) && ctx.ptr.down && (held || touches(ctx))) { held = true; spin = lerp(spin, (-ctx.ptr.dx * 1.5) / Math.max(dt, 0.008), 0.5); tipped = clamp(tipped + ctx.ptr.dy * 0.6, -0.5, 0.5); } else { held = false; spin = damp(spin, 0, 1.1, dt); tipped = damp(tipped, 0, 0.8, dt); }
      dragged += spin * dt;
      const settle = 1 - smooth(seg(c, 2.95, 3.35)), live = facing(c)[0] * RAD + (dragged + 0.3 * Math.sin(own * 0.012)) * settle;
      const u = globe.u, grow = smooth(seg(c, -1.8, -1.35)) * lerp(0.6, 1, smooth(seg(born, 0, 0.3)));
      u.turn.value = lerp(live, MIDDLE * RAD + Math.round((live - MIDDLE * RAD) / (Math.PI * 2)) * Math.PI * 2, 1 - settle);
      u.form.value = born;
      u.flatten.value = flat;
      u.dayLong.value = flat;
      u.ripple.value = 0.05 * flat;
      u.paper.value = paper;
      u.layers.value = during(c, 1.66, 1.7, 3.0, 3.06);
      SWEEPS.forEach((from, i) => u.scan.value.setComponent(i, lerp(-1.26, 1.26, seg(c, from, from + SWEEP))));
      globe.group.position.set(0, 0, away);
      globe.group.scale.setScalar(Math.max(0.001, grow));
      globe.group.rotation.set((0.1 + tipped) * (1 - flat), 0, 0.2 * (1 - flat));
      globe.set(ctx, SUN);

      // the place under the pointer lights up, and the globe can be turned there
      const hit = turnable(c) ? touches(ctx) : null;
      warm = damp(warm, hit && ctx.ptr.awake > 0.5 ? 1 : 0, 6, dt);
      read.touching = warm > 0.3 && !!hit;
      if (hit) {
        read.lon = ((((hit.x / RAD + 180) % 360) + 360) % 360) - 180; read.lat = hit.y / RAD;
        u.touch.value.set(Math.cos(hit.y) * Math.sin(hit.x), Math.sin(hit.y), Math.cos(hit.y) * Math.cos(hit.x));
        read.touch.set(Math.cos(hit.y) * Math.sin(hit.x - u.turn.value), Math.sin(hit.y), Math.cos(hit.y) * Math.cos(hit.x - u.turn.value)).multiplyScalar(RADIUS * 1.005).applyMatrix4(globe.group.matrix);
      }
      u.touched.value = warm * (1 - flat);

      // ---- the strike, the ring, and what is left of the river ----
      const lit = during(c, STRIKE - 0.012, STRIKE + 0.012, STRIKE + 0.02, STRIKE + 0.34);
      blast.set(ctx, { front: front(c), power: during(c, STRIKE, STRIKE + 0.04, ...PASSED), blue: smooth(seg(c, -1.8, -1.3)) * (1 - smooth(seg(c, -0.2, 0.3))), rush: ((front(c + 0.01) - front(c)) / 0.01) * ctx.speed });
      flash.set(ctx, one, zero, 26 + 60 * lit, lit * 2.4);
      // the picture warms twice: at the strike, and when the shell of light goes through the lens
      const passing = Math.exp(-(((front(c) - eye.length()) / PASS) ** 2)) * during(c, STRIKE + 0.2, STRIKE + 0.3, 0, 0.1);
      wash[3] = ctx.calm ? 0 : Math.max(lit * 0.3 * (1 - seg(c, STRIKE, STRIKE + 0.2)), passing * 0.14);
      ctx.wash = wash[3] > 0.002 ? wash : null;

      // ---- the sun, and how much of it the planet lets past ----
      const behind = spot.copy(eye).setZ(eye.z - away), reach = behind.dot(SUN), miss = reach < 0 ? far.copy(behind).addScaledVector(SUN, -reach).length() : RADIUS * 2;
      const seen = smooth(seg(miss, RADIUS * 0.992, RADIUS * 1.04)) * smooth(seg(c, 0.45, 0.8)) * (1 - smooth(seg(flat, 0, 0.3))); // the open sheet no longer hides the sun the way the ball did
      sunrise.u.tint.value.copy(tint.copy(low).lerp(high, seg(miss, RADIUS, RADIUS * 1.15)));
      sunrise.set(ctx, one, far.copy(eye).addScaledVector(SUN, 900), 900, seen * 1.1);

      // ---- the app's arcs, the giant name behind the planet, the pins on the map ----
      arcs.set(ctx, u, u.layers.value * (1 - flat));
      const glide = ctx.tall ? NAME.tall : NAME.wide;
      name.u.amount.value = during(c, -0.25, 0.1, ...glide.goes) * 0.62;
      name.mesh.visible = name.u.amount.value > 0.003;
      name.mesh.scale.setScalar(glide.size);
      name.mesh.position.set(lerp(...glide.across, seg(c, -0.3, 1.05)) + Math.sin(t * 0.21) * 0.5 - ctx.ptr.sx * 0.6, glide.high + Math.sin(t * 0.17) * 0.2, -17);
      pins.set(seg(c, 3.72, 4.25), 1 - smooth(seg(c, 4.45, 4.6)));

      // ---- numbers for the readings ----
      read.high = behind.length() - RADIUS;
      read.sunOver = (Math.PI - Math.acos(clamp(behind.dot(SUN) / behind.length(), -1, 1)) - Math.asin(clamp(RADIUS / behind.length(), 0, 1))) / RAD;
      const a = WATCHED.lon * RAD - u.turn.value, b = WATCHED.lat * RAD;
      spot.set(Math.cos(b) * Math.sin(a), Math.sin(b), Math.cos(b) * Math.cos(a));
      read.citySun = Math.asin(clamp(far.copy(spot).applyEuler(globe.group.rotation).dot(SUN), -1, 1)) / RAD;
      read.city.copy(spot).multiplyScalar(RADIUS).applyMatrix4(globe.group.matrix);
      read.citySeen = far.copy(read.city).sub(eye).dot(spot.applyEuler(globe.group.rotation)) < -0.5;
      read.delhiPin.set(DELHI[0], DELHI[1], RADIUS + 0.2 + away);
      read.overMap = Math.max(0, eye.z - away - RADIUS);
    };

    const press = () => false, over = (ctx, c) => turnable(c) && (held || !!touches(ctx));
    over.grab = true;
    return { scene, read, set, press, over };
  },
};
