// The body of the board: a dark metal slab with a brushed frame, rails between the lines, lit keys at its foot, and the carriage that rides down beside the list with the counts and one picture.
import * as THREE from 'three';
import { painted } from '../../../lib/painted.js';
import { roundedBox } from '../../../lib/rounded.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { COLUMNS, ROWS } from './plan.js';
import { breath } from '../../../lib/breath.js';

const DEEP = 0.9; // how thick the slab is
const CAPTION = 0.2; // the strip of words under the picture, as a part of its width
const HINT = 0.7; // how tall the line is that says what the keys are for

const box = (w, h, d, x, y, z, round = 0.04) => roundedBox(w, h, d, 3, Math.min(round, w / 2.01, h / 2.01, d / 2.01)).translate(x, y, z);

// fine streaks, as on metal that was brushed one way
function brushed() {
  const map = painted(512, 512, (x, size) => {
    x.fillStyle = '#808080';
    x.fillRect(0, 0, size, size);
    let seed = 5;
    const random = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
    const greys = Array.from({ length: 256 }, (_, shade) => `rgb(${shade},${shade},${shade})`); // the same text again costs the canvas nothing
    for (let i = 0; i < 5200; i++) {
      x.fillStyle = greys[Math.round(70 + random() * 120)];
      x.globalAlpha = 0.08 + random() * 0.22;
      x.fillRect(random() * size - 120, random() * size, 60 + random() * 320, 0.6 + random() * 1.4);
    }
  }, { color: false });
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(1, 3);
  return map;
}

// words painted on a plate or lit from inside a key
const SHARP = 180; // dots for one unit of the board
const lettered = (wide, high, draw) => painted(wide * SHARP, high * SHARP, (x) => { x.scale(SHARP, SHARP); draw(x); });
const type = (x, text, at, y, size, { weight = 600, stretch = 'condensed', color = '#d9d4c6', align = 'left', space = 0.06, family = 'Archivo' } = {}) => {
  x.font = `${weight} ${size}px ${family}`;
  x.fontStretch = stretch;
  x.letterSpacing = `${space * size}px`;
  x.textAlign = align;
  x.textBaseline = 'middle';
  x.fillStyle = color;
  x.fillText(text, at, y);
};

