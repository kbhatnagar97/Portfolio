// The four things he does, as four objects on plaster columns that climb away into the room. Each is in full light. The one you stand at wakes: wheels turn faster, lamps come on.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { HEAD, MONO, VOICE, block, matte, metal, paint, paper, put } from '../cases/cases-kit.js';
import { TAU } from '../../engine/clock.js';
import { breath } from '../../../lib/breath.js';
import { FLOOR } from './me-place.js';

// where each stands: a row that climbs and goes deeper, behind the photo, left of the way the camera takes
const FIRST = [4.6, 0.2, -6], STEP = [0, 0.9, -4.4];
export const SPOTS = [1.15, 1.08, 1.15, 1.1].map((size, i) => ({ at: FIRST.map((v, k) => v + STEP[k] * i), size }));
const COLUMN = 1.5; // how wide a column is, as a radius
const FACING = 0.56; // every object is turned this far toward the camera's side

// several shapes as one, so they cost one drawing. Shapes come with or without a list of corners, so all are brought to the same form first
const plain = (geometry) => { const g = geometry.index ? geometry.toNonIndexed() : geometry.clone(); for (const name of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(name)) g.deleteAttribute(name); return g; };
const merged = (parts) => mergeGeometries(parts.map(([geometry, at = [0, 0, 0], turn = [0, 0, 0]]) => plain(geometry).applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(...at), new THREE.Quaternion().setFromEuler(new THREE.Euler(...turn)), new THREE.Vector3(1, 1, 1)))));

// ---- 1. interfaces: the same screen three times, from the pencil sketch to the finished thing ----
const INK = { pencil: '#55514b', block: '#8fa3b5', light: '#eef4f8', warm: '#ffb964', sky: '#7cc9f2' };
const layout = (x, w, h, draw) => { draw(40, 40, 220, h - 80); for (let i = 0; i < 3; i++) draw(300 + i * 228, 120, 196, 150); draw(300, 310, w - 340, h - 390); };
const SCREENS = [
  (x, w, h) => {
    x.fillStyle = '#f7f0e1'; x.fillRect(0, 0, w, h);
    x.strokeStyle = INK.pencil; x.lineWidth = 5; x.lineCap = 'round'; x.setLineDash([16, 12]);
    x.strokeRect(22, 22, w - 44, h - 44);
    layout(x, w, h, (...box) => x.strokeRect(...box));
    x.setLineDash([]); x.fillStyle = INK.pencil; x.font = `400 54px ${VOICE}`; x.fillText('sketch', 316, 96);
  },
  (x, w, h) => {
    x.fillStyle = '#e6ecf1'; x.fillRect(0, 0, w, h);
    x.fillStyle = INK.block;
    layout(x, w, h, (...box) => { x.beginPath(); x.roundRect(...box, 12); x.fill(); });
    x.fillStyle = '#6f8598'; x.beginPath(); x.roundRect(300, 58, 240, 38, 10); x.fill();
  },
  (x, w, h) => {
    x.fillStyle = '#0f151c'; x.fillRect(0, 0, w, h);
    x.fillStyle = '#161f29'; x.beginPath(); x.roundRect(40, 40, 220, h - 80, 14); x.fill();
    for (let i = 0; i < 6; i++) { x.fillStyle = i === 1 ? INK.warm : '#3b4b5b'; x.beginPath(); x.roundRect(70, 110 + i * 62, i === 1 ? 160 : 120 + (i % 3) * 14, 16, 8); x.fill(); }
    x.fillStyle = INK.light; x.font = `700 46px ${HEAD}`; x.fillText('Overview', 300, 94);
    // three numbers from his own record: build time cut, test coverage held, pages faster
    ['40%', '85%', '30%'].forEach((number, i) => {
      x.fillStyle = '#18222d'; x.beginPath(); x.roundRect(300 + i * 228, 120, 196, 150, 14); x.fill();
      x.fillStyle = INK.light; x.font = `800 66px ${HEAD}`; x.fillText(number, 318 + i * 228, 214);
      x.fillStyle = i === 1 ? INK.warm : INK.sky; x.beginPath(); x.roundRect(318 + i * 228, 236, 110, 10, 5); x.fill();
    });
    x.fillStyle = '#18222d'; x.beginPath(); x.roundRect(300, 310, w - 340, h - 390, 14); x.fill();
    x.beginPath(); for (let px = 0; px <= w - 400; px += 12) x.lineTo(330 + px, 560 - 90 * Math.sin(px * 0.006) - px * 0.14 - 26 * Math.sin(px * 0.021));
    x.strokeStyle = INK.sky; x.lineWidth = 7; x.lineJoin = 'round'; x.stroke();
    x.fillStyle = INK.warm; x.beginPath(); x.roundRect(w - 250, 58, 170, 46, 23); x.fill();
  },
];
function panes() {
  const g = new THREE.Group(), card = block(2.0, 1.3, 0.05, 0.02);
  const cards = SCREENS.map((draw, i) => {
    const picture = paint(1024, 664, draw), last = i === SCREENS.length - 1;
    const material = last ? new THREE.MeshStandardMaterial({ map: picture, emissiveMap: picture, emissive: '#ffffff', emissiveIntensity: 0.5, roughness: 0.22 }) : paper(picture, { roughness: i ? 0.5 : 0.92 });
    const mesh = put(g, card, material, [(i - 1) * 0.34, 0, (i - 1) * 0.5], [-0.07, 0, 0]);
    return { mesh, material, last };
  });
  put(g, block(2.9, 0.1, 1.7, 0.03), matte('#2f2620', 0.6), [0, -0.73, 0]);
  put(g, block(2.94, 0.03, 1.74, 0.012), metal('#c79a45', 0.32), [0, -0.775, 0]);
  return {
    g, foot: 0.79,
    // the cards breathe apart, and the finished screen shines more while you look
    set(ctx, lit) { for (const [i, c] of cards.entries()) { c.mesh.position.y = Math.sin(ctx.t * 0.7 + i * 1.3) * 0.018; if (c.last) c.material.emissiveIntensity = 0.42 + lit * 0.3; } },
  };
}

