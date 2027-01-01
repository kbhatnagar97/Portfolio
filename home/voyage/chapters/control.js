// Control room. His five automations on one working screen: pick one, run it, hold it, step through it, read any stage, break one and watch it recover.
// The screen is a real page, glued onto the main monitor of a console that curves around the operator.
import * as THREE from 'three';
import { createRoom } from '../engine/room.js';
import { clamp, seg, smoother } from '../engine/clock.js';
import { FLOW } from '../../content.js';
import { createScreen } from './control/screen.js';
import { createFit } from './control/fit.js';
import { createDesk } from './control/desk.js';
import { createGlance } from './control/glance.js';
import { createGlass } from './robots/glass.js';

const small = innerWidth < 800; // too narrow for the wide layout. A phone held sideways is not, and still gets a phone's pictures
const EYE = 0.4, FAR = small ? 8 : 11.74, FOV = 32; // where we stand in front of the screen
const PART = small ? { wide: 0.95, high: 0.76, top: 0.105 } : { wide: 0.82, high: 0.78, top: 0.06 }; // how much of the window the program takes, and how far from the top it starts
const DOCK = [0.46, 2.14]; // on the chapter's clock: we stand still in front of the screen
const SHOWN = [0.3, 2.3]; // the program is on the page
const GLASS = { from: -0.8, opens: [-0.42, -0.06] }; // the carrier's dark visor still covers the picture when we get here, and opens onto the room once we are inside its world
const STAGES = FLOW.reduce((sum, flow) => sum + flow.nodes.length, 0), COUNT = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine'][FLOW.length] || String(FLOW.length);

const slot = Object.assign(document.createElement('div'), { className: 'cr-slot' }); // the program is made when the room is built, and goes in here
const live = { screen: null, fit: null, one: null, wide: 1, high: 1, middle: 0, flat: false };
const corner = new THREE.Vector3(), xy = new Float64Array(8);
// glue the program to the monitor: its four corners, as the camera sees them now
function glue(k, el, ctx) {
  const { screen, fit, one } = live;
  if (!screen || !one) return;
  for (let i = 0; i < 4; i++) {
    corner.set((i === 0 || i === 3 ? -0.5 : 0.5) * live.wide, live.middle + (i < 2 ? 0.5 : -0.5) * live.high, 0.002).applyMatrix4(one.matrix).project(ctx.camera);
    if (corner.z > 1 || corner.z < -1) return fit.hide();
    xy[i * 2] = ((corner.x + 1) * ctx.W) / 2;
    xy[i * 2 + 1] = ((1 - corner.y) * ctx.H) / 2;
  }
  const [w, h] = screen.size();
  live.flat = fit.set(w, h, xy[0], xy[1], xy[2], xy[3], xy[4], xy[5], xy[6], xy[7]);
  screen.show();
}

