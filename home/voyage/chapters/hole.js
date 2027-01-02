// The opening. Everything starts as one point, bursts past the lens and settles into a sea of light round a black hole, with eight ideas slowly coming apart into it.
// The scroll goes from idea to idea, rises over the whole of it, finds the astronaut, and follows him away through the blue.
import * as THREE from 'three';
import { APPS } from '../../data.js';
import { makeMini } from '../../lib/minis.js';
import { makeMan } from '../../lib/apps/man.js';
import { breath } from '../../lib/breath.js';
import { sprinkle } from '../../lib/sprinkle.js';
import { aroundPoint, createHole } from '../cast/hole.js';
import { createSea } from '../cast/sea.js';
import { createBead } from '../cast/bead.js';
import { createMitthu } from '../cast/mitthu-bird.js';
import { dissolving } from '../cast/dissolve.js';
import { createBackdrop } from '../engine/backdrop.js';
import { createGrains } from '../engine/grains.js';
import { TAU, clamp, drift, during, easeOut, lerp, seg, smooth } from '../engine/clock.js';
import { FIRST as FIRST_PICTURE } from '../../hello/pose.js';
import { AROUND, shadowOf } from '../../lib/orbits.js';
import * as FLIGHT from './hole/flight.js';

const N = APPS.length, STEP = TAU / N, ORBIT = 7.4, SIZE = 0.3;
const FIRST = (62 * Math.PI) / 180; // where on the ring the first grain waits for the lens. The next one is one step further round
const TINTS = { orbitalspace: '#4f9dff', hapnin: '#ff5a3c', astrolenz: '#f2c14e', contextbridge: '#ffd91f', habit: '#3ddc68', videonote: '#ff7f66', mitthu: '#ff4fa3', twocents: '#e8a04a' };
const TURN = { orbitalspace: 0.4, hapnin: 0.5, astrolenz: 0.2, contextbridge: 0.1, habit: -0.5, videonote: 0.35, mitthu: -0.25, twocents: 0.3 };
const INNER = 3.4, OUTER = 8.8; // the fire starts at the ring and runs out to the rim of the disc
const RIVER = 96; // how far the blue runs out toward the Earth

const onRing = (a, r = ORBIT, y = 0) => [Math.cos(a) * r, y, Math.sin(a) * r];
// a camera beside a grain on the ring: out from it, along the ring, up
const beside = (a, out, along, up) => { const [x, , z] = onRing(a, ORBIT + out); return [x - Math.sin(a) * along, up, z + Math.cos(a) * along]; };
const SECOND = FIRST + STEP;
const EARLY = [2.0, 2.9], EARLY_PART = 0.8; // the grain the lens rests beside last starts to come apart while we are still close enough to watch
const HIM = [0.9, 1.5, 13.4];
const ORDER = [0, 1, 2, 3, 4, 5, 7, 6], GROWS = 1.4; // the worlds grow into their grains once the page is open, in so many seconds: first the two the lens stops at, the slow bird last
const GRAINS = { phone: 384, laptop: 640 }; // the sea holds this many times as many grains

const RING = `
  float band = seed.x, r = mix(9.4, 25.0, pow(band, 0.72)), a = seed.y * 6.28318 + flow * 3.1 / (r * sqrt(r)) + seed.w * 0.4;
  float swell = sin(a * 3.0 - flow * 0.10 + r * 0.55) * 0.5 + sin(a * 5.0 + flow * 0.07 - r * 0.31) * 0.3;
  vec3 p = vec3(cos(a) * r, 0.0, sin(a) * r);
  float thick = 0.35 + (r - 9.0) * 0.16, high = (seed.z - 0.5) * 2.0; p.y = high * abs(high) * thick * 1.6 + swell * (0.35 + (r - 9.0) * 0.09);
  p += vec3(sin(time * 0.4 + seed.w * 70.0), sin(time * 0.33 + seed.x * 90.0), cos(time * 0.37 + seed.y * 80.0)) * 0.07;
  vec2 off = p.xz - poke.xy; float near = exp(-dot(off, off) * 0.35) * poke.z; p.y += near * (1.1 + sin(length(off) * 5.0 - time * 5.0) * 0.5); p.xz += normalize(off + 1e-4) * near * 0.5;
  float seen = 1.0; g.at = around(p, eye, seen);
  float deep = pow(seed.w, 5.0);
  g.size = 0.011 + 0.052 * deep + 0.02 * near;
  float hue = fract(seed.w * 13.7);
  vec3 blue = mix(vec3(0.05, 0.22, 1.0), vec3(0.25, 0.75, 1.0), smoothstep(-0.8, 0.8, swell) * 0.7 + 0.3 * fract(seed.z * 7.7));
  g.color = hue < 0.66 ? blue : hue < 0.76 ? vec3(0.45, 0.28, 1.0) : hue < 0.83 ? vec3(0.12, 0.95, 0.72) : hue < 0.89 ? vec3(0.75, 0.92, 1.0) : hue < 0.95 ? vec3(1.0, 0.55, 0.25) : vec3(1.0, 0.28, 0.55);
  g.color *= 1.0 + near * 2.0;
  g.power = seen * (0.45 + 1.5 * deep) * smoothstep(0.0, 0.08, band) * (0.75 + 0.25 * sin(time * (0.8 + seed.z) + seed.x * 99.0)) * amount;`;

