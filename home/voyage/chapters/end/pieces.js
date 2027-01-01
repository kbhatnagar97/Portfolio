// The small solid things that float before the black hole: one of each kind met on the way, made once and drawn many times.
// Keys, coins, map pins, screws, letter tiles, gears, nuts, glass grains and a few tiny astronauts.
import * as THREE from 'three';
import { roundedBox } from '../../../lib/rounded.js';
import { breath } from '../../../lib/breath.js';
import { painted } from '../../../lib/painted.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const CELLS = 4; // the picture of legends holds 4 by 4 of them
const KEY_LEGENDS = ['K', 'B', '⌘', '↵', '⇧', 'esc', '{ }', '/'], TILE_LEGENDS = ['क', 'ख', 'ग', 'म', 'त', 'अ', 'ह', 'ज'];
const BLANK = [0.04, 0.04]; // a corner of every legend where nothing is printed

// one color for a whole part, and if wanted one place in the picture for all of it
function part(geometry, color, flat) {
  const g = geometry.index ? geometry.toNonIndexed() : geometry, n = g.attributes.position.count, colors = new Float32Array(n * 3), c = new THREE.Color(color);
  for (let i = 0; i < n; i++) colors.set([c.r, c.g, c.b], i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  if (flat) { const uv = new Float32Array(n * 2); for (let i = 0; i < n; i++) uv.set(flat, i * 2); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); }
  return g;
}
const moved = (g, x, y, z, rx = 0, ry = 0, rz = 0) => { g.rotateX(rx); g.rotateY(ry); g.rotateZ(rz); g.translate(x, y, z); return g; };
const lathe = (points, steps) => new THREE.LatheGeometry(points.map(([r, y]) => new THREE.Vector2(r, y)), steps);
const join = (parts) => { const g = mergeGeometries(parts); g.computeBoundingSphere(); return g; };

// A sign the page's own letters lack sends the browser looking through every font it has, which freezes the page for a moment.
// So a worker paints those signs on glass, and the page only lays the glass over its own legends
const FROM_ANOTHER_FONT = /[^\x20-\x7e]/;
const pen = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d'); // only for measuring
const PAINTER = `onmessage = ({ data: { size, jobs } }) => {
  const x = new OffscreenCanvas(size, size).getContext('2d');
  x.textAlign = 'center';
  for (const [text, font, color, cx, cy] of jobs) { x.fillStyle = color; x.font = font; x.fillText(text, cx, cy); }
  const glass = x.canvas.transferToImageBitmap();
  postMessage(glass, [glass]);
};`;
function paintedApart(size, jobs) {
  const address = URL.createObjectURL(new Blob([PAINTER], { type: 'text/javascript' }));
  const worker = new Worker(address);
  return new Promise((done, failed) => {
    worker.onmessage = ({ data }) => done(data);
    worker.onerror = failed;
    worker.postMessage({ size, jobs });
  }).finally(() => { worker.terminate(); URL.revokeObjectURL(address); });
}

// what to print for each legend and where: [text, font, color, x, y]
function legendJobs(cell) {
  return [...KEY_LEGENDS, ...TILE_LEGENDS].map((text, i) => {
    const cx = (i % CELLS + 0.5) * cell, cy = (Math.floor(i / CELLS) + 0.5) * cell, tile = i >= KEY_LEGENDS.length;
    const font = tile ? `600 ${cell * 0.62}px "Kohinoor Devanagari", "Noto Sans Devanagari", sans-serif` : `600 ${cell * (text.length > 1 ? 0.3 : 0.46)}px Archivo, sans-serif`;
    return [text, font, tile ? '#4a2c14' : '#23252b', cx, cy + (tile ? cell * 0.04 : 0)];
  });
}

// The glass is painted just before the card asks for the legends, and closed once the card has them
function legends() {
  const size = 512, jobs = legendJobs(size / CELLS), slow = jobs.filter(([text]) => FROM_ANOTHER_FONT.test(text));
  let glass = null, onCard = false;
  const map = painted(size, size, (x) => {
    const print = ([text, font, color, cx, cy]) => { x.fillStyle = color; x.font = font; x.fillText(text, cx, cy); };
    x.fillStyle = '#fff';
    x.fillRect(0, 0, size, size);
    x.textAlign = 'center';
    x.textBaseline = 'middle';
    jobs.filter((job) => !slow.includes(job)).forEach(print);
    if (glass) x.drawImage(glass, 0, 0); else slow.forEach(print);
  }), empty = map.onUpdate;
  // the worker has no Archivo to take the middle of a line from, so it is told where the foot of each line is
  const footed = ([text, font, color, cx, cy]) => {
    pen.font = font;
    const high = (baseline) => { pen.textBaseline = baseline; return pen.measureText('x').actualBoundingBoxAscent; };
    return [text, font, color, cx, cy + high('alphabetic') - high('middle')];
  };
  map.onUpdate = () => { empty(); onCard = true; glass?.close(); glass = null; };
  map.addEventListener('dispose', () => { onCard = false; });
  map.userData.again = async () => { if (!onCard) glass ||= await paintedApart(size, slow.map(footed)).catch(() => null); };
  return map;
}
// where in the picture a legend lies, for a face whose own measure runs from 0 to 1 (the picture is laid top row first)
const cellOf = (i) => [(i % CELLS) / CELLS, 1 - (Math.floor(i / CELLS) + 1) / CELLS];