const front = { at: [0, EYE, FAR], look: [0, EYE, 0], fov: FOV, roll: 0, loose: 0, breath: 0, shift: [0, 0], tallShift: [0, 0], tallFov: 1, rest: true };
const WIDE = {
  camera: [
    { t: -0.45, at: [-4, 5.2, 27], look: [0, 0.2, 0], fov: 36, roll: 2, loose: 1, breath: 1 },
    { t: -0.14, at: [-12.5, 5.4, 22.5], look: [-0.6, -0.9, 2.5], fov: 38, roll: -3, shift: [0, 0] },
    { t: 0.14, at: [-7.4, 2.5, 17.6], look: [-0.4, 0, 1.5], fov: 35, roll: -1, loose: 0.6, breath: 0.6 },
    { t: DOCK[0], ...front },
    { t: DOCK[1], ...front },
    { t: 2.4, at: [1.5, -0.2, 9.4], look: [2.6, -1.3, 4.2], fov: 35, roll: 1.5, loose: 0.7, breath: 0.7 },
    { t: 2.6, at: [2.8, 0.2, 8.2], look: [4.3, 0, 0], fov: 38, roll: 3, loose: 1, breath: 1 },
  ],
  suit: [
    { t: -0.45, at: [-1.4, 3.6, 47], turn: [180, 62, 10], size: 0.62, pose: 'fly', lamps: 8 },
    { t: -0.12, at: [-2.2, -1.1, 10.4], turn: [180, 20, 0], size: 0.62, pose: 'float' },
    { t: 0.2, at: [-1.25, -1.62, 8.5], turn: [180, 0, 0], size: 0.62, pose: 'reach', rest: true },
    { t: DOCK[1], at: [-1.25, -1.62, 8.5], turn: [176, 0, 0], size: 0.62, pose: 'reach' },
    { t: 2.6, at: [7.5, 0.3, 6.4], turn: [96, 20, 4], size: 0.62, pose: 'fly' },
  ],
  spark: [
    { t: -0.45, at: [0.4, 3, 44], power: 1.2, big: 0.07 },
    { t: -0.12, at: [1.5, 0.4, 9], power: 1.1, big: 0.05 },
    { t: 0.3, at: [2.1, -0.95, 6.2], power: 1, big: 0.04 },
    { t: DOCK[1], at: [2.7, -0.9, 6.3], power: 1, big: 0.04 },
    { t: 2.6, at: [7, 0.4, 5], power: 1.2, big: 0.06 },
  ],
  lens: [{ t: -0.4, focus: [0, 0.5, 0], opening: 0.004, blur: 0.02 }, { t: -0.1, focus: [0, -1, 5], opening: 0.01, blur: 0.02 }, { t: DOCK[0], focus: [0, 0.5, 0], opening: 0, blur: 0 }, { t: DOCK[1], focus: [0, 0.5, 0], opening: 0, blur: 0 }, { t: 2.42, focus: [2.2, -1.4, 5.6], opening: 0.014, blur: 0.03 }, { t: 2.6, focus: [4, 0, 2], opening: 0.01, blur: 0.03 }],
};
const TALL = {
  camera: [
    { t: -0.45, at: [-1, 3.4, 29.3], look: [0, 0.5, 0], fov: 36, roll: 2, loose: 1, breath: 1, tallFov: 1, tallShift: [0, 0] },
    { t: -0.14, at: [-5, 6, 27], look: [0, 0, 1], fov: 36, roll: -2 },
    { t: 0.14, at: [-2, 2.4, 15], look: [0, 0.4, 0], fov: 34, roll: -1, loose: 0.5, breath: 0.5 },
    { t: DOCK[0], ...front },
    { t: DOCK[1], ...front },
    { t: 2.6, at: [2.8, 0.2, 8.2], look: [4.3, 0, 0], fov: 38, roll: 3, loose: 1, breath: 1, tallShift: [0, 0.1] },
  ],
  suit: [
    { t: -0.45, at: [-0.6, 3.6, 47], turn: [180, 62, 10], size: 0.62, pose: 'fly', lamps: 8 },
    { t: -0.1, at: [-1.2, 0.2, 9.6], turn: [180, 20, 0], size: 0.62, pose: 'float' },
    { t: 0.25, at: [-3.4, -0.6, 5.4], turn: [150, 0, 0], size: 0.62, pose: 'float' },
    { t: DOCK[1], at: [-3.4, -0.5, 5.4], turn: [150, 0, 0], size: 0.62, pose: 'float' },
    { t: 2.6, at: [7.5, 0.3, 6.4], turn: [96, 20, 4], size: 0.62, pose: 'fly' },
  ],
  spark: [
    { t: -0.45, at: [0.4, 3, 44], power: 1.2, big: 0.07 },
    { t: 0.3, at: [0.9, -2.72, 4.4], power: 1, big: 0.035 },
    { t: DOCK[1], at: [1.1, -2.7, 4.4], power: 1, big: 0.035 },
    { t: 2.6, at: [7, 0.4, 5], power: 1.2, big: 0.06 },
  ],
  lens: [{ t: -0.4, focus: [0, 0.5, 0], opening: 0.004, blur: 0.02 }, { t: DOCK[0], focus: [0, 0.5, 0], opening: 0, blur: 0 }, { t: DOCK[1], focus: [0, 0.5, 0], opening: 0, blur: 0 }, { t: 2.6, focus: [4, 0, 2], opening: 0.01, blur: 0.03 }],
};