// the same blue, running out from the ring as a river, all the way to the Earth
const STREAM = `
  float k = fract(seed.x - flow * 0.0035 * (0.6 + seed.w)), z = mix(9.0, ${RIVER.toFixed(1)}, k), wide = mix(16.0, 9.0, smoothstep(0.0, 0.5, k)), a = seed.y * 6.28318 + z * 0.045 + flow * 0.05;
  float r = wide * mix(0.2, 1.0, pow(seed.z, 0.55)), wave = sin(z * 0.16 - flow * 0.35 + a * 2.0);
  g.at = vec3(cos(a) * r * 1.25, 1.5 + sin(a) * r * 0.62 + wave * 0.8, z) + vec3(sin(time * 0.31 + seed.w * 70.0), cos(time * 0.27 + seed.x * 90.0), 0.0) * 0.2;
  float deep = pow(seed.w, 5.0); g.size = 0.018 + 0.085 * deep; float hue = fract(seed.w * 13.7);
  vec3 blue = mix(vec3(0.05, 0.24, 1.0), vec3(0.3, 0.8, 1.0), wave * 0.35 + 0.45);
  g.color = hue < 0.82 ? blue : hue < 0.9 ? vec3(0.42, 0.3, 1.0) : hue < 0.96 ? vec3(0.8, 0.94, 1.0) : vec3(1.0, 0.62, 0.3);
  g.power = (0.35 + 1.5 * deep) * smoothstep(0.0, 0.1, k) * smoothstep(1.0, 0.86, k) * amount;`;

// the grains each idea sheds. They wind down into the disc, faster as they fall, and turn from its color into fire
const SHED = `
  int i = int(more.x + 0.5); vec4 b = beads[i]; vec3 tint = tints[i];
  float p = fract(seed.x + flow / (34.0 + seed.y * 22.0)), r0 = length(b.xz), a0 = atan(b.z, b.x), s = pow(p, 0.85), r = mix(r0, 2.9, s), a = a0 + 24.0 * (inversesqrt(r) - inversesqrt(r0));
  float loose = 0.10 + 0.32 * sin(s * 3.14159); vec3 way = vec3(cos(a) * (r + (seed.z - 0.5) * loose * 2.2), (seed.w - 0.5) * loose * 0.9 + b.y * (1.0 - s), sin(a) * (r + (seed.z - 0.5) * loose * 2.2));
  float gone = smoothstep(0.0, 0.10, p); vec3 skin = b.xyz + more.yzw * b.w;
  float seen = 1.0; g.at = around(mix(skin, way, gone), eye, seen);
  float hot = smoothstep(0.35, 0.95, s); g.color = mix(tint * 1.5, vec3(1.0, 0.52, 0.16) * 2.2, hot * 0.85) * (0.8 + 0.8 * fract(seed.w * 9.1));
  g.size = 0.012 + 0.03 * pow(fract(seed.w * 5.3), 4.0);
  g.power = seen * smoothstep(seed.z * 0.85, seed.z * 0.85 + 0.15, shred) * smoothstep(0.0, 0.03, p) * smoothstep(1.0, 0.94, p) * 1.3 * amount;`;

