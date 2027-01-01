// VideoNote. One large lens in black metal and coral glass. You fly into its front glass, where the app's film plays behind the blades,
// then along the barrel, where the film runs out of the mount and three of its frames open into notes.
import * as THREE from 'three';
import { APPS } from '../../data.js';
import { createRoom } from '../engine/room.js';
import { createGrains } from '../engine/grains.js';
import { clamp, damp, during, fit, lerp, seg, smoother } from '../engine/clock.js';
import { createLens, distanceAt, openingFor, stopOf, widthOf } from './videonote/lens.js';
import { createFilm } from './videonote/film.js';

const APP = APPS.find((a) => a.id === 'videonote');
const POSTER = 'home/img/film-videonote.webp'; // the film's still picture. The glass shows it, and the strip and the card backs are painted from its file
const WHEN = { whole: [0.5, 0.88], film: [1.2, 1.9], cards: [1.5, 1.96] }; // whole: the lens pulls the film back until all of it shows in the glass
const STOPS = [1, 2, 4]; // a click closes the blades by one stop, then two, then opens them again
const TURN = 0.75; // how far the pointer can turn the focus ring, in radians
const HOMES = [[4.49, 0.2, 0.4], [5.63, 0.2, -0.59], [6.77, 0.2, -1.58]], FACE = 0.714;
// On a tall screen the three notes hang one under the other, each a step to the side and a little nearer than the one above, around the middle one's place
const TALL = { size: 0.7, step: 0.98, side: 0.36, nearer: 0.05 };
const TALL_HOMES = [1, 0, -1].map((row, i) => { const side = row ? -TALL.side : TALL.side, near = i * TALL.nearer; return [HOMES[1][0] + Math.cos(FACE) * side + Math.sin(FACE) * near, HOMES[1][1] + row * TALL.step, HOMES[1][2] - Math.sin(FACE) * side + Math.cos(FACE) * near]; });
const COUNT_AT = [5.33, -0.8, -0.33]; // where the count of frames hangs: under the middle note
const NAME_HIGH = 2.0, NAME_HIGH_TALL = 0.3; // the giant name stands above the title on a wide screen, behind the lens on a tall one

// the stop the scroll asks for: nearly open on the way in, wide open when you are in the glass, closed down along the barrel
const stopAt = (c) => fit(c, 0.3, 0.85, 2, 1.4) * fit(c, 1.25, 1.7, 1, 2.9);

// lights far out of focus, in the lens's own colors
const BOKEH = `
  vec3 p = (seed.xyz - 0.5) * vec3(34.0, 16.0, 30.0); p.z -= 4.0;
  p += vec3(sin(time * 0.11 + seed.w * 40.0), sin(time * 0.13 + seed.x * 50.0), cos(time * 0.09 + seed.y * 60.0)) * 0.7;
  float keep = smoothstep(3.4, 5.5, length(p.xy) + max(0.0, abs(p.z) - 2.5)); // none inside the lens
  g.at = p; g.size = 0.02 + 0.05 * pow(seed.w, 3.0); float hue = fract(seed.w * 9.7);
  g.color = hue < 0.55 ? vec3(1.0, 0.36, 0.26) : hue < 0.8 ? vec3(1.0, 0.7, 0.4) : vec3(1.0, 0.9, 0.86);
  g.power = keep * (0.35 + 0.5 * pow(seed.z, 2.0)) * (0.7 + 0.3 * sin(time * (0.5 + seed.x) + seed.y * 80.0));`;

