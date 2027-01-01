// Home. The black hole of the opening comes from very far away, with everything met on the way in orbit before it.
// His picture, the ways to reach him, a road of light to race along, and at last the hole itself, edge to edge, with the words in its shadow.
import * as THREE from 'three';
import { createHole } from '../cast/hole.js';
import { createBackdrop } from '../engine/backdrop.js';
import { clamp, damp, easeIn, lerp, rng, seg, smooth } from '../engine/clock.js';
import { breath } from '../../lib/breath.js';
import { createSea } from '../cast/sea.js';
import { createPieces } from './end/pieces.js';
import { createSwarm } from './end/swarm.js';
import { createRoad, RADIUS as ROAD, LEVEL as ROAD_LEVEL } from './end/road.js';
import { RACE } from '../pages/html.js';
import { cardWords, createCard } from './end/card.js';

const FAR = 19, TILT = 0.17; // how far away and how high over the disc the lens waits, as on the last page before this one
const waitAt = (turn, far = FAR, tilt = TILT) => [Math.sin(turn) * Math.cos(tilt) * far, Math.sin(tilt) * far, Math.cos(turn) * Math.cos(tilt) * far];
const FACE = waitAt(0, 8.5, 0.96); // the last place of all: over the hole, so close that it fills the screen
const ASIDE = [0.155, 0.08], BESIDE = [0.32, 0.05], MIDDLE = [0, 0]; // where the hole stands on the screen: as it did on the old page, far to the right once his picture and the words are there, and dead centre at the end
const OVER = { tallShift: [0, 0.2], tallFov: 1.45 }; // on a tall screen the hole then stands small at the top, over his picture
const REST = 3.42; // from here to the end the last picture stands still
const NEAR = 0.62; // on a tall screen the lens goes that much nearer at the end, so the shadow is wide enough for the words
const TALL = innerWidth / innerHeight < 0.82; // read once: only where the astronaut waits in the last picture depends on it
const GRAINS = { phone: 256, laptop: 512 }; // the sea of the opening, this many times as many grains
const GHOST = 0.32; // with no pointer about, something still stirs the pieces, this strongly
const ROAD_FROM = [1.15, 1.6], ROAD_TO = [2.75, 3.15];
const lightSpeed = (r) => Math.sqrt(0.5 / (r - 1)); // how fast a thing in orbit goes, in parts of the speed of light

// the styles of this chapter's own words, loaded once
const styles = () => {
  if (document.querySelector('link[data-chapter="end"]')) return;
  const link = Object.assign(document.createElement('link'), { rel: 'stylesheet', href: new URL('./end.css', import.meta.url).href });
  link.dataset.chapter = 'end';
  document.head.append(link);
};