// ---- 2. 3D and data: the Earth on a brass ring, turning ----
// on a phone the little globe is a few hundred dots wide: half the map is all it can show, and it comes unpacked off the main thread
async function phoneEarth(stock) {
  const map = (name) => stock.picture(`home/img/earth/${name}`, { apart: true, most: 1024 });
  const [day, night] = await Promise.all([map('day-2k.webp'), map('night-2k.jpg')]);
  return { day, night };
}
async function globe(stock, small) {
  const g = new THREE.Group(), earth = await (small ? phoneEarth(stock) : stock.earth()), brass = metal('#c79a45', 0.3);
  const ball = put(g, new THREE.SphereGeometry(0.9, 72, 48), new THREE.MeshStandardMaterial({ map: earth.day, emissiveMap: earth.night, emissive: '#ffcf8a', emissiveIntensity: 0.3, roughness: 0.62 })), tilt = new THREE.Group();
  if (!small) put(ball, new THREE.SphereGeometry(0.912, 64, 40), new THREE.MeshStandardMaterial({ color: '#ffffff', alphaMap: earth.clouds, transparent: true, depthWrite: false, roughness: 0.9 }));
  tilt.rotation.z = 0.41;
  tilt.add(ball);
  put(tilt, merged([[new THREE.TorusGeometry(1.0, 0.03, 14, 96), [0, 0, 0], [0, Math.PI / 2, 0]], [new THREE.CylinderGeometry(0.018, 0.018, 2.06, 12)]]), brass);
  g.add(tilt);
  put(g, merged([[new THREE.TorusGeometry(1.08, 0.022, 12, 96), [0, 0, 0], [Math.PI / 2, 0, 0]], [new THREE.LatheGeometry([[0, 0], [0.5, 0], [0.5, 0.04], [0.2, 0.1], [0.07, 0.22], [0.06, 0.34], [0, 0.34]].map(([r, y]) => new THREE.Vector2(r, y)), 48), [0, -1.42, 0]]]), brass);
  return {
    g, foot: 1.42, turn: 0,
    set(ctx, lit) { this.turn += ctx.dt * (0.1 + lit * 0.16); ball.rotation.y = this.turn; },
  };
}

