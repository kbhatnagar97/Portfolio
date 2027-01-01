// One corner of a city, built on a sheet of its own map: three rows of houses, a street with a tram, a venue whose doors open, people, lamps and pins.
// Everything that changes with the evening hangs on one number, night, from 0 (afternoon) to 1 (dark).
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { painted } from '../../../lib/painted.js';
import { clamp, rng, seg, smooth } from '../../engine/clock.js';
import { createFittings, many } from './fittings.js';
import { createFolk } from './folk.js';
import { createTrees } from './trees.js';

export const GROUND = -1.5;
export const VENUE = { x: -1.5, front: 1.25, wide: 3.0, high: 2.9, deep: 2.3 };
export const SCREEN = { x: 5.25, z: 0.4, high: 4.3, foot: 0.95 };
const FLOOR = 0.42, SHOP = 0.5, CAP = 0.14, BAY = 0.36; // one storey, the shop floor, the band under the roof, one window's width
const BLANK = 0.07; // the share of places in a wall where no window was cut
// no two houses have windows of the same width
const bayOf = (house) => BAY * (0.84 + 0.56 * house.seed), baysOf = (house, wide = house.wide) => Math.max(1, Math.floor(wide / bayOf(house)));
const WALLS = ['#efe2cf', '#e6c9ae', '#d9a58a', '#c9b79a', '#e9d5a8', '#b9c2b0', '#d3b6b6', '#f3ead9', '#c98d70'];
const AWNINGS = ['#b8402a', '#2f4a7a', '#e0a33e', '#3d6b58', '#f3ead9'];
const SLAB = { wide: 22, deep: 13.4, middle: -1.0 };
const STREET = [1.9, 3.3], RAILS = [2.45, 2.75], TRAM_Z = 2.6;

// where every house stands. A row is filled from left to right, leaving out the places kept free
function plan() {
  const R = rng(11), list = [];
  const row = (front, from, to, floors, deep, free = []) => {
    let x = from;
    while (x < to - 1.0) {
      const inside = free.find(([a, b]) => x > a - 0.2 && x < b);
      if (inside) { x = inside[1]; continue; }
      let wide = 1.5 + R() * 1.2;
      const ahead = free.find(([a]) => a > x && a < x + wide + 0.9);
      if (ahead) wide = ahead[0] - x;
      wide = Math.min(wide, to - x);
      const n = floors[0] + Math.floor(R() * (floors[1] - floors[0] + 1)), d = deep + R() * 0.5;
      list.push({ x: x + wide / 2, z: front - d / 2, wide: wide - 0.05, deep: d, high: SHOP + n * FLOOR + CAP, floors: n, seed: R(), hue: R(), color: WALLS[Math.floor(R() * WALLS.length)], front });
      x += wide + (R() < 0.18 ? 0.45 : 0);
    }
  };
  row(1.2, -10.6, 10.6, [4, 9], 1.9, [[VENUE.x - 1.6, VENUE.x + 1.6], [3.7, 6.9]]);
  row(-1.5, -10.8, 10.8, [6, 10], 2.1);
  row(-4.3, -10.8, 10.8, [8, 12], 2.3);
  row(5.5, -10.8, -8.7, [2, 4], 1.5);
  row(5.5, 8.4, 10.8, [2, 4], 1.5);
  return list;
}