export default {
  id: 'end', name: 'Say hello', early: 3.1, late: 0.4, // the hole is there, tiny, from the first line of text on
  stills: [0.3, 2.3, 3.6],
  camera: [
    { t: -0.85, at: [4.5, 4.2, 92], look: [-4, 1.5, 40], fov: 38, roll: -4, shift: MIDDLE, tallShift: MIDDLE, tallFov: 1 },
    { t: -0.5, at: [6.5, 5.6, 58], look: [-3, 0.5, 0], fov: 38, roll: 0 },
    { t: -0.2, at: [5, 4.4, 33], look: [0, 0, 0], fov: 36, roll: 6, shift: [0.1, 0.05], tallShift: MIDDLE },
    { t: 0, at: waitAt(0.12), look: [0, 0, 0], fov: 36, roll: 8, shift: ASIDE, tallShift: [0, 0.1], tallFov: 1.25 },
    { t: 0.28, at: waitAt(0.02, 16, 0.13), look: [0.3, 0.1, 0], fov: 35, roll: 6, shift: [0.1, 0.05], tallShift: [0, 0.08], tallFov: 1.2 },
    { t: 0.72, at: [-2.6, 1.35, 9.9], look: [1.4, 0.5, 2.5], fov: 30, roll: 3, shift: MIDDLE, tallShift: MIDDLE, tallFov: 1 },
    { t: 1.0, at: [-1.3, 1.2, 9.0], look: [2.4, 0.55, 2.8], fov: 30, roll: 0, shift: MIDDLE, tallShift: MIDDLE, tallFov: 1 },
    { t: 1.55, at: waitAt(0.2), look: [0, 0, 0], fov: 36, roll: 8, shift: BESIDE, ...OVER },
    { t: 2.7, at: waitAt(0.3), look: [0, 0, 0], fov: 36, roll: 7, shift: BESIDE, ...OVER },
    { t: REST, at: FACE, look: [0, 0, 0], fov: 36, roll: 0, shift: MIDDLE, tallShift: MIDDLE, tallFov: NEAR, loose: 0.3 },
    { t: 3.6, at: waitAt(0, 8.2, 0.96), look: [0, 0, 0], fov: 36, roll: 0, shift: MIDDLE, tallShift: MIDDLE, tallFov: NEAR, loose: 0.3 },
  ],
  suit: [
    { t: -0.85, at: [2.6, 3.4, 85.5], turn: [180, 62, 6], size: 0.62, pose: 'fly', lamps: 8 },
    { t: -0.5, at: [4.4, 4.7, 51.5], turn: [176, 60, -8], size: 0.62, pose: 'chase' },
    { t: -0.1, at: [0.4, 3.0, 22], turn: [182, 40, 4], size: 0.6, pose: 'fly' },
    // home: he stops in front of it, large, and looks
    { t: 0.02, at: TALL ? [1.92, 2.11, 15.76] : [0.3, 2.05, 14.4], turn: [172, 8, 6], size: 0.62, pose: 'float' },
    { t: 0.34, at: [-3.5, 1.9, 6.9], turn: [172, 4, 6], size: 0.5, pose: 'float' },
    { t: 1.0, at: [-3.4, 2.6, 6.4], turn: [160, 10, 4], size: 0.3, pose: 'float' },
    { t: 1.55, at: [0.56, 3.06, 11.78], turn: [176, 4, 5], size: 0.36, pose: 'float' },
    { t: 2.7, at: [1.6, 3.1, 11.6], turn: [168, 2, 4], size: 0.36, pose: 'float' },
    // and at the very end he comes round the side, turns to whoever is reading, and waves
    { t: 3.08, at: TALL ? [1.6, 3.4, 7.5] : [-3.4, 3.0, 5.6], turn: [120, -10, 4], size: 0.42, pose: 'float' },
    { t: REST - 0.1, at: TALL ? [0.42, 3.44, 3.93] : [-1.24, 3.92, 3.28], turn: [14, -50, 4], size: TALL ? 0.3 : 0.5, pose: 'wave' },
    { t: 3.6, at: TALL ? [0.42, 3.42, 3.91] : [-1.2, 3.9, 3.26], turn: [8, -52, 2], size: TALL ? 0.3 : 0.5, pose: 'wave' },
  ],
  spark: [
    { t: -0.85, at: [1, 3, 70], power: 1.3, big: 0.1 },
    { t: -0.5, at: [2, 3.6, 40], power: 1.3, big: 0.08 },
    { t: -0.1, at: [0.2, 2.2, 17], power: 1.2, big: 0.06 },
    { t: 0.3, at: [-2.6, 1.6, 6.4], power: 1, big: 0.04 },
    { t: 1.55, at: [1.2, 2.7, 10.6], power: 1, big: 0.04 },
    { t: 2.7, at: [2.2, 2.8, 10.4], power: 1, big: 0.04 },
    { t: REST, at: TALL ? [0.54, 3.78, 3.92] : [-0.95, 4.25, 3.1], power: 0.8, big: 0.03 },
  ],
  air: [
    { t: -0.9, top: '#150b10', low: '#050203', mist: '#6a3020', misty: 0.6, stars: 0.95, ink: '#f4f1ea', accent: '#f0b457', dust: 0.7, dustA: '#ffb066', dustB: '#ffe2c0', dustSolid: 0, room: 30, glow: 0.15, dim: 0.38, sun: [0, 0.1, -1], sunTint: '#ffb066', sunPower: 3.2, fill: 0.5, rim: '#331a08', mirror: 0.6 },
    { t: -0.1, top: '#080a14', low: '#010204', mist: '#24347a', misty: 0.3, stars: 0.9, dust: 0.5, dustA: '#3f7bff', dustB: '#ffd9b0', room: 14, glow: 0.16, dim: 0.42, sun: [0, 0.12, -1], sunTint: '#ffb066', sunPower: 3.6, fill: 0.5, rim: '#331a08', mirror: 1 },
    { t: 1.1, dust: 0.5 },
    { t: 1.5, dust: 0.1 }, // nothing drifts between the lens and his picture
    { t: 3.6, top: '#070810', low: '#010103', mist: '#24347a', misty: 0.25, room: 9, dust: 0.1, glow: 0.17, dim: 0.5, sun: [0, -0.8, -0.6], sunPower: 3.6 },
  ],
  lens: [
    { t: -0.85, focus: 'suit', opening: 0.004, blur: 0.02 },
    { t: -0.45, focus: 'suit', opening: 0.004, blur: 0.02 },
    { t: -0.15, focus: [0, 0, 0], opening: 0.003, blur: 0.02 },
    { t: 0.02, focus: 'suit', opening: 0.0022, blur: 0.02 },
    { t: 0.34, focus: [0, 0.6, 6], opening: 0.012, blur: 0.022 },
    { t: 0.72, focus: [-0.23, 0.85, 5.52], opening: 0.008, blur: 0.018 },
    { t: 1.0, focus: [1.25, 0.75, 4.72], opening: 0.008, blur: 0.018 },
    { t: 1.5, focus: [0, 0.5, 6], opening: 0.01, blur: 0.02 },
    { t: REST, focus: [0, 0, 0], opening: 0.004, blur: 0.02 },
  ],
  words: [
    { at: [0, 0.62], place: 'bl', phone: 'b', enter: 'up', leave: 'up', parts: [['title', 'Home.'], ['say', 'Everything from the way here\nis still in orbit. Give it a push.']] },
    ...cardWords,
    { at: [1.72, 2.95], place: 'b', phone: 'b', enter: 'up', leave: 'down', className: 'end-race', parts: [['actions', [{ label: 'Race through my career', href: RACE }]]] },
  ],
  marks: [
    { at: [0.0, 0.42], on: [2.3, 1.7, 0], side: 'r', reach: 70, lines: (ctx, live) => { const r = live.away; return [`you are ${r.toFixed(2)} radii away`, `time runs ${((1 - Math.sqrt(1 - 1 / r)) * 100).toFixed(2)}% slower here`]; } },
    { at: [0.66, 1.2], on: (out, ctx, live) => out.copy(live.one.at), side: 'r', reach: 60, phone: true, lines: (ctx, live) => [`${live.swarm.count} things in orbit`, `this one at ${live.one.speed.toFixed(2)} radii a second`] },
    { at: [1.8, 2.7], on: (out, ctx, live) => out.copy(live.road.car.position).setY(ROAD_LEVEL + 0.4), side: 'r', reach: 50, lines: (ctx, live) => [`${lightSpeed(ROAD).toFixed(3)} of light speed`, `${live.driven.toFixed(1)} radii driven`] },
  ],

  async build({ renderer, small, sky, stock, act }) {
    styles();
    const scene = new THREE.Scene(), random = rng(12), hole = createHole(renderer, { sheets: small ? 3 : 4, sky }), backdrop = createBackdrop(renderer, hole.quad, { part: small ? 0.6 : 0.66 });
    backdrop.mesh.material.depthFunc = THREE.LessEqualDepth; // the chapter before this one is still on the screen while the hole is far away, and stands in front of it
    await breath();
    const sea = createSea(renderer, { side: small ? GRAINS.phone : GRAINS.laptop }), pieces = await createPieces({ small, random }), swarm = createSwarm({ kinds: pieces.kinds, random });
    await breath();
    const road = createRoad();
    await breath();
    const card = await createCard({ stock });
    scene.environment = stock.room({ top: 3.4, side: 2.0, amb: '#2a2522', warm: '#ffe2ba' });
    scene.environmentIntensity = 0.85;
    const fire = new THREE.PointLight('#ff9d4d', 110, 0, 1.6), key = new THREE.DirectionalLight('#fff1dc', 1.5), cold = new THREE.DirectionalLight('#5a86ff', 0.7);
    cold.position.set(0.2, -1, 0.4);
    scene.add(backdrop.mesh, sea.mesh, pieces.group, road.group, card.print, fire, key, key.target, cold);
    await backdrop.warm();
    await sea.warm();

    // the hole's own camera: where ours is, measured from the hole but not turned, so its stars are the sky's own
    const beside = new THREE.PerspectiveCamera(), middle = new THREE.Vector3(), here = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), touch = new THREE.Vector3(), spot = new THREE.Vector3();
    const ray = { origin: here, dir: new THREE.Vector3() }, window0 = () => ({ ahead: new THREE.Vector3(), right: new THREE.Vector3(), up: new THREE.Vector3(), x: 0, y: 0, wide: 0.1, high: 0.1, strong: 0 }), shield = window0(), hush = window0(), sweep = new THREE.Vector3(), aside = new THREE.Vector3(), before = new THREE.Vector3();
    const followed = swarm.count - 1; // one of the little astronauts
    // a window on the screen, as the pieces need it: which way the lens looks, and for every unit of depth where the middle of the window lies and how far it opens
    const aim = (open, [bx, by, bw, bh], strong, { camera, W, H, forward, inverse }) => {
      const e = camera.projectionMatrix.elements;
      open.ahead.copy(forward).transformDirection(inverse);
      open.right.setFromMatrixColumn(camera.matrixWorld, 0).transformDirection(inverse);
      open.up.setFromMatrixColumn(camera.matrixWorld, 1).transformDirection(inverse);
      open.x = ((bx / W) * 2 - 1 + e[8]) / e[0]; open.y = (1 - (by / H) * 2 + e[9]) / e[5]; // the screen is not always centred on the lens
      open.wide = ((bw / W) * 2) / e[0]; open.high = ((bh / H) * 2) / e[5]; open.strong = strong;
    };
    const finger = { way: new THREE.Vector3(0, 0, -1), strength: 0 };
    let stirred = 0, flow = 0, overRoad = false;
    const live = {
      scene, hole, swarm, road, away: FAR, driven: 0, one: { at: new THREE.Vector3(), speed: 0 },
      set(c, ctx, one) {
        const { camera, t, dt, ptr } = ctx, close = c > -1.3;
        middle.setFromMatrixPosition(one.matrix);
        here.copy(camera.position).applyMatrix4(ctx.inverse);
        live.away = here.length();
        beside.position.copy(camera.position).sub(middle);
        beside.quaternion.copy(camera.quaternion);
        beside.fov = camera.fov; beside.aspect = camera.aspect; beside.view = camera.view;
        beside.updateMatrixWorld(true);

        // where the pointer touches the plane of the disc, gas and grains lift
        const hit = ptr.on(middle, camera, touch, up), reach = hit ? touch.distanceTo(middle) : 99;
        stirred = damp(stirred, reach < 24 && c > -0.4 ? ptr.awake : 0, 4, dt);
        if (hit && reach < 40) { hole.u.ptr.value.set(touch.x - middle.x, touch.z - middle.z); spot.copy(touch).applyMatrix4(ctx.inverse); }
        hole.u.stir.value = stirred * 0.8;
        // once more: everything falls back into the point it came out of (travel.js)
        const fall = ctx.fall || 0, left = 1 - easeIn(clamp(fall / 0.9));
        hole.u.gain.value = 1 - smooth(seg(fall, 0.55, 1));
        hole.aim(beside, t);
        backdrop.paint(ctx, live.away + 27);


        pieces.group.visible = close;
        if (close) {
          // the pointer is a beam that pushes whatever it meets. With none about, a slow one of its own wanders over the screen
          const real = ptr.awake, push = Math.max(real, GHOST * (1 - real));
          if (real > 0.3) ray.dir.copy(ptr.ray); else ray.dir.set(0.34 * Math.sin(t * 0.31), 0.3 * Math.sin(t * 0.23), 0.5).unproject(camera).sub(camera.position).normalize();
          finger.way.copy(ray.dir);
          finger.strength = Math.max(real, push * smooth(seg(c, -0.1, 0.2))); // from far away the slow one would only look like a hole in the sea
          ray.dir.transformDirection(ctx.inverse);
          const e = camera.projectionMatrix.elements;
          sweep.setFromMatrixColumn(camera.matrixWorld, 0).multiplyScalar(ptr.vx / e[0]).add(aside.setFromMatrixColumn(camera.matrixWorld, 1).multiplyScalar(ptr.vy / e[5])).transformDirection(ctx.inverse).multiplyScalar(Math.min(1, Math.hypot(ptr.vx / e[0], ptr.vy / e[5])) * real * dt);
          // the pieces keep out of the place on the screen where his picture and the words stand, and flow round it
          aim(shield, card.box, card.shown, ctx);
          aim(hush, card.hush, card.clear, ctx);
          swarm.set(dt, t, here, ray, sweep, push, shield, hush, left);
          before.copy(live.one.at);
          swarm.orbitOf(followed, live.one.at);
          if (dt > 0) live.one.speed = damp(live.one.speed, before.distanceTo(live.one.at) / dt, 3, dt);
          pieces.toFire.copy(spot.set(0, 0, 0).applyMatrix4(one.matrix).applyMatrix4(camera.matrixWorldInverse).normalize());
        }

        const onRoad = smooth(seg(c, ...ROAD_FROM)) * (1 - smooth(seg(c, ...ROAD_TO)));
        road.set(ctx, here, ptr.sx * ptr.awake, onRoad);
        live.driven += dt * 5.2 * (onRoad > 0 ? 1 : 0);
        // the road and the car can be pressed: where the pointer meets the road's own plane, near the car
        overRoad = false;
        if (onRoad > 0.6 && ptr.awake > 0.3) {
          spot.set(0, ROAD_LEVEL, 0).applyMatrix4(one.matrix);
          if (ptr.on(spot, camera, touch, up)) { touch.applyMatrix4(ctx.inverse); overRoad = Math.abs(Math.hypot(touch.x, touch.z) - ROAD) < 0.9 && touch.distanceTo(road.car.position) < 4.5; }
        }

        card.set(ctx, c, one);
        card.print.scale.multiplyScalar(Math.max(0.001, 1 - smooth(seg(fall, 0, 0.55))));
        // the lens comes to rest on his picture, and only just softens what lies far behind it
        ctx.lens.focusAt = lerp(ctx.lens.focusAt, card.depth, card.shown);
        ctx.lens.opening = lerp(ctx.lens.opening, 0.0022, Math.max(card.shown, onRoad)); // and the road, which runs right under the lens, stays a clean line
        flow += dt * (1 + ctx.heat * 5);
        const there = smooth(seg(c, -1.6, -0.6));
        sea.mesh.visible = there > 0;
        if (there > 0) { sea.few(clamp((ctx.sharp - 0.4) / 0.8, 0.25)); sea.set(ctx, { flow, born: left, amount: there, clear: card.shown, hush: card.hush, quiet: card.clear, blurred: 0.35, finger }); }
        key.position.copy(here).add(spot.set(-5, 6, 3).applyQuaternion(camera.quaternion));
        fire.intensity = 110;
        ctx.suit.suit.v.hole.value.copy(middle);
      },
      over: () => overRoad,
      // anywhere else a press sends a wave through the sea
      press({ ptr, camera, inverse }) {
        if (overRoad) { act({ href: RACE }); return true; }
        if (!ptr.on(middle, camera, touch, up)) return false;
        touch.applyMatrix4(inverse);
        sea.press(touch.x, touch.z);
        return true;
      },
    };
    return live;
  },
};
