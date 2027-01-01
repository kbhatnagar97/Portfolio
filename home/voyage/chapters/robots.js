// Robots. Five machines in a quiet pale hall, one for each automation. The camera walks the row, one of them opens like an engineering drawing,
// closes again, and a carrier flies it out through the lens into the dark glass where the control room begins.
import * as THREE from 'three';
import { createRoom } from '../engine/room.js';
import { breath } from '../../lib/breath.js';
import { clamp, damp, drift, seg, smooth, smoother } from '../engine/clock.js';
import { createRobot, loadBody } from './robots/body.js';
import { act } from './robots/acting.js';
import { crew } from './robots/crew.js';
import { paintRobot } from './robots/paint.js';
import { FLOOR, SIZE, createHangar } from './robots/hangar.js';
import { createInside } from './robots/inside.js';
import { openUp } from './robots/open.js';
import { CARRIER, createCarrier } from './robots/carrier.js';
import { createGlass } from './robots/glass.js';
import { createTool } from './robots/tools.js';

const N = crew.length, LEN = 5.2;
// the walk along the row: it starts on the last robot and ends on the first, and rests a while on each
const WALK = { from: 0.55, each: 0.44, rest: 0.45 };
const WALK_END = WALK.from + WALK.each * (N - 1);
const OPEN = { from: 2.55, open: 3.2, shut: 3.92, closed: 4.22 }, OUT = { from: 4.22, to: LEN };
const HANDOVER = [0.05, 0.3]; // screens after the end over which this glass goes, once the control room holds the same glass up itself
const CHOOSE_UNTIL = 2.5;
const ASIDE = 2.6; // how far the others roll away while one is open
const APART = 0.9; // how much more room the one in the middle gets during the walk, so its words stand free
const LOOKS = 3.2; // how far in front of the row the plane lies on which the pointer is looked for

// which robot stands in the middle at a moment of the walk, as a number that slides from one to the next
const walked = (c) => {
  const u = clamp((c - WALK.from) / WALK.each, 0, N - 1), i = Math.floor(u);
  return N - 1 - (i + smoother(seg(u - i, WALK.rest, 1)));
};

// what the words and the scene both need to know
const stage = { chosen: 0, picked: false, pickedAt: 0, front: N - 1, clock: 0, choose: () => {}, moved: {}, rpm: 0, ticks: 0, headTurn: 0 };

const card = document.createElement('div');
card.className = 'robots-card';
card.innerHTML = '<p class="label"></p><p class="say"></p>';
let carded = -1;
const showCard = () => {
  if (carded === stage.front) return;
  const member = crew[(carded = stage.front)];
  card.children[0].textContent = `${member.number}  ${member.name}  ${member.steps} steps`;
  card.children[1].textContent = `${member.line}.`;
};
const cm = (metres) => Math.round(metres * 100);
const part = (i) => crew[stage.chosen].labels[i];

