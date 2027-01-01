// Habit Tracker. A field of keys, one for every day, far wider than the screen. Rows press themselves in waves as streaks grow,
// one key is ticked up close, a block of keys goes down as a lift, brings the exercise man up for his squats and takes him down again, and a meal is typed on the letters.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { APPS } from '../../data.js';
import { createRoom } from '../engine/room.js';
import { createScreen } from '../engine/screen.js';
import { createGrains } from '../engine/grains.js';
import { clamp, damp, easeOut, seg, smooth, smoother } from '../engine/clock.js';
import { TOP, createKeys } from './habit/keys.js';
import { createLift } from './habit/lift.js';

const APP = APPS.find((a) => a.id === 'habit');
const MEAL = '2 roti and dal'; // the app's own example of a meal you can type
const WHEN = { tick: [0.76, 0.84], lift: [1.12, 1.3, 1.34, 1.72], leave: [2.0, 2.2, 2.24, 2.42], screen: [1.92, 2.2], type: [2.2, 2.5] };
const STREAK = 11; // days already ticked before the one you watch
const SEAT = [5, 3]; // the key the astronaut sits on, counted from the middle
const SCREEN_HIGH = 4.3;

// the count starts with the first squat he has finished in front of you
const squatLines = (ctx, live) => [live.lift.count() ? `squat ${live.lift.count()}` : 'barbell squat', `bar ${live.lift.barHigh().toFixed(2)} m up`];

// how far through the typing the scroll is: letters done, and how far down the one being struck
const typed = (c) => { const at = seg(c, ...WHEN.type) * (MEAL.length + 0.5); return { done: Math.min(MEAL.length, Math.floor(at)), strike: at % 1 }; };

function typedLine() {
  const el = Object.assign(document.createElement('p'), { className: 'habit-typed' }), text = document.createElement('b');
  el.append(Object.assign(document.createElement('span'), { textContent: 'Lunch' }), text, Object.assign(document.createElement('em'), { textContent: 'Counted' }));
  return { el, text };
}
const line = typedLine();

// loose motes over the keys, pale and dark, that the lens turns into soft discs
const MOTES = `
  vec3 p = vec3((seed.x - 0.5) * 30.0, 0.9 + seed.y * 5.5, (seed.z - 0.5) * 24.0 - 1.0);
  p += vec3(sin(time * 0.21 + seed.w * 40.0), sin(time * 0.17 + seed.x * 50.0) * 0.6, cos(time * 0.15 + seed.y * 60.0)) * 0.6;
  g.at = p; g.size = 0.012 + 0.034 * pow(seed.w, 4.0);
  g.color = fract(seed.w * 7.3) < 0.7 ? vec3(1.0) : vec3(0.04, 0.2, 0.09); g.power = 0.85;`;

