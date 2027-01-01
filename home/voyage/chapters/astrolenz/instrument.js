// The instrument: an armillary sphere that turns about the pole of the zodiac, as the old zodiacal ones did.
// Outside, a meridian ring and a horizon ring that hold still. Inside them the cage: the zodiac band with its tracks and the seven wanderers,
// and leaning against it the rings of the equator. In the middle two gimbals carry a glass globe of stars with the chart plate in it.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { engravedBrass, brass } from './brass.js';
import { paintBand, ENAMEL, ACROSS } from './band.js';
import { createGlobe } from './globe.js';
import { BODIES, createBody } from './planets.js';

const TAU = Math.PI * 2, RAD = Math.PI / 180, QUARTER = Math.PI / 2;
const SKY_TILT = 23.44 * RAD; // how far the equator leans against the Sun's path
const STAND = new THREE.Euler(0.3, -0.35, 0), LEAN = -0.42; // how the whole thing is turned to the room, and how its axis leans
const BEVEL = 0.01;
const BAND = { R: 2.42, r: 2.37, high: 0.46 }, CAGE = 2.36, MERIDIAN = { R: 2.82, r: 2.62, high: 0.1 }, HORIZON = { R: 3.05, r: 2.56, high: 0.06 };
const OUTER = { R: 1.52, r: 1.41, high: 0.07 }, INNER = { R: 1.36, r: 1.27, high: 0.06 }, GLOBE = 1, PLATE = 0.7;
const TRACK = { first: 1.68, step: 0.075, wire: 0.009 };
const LIFTS = { moon: 0.4, mercury: 0.62, venus: 0.84, sun: 0.44, mars: 0.66, jupiter: 0.9, saturn: 0.34 }; // how high each pin is, so that neighbors pass each other

const toRoom = new THREE.Matrix4().makeRotationFromEuler(STAND).multiply(new THREE.Matrix4().makeRotationZ(LEAN));
// a place given the instrument's own way: degrees round its axis, how far out, how high along the axis. Comes back in the room's measure
export const place = (degrees, out, high = 0) => new THREE.Vector3(Math.sin(degrees * RAD) * out, high, Math.cos(degrees * RAD) * out).applyMatrix4(toRoom).toArray();
const trackOf = (index) => TRACK.first + index * TRACK.step;

const strip = (a, b, around) => new THREE.LatheGeometry([new THREE.Vector2(...a), new THREE.Vector2(...b)], around);
// A ring of square cut round the y axis with all four edges broken. Its flat faces come apart from its edges: u runs round the ring, v across the face
function ring({ R, r, high }, around = 192) {
  const a = high / 2, b = BEVEL;
  return {
    outer: strip([R, -a + b], [R, a - b], around), inner: strip([r, a - b], [r, -a + b], around), top: strip([R - b, a], [r + b, a], around), under: strip([r + b, -a], [R - b, -a], around),
    edges: mergeGeometries([strip([R - b, -a], [R, -a + b], around), strip([R, a - b], [R - b, a], around), strip([r + b, a], [r, a - b], around), strip([r, -a + b], [r + b, -a], around)]),
  };
}
const faces = (cut) => mergeGeometries([cut.outer, cut.inner, cut.top, cut.under]);
const turned = (geometry, x = 0, y = 0, z = 0) => geometry.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(x, y, z)));
const moved = (geometry, x, y, z) => geometry.translate(x, y, z);
const rod = (radius, long, sides = 16) => new THREE.CylinderGeometry(radius, radius, long, sides);
// a knob with flat sides, so the light catches each one
const knob = (radius, high, sides = 14) => { const g = new THREE.CylinderGeometry(radius, radius, high, sides).toNonIndexed(); g.computeVertexNormals(); return g; };
const plain = (geometry) => { const g = geometry.index ? geometry.toNonIndexed() : geometry; for (const name of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(name)) g.deleteAttribute(name); return g; };
const fused = (list, material) => new THREE.Mesh(mergeGeometries(list.map(plain)), material);

// screws with a slot, standing on a flat face: where each one is, and which way it looks
function screws(spots, size = 0.022) {
  const heads = [], slots = [], q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), m = new THREE.Matrix4();
  spots.forEach(([at, facing], i) => {
    m.compose(at, q.setFromUnitVectors(up, facing), new THREE.Vector3(1, 1, 1));
    heads.push(new THREE.CylinderGeometry(size, size * 1.08, size * 0.5, 16).translate(0, size * 0.25, 0).applyMatrix4(m));
    slots.push(new THREE.BoxGeometry(size * 1.7, size * 0.1, size * 0.28).rotateY(i * 1.7).translate(0, size * 0.52, 0).applyMatrix4(m));
  });
  return { heads, slots };
}

