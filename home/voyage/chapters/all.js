// Everything he built, on one split flap board far larger than the screen. We fall down along it while its lines rattle into place and two numbers count them,
// then it stands whole before us with every line at rest, and its four keys glow one after another until one is pressed.
import * as THREE from 'three';
import { WORK } from '../../content.js';
import { createRoom } from '../engine/room.js';
import { clamp, damp, seg } from '../engine/clock.js';
import { createFlaps, glyphOf } from './all/flaps.js';
import { KINDS, LISTS, ROWS, liveOf, planOf } from './all/plan.js';
import { createBoard } from './all/board.js';
import { createPanel } from './all/panel.js';
import { breath } from '../../lib/breath.js';

const small = innerWidth < 800, plan = planOf(small), [MX, MY] = plan.middle, L = plan.left, EDGE = plan.outer.right;
const REVEAL = [-0.1, 1.3]; // the clock over which the lines come up, top to bottom: ahead of the lens, so a line has settled when it is read
const WHOLE = 2.2, AWAY = 3.02; // from here the whole board stands before us, and here we leave
const SCAN = 1.9; // seconds a line stays lifted
const ACROSS = 0.004, DOWN = 0.02; // seconds between two cards of a line, and between two lines, starting to turn
const HURRY = 0.5; // scrolled faster than this part of full speed, a card falls once and is right
const HOLD = 5; // seconds a line the visitor chose stays, before the board goes on by itself

// what the board is showing, shared by the scene, the words and the readings
const state = { held: null, list: 'all', line: -1, chosen: -1, chosenAt: -1e9, busy: 0, shown: 0, stage: null };
const panel = createPanel({ plan, state });