const WINDOWS = {
  head: `uniform float night; varying vec3 vBox, vFace, vSize; varying vec4 vKind;
    float hash1(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    float within(float d, float reach) { float w = fwidth(d) * 0.75; return 1.0 - smoothstep(reach - w, reach + w, abs(d)); }`,
  // every window is drawn here, so a macro shot finds a frame, a sill, a bar and a blind on each, and each one switches on at its own moment
  paint: `vec3 lampGlow = vec3(0.0); float glassy = 0.0;
    { vec3 an = abs(vFace);
      if (an.y < 0.5) {
        bool sideways = an.x > 0.5;
        float wide = sideways ? vSize.z : vSize.x, along = (sideways ? vBox.z : vBox.x) + wide * 0.5, up = vBox.y, face = vFace.x * 3.0 + vFace.z * 5.0, under = vSize.y - up;
        if (up > ${SHOP.toFixed(2)} && under > ${CAP.toFixed(2)}) {
          float bays = max(1.0, floor(wide / vKind.z)), a = along / wide * bays, s = (up - ${SHOP.toFixed(2)}) / ${FLOOR.toFixed(2)}, style = fract(vKind.x * 7.31);
          vec2 cell = vec2(floor(a), floor(s)), f = vec2(fract(a), fract(s)) - vec2(0.5, 0.54);
          float id = hash1(cell + face * 17.0 + vKind.x * 91.0), id2 = hash1(cell.yx * 1.7 + face + vKind.x * 53.0);
          // some houses have tall windows, some have none where you expect one, and the rain has left its marks under the roof
          float cut = step(${BLANK.toFixed(2)}, hash1(cell * 1.3 + face * 7.0 + vKind.x * 13.0)), reach = style > 0.62 ? 0.32 : 0.25;
          float pane = within(f.x, 0.27) * within(f.y, reach + 0.06) * cut, glass = within(f.x, 0.2) * within(f.y, reach) * (1.0 - within(f.x, 0.02)) * (1.0 - within(f.y + 0.05, 0.018) * step(0.5, id2)) * cut;
          float sill = within(f.x, 0.32) * within(f.y + reach + 0.1, 0.03) * cut, drawn = smoothstep(0.0, 0.03, f.y - (reach - (reach + 0.22) * id2 * step(0.35, id2)));
          float streak = hash1(vec2(floor(along * 34.0), vKind.x * 5.0)) * hash1(vec2(floor(along * 9.0), vKind.y));
          diffuseColor.rgb *= 1.0 - 0.3 * streak * exp(-under * 1.6) - 0.08 * exp(-(up - ${SHOP.toFixed(2)}) * 5.0);
          diffuseColor.rgb *= 1.0 + 0.07 * within(abs(f.x) - 0.5, 0.045) * step(style, 0.34);
          vec3 curtain = mix(vec3(0.6, 0.56, 0.48), 0.5 + 0.32 * cos(6.28318 * (id + vec3(0.0, 0.33, 0.67))), 0.6 * step(0.45, fract(id * 13.0)));
          diffuseColor.rgb *= 1.0 - 0.07 * within(fract(s) - 0.02, 0.012);
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 1.16, sill);
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 1.14 + 0.03, pane);
          diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.07, 0.10, 0.15), curtain, drawn * 0.7), glass);
          float lit = smoothstep(0.0, 0.035, night - (0.06 + id * 0.82)) * step(id2, 0.62);
          vec3 warm = id2 < 0.05 ? vec3(0.45, 0.68, 1.0) : mix(vec3(1.0, 0.5, 0.18), vec3(1.0, 0.78, 0.46), fract(id2 * 7.3));
          lampGlow = warm * glass * lit * mix(vec3(1.0), 0.35 + curtain * 0.5, drawn) * (0.55 + 0.45 * smoothstep(-0.3, 0.3, f.y)) * (0.55 + 0.9 * hash1(cell + 3.3 + face)) * 1.5;
          glassy = glass;
        } else if (up <= ${SHOP.toFixed(2)}) {
          float shops = max(1.0, floor(wide / 0.95)), a = along / wide * shops, fx = fract(a) - 0.5, id = hash1(vec2(floor(a), face) + vKind.x * 37.0);
          vec3 board = mix(0.5 + 0.4 * cos(6.28318 * (vKind.y + id + vec3(0.0, 0.33, 0.67))), vec3(0.72, 0.25, 0.16), 0.45);
          float front = within(fx, 0.43) * within(up - 0.2, 0.19), glass = within(fx, 0.4) * within(up - 0.21, 0.15) * (1.0 - within(abs(fx) - 0.14, 0.012));
          diffuseColor.rgb = mix(diffuseColor.rgb, board, within(up - 0.44, 0.04) * within(fx, 0.46));
          diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.12, 0.1, 0.09), board, 0.35), front);
          float shut = step(0.86, id), lit = smoothstep(0.0, 0.05, night - (0.05 + id * 0.3)) * (1.0 - shut);
          diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.08, 0.11, 0.15), vec3(0.5, 0.5, 0.5) * (0.8 + 0.2 * step(0.5, fract(up * 40.0))), shut), glass);
          lampGlow = vec3(1.0, 0.8, 0.52) * glass * lit * (0.75 + 0.25 * step(0.5, fract(up * 16.0 + id * 3.0))) * (0.7 + 0.5 * hash1(vec2(floor(fx * 9.0), id * 9.0))) * mix(vec3(1.0), board + 0.3, 0.35) * 1.35;
          glassy = glass * (1.0 - shut);
        } else { diffuseColor.rgb *= 1.08 - 0.3 * within(under - ${CAP.toFixed(2)}, 0.012); }
      } else { diffuseColor.rgb *= 0.58; }
    }`,
};