function keyShape() {
  const body = roundedBox(1, 0.62, 1, 3, 0.11), p = body.attributes.position;
  for (let i = 0; i < p.count; i++) if (p.getY(i) > 0) { const lean = 1 - 0.2 * (p.getY(i) / 0.31); p.setX(i, p.getX(i) * lean); p.setZ(i, p.getZ(i) * lean); }
  body.computeVertexNormals();
  return join([part(body, '#ffffff', BLANK), part(moved(new THREE.PlaneGeometry(0.62, 0.62), 0, 0.3125, 0, -Math.PI / 2), '#ffffff')]);
}
const tileShape = () => join([part(roundedBox(1, 0.24, 1, 2, 0.08), '#ffffff', BLANK), part(moved(new THREE.PlaneGeometry(0.8, 0.8), 0, 0.1215, 0, -Math.PI / 2), '#ffffff')]);

function coinShape() {
  const rim = lathe([[0.385, -0.04], [0.40, -0.058], [0.475, -0.058], [0.5, -0.036], [0.5, 0.036], [0.475, 0.058], [0.40, 0.058], [0.385, 0.04]], 36);
  const head = moved(new THREE.CircleGeometry(0.39, 36), 0, 0.04, 0, -Math.PI / 2), tail = moved(new THREE.CircleGeometry(0.39, 36), 0, -0.04, 0, Math.PI / 2), uv = tail.attributes.uv;
  for (const face of [head, tail]) { const at = face.attributes.uv; for (let i = 0; i < at.count; i++) at.setX(i, at.getX(i) * 0.5 + (face === tail ? 0.5 : 0)); }
  uv.needsUpdate = true;
  return join([part(rim, '#ffffff', [0.02, 0.02]), part(head, '#ffffff'), part(tail, '#ffffff')]);
}
// what is struck into the coin: his initial on one side, an orbit on the other, a row of beads round both
function coinRelief() {
  const map = painted(512, 256, (x, w, h, canvas) => {
    x.fillStyle = '#707070';
    x.fillRect(0, 0, w, h);
    for (const side of [0, 1]) {
      const cx = 128 + side * 256, cy = 128;
      x.strokeStyle = '#b8b8b8'; x.lineWidth = 5; x.beginPath(); x.arc(cx, cy, 104, 0, 7); x.stroke();
      x.fillStyle = '#d8d8d8';
      for (let i = 0; i < 40; i++) { x.beginPath(); x.arc(cx + Math.cos(i * 0.157) * 116, cy + Math.sin(i * 0.157) * 116, 3.4, 0, 7); x.fill(); }
      if (side) { x.lineWidth = 7; x.strokeStyle = '#e8e8e8'; x.beginPath(); x.ellipse(cx, cy, 76, 30, -0.5, 0, 7); x.stroke(); x.beginPath(); x.arc(cx, cy, 26, 0, 7); x.fillStyle = '#2c2c2c'; x.fill(); x.stroke(); } else { x.fillStyle = '#f0f0f0'; x.font = '800 150px Archivo, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('K', cx, cy + 8); }
    }
    x.filter = 'blur(1.2px)';
    x.drawImage(canvas, 0, 0);
  }, { color: false });
  map.anisotropy = 1;
  return map;
}

const pinShape = () => join([
  part(moved(new THREE.SphereGeometry(0.21, 18, 12), 0, 0.29, 0), '#ffffff'),
  part(moved(new THREE.CylinderGeometry(0.05, 0.065, 0.05, 14), 0, 0.09, 0), '#b9bec8'),
  part(moved(new THREE.CylinderGeometry(0.03, 0.003, 0.58, 10), 0, -0.21, 0), '#aeb4bf'),
]);

function screwShape() {
  const points = [[0, 0.5], [0.3, 0.5], [0.36, 0.45], [0.36, 0.33], [0.17, 0.29]];
  for (let k = 0; k < 11; k++) { const y = 0.29 - k * 0.064; points.push([0.17, y - 0.012], [0.115, y - 0.04]); }
  points.push([0, -0.5]);
  const slot = (turn) => part(moved(new THREE.BoxGeometry(0.46, 0.02, 0.085), 0, 0.502, 0, 0, turn), '#1c1d21');
  return join([part(lathe(points, 13), '#ffffff'), slot(0), slot(Math.PI / 2)]);
}

function gearShape() {
  const shape = new THREE.Shape(), teeth = 12, step = (Math.PI * 2) / teeth;
  for (let i = 0; i < teeth; i++) [[0.4, 0], [0.4, 0.26], [0.5, 0.36], [0.5, 0.62], [0.4, 0.74]].forEach(([r, k], j) => { const a = (i + k) * step; shape[i || j ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r); });
  shape.closePath();
  const hole = (x, y, r) => { const path = new THREE.Path(); path.absarc(x, y, r, 0, Math.PI * 2, true); shape.holes.push(path); };
  hole(0, 0, 0.1);
  for (let i = 0; i < 5; i++) hole(Math.cos(i * 1.2566) * 0.25, Math.sin(i * 1.2566) * 0.25, 0.075);
  const g = new THREE.ExtrudeGeometry(shape, { depth: 0.13, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.014, bevelSegments: 2, curveSegments: 7 });
  return join([part(moved(g, 0, 0, -0.065), '#ffffff')]);
}
function nutShape() {
  const shape = new THREE.Shape(), path = new THREE.Path();
  for (let i = 0; i < 6; i++) shape[i ? 'lineTo' : 'moveTo'](Math.cos(i * 1.0472) * 0.5, Math.sin(i * 1.0472) * 0.5);
  shape.closePath();
  path.absarc(0, 0, 0.27, 0, Math.PI * 2, true);
  shape.holes.push(path);
  return join([part(moved(new THREE.ExtrudeGeometry(shape, { depth: 0.3, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.035, bevelSegments: 2, curveSegments: 10 }), 0, 0, -0.15), '#ffffff')]);
}

// a little man in a suit, arms and legs a little apart as when floating
function manShape() {
  const suit = '#eceef2', limb = (r, long, x, y, z, rz, rx = 0) => part(moved(new THREE.CapsuleGeometry(r, long, 3, 10), x, y, z, rx, 0, rz), suit);
  return join([
    part(moved(new THREE.CapsuleGeometry(0.17, 0.2, 4, 12), 0, 0.02, 0), suit),
    part(moved(new THREE.SphereGeometry(0.155, 18, 14), 0, 0.33, 0.01), '#f6f7f9'),
    part(moved(new THREE.SphereGeometry(0.118, 16, 12).scale(1, 0.82, 0.8), 0, 0.335, 0.075), '#c98a1c'),
    part(moved(roundedBox(0.3, 0.36, 0.14, 2, 0.04), 0, 0.06, -0.19), '#c9ccd3'),
    limb(0.058, 0.2, -0.27, 0.07, 0.03, -0.9), limb(0.058, 0.2, 0.27, 0.1, 0.03, 1.1),
    limb(0.068, 0.24, -0.1, -0.36, 0.03, -0.14, 0.2), limb(0.068, 0.24, 0.1, -0.35, -0.03, 0.16, -0.25),
  ]);
}

// a bead of glass without the cost of real glass: dark inside, light running round its rim, a lamp in it
const BEAD = {
  vertexShader: 'varying vec3 vN, vV; varying float vHue; void main() { vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.0); vec4 v = viewMatrix * w; vN = normalize(mat3(viewMatrix) * mat3(modelMatrix) * mat3(instanceMatrix) * normal); vV = normalize(-v.xyz); vHue = fract(instanceMatrix[3].x * 3.7 + instanceMatrix[3].z * 1.3); gl_Position = projectionMatrix * v; }',
  fragmentShader: `varying vec3 vN, vV; varying float vHue; uniform vec3 toFire; // toFire: the way to the hole, as the lens sees it
    void main() { vec3 n = normalize(vN); float face = max(0.0, dot(n, vV)), rim = pow(1.0 - face, 2.4);
      vec3 film = 0.5 + 0.5 * cos(6.28318 * (vec3(0.0, 0.33, 0.67) + face * 1.2 + n.y * 0.25 + vHue));
      float lamp = pow(max(0.0, dot(reflect(-vV, n), normalize(vec3(-0.5, 0.65, 0.6)))), 50.0), fire = pow(max(0.0, dot(n, toFire) * 0.5 + 0.5), 3.0);
      gl_FragColor = vec4(vec3(0.015, 0.02, 0.035) + film * rim * 0.95 + vec3(1.0, 0.55, 0.22) * fire * (0.25 + rim * 1.2) + vec3(lamp * 2.4), 1.0); }`,
};

const STEEL = ['#d6dae2', '#b9bfc9', '#e0ac50', '#8b919c'], KEYS = ['#e9e4d8', '#e9e4d8', '#3d4048', '#3d4048', '#f0b457', '#d2452d'], PINS = ['#e23b2a', '#e23b2a', '#f0b457', '#3f8fe0'], TILES = ['#ecdcb8', '#e6d2a6', '#f1e6cc'];

// how many of each on a laptop, how big, how heavy for its size, and which colors it comes in. A phone gets about a third
const KINDS = [
  { name: 'key', count: 70, size: 0.4, heavy: 1, colors: KEYS, legends: [0, 8] },
  { name: 'coin', count: 62, size: 0.44, heavy: 1.6, colors: ['#ffd27a', '#f3bd63', '#ffe0a0'] },
  { name: 'pin', count: 44, size: 0.5, heavy: 0.6, colors: PINS },
  { name: 'screw', count: 54, size: 0.4, heavy: 1.4, colors: STEEL },
  { name: 'tile', count: 58, size: 0.38, heavy: 0.9, colors: TILES, legends: [8, 16] },
  { name: 'gear', count: 40, size: 0.46, heavy: 1.5, colors: STEEL },
  { name: 'nut', count: 34, size: 0.26, heavy: 1.5, colors: STEEL },
  { name: 'bead', count: 66, size: 0.17, heavy: 0.8, colors: ['#ffffff'] },
  { name: 'man', count: 9, size: 0.62, heavy: 0.7, colors: ['#ffffff'] },
];

// gives back one drawn-many-times mesh for each kind, and for every single piece which kind it is and how big
export async function createPieces({ small, random }) {
  const map = legends(), value = (v) => ({ value: v }), toFire = value(new THREE.Vector3(0, 0, -1));
  const printed = new THREE.MeshStandardMaterial({ map, roughness: 0.48, metalness: 0, vertexColors: true });
  printed.onBeforeCompile = (shader) => { shader.vertexShader = 'attribute vec2 cell;\n' + shader.vertexShader.replace('#include <uv_vertex>', `#include <uv_vertex>\n vMapUv = vMapUv / ${CELLS.toFixed(1)} + cell;`); };
  const gold = new THREE.MeshStandardMaterial({ color: '#ffffff', metalness: 1, roughness: 0.27, bumpMap: coinRelief(), bumpScale: 2.2, vertexColors: true });
  // steel is not all mirror: seen against the fire a pure mirror is a black shape
  const metal = new THREE.MeshStandardMaterial({ metalness: 0.8, roughness: 0.4, vertexColors: true }), lacquer = new THREE.MeshStandardMaterial({ metalness: 0.15, roughness: 0.36, vertexColors: true });
  const glass = new THREE.ShaderMaterial({ ...BEAD, uniforms: { toFire } });
  const shapes = { key: [keyShape, printed], coin: [coinShape, gold], pin: [pinShape, lacquer], screw: [screwShape, metal], tile: [tileShape, printed], gear: [gearShape, metal], nut: [nutShape, metal], bead: [() => new THREE.SphereGeometry(1, 22, 14), glass], man: [manShape, lacquer] };
  const group = new THREE.Group(), kinds = [], color = new THREE.Color();
  for (const kind of KINDS) {
    const count = Math.max(2, Math.round(kind.count * (small ? 0.34 : 1))), [shape, material] = shapes[kind.name], geometry = shape(), mesh = new THREE.InstancedMesh(geometry, material, count), sizes = new Float32Array(count);
    if (kind.legends) {
      const cells = new Float32Array(count * 2);
      for (let i = 0; i < count; i++) cells.set(cellOf(kind.legends[0] + Math.floor(random() * (kind.legends[1] - kind.legends[0]))), i * 2);
      geometry.setAttribute('cell', new THREE.InstancedBufferAttribute(cells, 2));
    }
    for (let i = 0; i < count; i++) {
      sizes[i] = kind.size * (0.78 + 0.5 * random());
      mesh.setColorAt(i, color.set(kind.colors[Math.floor(random() * kind.colors.length)]));
    }
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false;
    group.add(mesh);
    kinds.push({ mesh, count, sizes, heavy: kind.heavy });
    await breath();
  }
  return { group, kinds, toFire: toFire.value };
}