const KEYS_Y = plan.keys[0].y; // the spark runs along the keys, to point at them
const FAR = 33.5; // how far back the lens stands to see the whole board
const WIDE = {
  camera: [
    { t: -0.95, at: [12, 122, 74], look: [0, 150, 10], fov: 46, roll: -6 },
    { t: -0.58, at: [-4, 62, 58], look: [-11, -2, 0], fov: 42, roll: 5 },
    { t: -0.24, at: [L + 3, 15, 31], look: [L + 5, -2, 0], fov: 37, roll: -2 },
    { t: 0, at: [L - 2.9, 3.4, 18.6], look: [L + 0.5, -1.5, 0], fov: 36, roll: 0, shift: [0, 0], rest: true },
    { t: 0.4, at: [L - 2.4, -2.2, 16.6], look: [L + 0.8, -3.1, 0], fov: 36, roll: 1.5 },
    { t: 1.15, at: [L - 1.9, -6.6, 15.8], look: [L + 1.1, -7.3, 0], fov: 37, roll: -2 },
    { t: 1.9, at: [L - 2.4, -10.4, 16.6], look: [L + 0.8, -10.9, 0], fov: 36, roll: 1 },
    { t: 2.3, at: [MX + 0.9, MY - 0.3, FAR], look: [MX + 0.9, MY - 0.3, 0], fov: 32, roll: 0, rest: true, loose: 0.35 },
    { t: 2.85, at: [MX + 1.4, MY - 0.2, FAR - 0.5], look: [MX + 0.9, MY - 0.3, 0], fov: 32, roll: 0, rest: true, loose: 0.35 },
    { t: 3.2, at: [0, 0, 5.3], look: [0, -0.3, -4.3], fov: 38, roll: 3, loose: 1 },
  ],
  suit: [
    { t: -0.95, at: [2, 112, 52], turn: [200, 70, 0], size: 0.62, pose: 'dive', lamps: 8 },
    { t: -0.85, at: [9.6, 104.3, 65], turn: [196, 74, 4], size: 0.62, pose: 'dive' }, // close before the lens while it turns from the world behind to the board below, so that turn is never an empty picture
    { t: -0.76, at: [5.9, 85.6, 61.6], turn: [194, 76, 6], size: 0.62, pose: 'dive' },
    { t: -0.66, at: [0.9, 68.2, 57.6], turn: [192, 76, 8], size: 0.62, pose: 'dive' },
    { t: -0.58, at: [-5, 55.6, 52.4], turn: [190, 76, 8], size: 0.62, pose: 'dive' },
    { t: -0.24, at: [L + 7, 7.6, 17], turn: [180, 50, -6], size: 0.62, pose: 'fly' },
    { t: 0.02, at: [L + 3.5, 2.42, 0.3], turn: [0, 0, 0], size: 0.62, pose: 'sit', rest: true },
    { t: 0.4, at: [L + 3.5, 2.42, 0.3], turn: [0, 0, 0], size: 0.62, pose: 'sit' },
    { t: 0.8, at: [L + 12, -3.0, 3.4], turn: [-30, 30, 6], size: 0.62, pose: 'float' },
    { t: 1.9, at: [L + 12, -10.6, 3.6], turn: [-40, 20, -6], size: 0.62, pose: 'float' },
    { t: 2.35, at: [EDGE + 1.5, MY - 2.2, 2.4], turn: [-30, 0, 4], size: 0.62, pose: 'float', rest: true },
    { t: 2.85, at: [EDGE + 1.5, MY - 1.6, 2.4], turn: [-30, 0, -4], size: 0.62, pose: 'reach' },
    { t: 3.2, at: [1.4, -1.2, -1], turn: [180, 30, 6], size: 0.62, pose: 'fly' },
  ],
  spark: [
    { t: -0.95, at: [0, 100, 50], power: 1.2, big: 0.08 },
    { t: -0.58, at: [-9, 34, 36], power: 1.2, big: 0.07 },
    { t: -0.24, at: [-13, 3, 12], power: 1.2, big: 0.06 },
    { t: 0.1, at: [L - 0.2, 0.6, 1.2], power: 1, big: 0.05 },
    { t: 0.4, at: [L - 0.2, -2.6, 1.1], power: 1, big: 0.05 },
    { t: 1.9, at: [L - 0.2, -11.4, 1.1], power: 1, big: 0.05 },
    { t: 2.35, at: [L - 0.6, KEYS_Y, 1.2], power: 1.1, big: 0.06 },
    { t: 2.85, at: [EDGE - 2, KEYS_Y - 0.1, 1.6], power: 1.1, big: 0.06 },
    { t: 3.2, at: [0.6, -1.6, -9], power: 1.2, big: 0.07 },
  ],
  lens: [
    { t: -0.6, focus: [MX, MY, 0], opening: 0.004, blur: 0.02 },
    { t: 0, focus: [L, -1.5, 0.4], opening: 0.008, blur: 0.018 },
    { t: 0.4, focus: [L + 3, -3.1, 0.2], opening: 0.006, blur: 0.016 },
    { t: 1.9, focus: [L + 3, -10.9, 0.2], opening: 0.006, blur: 0.016 },
    { t: 2.3, focus: [MX, MY, 0], opening: 0, blur: 0.02 },
    { t: 2.9, focus: [MX, MY, 0], opening: 0, blur: 0.02 },
    { t: 3.2, focus: [-1.6, -1, 0], opening: 0.012, blur: 0.03 },
  ],
};
// a phone sees the list from the front, whole: it is narrow enough to read that way
const far = 16.9, near = 14.8;
const TALL = {
  camera: [
    { t: -0.95, at: [8, 122, 70], look: [0, 150, 10], fov: 46, roll: -6, tallFov: 1, tallShift: [0, 0] },
    { t: -0.58, at: [-2, 62, 54], look: [MX, -2, 0], fov: 42, roll: 5 },
    { t: -0.24, at: [MX - 1, 16, 30], look: [MX, -1, 0], fov: 36, roll: -2 },
    { t: 0, at: [MX, 0.6, near + 2], look: [MX, -2.4, 0], fov: 32, roll: 0, tallShift: [0, 0.02], rest: true },
    { t: 0.4, at: [MX - 0.3, -3.2, near], look: [MX - 0.3, -3.6, 0], fov: 32, roll: 0.8 },
    { t: 1.9, at: [MX - 0.3, -7.4, near], look: [MX - 0.3, -7.6, 0], fov: 32, roll: -0.8 },
    { t: 2.3, at: [MX, MY + 0.2, far], look: [MX, MY + 0.2, 0], fov: 32, roll: 0, rest: true, loose: 0.3, tallShift: [0, 0.04] },
    { t: 2.85, at: [MX, MY + 0.2, far], look: [MX, MY + 0.2, 0], fov: 32, roll: 0, rest: true, loose: 0.3 },
    { t: 3.2, at: [0, 0, 5.3], look: [0, -0.3, -4.3], fov: 38, roll: 3, loose: 1, tallShift: [0, 0.1] },
  ],
  suit: [
    { t: -0.95, at: [1, 112, 50], turn: [200, 70, 0], size: 0.62, pose: 'dive', lamps: 8 },
    { t: -0.85, at: [6.6, 104.3, 62], turn: [196, 74, 4], size: 0.62, pose: 'dive' },
    { t: -0.72, at: [2.2, 80, 57], turn: [194, 76, 6], size: 0.62, pose: 'dive' },
    { t: -0.58, at: [MX, 44, 38], turn: [190, 76, 8], size: 0.62, pose: 'dive' },
    { t: -0.2, at: [MX + 1, 6, 12], turn: [180, 50, -6], size: 0.62, pose: 'fly' },
    { t: 0.05, at: [-7.3, 2.72, 0.3], turn: [0, 0, 0], size: 0.62, pose: 'sit', rest: true },
    { t: 2.2, at: [-7.3, 2.72, 0.3], turn: [0, 0, 0], size: 0.62, pose: 'sit' },
    { t: 2.85, at: [-7.3, 2.72, 0.3], turn: [10, 0, 0], size: 0.62, pose: 'wave' },
    { t: 3.2, at: [0.8, -1.2, -1], turn: [180, 30, 6], size: 0.62, pose: 'fly' },
  ],
  spark: [
    { t: -0.95, at: [0, 100, 48], power: 1.2, big: 0.08 },
    { t: -0.24, at: [MX, 3, 10], power: 1.2, big: 0.06 },
    { t: 0.1, at: [-8.9, 0.4, 1], power: 1, big: 0.05 },
    { t: 1.9, at: [-8.9, -10.4, 1], power: 1, big: 0.05 },
    { t: 2.85, at: [-2, -13.2, 1.4], power: 1.1, big: 0.06 },
    { t: 3.2, at: [0.6, -1.6, -9], power: 1.2, big: 0.07 },
  ],
  lens: [{ t: -0.6, focus: [MX, MY, 0], opening: 0.003, blur: 0.02 }, { t: 2.9, focus: [MX, MY, 0], opening: 0, blur: 0.02 }, { t: 3.2, focus: [-1.6, -1, 0], opening: 0.012, blur: 0.03 }],
};
const SHOT = small ? TALL : WIDE;