function houses(list, night) {
  const g = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), n = list.length, box = new Float32Array(n * 3), kind = new Float32Array(n * 4);
  const material = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.86 });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.night = night;
    shader.vertexShader = `attribute vec3 box; attribute vec4 kind; varying vec3 vBox, vFace, vSize; varying vec4 vKind;\n${shader.vertexShader}`.replace('#include <begin_vertex>', '#include <begin_vertex>\nvBox = position * box; vFace = normal; vSize = box; vKind = kind;');
    shader.fragmentShader = `${WINDOWS.head}\n${shader.fragmentShader}`.replace('#include <color_fragment>', `#include <color_fragment>\n${WINDOWS.paint}`).replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.14, glassy);').replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += lampGlow;');
  };
  const mesh = new THREE.InstancedMesh(g, material, n), m = new THREE.Matrix4(), tint = new THREE.Color();
  list.forEach((b, i) => {
    m.makeScale(b.wide, b.high, b.deep).setPosition(b.x, GROUND, b.z);
    mesh.setMatrixAt(i, m);
    mesh.setColorAt(i, tint.set(b.color));
    box.set([b.wide, b.high, b.deep], i * 3);
    kind.set([b.seed, b.hue, bayOf(b), 0], i * 4);
  });
  g.setAttribute('box', new THREE.InstancedBufferAttribute(box, 3));
  g.setAttribute('kind', new THREE.InstancedBufferAttribute(kind, 4));
  return mesh;
}