export default {
  id: 'videonote', name: 'VideoNote', early: 0.1, late: 0.4,
  world: { top: '#3a0f12', low: '#170506', ink: '#ffe9e2', accent: '#ff6a55', light: false },
  stills: [0.34, 1.05, 2.2],
  camera: [
    { t: -0.78, at: [5, 8, 106], look: [0, 1, 0], fov: 40, roll: 4, shift: [0, 0], tallShift: [0, 0], tallFov: 1 },
    { t: -0.48, at: [-3, 4, 70], look: [0, 0, 0], fov: 38, roll: -3 },
    { t: -0.2, at: [-6, 2.4, 34], look: [0, 0, 0], fov: 34, roll: 2 },
    { t: 0, at: [-5.5, 1.4, 9.2], look: [0.2, 0, 0.6], fov: 30, roll: 0, shift: [0.19, 0], tallShift: [0, -0.2], tallFov: 1.26, rest: true },
    { t: 0.42, at: [-4.8, 1.2, 9.6], look: [0.2, 0, 0.6], fov: 30, roll: 0, shift: [0.19, 0], tallShift: [0, -0.2], tallFov: 1.26 },
    { t: 0.9, at: [0, 0, 7.7], look: [0, 0, 2], fov: 28, roll: 0, shift: [0, 0], tallShift: [0, 0], tallFov: 0.6, rest: true },
    { t: 1.12, at: [0.05, 0.02, 7.5], look: [0, 0, 2], fov: 28, roll: 1, tallFov: 0.6 },
    { t: 1.32, at: [0.06, 0.03, 5.3], look: [0, 0, 2], fov: 28, roll: 2, tallFov: 0.8 },
    { t: 1.6, at: [5.7, 1.2, 3.3], look: [1.7, 0.1, 0.1], fov: 30, roll: -3, tallShift: [0, 0.04], tallFov: 0.9 },
    { t: 1.95, at: [8.6, 0.8, 3.4], look: [4.6, 0, -1.2], fov: 37, roll: 0, shift: [-0.03, 0.03], tallShift: [-0.14, 0.03], tallFov: 0.9, rest: true },
    { t: 2.18, at: [8.75, 0.85, 3.6], look: [4.6, 0, -1.2], fov: 37, roll: 0, shift: [-0.03, 0.03], tallShift: [-0.14, 0.03], tallFov: 0.9 },
    { t: 2.4, at: [4.5, 2.2, 10.5], look: [-5, 2.4, 0], fov: 36, roll: 3, shift: [0, 0], tallShift: [0, 0], tallFov: 1 },
  ],
  suit: [
    { t: -0.85, at: [9, 5, 98], turn: [180, 62, 8], size: 1.4, pose: 'fly', lamps: 5 },
    { t: -0.55, at: [1, 5, 58], turn: [176, 60, -6], size: 1.8, pose: 'chase' },
    { t: -0.22, at: [-10, -2.5, 18], turn: [170, 40, 4], size: 0.9, pose: 'fly', lamps: 6 },
    { t: 0.1, at: [-4.2, -1.1, 0.9], turn: [150, 0, 8], size: 0.62, pose: 'reach', rest: true },
    { t: 2.1, at: [-4.2, -1.0, 1.0], turn: [170, 0, -6], size: 0.62, pose: 'reach' },
    { t: 2.4, at: [-3.5, 3.4, 1.5], turn: [262, 30, 6], size: 0.62, pose: 'fly' },
  ],
  spark: [
    { t: -0.85, at: [1, 4, 100], power: 1.2, big: 0.3 },
    { t: -0.3, at: [0, 1.5, 30], power: 1.3, big: 0.2 },
    { t: 0.05, at: [1.4, 1.5, 3.2], power: 1, big: 0.04 },
    { t: 0.9, at: [1.5, -1.25, 2.25], power: 0.8, big: 0.02 },
    { t: 1.25, at: [2.2, 0.4, 2.3], power: 0.9, big: 0.02 },
    { t: 1.6, at: [2.5, 0.9, -1.2], power: 1, big: 0.03 },
    { t: 1.95, at: [4.2, 1.0, -3.6], power: 1.1, big: 0.04 },
    { t: 2.2, at: [5.6, 1.6, -1.2], power: 1.1, big: 0.04 },
    { t: 2.4, at: [-7, 3.4, 1.5], power: 1.3, big: 0.08 },
  ],
  air: [
    { t: -0.78, sun: [-0.55, 0.6, 0.6], sunTint: '#ffe9df', sunPower: 3, room: 60, dust: 0.5 },
    { t: 0, sun: [-0.55, 0.6, 0.6], sunTint: '#ffe9df', sunPower: 3, room: 26, dust: 0.35 },
  ],
  lens: [
    { t: -0.78, focus: [0, 0, 0], opening: 0.002, blur: 0.02 },
    { t: 0, focus: [0, 0, 2.1], opening: 0.014, blur: 0.026 },
    { t: 0.5, focus: [0, 0, 2.1], opening: 0.016, blur: 0.026 },
    { t: 0.9, focus: [0, 0, 2.19], opening: 0.006, blur: 0.02 },
    { t: 1.32, focus: [0, 0, 2.19], opening: 0.006, blur: 0.02 },
    { t: 1.6, focus: [2.2, 0.4, 0], opening: 0.03, blur: 0.036 },
    { t: 1.95, focus: [5.63, 0.2, -0.59], opening: 0.022, blur: 0.032 },
    { t: 2.4, focus: [5.63, 0.2, -0.59], opening: 0.01, blur: 0.024 },
  ],
  words: [
    { at: [0.04, 0.54], in: 0.2, out: 0.1, place: 'l', phone: 't', enter: 'up', leave: 'fade', parts: [['title', 'Paste a video.\nKeep what it\ntaught you.']] },
    { at: [1.92, 2.4], place: 'bl', phone: 'b', enter: 'up', leave: 'up', parts: [['small', APP.facts], ['actions', [{ label: 'Visit videonote.in', href: APP.url }, { label: 'How I built it', page: 'videonote', quiet: true }]]] },
  ],
  marks: [
    { at: [0.86, 1.2], on: [0.74, 0.62, 2.15], side: 'r', reach: 84, lines: (ctx, live) => [`f/${stopOf(live.opening).toFixed(1)}`, `blades ${widthOf(live.opening).toFixed(1)} mm apart`] },
    { at: [1.42, 1.82], on: [1.75, 1.62, 0.7], side: 'r', reach: 90, lines: (ctx, live) => { const far = distanceAt(live.turn); return [far > 10 ? 'focus past 10 m' : `focus ${far.toFixed(2)} m`, `ring turned ${((live.turn * 180) / Math.PI).toFixed(0)} degrees`]; } },
    { at: [1.98, 2.36], on: COUNT_AT, side: 'b', reach: 44, lines: (ctx, live) => [`${live.film.frames()} frames out`, `${live.notes()} of them are notes now`] },
  ],

  async build({ stock, small, films }) {
    const room = createRoom({ stock, small, reach: 9, from: [-5, 8, 7], key: '#fff1e8', keyPower: 3.2, shadow: 0.55, studio: { top: 6.5, side: 3, amb: '#2a1416', warm: '#ffe6d8', cool: '#ffd0c4' }, power: 1.15, rows: [
      { text: 'VideoNote', high: 2.8, at: [0, NAME_HIGH, -9.5], glide: [5, -5], over: [0, 2.4], color: '#ff6a55' },
      { text: '1.4  2  2.8  4  5.6  8  11  16', high: 2.2, at: [0, -6.4, -20], glide: [-8, 8], over: [-0.4, 2.4], color: '#7a2420', font: 'JetBrains Mono', weight: 500, speed: 0.08 },
    ] });
    const [poster, still] = await Promise.all([stock.picture(POSTER, { apart: true }), fetch(POSTER).then((answer) => answer.blob())]), lens = createLens({ film: poster, small }), film = createFilm({ still, small, homes: HOMES.map((p) => new THREE.Vector3(...p)), tall: { homes: TALL_HOMES.map((p) => new THREE.Vector3(...p)), size: TALL.size }, face: FACE });
    const bokeh = createGrains({ count: small ? 220 : 520, seed: 31, place: BOKEH });
    room.scene.add(room.light(new THREE.Group().add(lens.lens, film.g)), bokeh.mesh);
    const touch = [lens.glass, lens.body, lens.focus];
    films.warm(APP.film);
    let moving = null, clicks = 0, closed = 0;

    const openOf = (c) => (i) => seg(c, WHEN.cards[0] + i * 0.07, WHEN.cards[1] + i * 0.07);
    const live = {
      scene: room.scene, film, turn: 0, opening: openingFor(2),
      notes: () => HOMES.filter((_, i) => live.far(i) > 0.5).length,
      far: () => 0,
      set(c, ctx) {
        const { t, dt } = ctx;
        room.lines[0].at[1] = ctx.tall ? NAME_HIGH_TALL : NAME_HIGH;
        room.set(c, ctx);
        // the pointer turns the focus ring. Away from the middle the film in the glass goes soft
        live.turn = damp(live.turn, ctx.ptr.sx * TURN * ctx.ptr.awake + Math.sin(t * 0.31) * 0.07, 6, dt);
        closed = damp(closed, STOPS[clicks % STOPS.length], 5, dt);
        const breath = lerp(0.2, 0.04, during(c, WHEN.whole[0], WHEN.whole[1], 1.3, 1.5)); // the blades breathe, and nearly hold still around the film while all of it shows
        live.opening = openingFor(clamp(stopAt(c) * closed * 2 ** (breath + breath * Math.sin(t * 0.55)), 1.4, 16));
        lens.set(ctx, { turn: live.turn, opening: live.opening, soft: clamp(Math.abs(live.turn) * 1.5 - 0.12), whole: smoother(seg(c, ...WHEN.whole)) });
        // the film plays once it truly runs. Until then its still picture stands in
        const reel = c > -0.3 && c < 1.7 ? films.now(APP.film) : null;
        if (reel && reel.currentTime > 0.05) {
          // the still picture is not needed while the film shows, so the card need not keep it
          if (moving?.image !== reel) {
            moving?.dispose();
            moving = Object.assign(new THREE.VideoTexture(reel), { colorSpace: THREE.SRGBColorSpace, anisotropy: 8, needsUpdate: true });
            moving.addEventListener('dispose', () => { moving = null; lens.u.film.value = poster; }); // its video may be gone by the time this is seen again
            (poster.userData.drop ?? poster.dispose).call(poster);
          }
          lens.u.film.value = moving;
        }
        live.far = openOf(c);
        film.set(ctx, smoother(seg(c, ...WHEN.film)), live.far);
        bokeh.set(ctx);
      },
      press(ctx) { if (!ctx.ptr.over(touch, ctx.camera)) return false; clicks++; return true; },
      over: (ctx) => ctx.ptr.awake > 0.2 && !!ctx.ptr.over(touch, ctx.camera),
    };
    return live;
  },
};
