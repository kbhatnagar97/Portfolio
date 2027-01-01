// Proof. A slow flight through the dark past eleven framed certificates and awards, each one lit as the lens reaches it,
// while far behind them a number in solid gold counts up to 983 of 1000. Then we arrive at the gold figures, and they melt.
import * as THREE from 'three';
import { when } from '../pages/html.js';
import { createGrains } from '../engine/grains.js';
import { clamp, damp, lerp, seg, smooth } from '../engine/clock.js';
import { createGallery } from './proof/gallery.js';
import { createGold } from './proof/gold.js';
import { SINK, createMelt, poolAt } from './proof/melt.js';
import { CAMERA, FIGURES, FOCUS, HOLD, LAST_PRINT, LEN, MELT, PRINTS, SPARK, SUIT, countAt, printAt, toTheTurn, topAt } from './proof/hang.js';

const SOAK = 0.16, SOAK_AFTER = 18; // left alone, the melting goes this much further, over this many seconds
const FAR_GAIN = 0.25; // how bright the gold is while it stands far behind the prints, so the eye stays on the print
const EMPTY = 10; // the field of the picture of figures that holds nothing

// the words beside the print that is before us. They change while they cannot be seen: the scroll fades them out on the way from one print to the next
function createNote() {
  const root = document.createElement('div'), make = (tag, name) => { const el = Object.assign(document.createElement(tag), { className: name }); root.append(el); return el; };
  root.className = 'proof-note';
  const nth = make('p', 'nth'), name = make('p', 'name'), who = make('p', 'who'), why = make('p', 'why');
  let shown = -1, seen = -1;
  return {
    root,
    set(c) {
      const i = printAt(c), clear = smooth(seg(toTheTurn(c), 0.012, 0.06));
      if (i !== shown) { const { cred } = PRINTS[i]; shown = i; nth.textContent = `${String(i + 1).padStart(2, '0')} of ${PRINTS.length}, ${cred.kind}`; name.textContent = cred.title; who.textContent = `${cred.issuer}, ${when(cred.date)}`; why.textContent = cred.line; }
      if (clear !== seen) root.style.opacity = (seen = clear).toFixed(3);
    },
  };
}
const note = createNote();

// the three figures of a number, with the next ones they are flowing into. Hundreds, tens, ones
function figuresOf(count, from, to, mixes) {
  const n = Math.floor(count), f = smooth(count - n), ones = n % 10, tens = Math.floor(n / 10) % 10, hundreds = Math.floor(n / 100) % 10, next = n + 1;
  from.set(n >= 100 ? hundreds : EMPTY, n >= 10 ? tens : EMPTY, ones);
  to.set(next >= 100 ? Math.floor(next / 100) % 10 : EMPTY, next >= 10 ? Math.floor(next / 10) % 10 : EMPTY, next % 10);
  mixes.set(next % 100 === 0 ? f : 0, next % 10 === 0 ? f : 0, f);
}

// its own styles, asked for as soon as the chapter is known, so the words are dressed before they are first shown.
// The number changes with the sheet, so nothing that has kept the old one goes on using it
document.head.append(Object.assign(document.createElement('link'), { rel: 'stylesheet', href: new URL('./proof.css', import.meta.url).href }));