// the sheet the city stands on: its own map, printed
function sheet() {
  const map = painted(2048, (2048 * SLAB.deep) / SLAB.wide, (x, W, H) => {
    const k = W / SLAB.wide, X = (v) => (v + SLAB.wide / 2) * k, Z = (v) => (v - SLAB.middle + SLAB.deep / 2) * k, R = rng(5);
    const rect = (x0, z0, x1, z1, color) => { x.fillStyle = color; x.fillRect(X(x0), Z(z0), (x1 - x0) * k, (z1 - z0) * k); };
    const line = (x0, z0, x1, z1, color, wide = 0.012, dash) => { x.strokeStyle = color; x.lineWidth = wide * k; x.setLineDash(dash ? dash.map((d) => d * k) : []); x.beginPath(); x.moveTo(X(x0), Z(z0)); x.lineTo(X(x1), Z(z1)); x.stroke(); };
    const INK = 'rgba(30,23,18,0.55)', FAINT = 'rgba(30,23,18,0.16)';
    rect(-11, -7.7, 11, 5.7, '#efe5d3');
    for (let i = 0; i < 2600; i++) { x.fillStyle = `rgba(${R() < 0.5 ? '255,250,240' : '120,100,80'},${0.03 + R() * 0.05})`; x.fillRect(R() * W, R() * H, 1 + R() * 2, 1 + R() * 2); } // paper grain
    rect(-11, -7.7, 11, 1.2, '#e7dcc7');
    // pavements, the street, the rails with their sleepers
    rect(-11, 1.2, 11, STREET[0], '#eadfcc'); rect(-11, STREET[1], 11, 3.9, '#eadfcc');
    for (let v = -11; v < 11; v += 0.22) { line(v, 1.2, v, STREET[0], FAINT, 0.006); line(v + 0.11, STREET[1], v + 0.11, 3.9, FAINT, 0.006); }
    rect(-11, STREET[0], 11, STREET[1], '#faf5ea');
    line(-11, STREET[0], 11, STREET[0], INK, 0.016); line(-11, STREET[1], 11, STREET[1], INK, 0.016);
    for (let v = -11; v < 11; v += 0.13) line(v, RAILS[0] - 0.06, v, RAILS[1] + 0.06, 'rgba(120,104,88,0.35)', 0.02);
    for (const z of RAILS) line(-11, z, 11, z, '#6f6357', 0.022);
    line(-11, 2.05, 11, 2.05, 'rgba(184,64,42,0.5)', 0.012, [0.16, 0.12]);
    for (const cx of [VENUE.x, SCREEN.x]) for (let v = -0.45; v <= 0.45; v += 0.15) rect(cx + v - 0.04, STREET[0] + 0.05, cx + v + 0.04, STREET[1] - 0.05, 'rgba(30,23,18,0.5)'); // crossings
    // the square in front of the screen
    rect(3.7, -1.5, 6.9, 1.9, '#f2e9d8');
    for (let v = 3.7; v <= 6.9; v += 0.2) line(v, -1.5, v, 1.9, FAINT, 0.006);
    for (let v = -1.5; v <= 1.9; v += 0.2) line(3.7, v, 6.9, v, FAINT, 0.006);
    // this side of the street: a park with a pond, a paved place, paths
    rect(-6.4, 3.9, 8.2, 5.7, '#ece2cf');
    x.fillStyle = '#cdd6b2'; x.beginPath(); x.roundRect(X(-6.1), Z(4.05), 5.4 * k, 1.45 * k, 0.3 * k); x.fill();
    x.fillStyle = '#c3d8dc'; x.beginPath(); x.ellipse(X(-4.3), Z(4.85), 0.8 * k, 0.42 * k, 0.2, 0, 7); x.fill();
    x.strokeStyle = INK; x.lineWidth = 0.008 * k; x.stroke();
    x.strokeStyle = '#f6f0e3'; x.lineWidth = 0.12 * k; x.beginPath(); x.moveTo(X(-6.1), Z(4.3)); x.bezierCurveTo(X(-4), Z(5.9), X(-2.6), Z(3.6), X(-0.7), Z(5.3)); x.stroke();
    for (let v = 0.2; v <= 8.0; v += 0.3) line(v, 3.9, v, 5.7, FAINT, 0.006);
    for (let v = 3.9; v <= 5.7; v += 0.3) line(0.2, v, 8.0, v, FAINT, 0.006);
    rect(-0.5, STREET[1], 0.2, 5.7, '#faf5ea'); line(-0.5, STREET[1], -0.5, 5.7, INK, 0.012); line(0.2, STREET[1], 0.2, 5.7, INK, 0.012);
    // what a printed map carries at its edge
    x.strokeStyle = INK; x.lineWidth = 0.02 * k; x.setLineDash([]); x.strokeRect(0.12 * k, 0.12 * k, W - 0.24 * k, H - 0.24 * k);
    for (let v = -10.5; v <= 10.5; v += 0.5) line(v, 5.52, v, 5.58, INK, 0.01);
    x.fillStyle = 'rgba(30,23,18,0.7)'; x.font = `700 ${0.2 * k}px Archivo`; x.textBaseline = 'middle'; x.fillText('hapnin.city', X(5.4), Z(5.3));
    x.font = `500 ${0.11 * k}px Archivo`; x.fillText('Delhi', X(7.3), Z(5.3));
  });
  const side = new THREE.MeshStandardMaterial({ color: '#dccfb8', roughness: 0.95 }), top = new THREE.MeshStandardMaterial({ map, roughness: 0.92 });
  const group = new THREE.Group(), slab = new THREE.Mesh(new THREE.BoxGeometry(SLAB.wide, 0.5, SLAB.deep), [side, side, top, side, side, side]);
  slab.position.set(0, GROUND - 0.25, SLAB.middle);
  group.add(slab);
  // more sheets under it, a little out of line, as a stack of maps lies
  [[0.12, 0.08, 0.6], [-0.1, -0.06, -0.8]].forEach(([dx, dz, turn], i) => { const under = new THREE.Mesh(new THREE.BoxGeometry(SLAB.wide + 0.3, 0.06, SLAB.deep + 0.3), side); under.position.set(dx, GROUND - 0.56 - i * 0.09, SLAB.middle + dz); under.rotation.y = turn * 0.01; group.add(under); });
  return group;
}

// parts of one thing that share a material become one shape, so the thing costs a few drawings and not thirty
function fuse(group) {
  const sets = new Map();
  for (const part of group.children) if (part.isMesh && !part.isInstancedMesh) { part.updateMatrix(); sets.set(part.material, [...(sets.get(part.material) || []), part]); }
  for (const [material, parts] of sets) {
    if (parts.length < 2) continue;
    group.remove(...parts);
    group.add(new THREE.Mesh(mergeGeometries(parts.map((part) => part.geometry.clone().applyMatrix4(part.matrix))), material));
  }
}