// ---- 3. AI: clockwork that thinks. Six wheels turning each other around one warm light ----
const MODULE = 0.0443; // the size of a tooth. Wheels only mesh when they share it
function wheelShape(teeth) {
  const pitch = (teeth * MODULE) / 2, tip = pitch + MODULE, root = pitch - MODULE * 1.2, shape = new THREE.Shape(), step = TAU / teeth;
  for (let i = 0; i < teeth; i++) for (const [part, r] of [[0, root], [0.18, tip], [0.48, tip], [0.66, root]]) { const a = (i + part) * step; shape[i || part ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r); }
  shape.closePath();
  const hole = (cx, cy, r) => { const path = new THREE.Path(); path.absarc(cx, cy, r, 0, TAU, true); shape.holes.push(path); };
  hole(0, 0, pitch * 0.14);
  if (teeth > 11) for (let i = 0; i < 5; i++) hole(Math.cos((i / 5) * TAU) * pitch * 0.55, Math.sin((i / 5) * TAU) * pitch * 0.55, pitch * 0.2);
  return { shape, pitch };
}
// each wheel: teeth, the wheel that drives it, and the direction from that wheel to this one
export const TRAIN = [{ teeth: 28 }, { teeth: 16, by: 0, way: 0.5 }, { teeth: 12, by: 1, way: 1.9 }, { teeth: 20, by: 0, way: 3.6 }, { teeth: 10, by: 3, way: 4.7 }, { teeth: 14, by: 0, way: 5.4 }];
const IDLE = 0.14, THINKING = 0.6; // how fast the first wheel turns, in turns of an angle a second, at rest and while you look
function works() {
  const g = new THREE.Group(), metals = [metal('#c39a44', 0.36), metal('#b9bdc3', 0.34), metal('#b8703f', 0.4)], wheels = [], axles = [];
  TRAIN.forEach((spec, i) => {
    const { shape, pitch } = wheelShape(spec.teeth), from = wheels[spec.by];
    const x = from ? from.x + Math.cos(spec.way) * (from.pitch + pitch) : 0, y = from ? from.y + Math.sin(spec.way) * (from.pitch + pitch) : 0;
    const mesh = put(g, new THREE.ExtrudeGeometry(shape, { depth: 0.09, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.02, bevelSegments: 3, curveSegments: 20 }), metals[i % 3], [x, y, 0.06 + (i % 2) * 0.05]);
    axles.push([new THREE.CylinderGeometry(pitch * 0.14, pitch * 0.14, 0.3, 20), [x, y, 0.12], [Math.PI / 2, 0, 0]]);
    wheels.push({ ...spec, mesh, pitch, x, y, turn: 0 });
  });
  put(g, merged(axles), metals[1]);
  put(g, new THREE.CylinderGeometry(1.12, 1.12, 0.06, 96), new THREE.MeshStandardMaterial({ color: '#1d2a3a', metalness: 0.7, roughness: 0.42 }), [0.05, 0.02, 0], [Math.PI / 2, 0, 0]);
  put(g, merged([[new THREE.TorusGeometry(1.12, 0.04, 14, 96), [0.05, 0.02, 0.02]], [block(1.1, 0.16, 0.56, 0.03), [0.05, -1.16, 0]]]), metals[0]);
  const core = new THREE.MeshStandardMaterial({ color: '#2a1a0c', emissive: '#ffb45e', emissiveIntensity: 1.6 });
  put(g, new THREE.SphereGeometry(0.075, 24, 16), core, [0, 0, 0.3]);
  return {
    g, foot: 1.24, rate: IDLE,
    // it thinks faster while it is looked at
    set(ctx, lit) {
      this.rate = IDLE + lit * (THINKING - IDLE);
      wheels[0].turn += ctx.dt * this.rate;
      for (const w of wheels) {
        if (w.by !== undefined) { const from = wheels[w.by]; w.turn = w.way + Math.PI - ((from.turn - w.way) * from.teeth) / w.teeth + Math.PI / w.teeth; }
        w.mesh.rotation.z = w.turn;
      }
      core.emissiveIntensity = 1.2 + lit * 2 + Math.sin(ctx.t * 1.7) * 0.3;
    },
  };
}