export async function createBoard(plan, { small, phone }) {
  const group = new THREE.Group(), { outer, left, right, top, bottom, stepY, car, keys, picture } = plan, [mx, my] = plan.middle, [wide, high] = plan.size, streaks = brushed();
  await breath();
  const steel = new THREE.MeshStandardMaterial({ color: '#33363c', metalness: 0.92, roughness: 0.42, roughnessMap: streaks, bumpMap: streaks, bumpScale: 0.35 });
  const dark = new THREE.MeshStandardMaterial({ color: '#0b0c0f', metalness: 0.55, roughness: 0.62 });
  const pit = new THREE.MeshStandardMaterial({ color: '#030304', metalness: 0.2, roughness: 0.9 });

  // ---- slab, frame and rails ----
  const bar = 0.4, proud = 0.5;
  const frame = [
    box(wide, bar, proud, mx, outer.top - bar / 2, proud / 2 - 0.12, 0.07), box(wide, bar, proud, mx, outer.bottom + bar / 2, proud / 2 - 0.12, 0.07),
    box(bar, high, proud, outer.left + bar / 2, my, proud / 2 - 0.12, 0.07), box(bar, high, proud, outer.right - bar / 2, my, proud / 2 - 0.12, 0.07),
  ];
  if (!small) frame.push(box(0.14, high - bar * 2, 0.3, left - 0.175, my, 0.05, 0.03));
  await breath();
  const rails = [];
  for (let r = 0; r <= ROWS; r++) rails.push(box(right - left + 0.16, 0.034, 0.1, (left + right) / 2, -(r - 0.5) * stepY, 0, 0.012));
  // ribs and a duct on the back, for the moment the camera goes round it
  const back = [box(wide, high, DEEP, mx, my, -DEEP / 2 - 0.1, 0.08)];
  for (let i = 0; i < 6; i++) back.push(box(0.3, high - 1, 0.3, outer.left + 1.2 + (i * (wide - 2.4)) / 5, my, -DEEP - 0.2, 0.05));
  back.push(box(wide - 2, 0.5, 0.36, mx, my + high * 0.3, -DEEP - 0.4, 0.1), box(wide - 2, 0.5, 0.36, mx, my - high * 0.3, -DEEP - 0.4, 0.1));
  await breath();
  const slab = new THREE.Mesh(mergeGeometries(back), dark), rim = new THREE.Mesh(mergeGeometries(frame), steel), lines = new THREE.Mesh(mergeGeometries(rails), steel);
  const well = new THREE.Mesh(new THREE.PlaneGeometry(right - left + 0.3, top - bottom + 0.2).translate((left + right) / 2, (top + bottom) / 2, -0.07), pit);
  group.add(slab, rim, lines, well);
  await breath();

  // screw heads along the frame
  const head = new THREE.CylinderGeometry(0.07, 0.07, 0.04, 14).rotateX(Math.PI / 2), spots = [];
  for (let i = 0; i <= 12; i++) { const x = outer.left + 0.2 + (i * (wide - 0.4)) / 12; spots.push([x, outer.top - bar / 2], [x, outer.bottom + bar / 2]); }
  for (let i = 1; i < 9; i++) { const y = outer.bottom + 0.2 + (i * (high - 0.4)) / 9; spots.push([outer.left + bar / 2, y], [outer.right - bar / 2, y]); }
  const screws = new THREE.InstancedMesh(head, new THREE.MeshStandardMaterial({ color: '#8d9299', metalness: 1, roughness: 0.3 }), spots.length), m = new THREE.Matrix4();
  spots.forEach(([x, y], i) => screws.setMatrixAt(i, m.makeRotationZ(i * 1.7).setPosition(x, y, proud - 0.11)));
  group.add(screws);

  // ---- the head plate: what each column is ----
  if (!small) {
    const w = right - left, h = plan.head - 0.3, columns = [['PROJECT', COLUMNS.project], ['KIND', COLUMNS.kind], ['LIVE', COLUMNS.live - 1], ['STATUS', COLUMNS.status], ['YEAR', COLUMNS.year]];
    const plate = new THREE.Mesh(new THREE.PlaneGeometry(w, h).translate((left + right) / 2, top + 0.2 + h / 2, 0.02), new THREE.MeshStandardMaterial({ metalness: 0.5, roughness: 0.55, map: lettered(w, h, (x) => {
      x.fillStyle = '#101216';
      x.fillRect(0, 0, w, h);
      for (const [word, at] of columns) type(x, word, at * plan.stepX + 0.05, h * 0.62, 0.2, { color: '#9aa0a8', space: 0.16 });
      x.fillStyle = '#9aa0a8';
      x.fillRect(0, h - 0.035, w, 0.012);
    }) }));
    group.add(plate);
  }

  await breath();

  // ---- four keys ----
  const caps = keys.map((k) => {
    const cap = new THREE.Mesh(box(k.wide, k.high, 0.3, 0, 0, 0.1, 0.1), new THREE.MeshStandardMaterial({ color: '#17191d', metalness: 0.35, roughness: 0.48 }));
    const map = lettered(k.wide, k.high, (x) => {
      x.fillStyle = '#000';
      x.fillRect(0, 0, k.wide, k.high);
      // the longest kind sets the size, so the four keys read as one set. A phone's key is narrow: there the kind stands on two lines, large enough to read
      const size = small ? 0.31 : Math.min(0.3, (k.wide - 1.05) / (Math.max(...keys.map((other) => other.kind.length)) * 0.6));
      const lines = small ? k.kind.toUpperCase().replace(' & ', ' &\n').split('\n') : [k.kind.toUpperCase()];
      lines.forEach((line, i) => type(x, line, small ? 0.2 : 0.26, k.high * 0.52 + (i - (lines.length - 1) / 2) * size * 1.12, size, { color: '#fff', space: small ? 0.04 : 0.08, weight: 640 }));
      type(x, String(k.count), k.wide - (small ? 0.2 : 0.26), k.high * 0.52, small ? 0.44 : 0.5, { color: '#fff', align: 'right', weight: 700, space: 0 });
    });
    const legend = new THREE.Mesh(new THREE.PlaneGeometry(k.wide - 0.12, k.high - 0.12).translate(0, 0, 0.253), new THREE.MeshStandardMaterial({ color: '#000', roughness: 0.5, emissive: '#ffb85a', emissiveMap: map, emissiveIntensity: 0.3, transparent: true, alphaMap: map, depthWrite: false }));
    const key = new THREE.Group();
    key.add(cap, legend);
    key.position.set(k.x, k.y, 0);
    group.add(key);
    return { key, legend, lit: 0, down: 0 };
  });
  // the wells the keys sit in, and the hint beside them
  group.add(new THREE.Mesh(mergeGeometries(keys.map((k) => new THREE.PlaneGeometry(k.wide + 0.1, k.high + 0.1).translate(k.x, k.y, -0.06))), pit));
  const hintWide = small ? 2.4 : car.wide - 0.3, hintAt = small ? [outer.left + 0.5 + hintWide / 2, outer.bottom + 0.62] : [car.x + car.wide / 2, keys[0].y];
  const hint = new THREE.Mesh(new THREE.PlaneGeometry(hintWide, HINT).translate(hintAt[0], hintAt[1], small ? 0.39 : 0.02), new THREE.MeshStandardMaterial({ color: '#000', emissive: '#ffb85a', emissiveIntensity: 0, transparent: true, depthWrite: false, alphaMap: null }));
  // a phone has no room for the hint, so its words are not drawn there either: the arrow alone sends the browser looking through every font it has
  if (!small) {
    await breath();
    hint.material.emissiveMap = hint.material.alphaMap = lettered(hintWide, HINT, (x) => { x.fillStyle = '#000'; x.fillRect(0, 0, hintWide, HINT); type(x, 'PRESS A KEY TO FILTER  \u2192', hintWide / 2, HINT * 0.52, 0.34, { color: '#fff', align: 'center', space: 0.14, weight: 640 }); });
    group.add(hint);
  }
  await breath();

  // ---- the carriage ----
  const ride = new THREE.Group(), shell = [box(car.wide, car.high, 0.3, car.wide / 2, -car.high / 2, car.z - 0.17, 0.09)];
  const wells = [new THREE.PlaneGeometry(picture.size + 0.08, picture.size * (1 + CAPTION) + 0.08).translate(picture.x + picture.size / 2, picture.y - (picture.size * (1 + CAPTION)) / 2, car.z - 0.015)];
  if (!small) for (const n of plan.numbers) { const a = plan.cells[n.first], b = plan.cells[n.first + 1]; wells.push(new THREE.PlaneGeometry(b.x - a.x + a.high * 0.667 + 0.08, a.high + 0.1).translate((a.x + b.x) / 2, a.y, car.z - 0.015)); }
  // rollers that hold it to its two rods
  for (const y of [-0.5, -car.high + 0.5]) for (const x of [0.45, car.wide - 0.45]) shell.push(new THREE.CylinderGeometry(0.16, 0.16, 0.2, 20).rotateZ(Math.PI / 2).translate(x, y, car.z - 0.36));
  ride.add(new THREE.Mesh(mergeGeometries(shell.map((g) => (g.index ? g.toNonIndexed() : g))), steel), new THREE.Mesh(mergeGeometries(wells), pit));
  const canvas = Object.assign(document.createElement('canvas'), { width: phone ? 512 : 1024, height: Math.round((phone ? 512 : 1024) * (1 + CAPTION)) }), shown = new THREE.CanvasTexture(canvas);
  shown.colorSpace = THREE.SRGBColorSpace;
  shown.anisotropy = 8;
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(picture.size, picture.size * (1 + CAPTION)).translate(picture.x + picture.size / 2, picture.y - (picture.size * (1 + CAPTION)) / 2, car.z - 0.005), new THREE.MeshBasicMaterial({ map: shown, toneMapped: false }));
  ride.add(glass);
  // a hooded lamp on the side that faces the list: the pool of light it reads by travels with it
  const lamp = new THREE.PointLight('#ffd9a8', small ? 0 : 9, 13, 1.6);
  lamp.position.set(car.wide + 1.4, -car.high * 0.42, 2.4);
  if (!small) ride.add(new THREE.Mesh(box(0.16, car.high * 0.7, 0.34, car.wide + 0.02, -car.high * 0.42, car.z + 0.05, 0.05), dark), lamp);
  ride.position.set(car.x, 0, 0);
  const rods = [0.45, car.wide - 0.45].map((x) => new THREE.CylinderGeometry(0.07, 0.07, small ? car.high + 1 : high - 0.9, 16).translate(car.x + x, small ? 0 : my, car.z - 0.36));
  const guides = new THREE.Mesh(mergeGeometries(rods), new THREE.MeshStandardMaterial({ color: '#aeb3ba', metalness: 1, roughness: 0.22 }));
  if (!small) group.add(guides); else ride.add(guides.translateX(-car.x).translateY(-car.high / 2));
  group.add(ride);

  // ---- the picture on the carriage: one project at a time, with its name under it ----
  // Unpacked, a photo takes twenty times the memory of its file. So only the files are kept, and one is unpacked for the moment it is drawn
  const files = new Map(), pen = canvas.getContext('2d'), W = canvas.width;
  let drawn = null;
  const paint = async (w) => {
    const file = files.get(w.id), photo = file && (await createImageBitmap(file).catch(() => null));
    if (drawn !== w) { photo?.close(); return; } // another one was asked for meanwhile
    pen.fillStyle = '#0c0d10';
    pen.fillRect(0, 0, W, canvas.height);
    if (photo) { pen.drawImage(photo, 0, 0, W, W); photo.close(); } else {
      // no picture of this one: its name, set large on its own color
      const shade = pen.createLinearGradient(0, 0, W, W);
      shade.addColorStop(0, w.accent || '#3a3f48');
      shade.addColorStop(1, '#0c0d10');
      pen.fillStyle = shade;
      pen.fillRect(0, 0, W, W);
      const words = w.name.split(' ');
      words.forEach((word, i) => type(pen, word, W * 0.07, W * (0.2 + i * 0.17), W * 0.15, { weight: 800, stretch: 'normal', color: '#f4f1ea', space: -0.04 }));
      (w.stack || []).slice(0, 5).forEach((part, i) => type(pen, part, W * 0.07, W * (0.72 + i * 0.05), W * 0.034, { weight: 500, family: '"JetBrains Mono"', stretch: 'normal', color: 'rgba(244,241,234,.8)', space: 0 }));
    }
    const y = W;
    type(pen, w.name, W * 0.04, y + W * 0.068, W * 0.066, { weight: 760, stretch: 'normal', color: '#f4f1ea', space: -0.03 });
    type(pen, `${w.category}  \u00b7  ${w.status}${w.year ? `  \u00b7  ${w.year}` : ''}`, W * 0.04, y + W * 0.145, W * 0.036, { weight: 500, family: '"JetBrains Mono"', stretch: 'normal', color: w.live ? '#6fe39a' : '#aeb3ba', space: 0 });
    shown.needsUpdate = true;
  };
  const show = (w) => {
    if (!w || drawn === w) return;
    drawn = w;
    paint(w);
  };

  // the files are small: they are all fetched while the first lines are read
  const arrived = (w, file) => { files.set(w.id, file); if (drawn === w) paint(w); };
  const fetchAll = (list) => { for (const w of list) if (w.pic) fetch(w.pic.replace('home/img/w-', phone ? 'home/img/work/phone/' : 'home/img/work/')).then((answer) => answer.ok && answer.blob().then((file) => arrived(w, file))).catch(() => {}); };
  return { group, ride, caps, hint, glass, lamp, show, fetchAll };
}
