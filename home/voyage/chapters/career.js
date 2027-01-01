// The career as a drive. A floodlit road winds up a hill at night: its length is time, its height is the level.
// The gold ring rolls up it in one take, from the valley mist past every role to the top, while the words roll on a drum beside it.
import * as THREE from 'three';
import { FOOT } from '../../lib/circuit/ground.js';
import { noisePicture } from '../../lib/noise.js';
import { RACE } from '../pages/html.js';
import { createGrains } from '../engine/grains.js';
import { clamp, damp, seg, smooth } from '../engine/clock.js';
import { createCircuit } from './career/circuit.js';
import { RADIUS } from './career/ring.js';
import { createRoll } from './career/roll.js';
import { CAMERA, FOCUS, FROM, LEN, MONTHS_IN_ALL, SPARK, STOPS, SUIT, TO, dateAt, monthsAt, ride } from './career/ride.js';

const LEAN = 0.24, PUSH = 16; // how far the ring tips toward the pointer, in radians, and how fast a press sets it spinning, in radians a second
const RISE = 3.9; // how much higher the top of the road is than its start, as lib/circuit/ground.js lays it
const MIST = ['#2f7a5e', '#1b5a44'];
const roll = createRoll(), more = { label: 'Everything I did there', page: 'career', at: STOPS[0].at, quiet: true };

// the climb as a small graph: how high every stretch lies, and how far the ring has come
function createGraph() {
  const W = 300, H = 96, top = STOPS.at(-1).level, x = (t) => t * W, y = (level) => H - (level / top) * (H - 8) - 4;
  const steps = (to) => STOPS.filter((s) => s.a <= to).map((s, i) => `${i ? 'L' : 'M'}${x(s.a).toFixed(1)} ${y(s.level).toFixed(1)} L${x(Math.min(to, s.b)).toFixed(1)} ${y(s.level).toFixed(1)}`).join(' ');
  const root = document.createElement('div');
  root.className = 'career-graph';
  root.innerHTML = `<svg viewBox="0 0 ${W} ${H}" aria-hidden="true"><path class="all" d="${steps(1)}"/><path class="done"/><circle r="5"/></svg><p><span>2016</span><span class="climbed"></span><span>today</span></p>`;
  const done = root.querySelector('.done'), dot = root.querySelector('circle'), climbed = root.querySelector('.climbed');
  let before = -1;
  return { root, set(t, level, high) { if (Math.abs(t - before) < 0.0005) return; before = t; climbed.textContent = `${Math.round(high * 100)}% of the climb`; done.setAttribute('d', steps(t)); dot.setAttribute('cx', x(t).toFixed(1)); dot.setAttribute('cy', y(level).toFixed(1)); } };
}
const graph = createGraph();

// the reading that rides with the ring, as the timing tag of a race on television: its own dark plate, so it can be read over boards, trees and lamps
function createTag() {
  const root = document.createElement('div'), line = document.createElement('i'), plate = document.createElement('p'), spot = new THREE.Vector3();
  root.className = 'career-tag';
  root.append(line, plate);
  let said = '', since = 1, side = '';
  return {
    root,
    // ring: where its middle is, in the chapter. lines: what to say. Hidden while the ring is out of the picture
    set(ring, matrix, ctx, lines) {
      spot.copy(ring).applyMatrix4(matrix).project(ctx.camera);
      const seen = spot.z < 1 && Math.abs(spot.x) < 0.98 && Math.abs(spot.y) < 0.9, x = ((spot.x + 1) * ctx.W) / 2, y = ((1 - spot.y) * ctx.H) / 2;
      root.style.visibility = seen ? '' : 'hidden';
      if (!seen) return;
      const to = x > ctx.W - (ctx.tall ? TAG_ROOM.phone : TAG_ROOM.laptop) ? 'left' : 'right';
      if (to !== side) root.dataset.side = side = to;
      root.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
      since += ctx.dt;
      if (since < TAG_EVERY && said) return;
      since = 0;
      const text = lines.join('\n');
      if (text !== said) plate.textContent = said = text;
    },
  };
}
const TAG_ROOM = { laptop: 330, phone: 200 }, TAG_EVERY = 0.1; // pixels the plate needs to the right of the ring, and seconds between two readings: faster cannot be read
const tag = createTag();

