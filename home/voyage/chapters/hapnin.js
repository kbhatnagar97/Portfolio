// Hapnin. We come through the paper map into one corner of a city built on its own map. The city names glide behind it,
// evening comes on as you scroll: windows light one by one, the venue opens its doors, and the app plays on a screen in the square.
import * as THREE from 'three';
import { APPS } from '../../data.js';
import { createRoom } from '../engine/room.js';
import { createScreen } from '../engine/screen.js';
import { createTrack } from '../engine/track.js';
import { clamp, damp, lerp, seg, smooth } from '../engine/clock.js';
import { GROUND, SCREEN, VENUE, createCity } from './hapnin/city.js';
import { createNames } from './hapnin/names.js';

const APP = APPS.find((a) => a.id === 'hapnin');
const PAPER = 30.95; // where the map we dive through lies, in this chapter's measure
const STREET = GROUND + 0.42; // the height of the eye in the street shot
const FAR_SHARP = 250; // dots for a line of the far row of names on a phone, where a capital never covers more than 170 of the screen's own
const SUN = [-10, 6.2, 5.5], DAYLIGHT = 3.4; // a low afternoon sun from the side, so every house lays a long shadow on the next
const DUSK_SKY = { top: '#6f78b6', low: '#e9a886', band: '#ffc79a' }, NIGHT_SKY = { top: '#060918', low: '#141126', band: '#4a2f4c' };
// where the tram is along the street: it goes with the scroll, always the same way
const tramAt = createTrack([{ t: 0, v: -10 }, { t: 0.6, v: -3 }, { t: 1.1, v: 1.6 }, { t: 1.3, v: 2.8 }, { t: 1.6, v: 4.6 }, { t: 2.3, v: 10 }], 'v', 0);
// how far the evening has come, on the chapter's clock
const evening = createTrack([{ t: 0.3, v: 0 }, { t: 1.0, v: 0.5 }, { t: 1.5, v: 0.84 }, { t: 2.0, v: 1 }], 'v', 0);
// the words of the evening lie on a slip of the paper the city stands on, so dark ink stays readable over lit windows
const SLIP = { color: '#1e1712', background: 'rgba(251, 246, 238, 0.95)', padding: '20px 24px 22px', borderRadius: '14px', boxShadow: '0 18px 48px rgba(22, 16, 40, 0.3)', maxWidth: 'min(88vw, 440px)' };
function card(k, el) {
  if (!el.dataset.slip) { el.dataset.slip = '1'; Object.assign(el.style, SLIP); el.style.setProperty('--ink', '#1e1712'); el.style.setProperty('--under', '#fbf6ee'); }
  el.style.opacity = clamp(Math.min(k, 1 - k) * 14);
}
const SKY = {
  vertexShader: 'varying vec3 vWay; void main() { vWay = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `precision highp float; varying vec3 vWay; uniform vec3 top, low, band; uniform float amount;
    void main() { float h = normalize(vWay).y; vec3 c = mix(low, top, smoothstep(-0.02, 0.5, h)); c = mix(c, band, exp(-abs(h - 0.02) * 7.0) * 0.8); gl_FragColor = vec4(c, amount); }`,
};

export default {
  id: 'hapnin', name: 'Hapnin', early: 0.8, late: 0.4,
  world: { top: '#fbf6ee', low: '#efe3d2', ink: '#1e1712', accent: '#b8402a', light: true },
  stills: [0.4, 1.1, 1.75],
  camera: [
    { t: -0.52, at: [0.3, 2.9, 32.6], look: [0, 3.1, 29], fov: 34, roll: -1 },
    { t: -0.4, at: [0.14, 2.85, 30.9], look: [0, 2.6, 22], fov: 34, roll: 0 },
    { t: -0.2, at: [0, 2.7, 23.5], look: [0, 1.2, 0], fov: 34, roll: 0 },
    { t: 0, at: [-0.6, 2.0, 16.8], look: [0.3, 1.25, 0], fov: 33, roll: 0, shift: [0, 0.14], tallShift: [-0.12, 0.13], tallFov: 0.74, rest: true },
    { t: 0.55, at: [0.8, 1.7, 15.6], look: [0.2, 1.15, 0], fov: 33, roll: 0, shift: [0, 0.14], tallShift: [-0.12, 0.13], tallFov: 0.74 },
    { t: 0.8, at: [-5.6, 0.7, 9.0], look: [-2.0, -0.4, 1.4], fov: 33, roll: 0, shift: [0, 0] },
        { t: 1.1, at: [-7.2, STREET, 2.96], look: [-1.2, GROUND + 0.8, 1.5], fov: 34, roll: -2, tallFov: 1.3, rest: true },
    { t: 1.3, at: [-6.0, STREET + 0.08, 3.0], look: [-1.0, GROUND + 0.85, 1.5], fov: 34, roll: -1, tallFov: 1.3 },
    { t: 1.6, at: [3.5, 1.0, 9.6], look: [3.6, 1.45, 0.4], fov: 32, roll: 0, tallShift: [-0.34, 0.06], tallFov: 1.25, rest: true },
    { t: 1.95, at: [3.9, 1.2, 9.0], look: [3.8, 1.5, 0.4], fov: 32, roll: 0, tallShift: [-0.34, 0.06], tallFov: 1.25 },
    { t: 2.6, at: [0, 3, 7.6], look: [0, 4.2, -0.9], fov: 38, roll: 3 },
  ],
  suit: [
    { t: -0.68, at: [-0.5, 2.4, 32.3], turn: [-180, 80, 0], size: 0.34, pose: 'dive', lamps: 2 },
    { t: -0.4, at: [-0.4, 2.6, 28.5], turn: [-180, 70, 0], size: 0.36, pose: 'dive' },
    { t: 0, at: [-5.4, 2.6, 8.5], turn: [-150, 0, 6], size: 0.6, pose: 'float' },
    { t: 0.55, at: [-5.0, 2.8, 8.0], turn: [-140, 0, -4], size: 0.6, pose: 'float' },
    { t: 1.1, at: [-2.6, GROUND + 1.0, 2.3], turn: [-120, 0, 4], size: 0.3, pose: 'float' },
    { t: 1.6, at: [1.5, 0.2, 4.4], turn: [170, 0, 4], size: 0.5, pose: 'reach' },
    { t: 2.30, at: [3.2, 0.6, 1.4], turn: [-140, 0, -4], size: 0.59, pose: 'float' },
  ],
  spark: [
    { t: -0.66, at: [-0.09, 3.19, 31.2], power: 1.4, big: 0.02 },
    { t: -0.45, at: [0, 2.9, 27], power: 1.3, big: 0.04 },
    { t: 0, at: [2.5, 3.2, 4], power: 1, big: 0.06 },
    { t: 0.6, at: [VENUE.x, GROUND + 1.5, VENUE.front + 0.7], power: 1.2, big: 0.04 },
    { t: 1.0, at: [VENUE.x, GROUND + 0.5, VENUE.front + 0.3], power: 1.4, big: 0.025 },
    { t: 1.6, at: [SCREEN.x - 1.5, GROUND + SCREEN.foot + SCREEN.high + 0.3, SCREEN.z + 0.3], power: 1, big: 0.05 },
    { t: 2.40, at: [1.9, 1.5, 2], power: 1, big: 0.05 },
  ],
  // the room goes from paper to dusk to night with the city in it
  mood: [{ t: 0.9, ink: '#1e1712', top: '#fbf6ee', low: '#efe3d2' }, { t: 1.42, ink: '#fff4e2', top: '#4a4470', low: '#3a2c44' }, { t: 2.05, ink: '#fff4e2', top: '#0c1026', low: '#07060f' }],
  air: [
    { t: -0.5, sun: [-0.5, 0.7, 0.6], sunTint: '#ffffff', sunPower: 3.2, room: 26, dust: 0.25 },
    { t: 0.4, sunTint: '#ffffff', sunPower: 3.2 },
    { t: 1.1, sunTint: '#ffb486', sunPower: 2.2 },
    { t: 1.9, sunTint: '#9aa6ff', sunPower: 1.5 },
  ],
  lens: [
    { t: -0.5, focus: [0, 2.8, 30], opening: 0.004, blur: 0.012 },
    { t: 0, focus: [0, 0, 1.2], opening: 0.004, blur: 0.012 },
    { t: 0.7, focus: [0, 0, 1.2], opening: 0.004, blur: 0.012 },
    { t: 1.1, focus: [VENUE.x, GROUND + 0.5, VENUE.front], opening: 0.003, blur: 0.012 },
    { t: 1.4, focus: 'suit', opening: 0.005, blur: 0.012 }, // he crosses close before the lens on the way to the square
    { t: 1.6, focus: [SCREEN.x, 1.6, SCREEN.z], opening: 0.008, blur: 0.012 },
    { t: 2.6, focus: [SCREEN.x, 1.6, SCREEN.z], opening: 0.008, blur: 0.012 },
  ],
  words: [
    { at: [0.04, 0.7], place: 'bl', phone: 'b', enter: 'up', leave: 'up', className: 'hapnin-line', parts: [['label', APP.name], ['title', APP.line.replace(', ', ',\n')]] },
    { at: [1.5, 2.25], place: 'l', phone: 'b', enter: 'left', leave: 'up', set: card, parts: [['small', APP.facts], ['actions', [{ label: 'Visit hapnin.city', href: APP.url }, { label: 'How I built it', page: 'hapnin', quiet: true }]]] },
  ],
  marks: [
    { at: [0.42, 0.98], on: (out, ctx, live) => out.copy(live.read.door), side: 'r', reach: 70, phone: true, lines: (ctx, live) => [`${live.read.lit.toLocaleString('en')} of ${live.read.windows.toLocaleString('en')} windows lit`, `doors ${Math.round(live.read.open * 100)}% open`] },
  ],

  async build({ stock, small, films }) {
    if (!document.querySelector('link[href$="hapnin.css"]')) document.head.append(Object.assign(document.createElement('link'), { rel: 'stylesheet', href: new URL('./hapnin.css', import.meta.url).href }));
    const room = createRoom({ stock, small, from: SUN, reach: 12, key: '#fff0dc', keyPower: DAYLIGHT, shadow: 0.78, power: 0.8 }), scene = room.scene;
    const city = createCity({ small }), screen = await createScreen(films, 'hapnin', { high: SCREEN.high, corner: 0.02 });
    // one row of cities above the roofs. The address hangs between the houses and only lights up with the evening, so the two never run into each other
    const names = createNames([
      { names: ['Delhi', 'Mumbai', 'Bengaluru', 'Hyderabad', 'Chennai', 'Kolkata', 'Pune', 'Jaipur', 'Goa'], high: 2.2, y: 5.6, z: -11, gap: 3.2, glide: -5, creep: -0.12, day: '#b8402a', dusk: '#ffd2a6', amount: [1, 0.9], stretch: 'expanded', ...(small && { sharp: FAR_SHARP }) },
      { names: ['hapnin.city'], high: 0.9, y: 2.35, z: -1.36, gap: 9.6, glide: 2.2, creep: 0.1, day: '#ff9a66', dusk: '#ff9a66', amount: [0, 1] },
    ]);
    room.light(city.group);
    // small parts would each cost a second drawing for a shadow nobody can see
    city.group.traverse((o) => { if (o.isMesh && !o.isInstancedMesh && o.castShadow) { o.geometry.computeBoundingSphere(); o.castShadow = o.geometry.boundingSphere.radius > 0.7; } });
    // the screen in the square: a dark frame on two legs, the film in it
    const at = [SCREEN.x, GROUND + SCREEN.foot + SCREEN.high / 2, SCREEN.z], stand = new THREE.Group(), iron = new THREE.MeshStandardMaterial({ color: '#1c1a1f', roughness: 0.5 });
    const part = (w, h, d, x, y, z) => { const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), iron); mesh.position.set(x, y, z); mesh.castShadow = w > 1; stand.add(mesh); };
    part(screen.wide + 0.22, SCREEN.high + 0.22, 0.14, 0, 0, -0.08);
    for (const s of [-1, 1]) part(0.12, SCREEN.foot, 0.12, s * (screen.wide / 2 - 0.3), -SCREEN.high / 2 - SCREEN.foot / 2, -0.08);
    part(screen.wide + 0.5, 0.06, 0.7, 0, -SCREEN.high / 2 - SCREEN.foot + 0.03, -0.08);
    stand.add(screen.mesh);
    stand.position.set(...at);
    const sky = new THREE.Mesh(new THREE.SphereGeometry(27, 32, 16), new THREE.ShaderMaterial({ ...SKY, uniforms: { top: { value: new THREE.Color() }, low: { value: new THREE.Color() }, band: { value: new THREE.Color() }, amount: { value: 0 } }, side: THREE.BackSide, transparent: true, depthWrite: false, toneMapped: false }));
    sky.renderOrder = -5;
    const dusk = new THREE.HemisphereLight('#5b6bd6', '#3a3050', 0);
    scene.add(sky, names.group, city.group, stand, dusk);

    const read = { door: new THREE.Vector3(2.0, GROUND + 0.05, 4.7), lit: 0, windows: city.windows, open: 0 }, eye = new THREE.Vector3(), day = new THREE.Color('#fff0dc'), dusky = Object.fromEntries(Object.entries(DUSK_SKY).map(([name, c]) => [name, new THREE.Color(c)])), nightly = Object.fromEntries(Object.entries(NIGHT_SKY).map(([name, c]) => [name, new THREE.Color(c)])), gold = new THREE.Color('#ffa56a'), blue = new THREE.Color('#6f80ff'), spot = new THREE.Vector3();
    let pulse = 0;
    const set = (c, ctx) => {
      eye.copy(ctx.camera.position).applyMatrix4(ctx.inverse);
      scene.visible = eye.z < PAPER && c < 3.2; // nothing of the city shows until we are through the paper
      if (!scene.visible) return;
      pulse = damp(pulse, 0, 0.4, ctx.dt);
      const n = clamp(evening(c)[0] + pulse * 0.6), open = smooth(seg(c, 0.75, 1.15));
      room.set(c, ctx);
      const dark = smooth(seg(n, 0.55, 1));
      room.sun.intensity = lerp(DAYLIGHT, 0.12, smooth(n));
      room.sun.color.copy(day).lerp(gold, smooth(seg(n, 0.1, 0.45))).lerp(blue, smooth(seg(n, 0.45, 0.85)));
      scene.environmentIntensity = lerp(0.8, 0.045, smooth(n));
      dusk.intensity = n * lerp(1.3, 0.38, dark);
      sky.material.uniforms.amount.value = smooth(seg(n, 0, 0.3));
      for (const name in dusky) sky.material.uniforms[name].value.copy(dusky[name]).lerp(nightly[name], dark);
      city.reach(live(c) && ctx.ptr.awake > 0.3 ? nearestPin(ctx) : -1);
      city.set(ctx, { n, open, c, tram: tramAt(c)[0] });
      names.set(c, ctx, smooth(seg(n, 0.15, 0.7)));
      screen.u.gain.value = 0.9 + 0.4 * n;
      if (c > -0.3 && films.now('hapnin')?.currentTime > 1.5) screen.play(); // the film opens on a dark picture: the still stays up until that is past
      read.lit = city.lit(n); read.open = open;
    };
    const live = (c) => c > 0.05 && c < 2.45;
    const nearestPin = (ctx) => {
      let best = 0, least = Infinity;
      // measured on the screen, where the hand is
      city.stands.forEach(([x, y, z], i) => { spot.set(x, y, z).applyMatrix4(city.group.matrixWorld).project(ctx.camera); const d = (spot.x - ctx.ptr.x) ** 2 + (spot.y - ctx.ptr.y) ** 2; if (spot.z < 1 && d < least) { least = d; best = i; } });
      return best;
    };
    // a press brings the evening on for a moment, and the nearest pin jumps
    const press = (ctx, c) => {
      if (!live(c)) return false;
      pulse = 1;
      city.hop(nearestPin(ctx));
      return true;
    };
    const over = (ctx, c) => live(c);
    return { scene, read, set, press, over };
  },
};