// the birth chart as north India draws it: a square, its diagonals and a diamond, and the twelve houses numbered
function chartPicture(size) {
  const canvas = document.createElement('canvas'), x = canvas.getContext('2d'), e = size * 0.19, m = size / 2, f = size - e;
  canvas.width = canvas.height = size;
  x.fillStyle = '#03051a';
  x.fillRect(0, 0, size, size);
  for (const [wide, color] of [[size * 0.02, 'rgba(255,170,60,.22)'], [size * 0.006, '#ffcf7a']]) {
    x.strokeStyle = color;
    x.lineWidth = wide;
    x.beginPath();
    for (const [a, b, c, d] of [[e, e, f, e], [f, e, f, f], [f, f, e, f], [e, f, e, e], [e, e, f, f], [f, e, e, f], [m, e, f, m], [f, m, m, f], [m, f, e, m], [e, m, m, e]]) { x.moveTo(a, b); x.lineTo(c, d); }
    x.stroke();
    x.beginPath();
    x.arc(m, m, size * 0.47, 0, TAU);
    x.stroke();
  }
  x.fillStyle = '#ffe2a6';
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  x.font = `500 ${size * 0.045}px "JetBrains Mono"`;
  const s = (f - e) / 4;
  [[m, e + s], [e + s, e + s * 0.45], [e + s * 0.45, e + s], [e + s, m], [e + s * 0.45, f - s], [e + s, f - s * 0.45], [m, f - s], [f - s, f - s * 0.45], [f - s * 0.45, f - s], [f - s, m], [f - s * 0.45, e + s], [f - s, e + s * 0.45]].forEach(([X, Y], i) => x.fillText(String(i + 1), X, Y));
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  return map;
}