// thin mist lying in the valley, in a few sheets one over the other. It drifts, and it opens where the lens is
function createMist(small) {
  const sheets = small ? 3 : 5, u = { noise: { value: noisePicture() }, time: { value: 0 }, eye: { value: new THREE.Vector3() }, tintA: { value: new THREE.Color(MIST[0]) }, tintB: { value: new THREE.Color(MIST[1]) } };
  const material = new THREE.ShaderMaterial({ uniforms: u, transparent: true, depthWrite: false, toneMapped: false,
    vertexShader: 'attribute float sheet; varying vec3 at; varying float nth; void main() { nth = sheet; at = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec3 at; varying float nth; uniform sampler2D noise; uniform float time; uniform vec3 eye, tintA, tintB;
      void main() { float r = length(at.xz), a = texture2D(noise, at.xz * 0.021 + nth * 0.37 + vec2(time * 0.004, time * 0.0017)).r, b = texture2D(noise, at.xz * 0.058 - nth * 0.21 - vec2(time * 0.006, 0.0) + a * 0.12).g;
        float thick = smoothstep(0.42, 0.78, a * 0.62 + b * 0.38) * smoothstep(40.0, 22.0, r) * smoothstep(1.2, 5.0, distance(eye, at));
        if (thick < 0.003) discard; gl_FragColor = vec4(mix(tintB, tintA, b) * (0.6 + 0.5 * a), thick * 0.34); }` });
  const parts = Array.from({ length: sheets }, (_, i) => { const g = new THREE.CircleGeometry(40, 48).rotateX(-Math.PI / 2).translate(0, FOOT + 0.22 + i * 0.3, 0); g.setAttribute('sheet', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count).fill(i), 1)); return g; });
  const mesh = new THREE.Group();
  parts.forEach((g, i) => { const sheet = new THREE.Mesh(g, material); sheet.renderOrder = 6 + i; mesh.add(sheet); });
  return { mesh, u };
}

// its own styles, asked for as soon as the chapter is known, so the words are dressed before they are first shown.
// The number changes with the sheet, so nothing that has kept the old one goes on using it
document.head.append(Object.assign(document.createElement('link'), { rel: 'stylesheet', href: new URL('./career.css', import.meta.url).href }));

export default {
  id: 'career', name: 'Career', early: 0.1, late: 0.4,
  world: { top: '#0f3d2e', low: '#071f17', ink: '#f1efe2', accent: '#ffc24a', light: false, size: 52 },
  stills: [0.2, 2.4, 3.6],
  camera: CAMERA, suit: SUIT, spark: SPARK, lens: FOCUS,
  air: [
    { t: -0.8, sun: [-0.5, 0.7, 0.6], sunTint: '#eaf6ee', sunPower: 2.6, room: 30, dust: 0.5 },
    { t: 0.6, sun: [0.4, 0.8, 0.45], sunTint: '#ffe9c2', sunPower: 2.8, room: 7, dust: 0.35 },
    { t: 5.0, sun: [0.4, 0.8, 0.45], sunTint: '#ffe9c2', sunPower: 2.8, room: 7, dust: 0.35 },
    { t: LEN, sun: [-0.5, 0.7, 0.6], sunTint: '#ffffff', sunPower: 2.8, room: 30, dust: 0.5 },
  ],
  words: [
    { at: [-0.1, 0.44], place: 'bl', phone: 'bl', enter: 'up', leave: 'up', parts: [['label', '2016 to today'], ['title', 'My career\nis a road.'], ['say', 'Its length is time. Its height is the level I worked at.']] },
    { at: [FROM + 0.12, TO + 0.1], in: 0.2, out: 0.2, place: 'l', phone: 'bl', enter: 'fade', leave: 'fade', className: 'career-drive',
      parts: [['html', roll.root], ['actions', [{ label: 'Race through it', href: RACE }, more]]],
      set(k, el, ctx) { more.at = STOPS[roll.set(FROM + 0.12 + k * (TO + 0.1 - FROM - 0.12), ctx)].at; } },
    { at: [0.9, TO], in: 0.2, out: 0.2, place: 'br', phone: 'br', enter: 'fade', leave: 'fade', parts: [['html', graph.root]] },
    { at: [0.72, 4.95], in: 0.16, out: 0.14, place: 'tl', phone: 'tl', enter: 'fade', leave: 'fade', className: 'career-reading', parts: [['html', tag.root]] },
    { at: [5.2, 5.66], place: 'l', phone: 'b', enter: 'up', leave: 'up', parts: [['say', 'Seen from above:\nsix stretches, each one\nhigher than the last.']] },
  ],
  async build({ stock, small, one }) {
    await document.fonts.load('800 96px Archivo');
    const scene = new THREE.Scene(), circuit = await createCircuit(STOPS, { small, place: one.matrix }), mist = createMist(small);
    scene.environment = stock.room({ top: 1.9, side: 1.3, amb: '#1c4436', warm: '#ffeec4', cool: '#a8e0d0' });
    scene.environmentIntensity = 0.66;
    const moon = new THREE.DirectionalLight('#d6f0e4', 1.1), warm = new THREE.DirectionalLight('#ffe3ae', 0.8), reach = 1.5;
    warm.position.set(-6, 5, -3);
    moon.castShadow = true;
    moon.shadow.mapSize.setScalar(small ? 512 : 1024);
    Object.assign(moon.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 0.5, far: 20 });
    Object.assign(moon.shadow, { radius: 4, bias: -0.0008, normalBias: 0.01, intensity: 0.7 });

    // the lamps on the masts glow, and open into discs when the lens looks elsewhere. A fine rain falls through their light
    const heads = circuit.heads, eye = { value: new THREE.Vector3() };
    const lamps = createGrains({ count: heads.length, seed: 2, more: (i) => [...heads[i].toArray(), 0], place: 'g.at = more.xyz; g.size = 0.045; g.color = vec3(1.0, 0.86, 0.58); g.power = 0.55 * (0.92 + 0.08 * sin(time * 2.3 + seed.x * 40.0));' });
    const rain = createGrains({ count: small ? 260 : 700, seed: 9, uniforms: { eye }, declare: 'uniform vec3 eye;',
      place: `float fall = 2.6 + seed.w * 1.4; vec3 box = vec3(9.0, 6.0, 9.0), p = (fract(seed.xyz - eye / box + vec3(time * 0.012, -time * fall / box.y, 0.0)) - 0.5) * box;
        g.at = eye + p; g.size = 0.006; g.speed = vec3(0.1, -fall, 0.0); g.color = vec3(0.75, 0.95, 0.85); g.power = 0.5 * smoothstep(4.5, 2.5, length(p)) * step(0.35, fract(seed.w * 9.7));` });
    scene.add(circuit.g, moon, moon.target, warm, mist.mesh, lamps.mesh, rain.mesh);

    const here = new THREE.Vector3(), now = { u: 0, i: 0, f: 0, t: 0 }, ringParts = [circuit.reach], touch = { lean: 0, spun: 0, warm: 0 };
    let hot = false, spin = 0;
    const live = {
      scene, ring: circuit.ring, now, rate: 0, months: 0,
      set(c, ctx) {
        Object.assign(now, ride(c));
        // the ring answers the pointer: it tips toward it, glows under it, and a press sets it spinning on
        hot = c > FROM && c < TO + 0.2 && Boolean(ctx.ptr.over(ringParts, ctx.camera));
        touch.warm = damp(touch.warm, hot ? 1 : 0, 6, ctx.dt);
        touch.lean = ctx.ptr.sx * LEAN * ctx.ptr.awake;
        spin = damp(spin, 0, 1.8, ctx.dt);
        touch.spun += spin * ctx.dt;
        circuit.set(now.t, ctx.t, touch);
        const months = monthsAt(now);
        live.rate = ctx.dt > 0 ? damp(live.rate, Math.abs(months - live.months) / Math.max(ctx.dt, 0.008), 6, ctx.dt) : live.rate;
        live.months = months;
        graph.set(now.t, STOPS[now.i].level, clamp((circuit.ring.position.y - RADIUS - FOOT - 0.06) / RISE));
        tag.set(circuit.ring.position, one.matrix, ctx, ctx.tall ? [dateAt(now), `month ${Math.round(months)} of ${MONTHS_IN_ALL}`] : [`${dateAt(now)}, month ${Math.round(months)} of ${MONTHS_IN_ALL}`, `${live.rate.toFixed(1)} months a second`]);
        // the moon's shadow stays with the ring
        moon.target.position.copy(circuit.ring.position);
        moon.position.copy(circuit.ring.position).add(here.set(3, 8, 4));
        here.copy(ctx.camera.position).applyMatrix4(ctx.inverse);
        mist.u.eye.value.copy(here);
        mist.u.time.value = ctx.t;
        eye.value.copy(here);
        const riding = smooth(seg(c, -0.2, 0.3)) * (1 - smooth(seg(c, 5.3, 5.9)));
        rain.mesh.visible = riding > 0.01;
        lamps.set(ctx);
        if (rain.mesh.visible) rain.set(ctx);
      },
    };
    live.over = () => hot;
    live.press = () => { if (!hot) return false; spin = PUSH; return true; };
    return live;
  },
};