// The first line stands in the hole's own shadow, above the bright band of the disc, whatever the size of the screen
const LINE = { size: 0.265, up: 0.395 }; // in parts of the shadow's radius: how big the letters are, and how far above the middle the lines stand
const middle = new THREE.Vector3();
let sized = 0;
function inTheDark(k, el, { camera, W, H }) {
  const radius = shadowOf(camera.position.length(), Math.tan((camera.fov * Math.PI) / 360), H / 2);
  middle.set(0, 0, 0).project(camera);
  const size = Math.min(radius * LINE.size, W * 0.125);
  if (Math.abs(size - sized) > 0.4) el.style.setProperty('--size', `${(sized = size).toFixed(1)}px`);
  el.style.transform = `translate(calc(${((middle.x * 0.5 + 0.5) * W).toFixed(1)}px - 50%), calc(${((0.5 - middle.y * 0.5) * H - radius * LINE.up).toFixed(1)}px - 50%))`;
}

export default {
  id: 'hole', name: 'Orbit', early: 1.6, late: 0.6,
  stills: [0, 1.15, 3.3, 5.3, 6.94, 7.36, 8.5],
  camera: [
    // it starts high over the sea, where the loading screen ends, and dives until the disc is seen from the side
    { t: -1.3, ...FIRST_PICTURE },
    { t: -0.55, at: [2.6, 6.2, 9.6], look: [0, 0.05, 0], fov: 33, roll: 9, shift: [0, 0], tallShift: [0, 0], tallFov: 1 },
    { t: 0, at: [0, 1.32, 12.5], look: [0, 0.16, 0], fov: 32, roll: -4, shift: [0, 0], tallShift: [0, -0.02], tallFov: 1, rest: true },
    { t: 0.28, at: [0.25, 1.26, 12.2], look: [0.1, 0.14, 0], fov: 32, roll: -3, tallShift: [0, -0.02], tallFov: 1 },
    { t: 1.15, at: beside(FIRST, 1.62, -0.35, 0.34), look: onRing(FIRST, ORBIT - 0.2, 0), fov: 28, roll: 4, shift: [0.17, 0.02], tallShift: [0, 0.1], tallFov: 0.72 },
    { t: 1.6, at: beside(FIRST + 0.1, 1.75, 0.1, 0.4), look: onRing(FIRST + 0.05, ORBIT - 0.3, 0), fov: 28, roll: 2, shift: [0.17, 0.02], tallShift: [0, 0.1], tallFov: 0.72 },
    { t: 1.86, at: beside(FIRST + 0.3, 2.1, 0.2, 0.46), look: onRing(SECOND, ORBIT, 0), fov: 28, roll: -1, shift: [0.02, 0.02], tallShift: [0, 0.1], tallFov: 0.72 }, // the next grain is already in the picture, small and sharp, before the first has gone
    { t: 2.35, at: beside(SECOND, 1.55, 0.5, 0.3), look: onRing(SECOND, ORBIT - 0.2, 0), fov: 28, roll: -5, shift: [-0.17, 0.02], tallShift: [0, 0.1], tallFov: 0.72 },
    { t: 3.3, at: [-2.6, 20, 14.5], look: [0, 0, 0.9], fov: 34, roll: 6, shift: [0.15, 0], tallShift: [0, 0.06], tallFov: 1.62 },
    { t: 4.4, at: [2.7, 2.3, 17.4], look: [1.5, 1.5, 12.4], fov: 32, roll: 0, shift: [0.04, 0.07], tallShift: [0.1, 0.08], tallFov: 1.05 },
    { t: 4.95, at: [5.0, 1.95, 14.6], look: [1.05, 1.62, 13.3], fov: 30, roll: -3, shift: [0.06, 0.04], tallFov: 0.95 },
    ...FLIGHT.camera,
  ],
  suit: [
    { t: -1.3, at: [2.5, 0.1, 8.2], turn: [150, 0, -10], size: 0.17, pose: 'float' },
    { t: 0, at: [2.45, 0.42, 8.2], turn: [160, 4, -8], size: 0.17, pose: 'float' },
    { t: 1.0, at: [2.6, 0.9, 11], turn: [176, 0, 4], size: 0.2, pose: 'float' },
    { t: 3.1, at: HIM, turn: [184, 0, 6], size: 0.62, pose: 'float' },
    { t: 4.4, at: HIM, turn: [172, 2, 4], size: 0.62, pose: 'reach', rest: true },
    ...FLIGHT.suit,
  ],
  spark: [
    { t: -1.3, at: [-3.4, 0.05, 4.4], power: 0, big: 0.03 },
    { t: 2.6, at: [-3.6, 0.1, 4.0], power: 0, big: 0.03 },
    { t: 3.3, at: [2.4, 0.3, 6.4], power: 1, big: 0.06 },
    { t: 3.9, at: [2.6, 1.4, 11.0], power: 1.2, big: 0.05 },
    { t: 4.4, at: [1.42, 1.72, 12.75], power: 1.3, big: 0.04 },
    ...FLIGHT.spark,
  ],
  air: [
    { t: -1.3, stars: 0, misty: 0, dust: 0 },
    { t: -0.5, top: '#050912', low: '#010204', mist: '#1c3c9c', misty: 0.25, stars: 0.9, ink: '#f4f1ea', accent: '#f0b457', dust: 0.5, dustA: '#3f7bff', dustB: '#bfe0ff', room: 9, glow: 0.16, dim: 0.42, sun: [0, 0.12, -1], sunTint: '#ffb066', sunPower: 3.4, fill: 0.5, rim: '#331a08', mirror: 1 },
    { t: 2.4, room: 9, misty: 0.25, sun: [0, 0.12, -1], sunPower: 3.4, dust: 0.5 },
    { t: 3.3, room: 22, dust: 0.6 },
    { t: 4.6, top: '#050912', low: '#010204', misty: 0.3, sun: [-0.1, 0.1, -1], sunTint: '#ffb066', sunPower: 4.2, fill: 0.55, rim: '#331a08', mirror: 1, room: 16, glow: 0.16 },
    ...FLIGHT.air,
  ],
  lens: [
    { t: -1.3, focus: [0, 0, 0], opening: 0.0003, blur: 0.016 },
    { t: 0, focus: [0, 0, 5], opening: 0.0011, blur: 0.016 },
    { t: 0.4, focus: [0, 0, 4], opening: 0.003, blur: 0.02 },
    { t: 1.1, focus: onRing(FIRST, ORBIT + 0.1), opening: 0.05, blur: 0.045 },
    { t: 1.6, focus: onRing(FIRST, ORBIT + 0.1), opening: 0.05, blur: 0.045 },
    { t: 1.8, focus: onRing(SECOND, ORBIT), opening: 0.04, blur: 0.045 },
    { t: 2.2, focus: onRing(SECOND, ORBIT + 0.1), opening: 0.05, blur: 0.045 },
    { t: 3.2, focus: [0, 0, 0], opening: 0.006, blur: 0.02 },
    { t: 4.4, focus: HIM, opening: 0.02, blur: 0.03 },
    { t: 5.3, focus: [1.0, 1.9, 13.1], opening: 0.014, blur: 0.03 },
    ...FLIGHT.lens,
  ],
  words: [
    { at: [0, 0.52], in: 0.1, arrive: (ctx) => seg(ctx.intro, 0.3, 0.66), leave: 'near', enter: 'up', place: 'c', className: 'in-the-dark', set: inTheDark, parts: [['title', 'I turn ideas\ninto live\nproducts.']] },
    { at: [0.95, 1.75], place: 'bl', phone: 'bl', enter: 'up', leave: 'up', parts: [['title', 'Every grain here\nis an idea.']] },
    { at: [2.85, 3.75], place: 'l', phone: 'b', enter: 'up', leave: 'up', parts: [['title', 'Eight of them\nbecame apps.']] },
    { at: [4.05, 5.0], place: 'bl', phone: 'bl', enter: 'up', leave: 'left', parts: [['title', 'Follow this one.']] },
  ],
  marks: [
    { at: [0.02, 0.45], on: [2.25, 1.5, 0], side: 'r', reach: 90, lines: (ctx) => { const r = ctx.camera.position.length(); return [`you are ${r.toFixed(2)} radii away`, `time runs ${((1 - Math.sqrt(1 - 1 / r)) * 100).toFixed(2)}% slower here`]; } },
    ...APPS.map((app, i) => ({
      at: [2.95, 3.72], side: 'r', reach: 26, on: (out, ctx, live) => out.copy(live.beads[i].at),
      lines: (ctx, live) => { const r = Math.hypot(live.beads[i].at.x, live.beads[i].at.z); return i ? [app.name] : [app.name, `${Math.sqrt(0.5 / (r - 1)).toFixed(3)} of light speed`]; },
    })),
    { at: [4.55, 5.25], on: (out, ctx) => out.copy(ctx.suit.at), side: 'l', reach: 120, lines: (ctx) => [`fall ${(Math.sqrt(1 / ctx.suit.at.length()) * 100).toFixed(1)}% of light speed`, 'to get away from here'] },
    ...FLIGHT.marks,
  ],

  async build({ renderer, small, calm, stock, sky }) {
    const scene = new THREE.Scene(), value = (v) => ({ value: v });
    if (!document.querySelector('link[href$="hole.css"]')) document.head.append(Object.assign(document.createElement('link'), { rel: 'stylesheet', href: new URL('./hole.css', import.meta.url).href }));
    const hole = createHole(renderer, { sheets: small ? 3 : 4, sky }), backdrop = createBackdrop(renderer, hole.quad, { part: small ? 0.6 : 0.58 });
    scene.add(backdrop.mesh);
    stock.dress(scene, { top: 3.6, side: 2.2, amb: '#3a3632', warm: '#fff0da' });
    scene.environmentIntensity = 0.75;
    const fire = new THREE.PointLight('#ff9d4d', 60, 0, 1.6), key = new THREE.DirectionalLight('#fff1dc', 1.6);
    scene.add(fire, key, key.target);

    // ---- the eight ideas, each in a grain of glass ----
    const beads = APPS.map(({ id }, i) => {
      const bead = createBead({ radius: SIZE, tint: TINTS[id], behind: backdrop.texture, hue: i * 0.13 }), inner = new THREE.Group();
      bead.g.add(inner);
      scene.add(bead.g);
      return { id, bead, inner, mini: null, eaten: null, grown: 0, at: new THREE.Vector3(), warm: 0 };
    });
    // what the model of an app needs before it can be made
    const goods = { orbitalspace: async () => ({ earth: await stock.earth() }), habit: async () => ({ man: await makeMan() }), mitthu: async () => ({ bird: await createMitthu(renderer, { most: 700, small }) }) };
    const fill = async (i, ready, grown = 0) => {
      const b = beads[i], mini = makeMini(b.id, await goods[b.id]?.()), more = shed.mesh.geometry.attributes.more, eaten = dissolving(mini.g, TINTS[b.id]);
      sprinkle(mini.shape || mini.g, per, 60 + i).forEach((at, k) => more.array.set([i, at.x * 0.72, at.y * 0.72, at.z * 0.72], (i * per + k) * 4));
      mini.shape = null; // it was only there to be sprinkled
      const show = await ready(mini.g);
      more.needsUpdate = true;
      b.inner.add(mini.g);
      Object.assign(b, { mini, eaten, grown: calm ? 1 : grown });
      await show();
    };

    // ---- light around it ----
    const flow = value(0), eye = value(new THREE.Vector3()), poke = value(new THREE.Vector3(0, 0, 0)), shared = { flow, eye, poke };
    const per = small ? 240 : 640, ringAmount = value(1), riverAmount = value(0), shedAmount = value(1), shred = value(0), places = value(beads.map(() => new THREE.Vector4())), tints = value(APPS.map(({ id }) => new THREE.Color(TINTS[id])));
    const ring = createGrains({ count: small ? 3200 : 9000, seed: 3, uniforms: { ...shared, amount: ringAmount }, declare: `uniform float flow, amount; uniform vec3 eye, poke; ${AROUND}`, place: RING });
    const river = createGrains({ count: small ? 2200 : 6000, seed: 5, uniforms: { ...shared, amount: riverAmount }, declare: 'uniform float flow, amount; uniform vec3 eye, poke;', place: STREAM });
    const shed = createGrains({ count: N * per, seed: 8, more: (i) => [Math.floor(i / per), 0, 0, 0], uniforms: { ...shared, amount: shedAmount, shred, beads: places, tints }, declare: `uniform float flow, amount, shred; uniform vec3 eye, poke, tints[${N}]; uniform vec4 beads[${N}]; ${AROUND}`, place: SHED });
    [ring, river, shed].forEach((g, i) => { g.mesh.renderOrder = 2 + i; scene.add(g.mesh); });
    const sea = createSea(renderer, { side: small ? GRAINS.phone : GRAINS.laptop });
    sea.mesh.renderOrder = 1;
    scene.add(sea.mesh);
    await sea.warm();
    await backdrop.warm();
    // the flight: what his visor mirrors, and the inside of his helmet. The worlds are read off the road itself, which is loaded by now
    const { STORY } = await import('../story.js'), flight = FLIGHT.createFlight({ worlds: STORY.slice(1, 1 + N).map(({ place }) => new THREE.Vector3(...place.at)), tints: APPS.map(({ id }) => TINTS[id]) });
    scene.add(flight.mesh);

    const spot = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), zero = new THREE.Vector3(), aside = new THREE.Vector3();
    const finger = { way: new THREE.Vector3(), strength: 0 }, ghost = new THREE.Vector3();
    let spun = 0, front = 0, stirred = 0, taken = false; // taken: the sea of the loading screen is ours now
    // where the sea is touched. When no hand has moved for a while, and on a phone, a ghost draws slow loops through it
    const touchSea = ({ camera, ptr, t, calm: still }, c) => {
      const alone = clamp((0.9 - ptr.awake) / 0.5);
      ghost.set(Math.sin(t * 0.47) * 0.72, -0.34 + Math.sin(t * 0.83) * 0.2, 0.5).unproject(camera).sub(camera.position).normalize();
      finger.way.copy(ptr.ray).lerp(ghost, alone).normalize();
      finger.strength = still ? 0 : lerp(1, 0.28, alone) * (1 - smooth(seg(c, 2.6, 3.4)) * 0.6) * smooth(seg(c, -0.3, 0)); // from above the furrow would be a bubble
      return finger;
    };
    return {
      scene, beads, hole, flight: flight.read,
      // The worlds in the grains are slow to make, and at first sight each is only a few points wide
      async later(ready) { for (const i of ORDER) { await breath(); await fill(i, ready).catch((err) => console.error(beads[i].id, err)); } }, // without its world a grain is still a grain
      press(ctx, c) {
        const touch = c < 4 && ctx.ptr.on(zero, ctx.camera, spot, up);
        if (!touch || touch.length() > 40) return false;
        sea.press(touch.x, touch.z);
        return true;
      },
      set(c, ctx) {
        const { camera, t, dt } = ctx, near = c < 6.4;
        flow.value += dt * (1 + ctx.heat * 5);
        eye.value.copy(camera.position);
        // they go round very slowly, and stop for the lens: the ring turns on to the nearest grain
        const held = Math.max(smooth(seg(c, 0.2, 1.0)) * (1 - smooth(seg(c, 2.6, 3.4))), c < 0 ? 1 - smooth(seg(c, -0.9, 0)) : 0);
        spun += dt * 0.022 * (1 - held);
        const turn = lerp(spun, Math.round(spun / STEP) * STEP, held);
        front = Math.round(spun / STEP);

        // where the pointer touches the plane of the disc, everything lifts
        const touch = ctx.ptr.on(zero, camera, spot, up), far = touch ? touch.length() : 99;
        stirred += ((far < 24 && near ? ctx.ptr.awake : 0) - stirred) * Math.min(1, dt * 4);
        if (touch && far < 40) { poke.value.set(touch.x, touch.z, stirred); hole.u.ptr.value.set(touch.x, touch.z); }
        hole.u.stir.value = stirred * 0.8;

        // The way in. The loading screen has already sown the sea, so only the disc has to catch fire, from the ring outwards.
        // Once more from the start there was no loading screen, and everything bursts out of the middle here
        const sown = ctx.sown !== null, born = sown ? 1 : seg(ctx.intro, 0.05, 0.62), lit = smooth(sown ? seg(ctx.intro, 0, 0.38) : seg(ctx.intro, 0.1, 0.46)), come = smooth(seg(ctx.intro, 0.4, 0.75));
        if (sown && !taken) { taken = true; flow.value = ctx.sown; }
        shred.value = c < 0 ? 0.3 : lerp(0.42, 1, smooth(seg(c, 2.3, 3.4)));
        const all = smooth(seg(c, 2.5, 3.5)), watched = (((1 - front) % N) + N) % N;
        beads.forEach((b, i) => {
          const eaten = i === watched ? Math.max(all, smooth(seg(c, ...EARLY)) * EARLY_PART) : all;
          const a = FIRST + i * STEP + turn, wave = Math.sin(t * 0.5 + i * 1.7) * 0.05;
          b.at.set(Math.cos(a) * ORBIT, wave * 0.6, Math.sin(a) * ORBIT);
          places.value[i].set(b.at.x, b.at.y, b.at.z, SIZE);
          b.bead.g.position.copy(aroundPoint(spot.copy(b.at), camera.position));
          const away = b.bead.g.position.distanceTo(camera.position), shown = near && eaten < 0.999;
          b.bead.g.visible = shown;
          if (!shown) return;
          aside.copy(b.bead.g.position).project(camera);
          const touched = Math.exp(-((aside.x - ctx.ptr.sx) ** 2 * camera.aspect ** 2 + (aside.y - ctx.ptr.sy) ** 2) * 14) * ctx.ptr.awake;
          b.warm += (touched - b.warm) * Math.min(1, dt * 5);
          b.inner.rotation.set(0.12, Math.atan2(camera.position.x - b.at.x, camera.position.z - b.at.z) + TURN[b.id] + drift(t * 0.5, i) * 0.4 + ctx.ptr.sx * 0.3, 0);
          b.inner.visible = !!b.mini && away < (b.id === 'mitthu' ? 9 : 13); // his feathers are half of everything drawn here
          if (b.inner.visible) {
            b.grown = Math.min(1, b.grown + dt / GROWS);
            b.inner.scale.setScalar(SIZE * 0.72 * Math.max(0.001, easeOut(b.grown)));
            b.mini.set(clamp(0.25 + 0.2 * Math.sin(t * 0.5 + i) + b.warm * 0.7), t);
            b.eaten.set(eaten);
          }
          b.bead.u.amount.value = 1 - eaten;
          b.bead.u.heat.value = eaten * (1 - eaten) * 2 + b.warm * 0.25;
          b.bead.g.scale.setScalar(Math.max(0.001, come) * (1 + b.warm * 0.12 + Math.sin(t * 0.9 + i * 2) * 0.012));
          b.bead.set(ctx);
        });
        // each one draws a furrow of its own color through the gas
        hole.u.lane.value.set(ORBIT, FIRST + turn, N, near ? 0.28 : 0);
        beads.forEach((b, i) => hole.u.wakes.value[(N - i) % N].set(TINTS[b.id]).multiplyScalar(0.55));

        key.position.copy(camera.position).add(spot.set(-5, 6, 3).applyQuaternion(camera.quaternion));
        ringAmount.value = (1 - smooth(seg(c, 6.6, 7.4))) * come;
        shedAmount.value = (1 - smooth(seg(c, 5.6, 6.4))) * come;
        riverAmount.value = smooth(seg(c, 3.6, 5.2)) * (1 - smooth(seg(c, 9.3, 10.2)));
        ring.mesh.visible = ringAmount.value > 0;
        shed.mesh.visible = shedAmount.value > 0;
        river.mesh.visible = riverAmount.value > 0;
        for (const g of [ring, river, shed]) if (g.mesh.visible) g.set(ctx);
        const beside = during(c, 0.4, 1.0, 2.6, 3.1), seen = (1 - smooth(seg(c, 5.4, 6.6))) * (1 - 0.68 * beside);
        sea.mesh.visible = seen > 0;
        if (sea.mesh.visible) { sea.few(clamp((ctx.sharp - 0.4) / 0.8, 0.25)); sea.set(ctx, { flow: flow.value, born, amount: seen * (sown ? lerp(1.8, 1, smooth(seg(ctx.intro, 0.04, 0.5))) : 1), clear: beside * 0.94, finger: touchSea(ctx, c) }); }

        backdrop.mesh.visible = c < 6.5;
        if (backdrop.mesh.visible) {
          hole.u.outer.value = lerp(INNER, OUTER, lit);
          hole.u.gain.value = smooth(seg(lit, 0, 0.2)) * (1 - 0.55 * during(c, 0.35, 0.9, 2.5, 3.1)); // beside the grains the disc is seen edge on and would burn out to white
          hole.aim(camera, t);
          backdrop.paint(ctx, camera.position.length() + 27); // behind the furthest grain of the ring
        }
        ctx.suit.suit.v.hole.value.set(0, 0, 0);
        flight.set(c, ctx);
      },
    };
  },
};