// ---- 4. shipping: a sealed case, latched, with three lamps for shipped, secured and paid for ----
const LAMPS = ['Shipped', 'Secured', 'Paid for'];
function crate() {
  const g = new THREE.Group(), shell = matte('#263038', 0.5), steel = metal('#b4b9c0', 0.3), ribs = [], fittings = [];
  put(g, merged([[block(2.4, 0.88, 1.3, 0.1), [0, -0.3, 0]], [block(2.4, 0.56, 1.3, 0.1), [0, 0.44, 0]]]), shell);
  put(g, block(2.34, 0.05, 1.24, 0.01), matte('#0c0e11', 0.8), [0, 0.15, 0]);
  for (let i = 0; i < 7; i++) { const x = (i - 3) * 0.32; if (Math.abs(i - 3) === 2) continue; ribs.push([block(0.1, 0.8, 0.06, 0.02), [x, -0.3, 0.66]], [block(0.1, 0.48, 0.06, 0.02), [x, 0.44, 0.66]]); }
  put(g, merged(ribs), shell);
  for (const side of [-1, 1]) fittings.push([block(0.24, 0.36, 0.07, 0.02), [side * 0.64, 0.14, 0.69]], [block(0.3, 0.05, 0.09, 0.02), [side * 0.64, 0.3, 0.7]]);
  fittings.push([new THREE.TorusGeometry(0.26, 0.04, 12, 28, Math.PI), [0, -0.34, 0.7], [Math.PI * 0.94, 0, 0]]);
  put(g, merged(fittings), steel);
  const label = paint(1024, 256, (x, w, h) => {
    x.fillStyle = '#0d1014'; x.fillRect(0, 0, w, h);
    x.fillStyle = '#e8d9a8'; x.font = `500 46px ${MONO}`; x.letterSpacing = '6px';
    LAMPS.forEach((name, i) => x.fillText(name.toUpperCase(), 70 + i * 330, 150));
  });
  put(g, new THREE.PlaneGeometry(1.5, 0.375), new THREE.MeshStandardMaterial({ map: label, roughness: 0.5 }), [0, 0.5, 0.692]);
  const lamps = LAMPS.map((_, i) => { const m = new THREE.MeshStandardMaterial({ color: '#0c1a10', emissive: '#58f08a', emissiveIntensity: 0 }); put(g, new THREE.SphereGeometry(0.035, 16, 12), m, [-0.71 + i * 0.483, 0.5, 0.7]); return m; });
  return {
    g, foot: 0.74, on: 0,
    // the lamps come on one after another as you walk up, and then breathe
    set(ctx, lit) {
      this.on = 0;
      for (let i = 0; i < lamps.length; i++) { const lamp = lit > 0.25 + i * 0.25; if (lamp) this.on++; lamps[i].emissiveIntensity = lamp ? 5 + Math.sin(ctx.t * 2.1 + i * 1.4) * 1.2 : 0.2; }
    },
  };
}

export async function createSkills({ stock, small }) {
  const group = new THREE.Group(), plaster = matte('#f6e3cb', 0.86), brass = metal('#c79a45', 0.36);
  const things = [];
  for (const make of [panes, () => globe(stock, small), works, crate]) { things.push(await make()); await breath(); }
  const made = things.map((thing, i) => {
    const { at, size } = SPOTS[i], top = at[1] - thing.foot * size, stand = new THREE.Group();
    thing.g.position.set(...at);
    thing.g.scale.setScalar(size);
    thing.g.rotation.y = FACING;
    put(stand, new THREE.CylinderGeometry(COLUMN, COLUMN, top - FLOOR, 72), plaster, [at[0], (top + FLOOR) / 2, at[2]]);
    put(stand, new THREE.TorusGeometry(COLUMN, 0.022, 10, 96), brass, [at[0], top - 0.05, at[2]], [Math.PI / 2, 0, 0]);
    group.add(stand, thing.g);
    return { ...thing, stand, top, lit: 0 };
  });
  return {
    group, made,
    // lit: for each object, how much you are with it, 0 to 1. eye: the camera in the chapter's own space
    set(ctx, lit, eye) {
      for (let i = 0; i < made.length; i++) {
        const thing = made[i];
        thing.lit += (lit[i] - thing.lit) * Math.min(1, ctx.dt * 5);
        if (ctx.calm) thing.lit = lit[i];
        // what the walk has left behind is not drawn
        thing.g.visible = thing.stand.visible = eye.z > SPOTS[i].at[2] - COLUMN;
        thing.g.rotation.y = FACING + ctx.ptr.sx * 0.22 * thing.lit;
        thing.set(ctx, thing.lit);
      }
    },
  };
}