const AWAY_X = 12; // how far aside a phone's carriage waits while the whole list is shown
const STIR = 0.28; // seconds between two cards that fall for no reason
const digit = (n, place) => (place ? glyphOf(String(n % 10)) : n > 9 ? glyphOf(String(Math.floor(n / 10))) : 0);

export default {
  id: 'all', name: 'Everything', early: 0.1, late: 0.4,
  stills: [0.2, 1.1, 2.5],
  ...SHOT,
  air: [
    { t: -0.9, top: '#0a0f1e', low: '#020308', mist: '#1b2f6e', misty: 0.3, stars: 0.9, ink: '#f4f1ea', accent: '#ffb85a', dust: 0.5, dustA: '#7f96c8', dustB: '#ffd9a8', room: 46, glow: 0.14, dim: 0.34, sun: [-0.45, 0.6, 0.66], sunTint: '#fff2dd', sunPower: 2.6, fill: 0.5, rim: '#1a1208', mirror: 0 },
    { t: 0, top: '#090c16', low: '#020308', misty: 0.22, room: 26, dust: 0.35, glow: 0.15, dim: 0.38 },
    { t: 3.2, top: '#0a0f1e', low: '#020308', misty: 0.3, room: 40, dust: 0.5, glow: 0.14 },
  ],
  words: [
    { at: [-0.22, 0.5], place: small ? 'c' : 'tr', phone: 'c', enter: 'up', leave: 'up', parts: [['title', small ? 'Everything\nI built.' : 'Everything I built.']] },
    { at: [WHOLE + 0.08, AWAY], place: 'c', phone: 'c', enter: 'fade', leave: 'fade', in: 0.1, out: 0.06, className: 'all-panel-beat', parts: [['html', panel.element]], set: (k, el, ctx) => panel.set(ctx) },
  ],
  marks: [
    { at: [0.5, 1.7], phone: false, side: 'b', reach: 64, on: (out) => out.set(plan.left + 0.2, plan.rowY(state.shown - 1) - plan.stepY / 2, 0.3),
      lines: (ctx) => [`line ${String(state.shown).padStart(2, '0')} of ${ROWS}`, `${(Math.abs(ctx.speed) * (ROWS / (REVEAL[1] - REVEAL[0]))).toFixed(1)} lines a second`] },
    { at: [WHOLE + 0.2, AWAY - 0.05], phone: false, side: 'b', reach: 14, on: (out) => { const k = plan.keys[Math.max(0, KINDS.indexOf(state.list))]; return out.set(k.x + k.wide * 0.1, k.y - k.high / 2, 0.3); },
      lines: () => (state.list === 'all' ? ['all four kinds', `${liveOf(WORK)} of ${ROWS} live`] : [`${Math.round((LISTS[state.list].length / ROWS) * 100)}% of everything`, `${liveOf(LISTS[state.list])} of ${LISTS[state.list].length} live`]) },
  ],

  async build({ stock, small: phone, calm, act, one }) {
    const css = Object.assign(document.createElement('link'), { rel: 'stylesheet', href: new URL('./all.css', import.meta.url).href });
    document.head.append(css);
    const room = createRoom({ stock, small: phone, studio: { top: 2.6, side: 1.5, amb: '#1c2028', warm: '#ffe9cc' }, power: 0.85, key: '#fff0dc', keyPower: 2.2, shadow: 0.62, reach: 14 });
    room.sun.position.set(MX - 9, MY + 12, 16);
    room.sun.target.position.set(MX, MY, 0);
    const flaps = createFlaps({ cells: plan.cells, small: phone });
    await breath();
    const board = await createBoard(plan, { small, phone });
    board.fetchAll(WORK);
    room.light(board.group);
    board.group.add(flaps.mesh);
    room.scene.add(board.group);

    // a small lit pointer on the rail beside the list, at the line that is lifted
    const marker = new THREE.Mesh(new THREE.BoxGeometry(0.1, plan.card * 0.8, 0.06), new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffb85a').multiplyScalar(2.4), toneMapped: false }));
    marker.position.set(plan.left - 0.175, 0, 0.24);
    board.group.add(marker);

    // the labels never change: they stand from the start
    for (const n of plan.numbers) [...n.word].forEach((ch, i) => flaps.aim(n.first + 2 + i, glyphOf(ch), -1e3));

    const said = new Array(ROWS).fill(''), caster = new THREE.Raycaster(), wall = new THREE.Plane(), spot = new THREE.Vector3(), normal = new THREE.Vector3(), origin = new THREE.Vector3(), ndc = new THREE.Vector2();
    const topMost = plan.outer.top - 0.52, lowMost = plan.outer.bottom + 0.52 + plan.car.high;
    let rideY = topMost, lifted = -1, lift = 0, slid = small ? AWAY_X : 0, stirred = 0;

    // where a point of the screen meets the face of the board, in the board's own measure
    const touch = (ctx, x, y) => {
      wall.setFromNormalAndCoplanarPoint(normal.set(0, 0, 1).applyQuaternion(one.turn), origin.set(0, 0, 0).applyMatrix4(one.matrix));
      caster.setFromCamera(ndc.set(x, y), ctx.camera);
      return caster.ray.intersectPlane(wall, spot) ? spot.applyMatrix4(one.inverse) : null;
    };
    const under = (ctx, x, y) => { const p = touch(ctx, x, y); return p ? { key: plan.keyAt(p.x, p.y), row: plan.rowAt(p.x, p.y) } : { key: -1, row: -1 }; };
    const open = (w) => act({ page: 'work', at: w.id });
    const pick = (kind) => { state.held = state.held === kind ? null : kind; };
    state.stage = { one, plan, open, pick, rideY: () => rideY, rideX: () => plan.car.x + slid };

    return {
      scene: room.scene, rideY: () => rideY,
      set(c, ctx) {
        const { t, dt } = ctx, whole = c > WHOLE, front = seg(c, REVEAL[0], REVEAL[1]) * (ROWS + 0.5), hurried = ctx.heat > HURRY;
        room.set(c, ctx);
        if (c < WHOLE - 0.4) state.held = null;

        // ---- which list, and how much of it ----
        state.list = (whole && state.held) || 'all';
        const lines = plan.lines[state.list], list = LISTS[state.list], up = whole ? ROWS : Math.min(ROWS, Math.floor(front));
        for (let r = 0; r < ROWS; r++) {
          const line = r < up ? lines[r] : null, key = line ? state.list + r : '';
          if (said[r] === key) continue;
          said[r] = key;
          const wait = whole ? r * DOWN : 0;
          for (let k = 0; k < plan.across; k++) flaps.aim(r * plan.across + k, line ? line[k] : 0, t, wait + k * ACROSS, hurried);
        }
        state.shown = whole ? list.length : up;
        const alive = liveOf(list, state.shown);
        for (let i = 0; i < 2; i++) for (let d = 0; d < 2; d++) flaps.aim(plan.numbers[i].first + d, digit(i ? alive : state.shown, d), t, d * 0.05);
        if (t < stirred) stirred = t;
        if (!calm && t - stirred > STIR) { stirred = t; flaps.stir(Math.floor(Math.abs(Math.sin(t * 91.7)) * state.shown * plan.across), t); }
        flaps.set(t, calm);
        state.busy = flaps.busy(t);

        // ---- the line that is lifted, and its picture ----
        const p = whole && c < AWAY && ctx.ptr.awake > 0.3 ? under(ctx, ctx.ptr.x, ctx.ptr.y) : null, over = p && p.row >= 0 && p.row < list.length ? p.row : panel.focused();
        if (over >= 0 && over < list.length) { state.chosen = over; state.chosenAt = t; }
        if (panel.busy()) state.chosenAt = t;
        state.line = !whole ? Math.max(0, up - 1) : t - state.chosenAt > HOLD || state.chosen >= list.length ? Math.floor(t / SCAN) % list.length : state.chosen;
        if (state.line !== lifted) { lifted = state.line; lift = 0; }
        lift = damp(lift, whole ? 1 : 0, 9, dt);
        flaps.u.lift.value.set(lifted, lift * 0.2);
        marker.position.y = damp(marker.position.y, plan.rowY(state.line), 12, dt);
        marker.visible = !small;
        board.show(list[state.line] || list[0]);

        // ---- the carriage: beside the lines being read on the way down, at rest at the top once the board stands whole ----
        const eye = spot.copy(ctx.camera.position).applyMatrix4(one.inverse), goal = whole || small ? (small ? plan.rowY(list.length) - 0.3 : topMost) : clamp(eye.y - 0.6 + plan.car.high / 2, lowMost, topMost);
        rideY = c < 0 || dt <= 0 ? goal : damp(rideY, goal, 6, dt);
        slid = small ? damp(slid, whole && list.length < 11 ? 0 : AWAY_X, 7, dt) : 0;
        board.ride.position.set(plan.car.x + slid, rideY, 0);
        flaps.u.ride.value.set(plan.car.x + slid, rideY, plan.car.z);

        // ---- keys ----
        board.caps.forEach((cap, i) => {
          const on = whole && state.list === KINDS[i] ? 1 : 0, near = p && p.key === i ? 1 : 0;
          cap.lit = damp(cap.lit, on, 8, dt);
          cap.down = damp(cap.down, on, 14, dt);
          cap.key.position.z = -0.09 * cap.down;
          // nothing chosen yet: a light runs along the four keys, to say they can be pressed
          const beckon = whole && !state.held ? Math.max(0, Math.sin(t * 1.5 - i * 0.85)) ** 6 : 0;
          cap.legend.material.emissiveIntensity = 0.5 + cap.lit * 2.6 + near * 0.9 + beckon * 1.3;
        });
        board.hint.material.emissiveIntensity = whole && !state.held ? 1.1 + 0.5 * Math.sin(t * 2.2) : 0.3;
      },
      press(ctx, c) {
        if (c < WHOLE || c > AWAY) return false;
        const hit = under(ctx, ctx.ptr.pressed[0], ctx.ptr.pressed[1]), list = LISTS[state.list];
        if (hit.key >= 0) { pick(KINDS[hit.key]); return true; }
        if (hit.row >= 0 && hit.row < list.length) { open(list[hit.row]); return true; }
        return false;
      },
      over(ctx, c) {
        if (c < WHOLE || c > AWAY || ctx.ptr.awake < 0.3) return false;
        const hit = under(ctx, ctx.ptr.x, ctx.ptr.y);
        return hit.key >= 0 || (hit.row >= 0 && hit.row < LISTS[state.list].length);
      },
    };
  },
};