export default {
  id: 'proof', name: 'Proof', early: 0.1, late: 0.5,
  world: { top: '#1a1206', low: '#070401', ink: '#fff1d0', accent: '#f0b13c', light: false, size: 46, at: [0, 0, -18] },
  stills: [PRINTS[0].t, LAST_PRINT, 3.42, 4.3],
  camera: CAMERA, suit: SUIT, spark: SPARK, lens: FOCUS,
  air: [
    { t: -0.8, sun: [-0.5, 0.7, 0.6], sunTint: '#ffffff', sunPower: 3, room: 30, dust: 0.5 },
    { t: 0.1, sun: [-0.3, 0.8, 0.5], sunTint: '#ffe2b0', sunPower: 2.4, room: 14, dust: 0.5 },
    { t: 2.9, sun: [-0.3, 0.8, 0.5], sunTint: '#ffe2b0', sunPower: 2.4, room: 14, dust: 0.5 },
    { t: 3.4, sun: [-0.6, 0.6, 0.5], sunTint: '#ffd9a0', sunPower: 3.4, room: 26, dust: 0.35 },
    { t: LEN, sun: [-0.2, 0.9, 0.3], sunTint: '#ffd9a0', sunPower: 3.4, room: 22, dust: 0.5 },
  ],
  words: [
    { at: [0, LAST_PRINT + HOLD + 0.07], in: 0.05, out: 0.07, place: 'l', phone: 'b', enter: 'fade', leave: 'fade', parts: [['html', note.root]], set(k) { note.set(k * (LAST_PRINT + HOLD + 0.07)); } },
    // both lines stand in the dark over the figures, where nothing moves behind them
    { at: [3.2, 3.76], in: 0.2, place: 'tl', phone: 't', enter: 'up', leave: 'up', parts: [['say', '983 of 1000: my score as a\nClaude Certified Architect, Professional.']] },
    { at: [4.0, 4.58], in: 0.2, place: 'tl', phone: 't', enter: 'up', leave: 'up', parts: [['say', 'Scroll and it melts.\nStop, and it goes on dripping.']] },
  ],
  marks: [
    // hung over the middle figure, in the dark above it
    { at: [3.5, 4.7], side: 't', reach: 54, on: (out, ctx, live) => out.set(FIGURES[0] + 0.9, topAt(live.melt, 0.9) + 0.25, FIGURES[2] + 0.4),
      lines: (ctx, live) => [`${Math.round(live.melt * 100)}% melted`, `${live.fallen} drops, pool ${live.depth.toFixed(2)} deep`] },
  ],

  async build({ renderer, stock, small, act, one }) {
    await document.fonts.load('800 200px Archivo');
    const scene = new THREE.Scene(), gold = await createGold(renderer, small ? { part: 0.6, steps: [44, 14], edge: 0.1, broad: 1 } : { part: 0.64, steps: [72, 26] }), gallery = await createGallery({ stock }), melt = createMelt();
    scene.environment = stock.room({ top: 3.2, side: 1.8, amb: '#1c1408', warm: '#ffe6bc', cool: '#ffe9d2' });
    scene.environmentIntensity = 0.7;

    // the light on the pool, rising: gold points that go up with us into what comes next
    const rise = { value: 0 }, lights = createGrains({ count: small ? 500 : 1400, seed: 6, uniforms: { rise, centre: { value: new THREE.Vector3(...FIGURES) } }, declare: 'uniform float rise; uniform vec3 centre;',
      place: `float a = seed.x * 6.28318, r = 1.0 + 15.0 * sqrt(seed.y), up = rise * (0.25 + seed.w * 1.4) * 34.0 - seed.z * 5.0;
        g.at = centre + vec3(cos(a) * r, -2.9 + max(up, 0.0) + 0.1 * sin(time * (0.5 + seed.w) + seed.x * 30.0), sin(a) * r + 4.0) + vec3(sin(time * 0.3 + seed.z * 40.0), 0.0, cos(time * 0.27 + seed.w * 50.0)) * 0.3 * smoothstep(0.0, 3.0, up);
        g.size = 0.03 + 0.09 * pow(seed.w, 4.0); g.color = mix(vec3(1.0, 0.62, 0.2), vec3(1.0, 0.9, 0.62), seed.z); g.speed = vec3(0.0, 2.0 * step(0.0, up), 0.0);
        g.power = smoothstep(0.0, 0.5, up + rise * 3.0) * smoothstep(0.02, 0.25, rise) * (0.5 + 1.6 * pow(seed.w, 3.0)) * (0.7 + 0.3 * sin(time * (1.0 + seed.y) + seed.x * 80.0));` });
    scene.add(gold.mesh, gallery.group, lights.mesh);
    await gold.warm();

    const centre = new THREE.Vector3(...FIGURES), eye = new THREE.Vector3(), touch = new THREE.Vector3(), flat = new THREE.Vector3(0, 1, 0), onPool = new THREE.Vector3(), [from, to] = MELT;
    let soak = 0, before = 0, hot = null, stirred = 0;
    const live = {
      scene, centre, count: 0, melt: 0, depth: 0, fallen: 0,
      set(c, ctx) {
        // the scroll melts it. Left alone it goes on by itself. What it melted alone is not taken back: the scroll first has to catch up with it
        const scrolled = smooth(seg(c, from, to)), gone = scrolled - before, still = Math.abs(gone) < 1e-5 && scrolled > 0.02 && scrolled < 0.98;
        soak = clamp(still ? soak + (ctx.dt / SOAK_AFTER) * SOAK : soak - (gone > 0 ? gone : ctx.dt * 0.3 * SOAK), 0, SOAK);
        before = scrolled;
        const m = clamp(scrolled + soak), u = gold.u, pool = poolAt(m);
        live.melt = m;
        live.count = countAt(c);
        figuresOf(live.count, u.from.value, u.to.value, u.mixes.value);
        centre.set(FIGURES[0], FIGURES[1] - SINK * m * m, FIGURES[2]);
        u.centre.value.copy(centre);
        u.melt.value = m;
        u.pool.value = centre.y + pool;
        u.lake.value = smooth(seg(c, from - 0.5, from + 0.1));
        u.gain.value = smooth(seg(c, -0.7, -0.1)) * lerp(FAR_GAIN, 1, smooth(seg(c, LAST_PRINT, LAST_PRINT + 0.4)));
        melt.set(u, m, ctx.t, pool);
        live.fallen = melt.fallen;
        live.depth = pool - poolAt(0);

        // the pointer draws rings on the pool, and warms the print under it
        eye.copy(ctx.camera.position).applyMatrix4(ctx.inverse);
        const ring = u.rings.value.at(-1), met = c > from - 0.3 && ctx.ptr.awake > 0.05 && ctx.ptr.on(onPool.set(0, u.pool.value, 0).applyMatrix4(one.matrix), ctx.camera, touch, flat.set(0, 1, 0).transformDirection(one.matrix));
        stirred = damp(stirred, met ? ctx.ptr.awake : 0, 4, ctx.dt);
        if (met) { touch.applyMatrix4(ctx.inverse); ring.x = touch.x - centre.x; ring.y = touch.z - centre.z; }
        ring.z = 0.6 + (ctx.t % 1.6);
        ring.w = stirred * 0.09 * (1 - (ctx.t % 1.6) / 1.6);
        hot = c < 3.2 ? gallery.prints.find((p) => p.paper === ctx.ptr.over(gallery.papers, ctx.camera)?.object) || null : null;
        gallery.set(c, ctx, hot);

        rise.value = seg(c, 4.55, 6.2);
        lights.mesh.visible = rise.value > 0;
        if (lights.mesh.visible) lights.set(ctx);
        gold.mesh.visible = u.gain.value > 0.001;
        if (gold.mesh.visible) gold.paint(ctx, Math.max(2, eye.distanceTo(centre) - 1));
      },
      over: () => Boolean(hot),
      press() { if (!hot) return false; act({ page: 'career', at: hot.cred.id }); return true; },
    };
    return live;
  },
};