export default {
  id: 'control', name: 'Control room', early: 0.1, late: 0.4,
  world: { top: '#171c23', low: '#0b0e12', ink: '#eaf0f5', accent: '#ffb347', light: false },
  stills: [0.1, 1.2],
  ...(small ? TALL : WIDE),
  air: [{ t: 0, sun: [-0.5, 0.7, 0.6], sunTint: '#cfe0ff', sunPower: 1.5, room: 26, dust: 0.4 }],
  words: [
    { at: [-0.76, -0.27], place: small ? 't' : 'l', phone: 't', enter: 'up', leave: 'up', out: 0.12, ink: '#eaf0f5', parts: [['title', small ? `${COUNT}\nautomations.` : `${COUNT} automations.`], ['say', `${STAGES} stages, and they run for real. Run one.`]] },
    { at: SHOWN, place: 'c', phone: 'c', enter: 'fade', leave: 'fade', in: 0.13, out: 0.1, className: 'cr-beat', parts: [['html', slot]], set: glue },
  ],
  marks: [
    { at: [-0.12, 0.26], phone: false, side: 'l', reach: 70, on: (out) => out.set(-live.wide / 2 - 0.2, live.middle + live.high * 0.2, 0.2),
      lines: () => [live.screen.run.flow.name.toLowerCase(), `stage ${String(live.screen.run.stage).padStart(2, '0')} of ${live.screen.run.flow.run.length}`] },
    { at: [0.6, 2.1], phone: false, side: 'r', reach: 46, on: [-4.6, -1.42, 4.9],
      lines: () => [`${String(live.screen.passed).padStart(3, '0')} stages passed`, `${FLOW.length} flows, ${STAGES} stages`] },
  ],

  async build({ stock, small: phone, calm, act, one }) {
    document.head.append(Object.assign(document.createElement('link'), { rel: 'stylesheet', href: new URL('./control.css', import.meta.url).href }));
    const room = createRoom({ stock, small: phone, studio: { top: 1.6, side: 0.9, amb: '#141a22', warm: '#ffd9a8' }, power: 0.55, key: '#cfe0ff', keyPower: 1.4, from: [-6, 11, 15], shadow: 0.6, reach: 13 });
    const screen = createScreen({ small, calm, act }), desk = createDesk({ small, flows: FLOW });
    const glass = createGlass(), lamp = new THREE.Vector3();
    room.scene.add(desk.group, glass.mesh);
    Object.assign(live, { screen, one, fit: createFit(screen.element) });
    slot.append(screen.element);

    const mainGlance = createGlance(small ? 384 : 768, small ? 640 : 480), wingGlances = desk.wings.map(() => createGlance(384, 240));
    desk.main.material.map = mainGlance.map;
    desk.reflect(mainGlance.map);
    desk.wings.forEach((w, i) => { w.glass.material.map = wingGlances[i].map; });
    const order = FLOW.map((flow) => { const first = {}; flow.run.forEach((step, i) => { first[step.node] ??= i; }); return first; }), others = [0, 1, 2, 3];
    const spots = { of: null, scale: 1, left: 0, top: 0 }, box = [0, 0, 1, 1], wingBox = [16, 44, 368, 196], bars = [0, 0, 0];
    let now = 0, wing = 0, firstOf = null;
    const mainLit = (id) => (screen.run.hot.has(id) ? 1 : screen.run.visited.has(id) ? 0.5 : 0), wingLit = (id) => { const i = firstOf[id]; return i === undefined ? 0 : i === now ? 1 : i < now ? 0.42 : 0; };
    const mainJob = { flow: null, box, spots, lit: mainLit, packets: null, bars }, wingJob = { flow: null, box: wingBox, lit: wingLit, name: '', note: '' };
    const caster = new THREE.Raycaster(), ndc = new THREE.Vector2();
    let W = 0, H = 0, frame = 0, shownFlow = -1;

    // numbers of the workflow on the main screen, one on each outer monitor
    const stat = (glance, flow, s) => {
      const g = glance.map.image.getContext('2d');
      g.fillStyle = '#0b0f15'; g.fillRect(0, 0, 384, 240);
      g.fillStyle = flow.accent; g.fillRect(28, 34, 44, 6);
      g.fillStyle = '#eaf0f5'; g.textBaseline = 'alphabetic';
      g.font = '700 104px Archivo, sans-serif'; g.fillText(s.value.toLocaleString('en-IN'), 24, 156, 336);
      g.fillStyle = '#a9b8c6'; g.font = '500 25px "JetBrains Mono", monospace'; g.fillText(s.label, 28, 204, 330);
      glance.map.needsUpdate = true;
    };
    const fits = (ctx) => {
      if (ctx.W === W && ctx.H === H) return;
      W = ctx.W; H = ctx.H;
      const aspect = W / H, view = 2 * FAR * Math.tan((FOV * Math.PI) / 360) * ctx.wider;
      Object.assign(live, { wide: PART.wide * view * aspect, high: PART.high * view, middle: EYE + (0.5 - PART.top - PART.high / 2) * view });
      desk.shape(live.wide, live.high, live.middle);
      screen.fit(PART.wide * W, PART.high * H);
    };
    const wingOf = (ctx, x, y) => { caster.setFromCamera(ndc.set(x, y), ctx.camera); const hit = caster.intersectObjects(desk.targets, false)[0]; return hit ? desk.targets.indexOf(hit.object) : -1; };
    if (calm) screen.warm(7);

    return {
      scene: room.scene,
      set(c, ctx) {
        const { t, dt } = ctx, docked = c > DOCK[0] - 0.02 && c < DOCK[1] + 0.02;
        room.set(c, ctx);
        fits(ctx);
        const veiled = c >= GLASS.from && c < GLASS.opens[1], opened = smoother(seg(c, ...GLASS.opens));
        glass.mesh.visible = veiled;
        for (const thing of desk.lights) thing.visible = opened > 0.5;
        if (veiled) {
          lamp.copy(ctx.spark.at).project(ctx.camera);
          glass.u.amount.value = 1;
          glass.u.clear.value = opened;
          glass.u.screen.value.set(ctx.W * ctx.D, ctx.H * ctx.D);
          glass.u.lampAt.value.set(lamp.x * 0.5 + 0.5, lamp.y * 0.5 + 0.5);
        }
        if (c > DOCK[0] && c < DOCK[1]) screen.steer(Math.min(FLOW.length - 1, Math.floor(((c - DOCK[0]) / (DOCK[1] - DOCK[0])) * FLOW.length)));
        if (!calm || screen.touched) screen.tick(Math.min(dt > 0 ? dt : 0.016, 0.1), t);
        const i = screen.index, flow = FLOW[i];
        if (i !== shownFlow) {
          shownFlow = i;
          desk.choose(i);
          let k = 0;
          for (let n = 0; n < FLOW.length; n++) if (n !== i) others[k++] = n;
          desk.wings.forEach((w, n) => { if (w.outer) stat(wingGlances[n], flow, flow.stats[n - 4]); });
          frame = 0;
        }
        // the small drawings: the main one often while we are not standing in front of it, one side monitor at a time
        if (frame % (docked ? 12 : 3) === 0) {
          const [w] = screen.size(), scale = mainGlance.map.image.width / w;
          Object.assign(spots, { of: screen.spots(), scale, top: 54 * scale });
          bars[0] = 54 * scale; bars[1] = 62 * scale; bars[2] = small ? 0 : Math.min(330, Math.max(270, w * 0.27)) * scale;
          box[1] = bars[0]; box[2] = mainGlance.map.image.width - bars[2]; box[3] = mainGlance.map.image.height - bars[1];
          mainJob.flow = flow; mainJob.packets = screen.run.packets;
          mainGlance.draw(mainJob);
        }
        if ((frame % 8 === 1 || frame < 4) && (!docked || !small || frame < 4)) {
          const n = wing++ % 4, other = FLOW[others[n]];
          firstOf = order[others[n]];
          now = Math.floor(t * 1.3 + n * 5) % other.run.length;
          wingJob.flow = other; wingJob.name = other.name; wingJob.note = `stage ${String(now + 1).padStart(2, '0')} of ${other.run.length}`;
          wingGlances[n].draw(wingJob);
        }
        frame++;
        desk.set(t, clamp(1 - (t - screen.pulse) / 0.9), calm);
      },
      press(ctx, c) {
        if (c < -0.2 || c > 2.5) return false;
        const n = wingOf(ctx, ctx.ptr.pressed[0], ctx.ptr.pressed[1]);
        if (n < 0) return false;
        screen.pick(others[n]);
        return true;
      },
      over(ctx, c) { return c > -0.2 && c < 2.5 && ctx.ptr.awake > 0.3 && wingOf(ctx, ctx.ptr.x, ctx.ptr.y) >= 0; },
    };
  },
};