export default {
  id: 'robots', name: 'Robots', early: 0.1, late: 0.4,
  world: { top: '#e4e7ea', low: '#c3c9cf', ink: '#14181d', accent: '#c2410c', light: true },
  stills: [0.25, 1.2, 3.3],
  camera: [
    { t: -0.85, at: [5, 6, 78], look: [0, 0.5, 0], fov: 34, roll: -4, shift: [0, 0], tallShift: [0, 0], tallFov: 1 },
    { t: -0.45, at: [4.4, 3.2, 38], look: [-1, 0.4, 0], fov: 34, roll: 3, tallShift: [0.2, 0.02], tallFov: 0.8 },
    { t: -0.2, tallShift: [0.3, 0.02], tallFov: 1 }, // on a phone the whole row is seen once on the way in
    { t: 0, at: [2.5, 0.6, 4.5], look: [-2.3, 0.3, -0.5], fov: 33, roll: 0, shift: [0, 0], tallShift: [-0.3, 0.03], tallFov: 1.2, rest: true },
    { t: 0.38, at: [2.3, 0.6, 4.4], look: [-2.1, 0.3, -0.5], fov: 33, roll: 0 },
    { t: WALK.from + 0.05, at: [0.5, 0.42, 4.5], look: [0, 0.34, 0], fov: 32, shift: [0.13, 0], tallShift: [0, 0.2], tallFov: 1.05 },
    { t: 1.0, at: [-0.5, 0.62, 4.1], look: [0, 0.36, 0], fov: 32 },
    { t: 1.45, at: [0.45, 0.3, 4.4], look: [0, 0.36, 0], fov: 32 },
    { t: 1.9, at: [-0.4, 0.58, 4.0], look: [0, 0.38, 0], fov: 32 },
    { t: WALK_END + 0.05, at: [0.2, 0.44, 4.5], look: [0, 0.36, 0], fov: 32, shift: [0.13, 0], tallShift: [0, 0.2], tallFov: 1.05 },
    { t: 2.72, at: [-1.3, 0.6, 4.3], look: [0.15, 0.3, 0], fov: 33, shift: [0, 0], tallShift: [0, 0.06], tallFov: 1.1 },
    { t: 3.14, at: [-1.9, 0.62, 3.3], look: [0.22, 0.24, 0], fov: 34, roll: -2, tallShift: [0, 0.02], tallFov: 1.25, rest: true },
    { t: 3.42, at: [-0.5, 0.42, 1.7], look: [0.1, 0.12, 0.3], fov: 32, roll: 2, tallFov: 1.3 },
    { t: 3.6, at: [0.4, 0.27, 0.99], look: [0.12, 0.14, 0.44], fov: 30, roll: 0, tallFov: 1.4, rest: true },
    { t: 3.84, at: [-0.42, 0.08, 0.92], look: [0.02, -0.03, 0.16], fov: 30, roll: -1.5, tallFov: 1.5 },
    { t: 4.0, at: [-1.1, 0.5, 3.4], look: [0, 0.3, 0], fov: 32, roll: 0, tallFov: 1.2 },
    { t: OUT.from + 0.03, at: [0.4, 0.46, 4.7], look: [0, 0.4, 0], fov: 32, tallFov: 1.1, loose: 1, breath: 1 },
    { t: 4.62, at: [0.4, 0.42, 5.0], look: [0.2, 0.95, -1], fov: 33, roll: 1 },
    { t: 4.92, at: [0.3, 0.5, 5.2], look: [0.45, 3.0, -9], fov: 33, roll: -2, loose: 0.4, breath: 0.5 },
    { t: LEN, at: [0.3, 0.5, 5.2], look: [0.47, 2.9, -9], fov: 33, roll: 0, loose: 0, breath: 0, tallFov: 1 },
  ],
  suit: [
    { t: -0.85, at: [3.6, 5.2, 71.5], turn: [176, 30, 8], size: 0.62, pose: 'fly', lamps: 8 },
    { t: -0.45, at: [3.2, 3.0, 31.8], turn: [182, 22, -6], size: 0.62, pose: 'fly' },
    { t: 0, at: [0.6, 1.75, 2.2], turn: [200, 0, 6], size: 0.4, pose: 'float' },
    { t: WALK.from + 0.05, at: [2.0, 1.25, 1.2], turn: [-150, 0, 6], size: 0.4, pose: 'float' },
    { t: WALK_END, at: [2.0, 1.2, 1.3], turn: [-140, 0, -4], size: 0.4, pose: 'float' },
    { t: 2.75, at: [1.9, 1.5, 0.2], turn: [-120, 4, -4], size: 0.42, pose: 'reach' },
    { t: 3.2, at: [1.9, 1.55, 0.1], turn: [-116, 4, -2], size: 0.42, pose: 'reach' },
    { t: 3.6, at: [1.6, 1.4, -1.2], turn: [-130, 0, 4], size: 0.42, pose: 'float' },
    { t: OUT.from, at: [2.1, 1.0, 1.4], turn: [-150, 0, 4], size: 0.42, pose: 'float' },
    { t: 4.6, at: [2.2, 1.0, 1.9], turn: [-160, -8, 0], size: 0.42, pose: 'wave' },
    { t: LEN, at: [2.4, 0.9, 7.4], turn: [-180, 0, 0], size: 0.42, pose: 'fly' },
  ],
  spark: [
    { t: -0.85, at: [3.0, 4.6, 64], power: 1.2, big: 0.08 },
    { t: -0.45, at: [2.2, 2.4, 25], power: 1.2, big: 0.07 },
    { t: 0, at: [-0.9, 1.3, 1.0], power: 1, big: 0.04 },
    { t: WALK.from, at: [-1.25, 1.15, 0.7], power: 1, big: 0.04 },
    { t: WALK_END, at: [-1.2, 1.1, 0.8], power: 1, big: 0.04 },
    { t: 3.14, at: [-0.5, 1.5, 0.3], power: 1, big: 0.04 },
    { t: 3.7, at: [-0.3, 0.3, 0.2], power: 0.9, big: 0.02 },
    { t: OUT.from, at: [-1.1, 1.0, 0.9], power: 1, big: 0.04 },
    { t: 4.7, at: [0.6, 1.7, 1.0], power: 1.1, big: 0.04 },
    { t: LEN, at: [0.95, 1.45, 2.4], power: 1.1, big: 0.04 },
  ],
  air: [
    { t: -0.85, sun: [-0.5, 0.7, 0.6], sunTint: '#ffffff', sunPower: 3, room: 30, dust: 0.5 },
    { t: 0, sun: [-0.5, 0.7, 0.6], sunTint: '#ffffff', sunPower: 2.6, room: 14, dust: 0.45 },
    { t: LEN, sun: [-0.5, 0.7, 0.6], sunTint: '#ffffff', sunPower: 2.6, room: 14, dust: 0.3 },
  ],
  lens: [
    { t: -0.85, focus: [0, 0, 0], opening: 0.004, blur: 0.02 },
    { t: 0, focus: [0, 0.3, 0.2], opening: 0.02, blur: 0.02 },
    { t: WALK_END, focus: [0, 0.3, 0.2], opening: 0.022, blur: 0.022 },
    { t: 3.14, focus: [0, 0.3, 0.3], opening: 0.012, blur: 0.016 },
    { t: 3.42, focus: [0.1, 0.12, 0.44], opening: 0.02, blur: 0.02 },
    { t: 3.6, focus: [0.12, 0.14, 0.45], opening: 0.022, blur: 0.02 },
    { t: 3.84, focus: [-0.06, 0, 0.27], opening: 0.02, blur: 0.02 },
    { t: OUT.from, focus: [0, 0.3, 0.2], opening: 0.014, blur: 0.02 },
    { t: 4.7, focus: [0, 1.4, -2], opening: 0.006, blur: 0.02 },
    { t: LEN, focus: [0.3, 0.6, 5.0], opening: 0.0, blur: 0.02 },
  ],
  words: [
    { at: [-0.04, 0.46], place: 'tl', phone: 'tl', enter: 'up', leave: 'up', parts: [['title', 'Five robots\nwork for me.']] },
    { at: [WALK.from, CHOOSE_UNTIL + 0.1], place: 'bl', phone: 'bl', enter: 'up', leave: 'up', className: 'robots-walk', set: showCard,
      parts: [['html', card], ['actions', crew.map((member, i) => ({ label: member.call, quiet: true, say: `Open ${member.name}`, act: () => stage.choose(i) }))]] },
    { at: [2.74, 3.26], place: 'bl', phone: 'tl', enter: 'up', leave: 'up', parts: [['say', 'Inside, every part\nhas one job.']] },
  ],
  marks: [
    { at: [0.62, WALK_END + 0.1], side: 'r', reach: 70, on: (out, ctx, live) => out.copy(live.spots.face), lines: () => [`head turned ${Math.abs(stage.headTurn).toFixed(0)}\u00b0`, stage.headTurn ? 'toward your pointer' : 'toward you'] },
    { at: [3.0, 3.5], side: 'r', reach: 60, on: (out, ctx, live) => out.copy(live.spots.cover), lines: () => [part(2), `door open ${((stage.moved.swing || 0) * 57.3).toFixed(0)}\u00b0`] },
    { at: [3.0, 3.5], side: 'l', reach: 50, on: (out, ctx, live) => out.copy(live.spots.pack), lines: () => [part(0), `out ${cm(stage.moved.pack || 0)} cm on its rails`] },
    { at: [3.0, 3.5], phone: true, side: 'l', reach: 60, on: (out, ctx, live) => out.copy(live.spots.head), lines: () => [part(1), `lifted ${cm(stage.moved.head || 0)} cm`] },
    { at: [3.0, 3.5], side: 'l', reach: 50, on: (out, ctx, live) => out.copy(live.spots.hand), lines: () => [part(3), `shell slid ${cm(stage.moved.shell || 0)} cm`] },
    { at: [3.5, 3.74], side: 'l', reach: 56, on: (out, ctx, live) => out.copy(live.spots.plate), lines: () => ['clockwork', `${stage.ticks.toFixed(1)} ticks a second`] },
    { at: [3.76, 3.94], side: 'r', reach: 60, on: (out, ctx, live) => out.copy(live.spots.fan), lines: () => [part(4), `fan ${stage.rpm.toFixed(0)} turns a minute`] },
  ],

  async build({ renderer, stock, small, calm, act: go }) {
    if (!document.querySelector('link[href$="robots.css"]')) document.head.append(Object.assign(document.createElement('link'), { rel: 'stylesheet', href: new URL('./robots.css', import.meta.url).href }));
    const room = createRoom({ stock, small, studio: { top: 5, side: 2.6, amb: '#9aa0a6' }, keyPower: 2.5, from: [-4, 7, 6], shadow: 0.55, reach: 5.5 }), { scene } = room;
    await loadBody();
    await breath();
    const hangar = createHangar(crew, { small }), chest = createRobot({ shadow: false }).boxes.cover;
    scene.add(hangar.g);
    const robots = [];
    for (const [i, member] of crew.entries()) {
      await breath();
      const robot = createRobot({ look: { tints: { shell: member.shell, helmet: member.helmet }, atlas: paintRobot(member, chest, { small }), wear: member.wear, lightTint: member.lamp } });
      robot.root.scale.setScalar(SIZE);
      robot.root.position.set(hangar.place(i), FLOOR, 0);
      hangar.g.add(robot.root);
      robots.push({ robot, member, tool: createTool(member.tool, member.accent, robot), look: [0, 0], aside: 0, at: robot.root.position.clone() });
    }
    await breath();
    const inside = await createInside();
    await breath();
    const carrier = createCarrier({ small }), glass = createGlass();
    scene.add(carrier.robot.root, glass.mesh);
    carrier.robot.mesh.castShadow = !small;
    renderer.initTexture(carrier.robot.u.atlas.value); // or the first frame of the way out stalls on it
    const fit = (i) => { stage.chosen = i; inside.fit(robots[i].robot, crew[i].labels, 3 + i, [`${crew[i].number} ${crew[i].call.toUpperCase()}`, `${crew[i].steps} STEPS`]); };
    fit(0);
    stage.choose = (i) => { if (stage.clock > CHOOSE_UNTIL) return; fit(i); stage.picked = true; stage.pickedAt = stage.clock; go({ to: 'robots', at: OPEN.from - 0.08 }); };

    const spots = { face: new THREE.Vector3(), cover: new THREE.Vector3(), pack: new THREE.Vector3(), head: new THREE.Vector3(), hand: new THREE.Vector3(), fan: new THREE.Vector3(), plate: new THREE.Vector3() };
    const eye = new THREE.Vector3(), forward = new THREE.Vector3(), seen = new THREE.Vector3(), v = new THREE.Vector3(), w = new THREE.Vector3(), dock = new THREE.Vector3(), turn = new THREE.Quaternion(), upright = new THREE.Quaternion(), toChapter = new THREE.Matrix4(), toWorld = new THREE.Matrix4();
    let extra = 0;
    // the robot the pointer is on, or -1: within its width of its chest on the screen
    const under = (ctx) => {
      let best = -1, nearest = 1;
      for (const [i, r] of robots.entries()) {
        if (!r.robot.root.visible) continue;
        const x = r.at.x + r.aside + hangar.g.position.x;
        v.set(x, 0.3, 0).applyMatrix4(toWorld).project(ctx.camera);
        w.set(x + 0.75, 0.3, 0).applyMatrix4(toWorld).project(ctx.camera);
        const wide = Math.abs(w.x - v.x), d = Math.max(Math.abs(v.x - ctx.ptr.x) / wide, (Math.abs(v.y - ctx.ptr.y) / (wide * ctx.camera.aspect)) * 0.55);
        if (v.z < 1 && d < nearest) { nearest = d; best = i; }
      }
      return best;
    };

    return {
      scene, spots, robots,
      set(c, ctx, one) {
        const { t, dt } = ctx;
        stage.clock = c;
        room.set(c, ctx);
        toWorld.copy(one.matrix);
        toChapter.copy(one.matrix).invert();
        eye.copy(ctx.camera.position).applyMatrix4(toChapter);
        forward.copy(ctx.forward).transformDirection(toChapter);

        // ---- who stands in the middle ----
        // scrolled back above the row, and above where the choice was made: the choice is forgotten
        if (stage.picked && c < Math.min(0.3, stage.pickedAt - 0.05)) { stage.picked = false; if (stage.chosen) fit(0); }
        const base = c < WALK_END ? walked(c) : 0, wanted = stage.picked || c >= WALK_END ? stage.chosen - base : 0;
        extra = Math.abs(wanted - extra) < 0.002 ? wanted : damp(extra, wanted, 4.5, dt);
        const front = base + extra;
        stage.front = clamp(Math.round(front), 0, N - 1);
        hangar.g.position.x = -hangar.place(front);
        hangar.names.forEach((name, i) => {
          name.u.amount.value = clamp(1.25 - Math.abs(i - front) * 1.5) * (1 - smooth(seg(c, OPEN.from, OPEN.from + 0.3)) * 0.75);
          name.mesh.visible = name.u.amount.value > 0.01;
          name.mesh.position.x = hangar.place(i) + (i - front) * 2.6 + drift(t * 0.3, i) * 0.12 - ctx.ptr.sx * 0.25;
        });

        // ---- the way out ----
        const out = seg(c, OUT.from, OUT.to), leaving = out > 0;
        carrier.robot.root.visible = leaving && c < LEN;
        if (leaving) {
          dock.set(hangar.place(stage.chosen) + hangar.g.position.x, FLOOR, 0);
          carrier.fly(out, t, eye, forward, dock);
          act(carrier.robot, t, { stance: { ...CARRIER.stance, elbow: 0.45 - 0.2 * carrier.state.fold, armOut: 0.5 * (1 - carrier.state.fold), fold: carrier.state.fold }, still: calm });
          carrier.robot.u.room.value = carrier.state.room;
        }

        // ---- the crew ----
        const open = smoother(seg(c, OPEN.from, OPEN.open)) * (1 - smoother(seg(c, OPEN.shut, OPEN.closed))), touched = ctx.ptr.awake > 0.3, clear = smoother(seg(c, OPEN.from - 0.12, OPEN.from + 0.3)) * (1 - smoother(seg(c, OPEN.shut + 0.05, OPEN.closed)));
        if (touched) ctx.ptr.on(v.set(0, 0.3, LOOKS).applyMatrix4(toWorld), ctx.camera, seen)?.applyMatrix4(toChapter); else seen.copy(eye);
        // how many stand in the picture: the whole row on arrival, the ones beside the middle after, one and a passing one on a phone
        const apart = APART * smooth(seg(c, WALK.from - 0.1, WALK.from + 0.12)), wide = c < WALK.from + 0.1, reach = wide ? 4.6 : small ? 0.95 : 1.3;
        for (const [i, r] of robots.entries()) {
          const { robot, member } = r, mine = i === stage.chosen, away = Math.abs(i - front), carried = mine && leaving && carrier.state.carried, aside = (r.aside = clamp(i - front, -1, 1) * apart + (mine ? 0 : Math.sign(i - stage.chosen) * clear * ASIDE));
          // the others are out of the picture once they have rolled aside, and stay out to the end
          robot.root.visible = away < reach && !(mine && c >= LEN) && (mine || (clear < 0.97 && c < OPEN.shut));
          hangar.roll(i, aside);
          if (!robot.root.visible) continue;
          robot.mesh.castShadow = !small && away < 0.6;
          const x = r.at.x + aside + hangar.g.position.x, yaw = clamp(Math.atan2(seen.x - x, Math.max(1, seen.z)), -0.9, 0.9), pitch = clamp(-Math.atan2(seen.y - 0.7, LOOKS + 1), -0.35, 0.35);
          r.look[0] = damp(r.look[0], yaw, 4, dt);
          r.look[1] = damp(r.look[1], pitch, 4, dt);
          act(robot, t, { stance: mine ? { ...member.stance, armOut: (member.stance.armOut || 0) + 0.32 * open + (carried ? 0.35 : 0) } : member.stance, look: mine ? [r.look[0] * (1 - open), r.look[1] * (1 - open)] : r.look, lift: carried ? carrier.state.lift : 0, still: calm });
          if (mine) openUp(robot, open, stage.moved);
          if (carried) { carrier.carry(v, turn); robot.root.position.copy(v).sub(hangar.g.position); robot.root.quaternion.copy(turn); } else { robot.root.position.copy(r.at); robot.root.position.x += aside; robot.root.quaternion.copy(upright); }
          robot.u.pulse.value = 0.5 + 0.5 * Math.sin(t * 1.25 + i * 1.7);
          robot.u.screen.value.set(ctx.W * ctx.D, ctx.H * ctx.D);
          robot.u.xray.value.w = 0;
          r.tool?.set(t);
          if (i === stage.front) { stage.headTurn = touched ? r.look[0] * 57.3 : 0; spots.face.setFromMatrixPosition(robot.bones.head.matrixWorld).applyMatrix4(toChapter); spots.face.y += 0.2; }
        }

        // ---- inside the open one, and the pointer that sees through it ----
        const chosen = robots[stage.chosen].robot, b = chosen.bones, sight = ctx.ptr.awake * smooth(seg(c, OPEN.from - 0.1, OPEN.from + 0.15)) * (1 - smooth(seg(c, OPEN.closed - 0.1, OPEN.closed + 0.1)));
        inside.show(open > 0.001 || sight > 0.01);
        [stage.rpm, stage.ticks] = inside.set(t, dt, { out: stage.moved.layers || 0, latch: stage.moved.latch || 0, power: Math.max(open, sight) });
        if (sight > 0.01) {
          chosen.u.xray.value.set((ctx.ptr.sx * 0.5 + 0.5) * ctx.W * ctx.D, (ctx.ptr.sy * 0.5 + 0.5) * ctx.H * ctx.D, Math.min(ctx.W, ctx.H) * ctx.D * 0.16, sight);
        }
        spots.cover.set(-0.2, 0.05, 0.06).applyMatrix4(b.cover.matrixWorld).applyMatrix4(toChapter);
        spots.pack.set(0, 0.1, -0.1).applyMatrix4(b.pack.matrixWorld).applyMatrix4(toChapter);
        spots.head.set(0, 0.2, 0.05).applyMatrix4(b.head.matrixWorld).applyMatrix4(toChapter);
        spots.hand.set(0.12, 0, 0.03).applyMatrix4(b.handL.matrixWorld).applyMatrix4(toChapter);
        inside.fan.getWorldPosition(spots.fan).applyMatrix4(toChapter);
        spots.plate.set(-0.066, 0.082, 0).applyMatrix4(inside.gears.matrixWorld).applyMatrix4(toChapter);

        // ---- the dark glass: the carrier's visor grows until it is the whole picture, then clears over what comes next ----
        const amount = c < LEN ? (leaving ? carrier.state.glass : 0) : 1 - smooth(seg(c, LEN + HANDOVER[0], LEN + HANDOVER[1]));
        glass.mesh.visible = amount > 0.001;
        v.copy(ctx.spark.at).project(ctx.camera);
        glass.u.amount.value = amount;
        glass.u.screen.value.set(ctx.W * ctx.D, ctx.H * ctx.D);
        glass.u.lampAt.value.set(v.x * 0.5 + 0.5, v.y * 0.5 + 0.5);
        carrier.robot.u.screen.value.copy(glass.u.screen.value);
        carrier.robot.u.lampAt.value.copy(glass.u.lampAt.value);
        carrier.robot.u.pulse.value = 0.5 + 0.5 * Math.sin(t * 2.1);
      },
      press(ctx, c) { const i = c < CHOOSE_UNTIL ? under(ctx) : -1; if (i < 0) return false; stage.choose(i); return true; },
      over(ctx, c) { return c < CHOOSE_UNTIL && under(ctx) >= 0; },
    };
  },
};