const glowDisc = () => {
  const map = painted(128, 128, (x) => {
    const fill = x.createRadialGradient(64, 64, 0, 64, 64, 64);
    fill.addColorStop(0, 'rgba(255,255,255,1)'); fill.addColorStop(0.35, 'rgba(255,255,255,0.45)'); fill.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = fill; x.fillRect(0, 0, 128, 128);
  }, { color: false });
  map.anisotropy = 1;
  return map;
};

export function createCity({ small }) {
  const group = new THREE.Group(), night = { value: 0 }, R = rng(23), list = plan(), std = (color, roughness = 0.8, more = {}) => new THREE.MeshStandardMaterial({ color, roughness, ...more });
  const add = (geometry, material, x, y, z, parent = group) => { const mesh = new THREE.Mesh(geometry, material); mesh.position.set(x, y, z); parent.add(mesh); return mesh; };
  const cube = (w, h, d) => new THREE.BoxGeometry(w, h, d), unit = new THREE.BoxGeometry(1, 1, 1), disc = glowDisc();
  const light = (color) => new THREE.MeshBasicMaterial({ color, toneMapped: false }); // things that shine by themselves
  const pool = (color) => new THREE.MeshBasicMaterial({ color, map: disc, transparent: true, depthWrite: false, toneMapped: false, blending: THREE.AdditiveBlending });
  group.add(sheet(), houses(list, night));

  // ---- roofs: a rim, tanks and boxes, and an awning over every shop on the street ----
  const bits = [], shades = [];
  for (const b of list) {
    const top = GROUND + b.high;
    bits.push({ p: [b.x, top + 0.03, b.z], s: [b.wide - 0.14, 0.06, b.deep - 0.14], c: '#8d8274' });
    for (let i = 0, n = 1 + Math.floor(R() * 3); i < n; i++) { const w = 0.16 + R() * 0.3, h = 0.1 + R() * 0.28; bits.push({ p: [b.x + (R() - 0.5) * (b.wide - 0.6), top + 0.06 + h / 2, b.z + (R() - 0.5) * (b.deep - 0.6)], s: [w, h, 0.16 + R() * 0.25], c: R() < 0.4 ? '#b8402a' : R() < 0.5 ? '#d8cdb8' : '#6f6a64' }); }
    if (b.front !== 1.2) continue;
    for (let i = 0, n = Math.max(1, Math.floor(b.wide / 0.95)); i < n; i++) if (R() < 0.75) shades.push({ p: [b.x - b.wide / 2 + ((i + 0.5) * b.wide) / n, GROUND + 0.41, b.front + 0.11], s: [(b.wide / n) * 0.84, 0.015, 0.25], r: [0.38, 0, 0], c: AWNINGS[Math.floor(R() * AWNINGS.length)] });
  }
  group.add(many(unit, std('#ffffff', 0.9), bits), many(unit, std('#ffffff', 0.85), shades));

  // ---- lamps along both pavements, and the light each one lays on the ground ----
  const posts = [], bulbs = [], pools = [];
  for (const [z, shift, way] of [[1.84, 0, 1], [3.36, 1.25, -1]]) for (let x = -9.8 + shift; x < 10.4; x += 2.5) {
    if (Math.abs(x - SCREEN.x) < 1.2 && way > 0) continue;
    posts.push({ p: [x, GROUND + 0.46, z], s: [0.03, 0.92, 0.03], c: '#2a2622' }, { p: [x, GROUND + 0.91, z + way * 0.07], s: [0.022, 0.022, 0.16], c: '#2a2622' });
    bulbs.push({ p: [x, GROUND + 0.88, z + way * 0.15], s: [0.075, 0.05, 0.075] });
    pools.push({ p: [x, GROUND + 0.012, z + way * 0.3], s: [1.9, 1.9, 1], r: [-Math.PI / 2, 0, 0] });
  }
  const bulbLight = light('#000000'), poolLight = pool('#000000');
  group.add(many(unit, std('#ffffff', 0.6), posts), many(new THREE.SphereGeometry(0.5, 12, 8), bulbLight, bulbs), many(new THREE.PlaneGeometry(1, 1), poolLight, pools));

  // ---- trees in the park and along the near pavement ----
  const spots = [];
  for (let i = 0; i < 7; i++) spots.push([0.7 + R() * 2.6, 4.2 + R() * 1.2, 0.8 + R() * 0.5]); // the park itself stays open: the title lies there
  for (let x = 1.4; x < 10; x += 2.5) spots.push([x + 0.1, 3.6, 0.8 + R() * 0.3]);
  for (const x of [3.95, 6.65]) for (const z of [-0.9, 0.3]) spots.push([x, z, 1.1]);
  const trees = createTrees(spots, GROUND, R, small);
  group.add(trees.group);

  // ---- people: a queue at the venue, a crowd before the screen, some who stand, some who walk ----
  const people = [], stand = (x, z, face) => people.push({ x, z, s: 0.85 + R() * 0.3, speed: 0, face }), AWAY = Math.PI, CLEAR = [-8.8, -4.4]; // the street shot stands in that stretch: nobody stops right before the lens
  for (let i = 0; i < 10; i++) stand(VENUE.x + 0.75 + i * 0.17 + R() * 0.05, 1.58 + (R() - 0.5) * 0.1, -Math.PI / 2 + (R() - 0.5) * 0.5);
  for (let i = 0; i < 9; i++) stand(VENUE.x + (R() - 0.5) * 1.5, 1.42 + R() * 0.4, AWAY + (R() - 0.5) * 1.2);
  for (let i = 0; i < 18; i++) stand(SCREEN.x + (R() - 0.5) * 2.4, 0.95 + R() * 0.9, AWAY + (R() - 0.5) * 0.6);
  for (let i = 0; i < 12; i++) { const x = -10 + R() * 20, z = R() < 0.5 ? 1.4 + R() * 0.4 : 3.4 + R() * 0.12; if (x < CLEAR[0] || x > CLEAR[1]) stand(x, z, R() * 6.3); }
  for (let i = 0; i < 16; i++) people.push({ x: -10.5 + R() * 21, z: i % 2 ? 1.68 + R() * 0.14 : 3.42 + R() * 0.12, s: 0.85 + R() * 0.3, speed: (0.1 + R() * 0.16) * (R() < 0.5 ? -1 : 1), face: 0 });
  const folk = createFolk(people, GROUND, R);
  group.add(folk.group);

  // ---- the tram, its wire and the posts that hold it ----
  const tram = new THREE.Group(), tramGlass = light('#1a2230'), tramLamp = light('#fff2d0');
  add(cube(2.6, 0.2, 0.44), std('#b8402a', 0.45), 0, 0.2, 0, tram);
  add(cube(2.6, 0.24, 0.44), std('#f3ead9', 0.5), 0, 0.42, 0, tram);
  add(cube(2.3, 0.15, 0.452), tramGlass, 0, 0.43, 0, tram);
  add(cube(2.5, 0.05, 0.4), std('#3a3530', 0.7), 0, 0.565, 0, tram);
  add(cube(2.3, 0.08, 0.3), std('#2a2622', 0.8), 0, 0.07, 0, tram);
  for (const s of [-1, 1]) { add(new THREE.SphereGeometry(0.03, 10, 8), tramLamp, s * 1.3, 0.2, 0.13, tram); add(new THREE.SphereGeometry(0.03, 10, 8), tramLamp, s * 1.3, 0.2, -0.13, tram); }
  const arm = add(cube(0.5, 0.012, 0.012), std('#2a2622'), 0.1, 0.7, 0, tram);
  arm.rotation.z = 0.55;
  fuse(tram);
  tram.position.set(0, GROUND, TRAM_Z);
  group.add(tram);
  add(cube(SLAB.wide, 0.006, 0.006), std('#2a2622'), 0, GROUND + 0.84, TRAM_Z);
  group.add(many(unit, std('#2a2622', 0.7), [-9, -4.5, 0, 4.5, 9].flatMap((x) => [{ p: [x, GROUND + 0.45, 3.28], s: [0.03, 0.9, 0.03] }, { p: [x, GROUND + 0.86, 2.95], s: [0.016, 0.016, 0.7] }])));

  // ---- the venue: a hall with a canopy of bulbs, and two doors with all the light of the evening behind them ----
  const V = VENUE, hall = new THREE.Group(), brick = std('#a8442e', 0.8), stone = std('#f3ead9', 0.7), dark = std('#241c18', 0.6);
  hall.position.set(V.x, GROUND, V.front);
  add(cube(V.wide, V.high, V.deep), brick, 0, V.high / 2, -V.deep / 2, hall);
  add(cube(V.wide + 0.1, 0.12, V.deep + 0.1), stone, 0, V.high + 0.06, -V.deep / 2, hall);
  add(cube(V.wide + 0.06, 0.1, 0.1), stone, 0, 0.05, 0.03, hall);
  for (const s of [-1, 1]) add(cube(0.16, V.high - 0.1, 0.08), stone, s * (V.wide / 2 - 0.1), V.high / 2, 0.03, hall);
  add(cube(1.06, 0.92, 0.05), dark, 0, 0.46, 0.012, hall);
  const inside = add(new THREE.PlaneGeometry(0.9, 0.8), light('#000000'), 0, 0.42, 0.04, hall);
  const leaves = [-1, 1].map((s) => { const hinge = new THREE.Group(); hinge.position.set(s * 0.45, 0.42, 0.05); add(cube(0.44, 0.8, 0.025), std('#5a2a1c', 0.5), -s * 0.22, 0, 0, hinge); add(cube(0.2, 0.3, 0.03), std('#d9b36a', 0.3, { metalness: 0.6 }), -s * 0.22, 0.12, 0, hinge); hall.add(hinge); return hinge; });
  add(cube(2.0, 0.1, 0.6), std('#f3ead9', 0.5), 0, 1.03, 0.3, hall);
  add(cube(2.0, 0.16, 0.03), std('#b8402a', 0.5), 0, 1.06, 0.61, hall);
  const canopy = [];
  for (let i = 0; i < 11; i++) for (const z of [0.12, 0.34, 0.56]) canopy.push({ p: [-0.9 + i * 0.18, 0.965, z], s: [0.045, 0.045, 0.045] });
  const canopyLight = light('#000000'), hallGlass = light('#000000'), posters = light('#000000');
  hall.add(many(new THREE.SphereGeometry(0.5, 10, 8), canopyLight, canopy));
  for (const x of [-0.92, 0, 0.92]) { add(cube(0.46, 1.0, 0.03), stone, x, 2.05, 0.012, hall); add(cube(0.36, 0.9, 0.035), hallGlass, x, 2.05, 0.016, hall); }
  for (const s of [-1, 1]) add(cube(0.3, 0.44, 0.03), posters, s * 0.98, 0.5, 0.02, hall);
  for (let i = 0; i < 2; i++) add(cube(1.3 + i * 0.2, 0.03, 0.14), stone, 0, 0.015 + (1 - i) * 0.03, 0.12 + i * 0.12, hall);
  const spill = add(new THREE.PlaneGeometry(1.5, 2.6), pool('#000000'), 0, 0.014, 1.0, hall);
  spill.rotation.x = -Math.PI / 2;
  fuse(hall);
  group.add(hall);

  // ---- pins on what is on tonight ----
  const near = (x) => list.filter((b) => b.front === 1.2).reduce((best, b) => (Math.abs(b.x - x) < Math.abs(best.x - x) ? b : best));
  const stands = [[V.x, GROUND + V.high, V.front - 0.6], [SCREEN.x, GROUND + SCREEN.foot + SCREEN.high + 0.1, SCREEN.z], ...[-8, -4.9, 2.1, 8.7].map((x) => { const b = near(x); return [b.x, GROUND + b.high, b.z]; })];
  const red = std('#ff4b38', 0.3), needle = new THREE.InstancedMesh(new THREE.ConeGeometry(0.11, 0.34, 20).rotateX(Math.PI).translate(0, 0.17, 0), red, stands.length), ball = new THREE.InstancedMesh(new THREE.SphereGeometry(0.15, 20, 14).translate(0, 0.4, 0), red, stands.length);
  needle.frustumCulled = ball.frustumCulled = false; // they fall and hop: where they were when first drawn says nothing about where they are
  group.add(needle, ball);

  // ---- balconies, coolers, signs, and strings of bulbs from the hall across the street and along the far pavement ----
  const high = GROUND + 0.9, strings = [[[V.x - 0.95, GROUND + 1.14, V.front + 0.62], [-4.5, high + 0.04, 3.28]], [[V.x + 0.95, GROUND + 1.14, V.front + 0.62], [0, high + 0.04, 3.28]], [[V.x - 1.45, GROUND + 2.2, V.front + 0.06], [-4.5, high + 0.04, 3.28]], [[V.x + 1.45, GROUND + 2.2, V.front + 0.06], [0, high + 0.04, 3.28]]];
  for (let x = -9.8; x + 2.5 < 10.4; x += 2.5) if (x + 2.5 < V.x - 1.4 || x > SCREEN.x + 1.5) strings.push([[x, high, 1.84], [x + 2.5, high, 1.84]]);
  const fittings = createFittings({ houses: list, ground: GROUND, shop: SHOP, floor: FLOOR, baysOf, strings, random: R });
  group.add(fittings.group);

  const windows = Math.round(list.reduce((sum, b) => sum + b.floors * 2 * (baysOf(b) + baysOf(b, b.deep)), 0) * (1 - BLANK));
  const m = new THREE.Matrix4(), at = new THREE.Vector3(), q = new THREE.Quaternion(), size = new THREE.Vector3(), REACH = SLAB.wide / 2 - 0.4, warm = new THREE.Color('#ffd9a0'), tint = new THREE.Color(), cold = new THREE.Color('#1a2230'), paper = new THREE.Color('#f3ead9'), hops = stands.map(() => 0), lifts = stands.map(() => 0);
  let reached = -1;
  const bounce = (k) => (k < 0.7 ? (k / 0.7) ** 2 : 1 - Math.sin(((k - 0.7) / 0.3) * Math.PI) * 0.12);
  return {
    group, night, windows, stands, door: new THREE.Vector3(V.x, GROUND + 0.45, V.front),
    // how many windows are lit, counted the way the houses themselves decide it
    lit: (n) => Math.round(windows * clamp((n - 0.06) / 0.82) * 0.62),
    hop(i) { hops[i] = 1; },
    // the pin the pointer is nearest to, or -1: it rises to meet it
    reach(i) { reached = i; },
    // n: how far the evening has come. open: how far the doors stand open. c: the chapter's clock. tram: where the tram is along the street
    set(ctx, { n, open, c, tram: at0 }) {
      const { t, dt } = ctx, lamp = smooth(seg(n, 0.22, 0.4)), flick = 0.92 + 0.08 * Math.sin(t * 7.0);
      night.value = n;
      bulbLight.color.copy(warm).multiplyScalar(0.25 + lamp * 3.2);
      poolLight.color.copy(warm).multiplyScalar(lamp * 0.34);
      canopyLight.color.copy(warm).multiplyScalar(0.3 + smooth(seg(n, 0.12, 0.3)) * 3.4 * flick);
      hallGlass.color.copy(tint.copy(cold).lerp(warm, smooth(seg(n, 0.3, 0.55)))).multiplyScalar(0.5 + smooth(seg(n, 0.3, 0.55)) * 1.9);
      posters.color.copy(paper).multiplyScalar(0.5 + lamp * 0.45);
      tramGlass.color.copy(tint.copy(cold).lerp(warm, lamp)).multiplyScalar(0.6 + lamp * 0.9);
      tramLamp.color.copy(warm).multiplyScalar(0.8 + lamp * 3);
      inside.material.color.copy(warm).multiplyScalar(0.25 + open * (1.6 + n * 2.2));
      spill.material.color.copy(warm).multiplyScalar(open * (0.12 + n * 0.75));
      leaves[0].rotation.y = -open * 1.75; leaves[1].rotation.y = open * 1.75;
      // the tram goes with the scroll and keeps rolling a little when the scroll rests
      tram.position.x = at0 + Math.sin(t * 0.13) * 0.5;
      folk.set(t, dt, REACH);
      trees.set(t);
      fittings.set(lamp, t);
      stands.forEach(([x, y, z], i) => {
        const down = seg(c, 0.12 + i * 0.07, 0.5 + i * 0.07);
        hops[i] = Math.max(0, hops[i] - dt * 1.4);
        lifts[i] += ((i === reached ? 1 : 0) - lifts[i]) * Math.min(1, dt * 6);
        m.compose(at.set(x, y + 0.34 + (1 - bounce(down)) * 5 + Math.sin(t * 1.3 + i * 1.7) * 0.05 + Math.sin(hops[i] * Math.PI) * 0.5 + lifts[i] * 0.3, z), q.identity(), size.setScalar(down > 0 ? 1 + Math.sin(hops[i] * Math.PI) * 0.25 + lifts[i] * 0.3 : 0.0001));
        needle.setMatrixAt(i, m); ball.setMatrixAt(i, m);
      });
      needle.instanceMatrix.needsUpdate = ball.instanceMatrix.needsUpdate = true;
    },
  };
}