// readings: { mars: { lon, ... } } from the ephemeris: where each wanderer stands in the zodiac
// clear: the wanderer the lens goes to see, which nothing may hide
export function createInstrument({ small = false, readings, clear = 'mars' }) {
  const around = small ? 96 : 160, metal = { turned: brass(0.34), polished: brass(0.2, '#c79a48'), steel: new THREE.MeshPhysicalMaterial({ color: '#c9ccd6', metalness: 1, roughness: 0.22 }), dark: new THREE.MeshStandardMaterial({ color: '#0a0806', roughness: 0.8 }), ruby: new THREE.MeshPhysicalMaterial({ color: '#c20f3a', roughness: 0.06, clearcoat: 1, emissive: '#5a0018', emissiveIntensity: 0.7 }) };
  const root = new THREE.Group(), frame = new THREE.Group(), polar = new THREE.Group(), cage = new THREE.Group(), gimbal = new THREE.Group(), cradle = new THREE.Group(), globeSpin = new THREE.Group();
  root.rotation.copy(STAND);
  polar.rotation.z = LEAN;
  root.add(frame, polar);
  polar.add(cage, gimbal);
  gimbal.add(cradle);
  cradle.add(globeSpin);

  // ---- what holds still: the meridian ring standing upright, the horizon ring lying flat, a shackle to hang it by ----
  const meridian = ring(MERIDIAN, around), horizon = ring(HORIZON, around), upright = (g) => turned(g, QUARTER);
  const scale = (cut, more) => engravedBrass({ around: TAU * (cut.R + cut.r) / 2, across: cut.R - cut.r, edge: 'both', ...more });
  frame.add(new THREE.Mesh(upright(faces(meridian)), scale(MERIDIAN, { lengths: [0.1, 0.16, 0.25], lines: [0.34, 0.66] })));
  frame.add(new THREE.Mesh(faces(horizon), scale(HORIZON, { lengths: [0.05, 0.085, 0.13], lines: [0.18, 0.215, 0.785, 0.82] })));
  const fixedScrews = screws([
    ...Array.from({ length: 12 }, (_, i) => { const a = (i + 0.5) * (TAU / 12), at = (side) => [new THREE.Vector3(Math.cos(a) * 2.72, Math.sin(a) * 2.72, side * MERIDIAN.high / 2), new THREE.Vector3(0, 0, side)]; return [at(1), at(-1)]; }).flat(),
    ...Array.from({ length: 16 }, (_, i) => { const a = (i + 0.5) * (TAU / 16); return [new THREE.Vector3(Math.cos(a) * 2.8, HORIZON.high / 2, Math.sin(a) * 2.8), new THREE.Vector3(0, 1, 0)]; }),
  ]);
  const axis = (high) => [Math.sin(-LEAN) * high, Math.cos(LEAN) * high, 0]; // a place on the leaning axis, as the frame sees it
  const axle = [1, -1].flatMap((side) => [
    moved(turned(rod(0.03, 1.62), 0, 0, LEAN), ...axis(side * 2.25)), // from the gimbals out through the meridian ring
    moved(turned(knob(0.09, 0.13), 0, 0, LEAN), ...axis(side * 3.0)),
    moved(turned(rod(0.055, 0.05, 24), 0, 0, LEAN), ...axis(side * 2.9)),
  ]);
  const shackle = [moved(rod(0.05, 0.16, 20), 0, MERIDIAN.R + 0.07, 0), moved(new THREE.TorusGeometry(0.17, 0.032, 14, 48), 0, MERIDIAN.R + 0.3, 0), moved(new THREE.SphereGeometry(0.075, 20, 14), 0, MERIDIAN.R + 0.14, 0)];
  const drop = moved(new THREE.LatheGeometry([[0.0, -0.34], [0.03, -0.3], [0.075, -0.2], [0.05, -0.1], [0.085, -0.05], [0.06, 0]].map(([x, y]) => new THREE.Vector2(x, y)), 28), 0, -MERIDIAN.R, 0);
  frame.add(fused([upright(meridian.edges), horizon.edges, ...shackle, drop], metal.turned), fused([...axle, ...fixedScrews.heads], metal.steel), fused(fixedScrews.slots, metal.dark));

  // ---- the cage: it turns about the axis, and everything on it turns with it ----
  const band = ring(BAND, around), across = BAND.high - BEVEL * 2, long = TAU * BAND.R;
  const figures = paintBand({ wide: small ? 2048 : 4096, tall: small ? 256 : 512, long: long / 2, high: across });
  const zodiac = new THREE.Mesh(band.outer, engravedBrass({ around: long, across, edge: 'both', lengths: [0.045, 0.07, ACROSS.ticks], lines: ACROSS.lines, figures, enamel: ENAMEL, rough: 0.32 }));
  const within = new THREE.Mesh(band.inner, engravedBrass({ around: TAU * BAND.r, across, edge: 'both', lengths: [0.07, 0.11, 0.17], lines: [0.3, 0.7] }));
  // The rings of the equator lean against the band, crossing it where Aries and Libra begin. Which way up the instrument hangs is free: it hangs so that these rings pass below the planet the lens will visit
  const tilt = (Math.sin(readings[clear].lon * RAD) < 0 ? 1 : -1) * SKY_TILT, lean = (g) => turned(g, 0, 0, tilt);
  const equator = ring({ R: CAGE, r: 2.27, high: 0.11 }, around), colure = () => ring({ R: CAGE, r: 2.29, high: 0.06 }, around), colures = [colure(), colure()];
  const wireAt = (latitude) => moved(turned(new THREE.TorusGeometry(2.325 * Math.cos(latitude), 0.012, 6, around), QUARTER), 0, 2.325 * Math.sin(latitude), 0);
  const hours = new THREE.Mesh(lean(faces(equator)), engravedBrass({ around: TAU * CAGE, across: 0.09, ticks: 288, medium: 3, long: 12, edge: 'both', lengths: [0.14, 0.22, 0.32], lines: [0.5] }));
  // one colure passes through both pairs of poles, the other through the two crossings
  const through = [turned(colures[0].edges, QUARTER), lean(turned(colures[1].edges, 0, 0, QUARTER))], throughFaces = [turned(faces(colures[0]), QUARTER), lean(turned(faces(colures[1]), 0, 0, QUARTER))];
  const lines = new THREE.Mesh(mergeGeometries(throughFaces), engravedBrass({ around: TAU * CAGE, across: 0.06, ticks: 180, medium: 5, long: 15, edge: 'both', lengths: [0.2, 0.3, 0.42] }));
  const tracks = BODIES.map((_, i) => turned(new THREE.TorusGeometry(trackOf(i), TRACK.wire, 6, around), QUARTER));
  const spokes = Array.from({ length: 12 }, (_, i) => turned(moved(new THREE.BoxGeometry(0.014, 0.012, 0.66), 0, 0, 1.97), 0, i * (TAU / 12)));
  const hub = ring({ R: 1.67, r: 1.63, high: 0.03 }, around), hubs = [1, -1].map((side) => moved(rod(0.085, 0.16, 28), 0, side * 2.3, 0)), collars = [1, -1].map((side) => moved(rod(0.11, 0.035, 28), 0, side * 2.21, 0));
  // each wanderer: a clamp on its track, a pin, and a cup for the bead
  const pins = [], clamps = [], bodies = BODIES.map((body, i) => {
    const lon = readings[body.id].lon * RAD, out = trackOf(i), lift = LIFTS[body.id], made = createBody(body, { small });
    const at = (g, high) => moved(turned(g, 0, lon), Math.sin(lon) * out, high, Math.cos(lon) * out);
    pins.push(at(rod(0.0065, lift, 8), lift / 2));
    clamps.push(at(new THREE.BoxGeometry(0.05, 0.034, 0.034), 0), at(rod(0.016, 0.02, 12), 0.026), at(new THREE.CylinderGeometry(body.size * 0.42, 0.012, body.size * 0.3, 16), lift - body.size * 0.92));
    made.g.position.set(Math.sin(lon) * out, lift, Math.cos(lon) * out);
    cage.add(made.g);
    return { ...body, ...made, reading: readings[body.id], at: new THREE.Vector3() };
  });
  cage.add(zodiac, within, hours, lines,
    fused([band.edges, band.top, band.under, lean(equator.edges), ...through, lean(wireAt(SKY_TILT)), lean(wireAt(-SKY_TILT)), lean(wireAt(QUARTER - SKY_TILT)), lean(wireAt(SKY_TILT - QUARTER)), ...hubs, hub.edges, faces(hub)], metal.turned),
    fused([...tracks, ...spokes, ...clamps, ...collars], metal.polished), fused(pins, metal.steel));

  // ---- the two gimbals and the globe they carry ----
  const outer = ring(OUTER, around), inner = ring(INNER, around), dial = engravedBrass({ around: TAU * 1.45, across: 0.1, ticks: 180, medium: 5, long: 15, edge: 'both', lengths: [0.16, 0.26, 0.38], lines: [0.5], rough: 0.3 });
  const jewel = (x, y, z) => moved(new THREE.SphereGeometry(0.03, 16, 12), x, y, z);
  gimbal.add(new THREE.Mesh(upright(faces(outer)), dial), fused([upright(outer.edges), ...[1, -1].map((s) => moved(rod(0.055, 0.06, 20), 0, s * 1.5, 0))], metal.turned), fused([1, -1].map((s) => jewel(0, s * 1.56, 0)), metal.ruby));
  cradle.add(new THREE.Mesh(faces(inner), dial), fused([inner.edges, ...[1, -1].map((s) => moved(turned(rod(0.045, 0.05, 20), 0, 0, QUARTER), s * 1.385, 0, 0))], metal.turned),
    fused([...[1, -1].map((s) => moved(turned(rod(0.02, 0.16), 0, 0, QUARTER), s * 1.44, 0, 0)), ...[1, -1].map((s) => moved(turned(rod(0.016, 0.3), QUARTER), 0, 0, s * (GLOBE + 0.14)))], metal.steel),
    fused([...[1, -1].map((s) => jewel(s * 1.53, 0, 0))], metal.ruby));
  const globe = createGlobe({ radius: GLOBE, small }), chart = chartPicture(small ? 512 : 1024);
  const lit = new THREE.MeshStandardMaterial({ map: chart, emissive: '#ffffff', emissiveMap: chart, emissiveIntensity: 2, roughness: 0.2, metalness: 0.2, side: THREE.DoubleSide });
  const plate = new THREE.Mesh(new THREE.CircleGeometry(PLATE, 72), lit), rim = ring({ R: PLATE + 0.035, r: PLATE - 0.005, high: 0.035 }, 96);
  const caps = [1, -1].map((s) => moved(turned(new THREE.SphereGeometry(0.075, 20, 10, 0, TAU, 0, QUARTER), s * QUARTER), 0, 0, s * (GLOBE - 0.012)));
  globeSpin.add(globe.g, plate, fused([upright(rim.edges), upright(faces(rim)), ...caps], metal.polished));

  const world = new THREE.Vector3();
  return {
    root, bodies, globe, plate: lit,
    // turn: how far the cage has turned. swing, tip: the two gimbals. spin: the globe on its own pole. All in radians
    set({ turn, swing, tip, spin, t }) {
      cage.rotation.y = turn;
      gimbal.rotation.y = swing;
      cradle.rotation.x = tip;
      globeSpin.rotation.z = spin;
      bodies.forEach((body, i) => { body.spin.rotation.y = t * (0.5 - i * 0.04) + i; });
      lit.emissiveIntensity = 1.9 + 0.5 * Math.sin(t * 0.9);
    },
    // where a wanderer is now, in the measure of whatever the instrument stands in
    whereIs(body, inverse) { return body.at.copy(body.g.getWorldPosition(world)).applyMatrix4(inverse); },
  };
}