export default {
  id: 'habit', name: 'Habit Tracker', early: 0.1, late: 0.4,
  world: { top: '#45e070', low: '#1fb94a', ink: '#06210f', accent: '#ffffff', light: true },
  stills: [0.02, 0.9, 1.85, 2.5],
  camera: [
    { t: -0.72, at: [28, 78, 122], look: [5, 70, 16], fov: 60, roll: -7, shift: [0, 0], tallShift: [0, 0], tallFov: 1 },
    { t: -0.42, at: [10, 58, 62], look: [0, 0, 0], fov: 44, roll: 4 },
    { t: -0.17, at: [2, 30, 23], look: [0, 0, -2], fov: 36, roll: 2 },
    { t: 0, at: [0, 3.9, 10.8], look: [0, 0.6, -3], fov: 32, roll: 0, tallShift: [0, 0.05], tallFov: 0.9, rest: true },
    { t: 0.3, at: [0.2, 3.6, 10.3], look: [0, 0.6, -3], fov: 32, roll: 0, tallFov: 0.9 },
    { t: 0.62, at: [-0.2, 1.6, 1.4], look: [-0.9, 0.45, -2.5], fov: 26, roll: -2, tallFov: 0.8 },
    { t: 0.86, at: [-0.33, 1.27, -1.12], look: [-0.93, 0.47, -2.55], fov: 22, roll: 0, tallShift: [0, 0.04], tallFov: 0.62, rest: true },
    { t: 1.1, at: [-0.2, 1.33, -1.02], look: [-0.93, 0.47, -2.55], fov: 22, roll: 1, tallFov: 0.62 },
    { t: 1.4, at: [1.6, 3.5, 3.3], look: [-4.6, 0.7, -3.6], fov: 32, roll: -3, tallFov: 0.9 },
    { t: 1.72, at: [0.2, 1.7, 2.5], look: [-5.4, 2.3, -4.0], fov: 32, roll: 0, tallShift: [0, 0.02], tallFov: 1.02, rest: true },
    { t: 1.92, at: [0.7, 1.8, 2.8], look: [-5.3, 2.3, -4.0], fov: 32, roll: 0, tallFov: 1.02 },
    { t: 2.28, at: [-3.4, 2.3, 10.4], look: [-0.6, 1.9, 2.2], fov: 32, roll: 0, shift: [0, 0], tallShift: [-0.2, -0.15], tallFov: 1.18, rest: true },
    { t: 2.56, at: [-3.2, 2.35, 10.6], look: [-0.6, 1.9, 2.2], fov: 32, roll: 0, tallShift: [-0.2, -0.15], tallFov: 1.18 },
    { t: 2.8, at: [-4.6, 5, 7], look: [-3.6, 3, -20], fov: 36, roll: 3, tallFov: 1 },
  ],
  suit: [
    { t: -0.85, at: [9, 112, 44], turn: [200, 80, 0], size: 1.2, pose: 'dive', lamps: 4 },
    { t: -0.7, at: [19, 83, 92], turn: [190, 84, 10], size: 4, pose: 'dive' },
    { t: -0.42, at: [4, 38, 22], turn: [176, 78, -8], size: 2.2, pose: 'dive' },
    { t: -0.16, at: [5, 10, 4], turn: [160, 40, 0], size: 1, pose: 'float', lamps: 5 },
    { t: 0.08, at: [3.41, 1.22, 1.17], turn: [200, 0, 0], size: 0.62, pose: 'sit', rest: true },
    { t: 2.5, at: [3.41, 1.22, 1.17], turn: [214, 0, 0], size: 0.62, pose: 'sit' },
    { t: 2.8, at: [6.5, 2.4, -7], turn: [182, 30, 6], size: 0.62, pose: 'fly' },
  ],
  spark: [
    { t: -0.85, at: [8, 100, 42], power: 1.2, big: 0.5 },
    { t: -0.5, at: [3, 36, 20], power: 1.3, big: 0.3 },
    { t: -0.1, at: [0, 4, 0], power: 1.2, big: 0.07 },
    { t: 0.3, at: [-2.4, 1.6, -0.6], power: 1, big: 0.05 },
    { t: 0.8, at: [-0.5, 0.95, -2.9], power: 1, big: 0.02 },
    { t: 1.12, at: [-1.6, 1.2, -3.4], power: 1, big: 0.02 },
    { t: 1.45, at: [-3.2, 1.3, -1.9], power: 1.1, big: 0.04 },
    { t: 1.9, at: [-2.5, 4.7, -3.0], power: 1, big: 0.04 },
    { t: 2.3, at: [0.2, 1.3, 4.6], power: 1, big: 0.03 },
    { t: 2.6, at: [1.6, 1.2, 4.2], power: 1.1, big: 0.03 },
    { t: 2.8, at: [0, 3.2, -9], power: 1.3, big: 0.07 },
  ],
  air: [
    { t: -0.72, sun: [-0.5, 0.75, 0.55], sunTint: '#ffffff', sunPower: 3.2, room: 60, dust: 0.5 },
    { t: 0, sun: [-0.5, 0.75, 0.55], sunTint: '#ffffff', sunPower: 3.2, room: 26, dust: 0.25 },
  ],
  lens: [
    { t: -0.72, focus: [0, 0, 0], opening: 0.002, blur: 0.02 },
    { t: 0, focus: [0, 0.5, -1.5], opening: 0.006, blur: 0.016 },
    { t: 0.5, focus: [-0.93, 0.5, -2.55], opening: 0.02, blur: 0.03 },
    { t: 0.86, focus: [-0.93, 0.5, -2.55], opening: 0.034, blur: 0.04 },
    { t: 1.1, focus: [-0.93, 0.5, -2.55], opening: 0.034, blur: 0.04 },
    { t: 1.5, focus: [-5.6, 2.2, -4.1], opening: 0.012, blur: 0.026 },
    { t: 1.92, focus: [-5.6, 2.2, -4.1], opening: 0.012, blur: 0.026 },
    { t: 2.28, focus: [1.9, 2, 2.2], opening: 0.014, blur: 0.024 },
    { t: 2.8, focus: [1.9, 2, 2.2], opening: 0.008, blur: 0.02 },
  ],
  words: [
    { at: [0.8, 1.22], place: 'b', phone: 'b', enter: 'up', leave: 'up', parts: [['say', 'A key for every day.']] },
    { at: [2.16, 2.8], place: 'tl', phone: 't', enter: 'up', leave: 'up', parts: [['title', 'Type your lunch.\nTick your day.'], ['html', line.el], ['small', APP.facts]],
      set(k) { const { done } = typed(2.16 + k * 0.64); if (line.text.textContent.length !== done) line.text.textContent = MEAL.slice(0, done); line.el.classList.toggle('done', done === MEAL.length); } },
    { at: [2.46, 2.8], place: 'bl', phone: 'b', enter: 'up', leave: 'up', parts: [['actions', [{ label: 'Visit habittracker.in', href: APP.url }, { label: 'How I built it', page: 'habit', quiet: true }]]] },
  ],
  marks: [
    { at: [0.04, 0.5], on: [-7.2, TOP, 2.2], side: 'l', reach: 80, lines: (ctx, live) => [`${live.keys.N} keys, one for a day`, `${live.pressed()} going down right now`] },
    { at: [0.72, 1.2], phone: true, on: (out, ctx, live) => out.set(live.keys.hero.x - 0.03, TOP, live.keys.hero.z + 0.13), side: 'b', reach: 84, lines: (ctx, live) => [`day ${live.keys.hero.day}`, `${live.streak()} days in a row`] },
    // beside the bar where the screen is wide, over his head where it is tall
    { at: [1.66, 2.0], on: (out, ctx, live) => live.lift.barAt(out, live.high), side: 'l', reach: 56, lines: squatLines },
    { at: [1.66, 2.0], phone: true, on: (out, ctx, live) => ctx.tall && live.lift.headAt(out, live.high), side: 't', reach: 44, lines: squatLines },
  ],

  async build({ stock, small, films }) {
    const sheet = Object.assign(document.createElement('link'), { rel: 'stylesheet', href: new URL('./habit.css', import.meta.url).href });
    document.head.append(sheet);
    const room = createRoom({ stock, small, reach: 14, from: [-6, 10, 5], keyPower: 2.1, shadow: 0.66, studio: { top: 4.2, side: 1.8, amb: '#6f9079' }, power: 0.7, rows: [
      { text: 'Habit Tracker', high: 2.5, at: [0, 2.05, -13], glide: [3.5, -3.5], over: [0, 2.8], color: '#ffffff', depthWrite: false },
      { text: '26 27 28 29 30 31', high: 5.4, at: [0, 6.2, -24], glide: [-7, 7], over: [-0.4, 2.8], color: '#74ee95', outline: 0.012, weight: 700, stretch: 'condensed', speed: 0.09 },
    ] });
    const keys = createKeys({ small }), { list, N, down, lit, lift: lifted, hero } = keys;
    const lift = await createLift({ at: keys.middleOf(keys.hatch), size: keys.sizeOf(keys.hatch) }), screen = await createScreen(films, 'habit', { high: SCREEN_HIGH, corner: 0.03 });
    const slotAt = keys.middleOf(keys.slot), [slotWide, slotDeep] = keys.sizeOf(keys.slot), foot = new THREE.Mesh(new RoundedBoxGeometry(slotWide - 0.08, 0.34, slotDeep - 0.08, 4, 0.1), new THREE.MeshStandardMaterial({ color: '#0f3a22', roughness: 0.42, metalness: 0.2 }));
    foot.position.copy(slotAt).setY(TOP - 0.17);
    screen.mesh.position.copy(slotAt);
    screen.mesh.rotation.y = -0.16;
    const motes = createGrains({ count: small ? 120 : 320, seed: 21, place: MOTES, solid: 1 });
    room.scene.add(room.light(new THREE.Group().add(keys.group, lift.group, foot)), screen.mesh, motes.mesh);
    keys.group.traverse((o) => { if (o.userData.noShadow) o.castShadow = false; });
    films.warm(APP.film);

    // ---- which keys play a part ----
    const seat = keys.key((keys.cols >> 1) + SEAT[0], (keys.rows >> 1) + SEAT[1]), streakRow = hero.j, firstTicked = hero.i - STREAK;
    const strokes = [...MEAL.toUpperCase()].map((letter) => {
      if (letter === ' ') return keys.key(keys.board.i0 + 4, keys.board.j0 + 3);
      if (letter === '2') return list.filter((k) => k.j === keys.board.j0 - 1 && k.day === 2).sort((a, b) => Math.abs(a.i - keys.board.i0 - 4) - Math.abs(b.i - keys.board.i0 - 4))[0];
      return list.find((k) => k.letter === letter);
    }).map((k) => list.indexOf(k));
    const order = new Map(list.map((k, n) => [k, n])), first = Int16Array.from({ length: N }, (_, n) => strokes.indexOf(n)), poked = new Float32Array(N), held = new Uint8Array(N);
    const spot = new THREE.Vector3(), anchor = new THREE.Vector3(), eye = new THREE.Vector3(), way = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
    let flow = 0, under = null, pressedNow = 0;

    // the key under the pointer. Where there is no pointer, a finger of its own wanders over the keys in view
    const find = (ctx, one) => {
      if (ctx.ptr.awake > 0.2) {
        if (!ctx.ptr.on(anchor.set(0, TOP, 0).applyMatrix4(one.matrix), ctx.camera, spot, UP)) return null;
        spot.applyMatrix4(ctx.inverse);
      } else {
        eye.copy(ctx.camera.position).applyMatrix4(ctx.inverse);
        way.copy(ctx.forward).transformDirection(ctx.inverse);
        if (way.y > -0.05) return null;
        spot.copy(eye).addScaledVector(way, (TOP - eye.y) / way.y);
        spot.x += Math.sin(ctx.t * 0.53) * 1.9; spot.z += Math.cos(ctx.t * 0.41) * 1.1;
      }
      return keys.under(spot.x, spot.z) || null;
    };

    const live = {
      scene: room.scene, keys, lift, high: 0,
      pressed: () => pressedNow,
      // the ticked days in a row that end at the day you watch, counted off the keys themselves
      streak() { let n = 0; for (let i = hero.i; i >= 0 && lit[order.get(keys.key(i, streakRow))] > 0.5; i--) n++; return n; },
      set(c, ctx, one) {
        const { t, dt } = ctx;
        room.set(c, ctx);
        room.lines[0].u.amount.value = 1 - smooth(seg(c, 1.24, 1.5)); // the name makes room for the man, who is as pale as its letters, and for the words after him
        flow += dt * (1 + ctx.heat * 2.5);
        under = c > -0.25 && c < 3 && !ctx.calm ? find(ctx, one) : null;

        // ---- the lift: down with its keys, and up again with him on it ----
        // and later the same way back: down with him, and up again without
        const [goes, low, turns, up] = WHEN.lift, [back, gone, again, closed] = WHEN.leave;
        const sunk = smoother(seg(c, goes, low)) * (1 - smoother(seg(c, turns, up))) + smoother(seg(c, back, gone)) * (1 - smoother(seg(c, again, closed))), raised = easeOut(seg(c, turns + 0.2, up)) * (1 - smooth(seg(c, back - 0.06, back)));
        live.high = -lift.deep * sunk + 0.42 * raised * (1 - sunk);
        lift.set(live.high, c > low && c < again, dt);

        const tick = seg(c, ...WHEN.tick), write = typed(c);
        pressedNow = 0;
        for (let n = 0; n < N; n++) {
          const k = list[n];
          let press = 0, glow = 0;
          if (k.j === streakRow) {
            // the row you come close to: a streak that waits for today
            if (k === hero) { press = Math.sin(Math.min(1, tick * 1.25) * Math.PI) * 0.9 + (c > 0.8 ? 0.1 * Math.max(0, Math.sin(t * 1.3)) ** 8 : 0); glow = smooth(seg(tick, 0.45, 0.7)); } else if (k.i >= firstTicked && k.i < hero.i && !k.dark) glow = 1;
          } else if (k.letter !== undefined) {
            if (strokes[write.done] === n) press = Math.sin(write.strike * Math.PI);
            glow = first[n] >= 0 && write.done > first[n] ? 1 : 0;
          } else {
            // a front runs along every row and leaves ticked days behind it, a longer streak each time round
            const span = keys.cols + 16, speed = 1.7 + (k.j % 5) * 0.28, behind = (((flow * speed + k.j * 3.7 + (k.j % 3) * 11) % span) + span) % span - 6 - k.i;
            if (behind > 0 && behind < 1.6) press = Math.sin((behind / 1.6) * Math.PI);
            if (!k.dark) glow = clamp((behind - 0.8) * 3) * clamp((9 + ((k.j * 7) % 15) - behind) / 3);
            if (first[n] >= 0) { if (strokes[write.done] === n && c > WHEN.type[0]) press = Math.sin(write.strike * Math.PI); if (write.done > first[n]) glow = 1; }
          }
          if (k === seat) { press = 0.75; glow = 1; }
          poked[n] = damp(poked[n], k === under ? 1 : 0, k === under ? 26 : 7, dt);
          press = Math.max(press, poked[n]);
          if (!k.dark || k.letter !== undefined) glow = Math.max(glow, clamp(poked[n] * 2), held[n]);
          down[n] = press; lit[n] = glow; lifted[n] = k.hatch ? live.high : 0;
          if (press > 0.5) pressedNow++;
        }
        keys.commit();

        const shown = smoother(seg(c, ...WHEN.screen));
        screen.mesh.visible = shown > 0.001;
        screen.mesh.position.y = 0.28 + SCREEN_HIGH * (shown - 0.5);
        if (screen.mesh.visible) { screen.play(); if (screen.u.map.value.isVideoTexture) screen.u.map.value.needsUpdate = true; } // a film in a page that is not in front would stay black
        motes.set(ctx);
      },
      // a click ticks the day for good, or takes the tick away again
      press() { if (!under || (under.dark && under.letter === undefined)) return false; const n = order.get(under); held[n] = held[n] ? 0 : 1; return true; },
      over: (ctx) => ctx.ptr.awake > 0.2 && !!under,
    };
    return live;
  },
};
