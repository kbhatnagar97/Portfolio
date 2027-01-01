// The floodlit circuit that winds up a hill, one stretch of road for each part of a career. The lie of the land and what stands beside it
// come from the first page (lib/circuit). New here: a wet road that mirrors the lamps, boards in the page's own letters, and the engraved ring.
import * as THREE from 'three';
import { V, std, canvas, tex, rng, lerp, clamp, seg } from '../../../lib/kit.js';
import { mesh, many, rbox, metal } from '../../../lib/bits.js';
import { group, herd, picture, bar } from '../../../lib/machines/workshop.js';
import { fuse } from '../../../lib/fuse.js';
import { breath } from '../../../lib/breath.js';
import { HALF, FOOT, TURNS, bend, beside, frameAt, strip, flat, standing, lamplight, hill, facingOut, top, shelf } from '../../../lib/circuit/ground.js';
import * as side from '../../../lib/circuit/trackside.js';
import { createRing, RADIUS } from './ring.js';

const LAP = 1 / TURNS, UP = V(0, 1, 0);
const RED = '#c9402b', WHITE = '#efece2', GOLD = '#ffc24a', INK = '#f1efe2', NIGHT = '#081a13', PIT = { from: -1.34, to: -0.82 };
const LAMPS = 26; // how many masts the wet road can mirror
const GLOW = 3.2; // the light the ring throws on the road

// where water stands on a wet road: smooth in the picture of roughness, dark in the picture of color
function puddles(x, y, w, h, random) {
  for (let i = 0; i < 60; i++) {
    const px = random() * w, py = random() * h, rx = (0.05 + random() * 0.16) * w, ry = rx * (1.2 + random() * 2.4);
    const pool = y.createRadialGradient(px, py, 0, px, py, rx), dark = x.createRadialGradient(px, py, 0, px, py, rx);
    pool.addColorStop(0, 'rgba(18,18,18,.95)'); pool.addColorStop(0.7, 'rgba(18,18,18,.6)'); pool.addColorStop(1, 'rgba(18,18,18,0)');
    dark.addColorStop(0, 'rgba(0,0,0,.38)'); dark.addColorStop(1, 'rgba(0,0,0,0)');
    for (const [ctx, fill] of [[y, pool], [x, dark]]) {
      ctx.save(); ctx.translate(px, py); ctx.scale(1, ry / rx); ctx.translate(-px, -py);
      ctx.fillStyle = fill; ctx.fillRect(px - rx, py - rx, rx * 2, rx * 2); ctx.restore();
    }
  }
}

// stone grain: small light and dark specks. The strength goes in globalAlpha, because a new color text for every speck is slow
function grain(x, y, w, h, random, specks) {
  for (let i = 0; i < specks; i++) {
    const shade = random() < 0.5 ? '#ffffff' : '#000000', a = 0.04 + random() * 0.1, px = random() * w, py = random() * h, s = 1 + random() * 2.2;
    x.fillStyle = y.fillStyle = shade;
    x.globalAlpha = a; y.globalAlpha = a * 1.6;
    x.fillRect(px, py, s, s); y.fillRect(px, py, s, s);
  }
  x.globalAlpha = y.globalAlpha = 1;
}

const edges = (ctx, w, h) => { ctx.fillRect(w * 0.027, 0, w * 0.025, h); ctx.fillRect(w * 0.948, 0, w * 0.025, h); };
const repeating = (map) => { map.wrapS = map.wrapT = THREE.RepeatWrapping; map.anisotropy = 16; return map; };

// what every wet road has, whatever its color: puddles, grain and the line where everyone brakes, painted on glass, and how rough it all is
function wear(small) {
  const w = small ? 512 : 1024, h = w * 2, [glass, x] = canvas(w, h), [r, y] = canvas(w, h), random = rng(12);
  y.fillStyle = '#8c8c8c';
  y.fillRect(0, 0, w, h);
  puddles(x, y, w, h, random);
  grain(x, y, w, h, random, small ? 14000 : 52000);
  for (const at of [0.34, 0.6]) {
    const g = x.createLinearGradient(w * (at - 0.09), 0, w * (at + 0.09), 0);
    g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(0.5, 'rgba(0,0,0,.42)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = g; x.fillRect(0, 0, w, h);
  }
  y.fillStyle = '#b0b0b0';
  edges(y, w, h);
  return { glass, rough: repeating(tex(r, false)) };
}

// wet asphalt of one color with its edge lines, under the wear all roads share. Gives its color and how rough it is
function asphalt(shade, line, { glass, rough }) {
  const { width: w, height: h } = glass, [c, x] = canvas(w, h);
  x.fillStyle = shade;
  x.fillRect(0, 0, w, h);
  x.drawImage(glass, 0, 0);
  x.fillStyle = line;
  edges(x, w, h);
  return { map: repeating(tex(c)), rough };
}

// the lamps of the masts, mirrored in the wet: long streaks toward whoever looks
function wet(material, lamps) {
  material.onBeforeCompile = (s) => {
    s.uniforms.lamps = lamps;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWet;').replace('#include <project_vertex>', '#include <project_vertex>\nvWet = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vWet; uniform vec3 lamps[${LAMPS}];`).replace('#include <opaque_fragment>', `
      { vec3 toEye = normalize(cameraPosition - vWet), up = normalize(inverseTransformDirection(normal, viewMatrix)); float shine = 1.0 - roughnessFactor, glint = 0.0;
        for (int i = 0; i < ${LAMPS}; i++) { vec3 l = lamps[i] - vWet; float far = dot(l, l); if (far > 90.0) continue; l *= inversesqrt(far); glint += pow(max(dot(up, normalize(l + toEye)), 0.0), mix(60.0, 1400.0, shine * shine)) / (1.0 + far * 0.2); }
        outgoingLight += vec3(1.0, 0.86, 0.6) * glint * shine * shine * 9.0; }
      #include <opaque_fragment>`);
  };
  return material;
}

const letters = (weight, size) => `${weight} ${size}px Archivo`;
// a bridge over the track with a lit board on it. The track runs along z
function gantry(text, small, { lights = false } = {}) {
  const wide = 0.92, high = 0.98, legs = [-1, 1].flatMap((s) => [bar(V(s * wide, 0, -0.07), V(s * wide, high, -0.07), 0.02, side.paint.steel), bar(V(s * wide, 0, 0.07), V(s * wide, high, 0.07), 0.02, side.paint.steel), ...[0, 1, 2, 3].map((i) => bar(V(s * wide, i * 0.24, i % 2 ? -0.07 : 0.07), V(s * wide, (i + 1) * 0.24, i % 2 ? 0.07 : -0.07), 0.007, side.paint.steel, 6))]);
  const beams = [[high, -0.07], [high, 0.07], [high + 0.3, -0.07], [high + 0.3, 0.07]].map(([y, z]) => bar(V(-wide - 0.08, y, z), V(wide + 0.08, y, z), 0.014, side.paint.steel)), ties = Array.from({ length: 12 }, (_, i) => bar(V(lerp(-wide, wide, i / 12), high + (i % 2 ? 0.3 : 0), 0.07), V(lerp(-wide, wide, (i + 1) / 12), high + (i % 2 ? 0 : 0.3), 0.07), 0.006, side.paint.steel, 6));
  const map = picture(1024, 168, (x, w) => { x.fillStyle = NIGHT; x.fillRect(0, 0, w, 168); x.fillStyle = GOLD; x.textAlign = 'center'; x.font = letters(800, 96); x.fontStretch = 'condensed'; const k = Math.min(1, 940 / x.measureText(text).width); x.font = letters(800, 96 * k); x.fillText(text, w / 2, 98); x.fillStyle = INK; x.font = letters(500, 38); x.fillText(small, w / 2, 146); });
  const lit = new THREE.MeshBasicMaterial({ map, toneMapped: false, color: new THREE.Color(1.5, 1.5, 1.5) }), boards = [1, -1].map((s) => { const b = mesh(new THREE.PlaneGeometry(1.74, 0.286), lit, 0, high + 0.15, s * 0.092); b.rotation.y = s > 0 ? 0 : Math.PI; return b; });
  const g = group(fuse(legs, beams, ties, rbox(1.78, 0.32, 0.12, 0.01, side.paint.dark, 0, high + 0.15, 0), [-1, 1].map((s) => rbox(0.14, 0.05, 0.26, 0.01, side.paint.concrete, s * wide, 0.02, 0))), ...boards);
  if (!lights) return { g, lamps: [] };
  // five red lamps that light one by one, and go out for the start
  const lamps = Array.from({ length: 5 }, (_, i) => [1, -1].map((s) => { const hood = mesh(new THREE.CylinderGeometry(0.056, 0.056, 0.05, 24), side.paint.dark), face = mesh(new THREE.CircleGeometry(0.044, 24), new THREE.MeshBasicMaterial({ color: '#ff2a1a', toneMapped: false }), 0, 0, 0.027); hood.rotation.x = Math.PI / 2; const one = group(hood, face); one.position.set((i - 2) * 0.17, high - 0.1, s * 0.06); one.rotation.y = s > 0 ? 0 : Math.PI; g.add(one); return face.material; }));
  return { g, lamps };
}

// a big sign on the slope that tells what the next stretch is. Front along z. It is a dark board with lit letters, like the gantries:
// a white one is the brightest thing in the night and takes the eye off the ring
function sign(name, when, figure) {
  const map = picture(1024, 420, (x, w, h) => { x.fillStyle = NIGHT; x.fillRect(0, 0, w, h); x.fillStyle = GOLD; x.fillRect(0, 0, 18, h); x.textAlign = 'left'; x.fontStretch = 'condensed'; x.fillStyle = INK; x.font = letters(800, 124); const k = Math.min(1, 900 / x.measureText(name).width); x.font = letters(800, 124 * k); x.fillText(name, 72, 150); x.font = letters(500, 56); x.fillStyle = '#8fb0a2'; x.fillText(when, 74, 232); x.fillStyle = GOLD; x.font = letters(800, 120); x.fillText(figure, 72, 372); });
  const front = mesh(new THREE.PlaneGeometry(1.5, 0.615), new THREE.MeshBasicMaterial({ map, toneMapped: false }), 0, 0.72, 0.022);
  return group(fuse(rbox(1.56, 0.67, 0.04, 0.012, side.paint.dark, 0, 0.72, 0), [-0.6, 0, 0.6].map((x) => bar(V(x, 0, -0.05), V(x, 0.9, -0.05), 0.02, side.paint.steel)), [-0.6, 0.6].map((x) => bar(V(x, 0.05, -0.4), V(x, 0.75, -0.05), 0.012, side.paint.steel))), front);
}

// short grass, mown in bands
function turf() {
  const [c, x] = canvas(512, 512), random = rng(31);
  x.fillStyle = '#c4c4c4';
  x.fillRect(0, 0, 512, 512);
  const greys = Array.from({ length: 256 }, (_, l) => `rgba(${l},${l},${l},.55)`); // the same text again costs the canvas nothing
  for (let i = 0; i < 26000; i++) { x.fillStyle = greys[Math.floor(120 + random() * 135)]; x.fillRect(random() * 512, random() * 512, 1.5, 3 + random() * 7); }
  x.fillStyle = 'rgba(255,255,255,.14)';
  for (let i = 0; i < 4; i++) x.fillRect(0, i * 128, 512, 64);
  const map = tex(c);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(3, 2.2);
  return map;
}

// the roof of a stand as it is seen from the air: dark standing seam metal with a pale trim, a gold line along the front and a row of skylights.
// The first page's stands have bare pale roofs, which from above are only boxes
function roofing() {
  const { long, rows, high, deep } = side.STAND, wide = long + 0.13, far = 1.17, map = picture(1024, 448, (x, w, h) => {
    x.fillStyle = '#143a2c';
    x.fillRect(0, 0, w, h);
    for (let i = 0; i < w; i += 32) { x.fillStyle = 'rgba(255,255,255,.1)'; x.fillRect(i, 0, 2, h); x.fillStyle = 'rgba(0,0,0,.3)'; x.fillRect(i + 2, 0, 3, h); }
    x.fillStyle = 'rgba(0,0,0,.28)';
    x.fillRect(0, 26, w, 14);
    for (let i = 0; i < 5; i++) { const px = 112 + i * 176; x.fillStyle = '#c9c4b4'; x.fillRect(px - 5, 83, 106, 74); x.fillStyle = '#0b2226'; x.fillRect(px, 88, 96, 64); x.fillStyle = 'rgba(160,220,210,.22)'; x.fillRect(px, 88, 96, 10); }
    x.strokeStyle = WHITE; x.lineWidth = 18; x.strokeRect(9, 9, w - 18, h - 18);
    x.fillStyle = GOLD;
    x.fillRect(18, h - 44, w - 36, 12);
  });
  map.anisotropy = 8;
  const top = rows * high + 0.42 + 0.07 + 0.014, roof = new THREE.PlaneGeometry(wide, far).rotateX(-Math.PI / 2).rotateX(-0.09).translate(0, top, (-rows * deep) / 2 + 0.04);
  return new THREE.Mesh(roof, std('#ffffff', { map, roughness: 0.5, metalness: 0.3 }));
}

// stops: the stretches of the road. place: the chapter's place in the one world, for what the shaders need to know there
export async function createCircuit(stops, { small = false, place }) {
  const g = new THREE.Group(), pitsEnd = stops[0].b, random = rng(21), matrix = new THREE.Matrix4(), turnTo = new THREE.Quaternion(), size = V(1, 1, 1);
  const put = (thing, t, across, up = 0, spin = 0) => { thing.position.copy(beside(t, across, up)); thing.rotation.y = facingOut(t) + spin; g.add(thing); return thing; };
  const every = (built, places) => { const h = herd(built, places.length); places.forEach(({ t, across, up = 0, spin = 0, s = 1, at }, i) => { turnTo.setFromAxisAngle(UP, (at ? 0 : facingOut(t)) + spin); h.put(i, matrix.compose(at || beside(t, across, up), turnTo, size.setScalar(s))); }); h.done(); g.add(h.g); return h; };

  // ---- light ----
  const mastAt = Array.from({ length: 30 }, (_, i) => (i + 0.35) / 30).filter((t) => t > 0.01 && stops.every((s) => Math.abs(t - s.a - 0.016) > 0.007)), across = (t) => (t < pitsEnd ? -1.95 : -1.02), tops = mastAt.map((t) => beside(t, across(t), side.MAST * 0.45)), light = lamplight(tops);
  const heads = mastAt.map((t) => beside(t, across(t) + 0.2, side.MAST + 0.02)), lampsInWorld = { value: Array.from({ length: LAMPS }, (_, i) => (heads[i] || V(0, -999, 0)).clone().applyMatrix4(place)) };
  const lit = (r, gr, b) => (p) => { const l = light(p); return [r * l, gr * l, b * l]; };
  const surface = ({ map, rough }, more) => wet(std('#ffffff', { map, roughnessMap: rough, roughness: 1, vertexColors: true, envMapIntensity: 1.4, ...more }), lampsInWorld);

  // ---- ground and road ----
  const grass = std('#ffffff', { map: turf(), vertexColors: true, roughness: 0.95, side: THREE.DoubleSide }), n = small ? 700 : 1500;
  await breath();
  const ground = (await hill({ light, pitsEnd, small })).map((shape) => new THREE.Mesh(shape, grass));
  g.add(...ground);
  g.add(mesh(new THREE.CircleGeometry(top.r + 0.02, 64).rotateX(-Math.PI / 2), std('#cfcabb', { roughness: 0.35, map: picture(512, 512, (x, w) => { for (let i = 0; i < 16; i++) for (let j = 0; j < 16; j++) { x.fillStyle = (i + j) % 2 ? '#e9e6dc' : '#16211e'; x.fillRect((i * w) / 16, (j * w) / 16, w / 16, w / 16); } }) }), 0, top.y + 0.004, 0));
  // the land round the hill, fading into the night
  const land = picture(512, 512, (x, w) => { const fall = x.createRadialGradient(w / 2, w / 2, w * 0.16, w / 2, w / 2, w / 2); fall.addColorStop(0, '#175a3d'); fall.addColorStop(0.45, 'rgba(16,68,48,.92)'); fall.addColorStop(1, 'rgba(12,50,37,0)'); x.fillStyle = fall; x.fillRect(0, 0, w, w); });
  g.add(mesh(new THREE.CircleGeometry(36, 72).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: land, transparent: true, depthWrite: false }), 0, FOOT - 0.02, 0));

  await breath();
  const worn = wear(small);
  await breath();
  const plain = asphalt('#2b3331', WHITE, worn), last = asphalt('#7a6418', '#fff6cf', worn), roads = [];
  for (const [i, s] of stops.entries()) { await breath(); const from = i ? s.a : -0.05, road = new THREE.Mesh(strip({ from, to: s.b, n: Math.ceil((s.b - from) * n), across: 6, along: 34, edge: flat(HALF, -HALF), color: lit(1, 1, 1) }), surface(i === stops.length - 1 ? last : plain)); roads.push(road); g.add(road); }
  await breath();
  // the pit lane beside the first stretch, with its painted boxes
  const boxes = picture(256, 512, (x, w, h) => { x.fillStyle = '#3a4340'; x.fillRect(0, 0, w, h); x.fillStyle = WHITE; x.fillRect(0, 0, 8, h); x.fillRect(w - 90, 0, 6, h); x.strokeStyle = GOLD; x.lineWidth = 7; x.strokeRect(w - 80, 40, 74, h - 80); });
  boxes.wrapS = boxes.wrapT = THREE.RepeatWrapping;
  const lane = new THREE.Mesh(strip({ from: 0.004, to: pitsEnd - 0.012, n: 160, across: 3, along: 125, edge: flat(PIT.to, PIT.from, 0.006), color: lit(1, 1, 1) }), wet(std('#ffffff', { map: boxes, vertexColors: true, roughness: 0.34, envMapIntensity: 1.2 }), lampsInWorld));
  roads.push(lane);
  g.add(lane);

  // rubber left behind where cars brake for a bend and slide out of it
  const rubber = new THREE.MeshBasicMaterial({ color: '#050706', transparent: true, opacity: 0.5, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }), marks = [];
  for (let i = 0; i < (small ? 20 : 44); i++) { const from = random() * 0.96, long = 0.006 + random() * 0.02, start = (random() - 0.5) * 0.7, slide = (random() - 0.5) * 0.55, way = (t) => { const k = (t - from) / long; return clamp(start + slide * k * k, -0.5, 0.5); }; for (const wheel of [-0.085, 0.085]) marks.push(new THREE.Mesh(strip({ from, to: from + long, n: 14, edge: (t, k) => beside(t, way(t) + wheel + lerp(0.018, -0.018, k), 0.006) }), rubber)); }
  await breath();
  g.add(fuse(marks));
  await breath();

  // ---- kerbs, rails and walls ----
  const kerb = rbox(0.115, 0.036, 0.15, 0.008, std('#ffffff', { roughness: 0.3 })).geometry, blocks = [];
  for (let i = 0; i < 980; i++) { const t = i / 980, b = bend(t), { at, out } = frameAt(t); if (Math.abs(b) < 0.25) continue; const where = at.addScaledVector(out, (b > 0 ? 1 : -1) * (HALF + 0.045)), l = Math.min(1.3, light(where)), c = new THREE.Color(i % 2 ? RED : WHITE).multiplyScalar(0.25 + l * 0.6); blocks.push({ x: where.x, y: where.y + 0.006, z: where.z, ry: facingOut(t) + Math.PI / 2, c }); }
  g.add(many(kerb, std('#ffffff', { roughness: 0.3, clearcoat: 0.6 }), blocks));
  await breath();
  const rail = metal('#b9c1c4', 0.3, { side: THREE.DoubleSide });
  for (const [low, high] of [[0.045, 0.08], [0.095, 0.13]]) { await breath(); g.add(new THREE.Mesh(strip({ from: -0.05, to: 1, n, edge: standing(HALF + 0.24, low, high) }), rail)); }
  await breath();
  g.add(many(new THREE.BoxGeometry(0.014, 0.16, 0.02), rail, Array.from({ length: 420 }, (_, i) => { const p = beside(i / 420, HALF + 0.255, 0.05); return { x: p.x, y: p.y, z: p.z, ry: facingOut(i / 420) }; })));
  await breath();
  // a wall with a painted stripe on the hill side, broken where the pits are
  g.add(new THREE.Mesh(strip({ from: pitsEnd, to: 1, n, edge: standing(-HALF - 0.2, -0.02, 0.1), color: (p, t) => { const l = 0.35 + light(p) * 0.6, stripe = Math.floor(t * 260) % 8 === 0; return stripe ? [0.72 * l, 0.12 * l, 0.07 * l] : [0.82 * l, 0.8 * l, 0.72 * l]; } }), std('#ffffff', { vertexColors: true, side: THREE.DoubleSide, roughness: 0.6 })));
  g.add(new THREE.Mesh(strip({ from: 0.012, to: pitsEnd - 0.02, n: 120, edge: standing(-HALF - 0.12, -0.02, 0.09) }), side.paint.white));

  await breath();
  const stacks = [];
  for (let i = 0; i < 520; i++) { const t = i / 520; if (bend(t) > -0.72) continue; for (let k = 0; k < 3; k++) stacks.push({ t, across: HALF + 0.36, up: 0.0 + k * 0.046, c: i % 6 < 3 ? '#e9e6dc' : i % 12 < 6 ? '#c9402b' : '#1b2422' }); }
  const tyres = every(side.tyre(), stacks), color = new THREE.Color();
  tyres.g.children.forEach((one) => stacks.forEach((s, i) => one.setColorAt(i, color.set(s.c))));

  await breath();
  // ---- what stands beside it ----
  every(side.mast(), mastAt.map((t) => ({ t, across: across(t), up: -0.03 })));
  const beams = every(side.beam(), mastAt.map((t) => ({ t, across: across(t) + 0.1, up: side.MAST + 0.05 })));
  beams.g.children.forEach((b) => { b.renderOrder = 5; });

  await breath();
  const clear = (t, room) => stops.every((s) => Math.abs(t - s.a - 0.012) > room), standAt = Array.from({ length: 34 }, (_, i) => pitsEnd + 0.02 + i * 0.026).filter((t, i) => t < 0.95 && i % 3 !== 1 && clear(t, 0.02)), seats = [];
  every(side.stand(), standAt.map((t) => ({ t, across: -0.98, up: 0.02 })));
  every(roofing(), standAt.map((t) => ({ t, across: -0.98, up: 0.02 })));
  for (const t of standAt) { const ry = facingOut(t), at = beside(t, -0.98, 0.02), { long, rows, deep, high } = side.STAND; for (let r = 0; r < rows; r++) for (let i = 0; i < 26; i++) if (random() < (small ? 0.4 : 0.6)) { const x = ((i - 12.5) * long) / 27.2, z = -r * deep - 0.03; seats.push([at.x + Math.cos(ry) * x + Math.sin(ry) * z, at.y + (r + 1) * high, at.z - Math.sin(ry) * x + Math.cos(ry) * z, ry]); } }
  await breath();
  const people = side.crowd(seats);
  g.add(people.g);
  // seen from the road these are a few pixels each: the first page's round shapes cost four times the triangles for nothing
  people.g.children[1].geometry = new THREE.IcosahedronGeometry(0.018, 0).translate(0, 0.082, 0);
  g.traverse((o) => { if (o.isInstancedMesh && o.geometry.userData.box) o.geometry = new THREE.BoxGeometry(...o.geometry.userData.box); });

  await breath();
  const doors = Math.floor(((pitsEnd - 0.05) * 124) / 0.95), garages = [];
  for (let i = 0; i < doors; i++) {
    const one = group(side.garage(i)), t = 0.02 + ((pitsEnd - 0.05) * i) / doors;
    one.position.copy(beside(t, PIT.from - 0.12, -0.02));
    one.rotation.y = facingOut(t);
    garages.push(one);
    await breath();
  }
  await breath();
  g.add(fuse(garages));
  await breath();

  const gantries = [];
  for (const [i, s] of stops.slice(1).entries()) { await breath(); const one = gantry(s.name, s.since, { lights: i === 0 }), { ahead } = frameAt(s.a); one.g.position.copy(beside(s.a, 0, 0)); one.g.rotation.y = Math.atan2(-ahead.x, -ahead.z); g.add(one.g); gantries.push(one); }
  for (const [i, s] of stops.entries()) { await breath(); put(sign(s.name, s.since || s.when, s.fig), i ? s.a + 0.016 : 0.008, i ? -1.1 : -2.3, i ? 0.05 : 0.5); }
  await breath();
  const prize = side.podium();
  prize.position.set(0, top.y, 0);
  g.add(prize);

  await breath();
  // trees on the slopes and round the foot of the hill, never on the track
  const woods = [[], []];
  for (let i = 0; i < (small ? 420 : 1100); i++) {
    const t = random(), k = random(), s = 0.7 + random() * 0.8, kind = random() < 0.62 ? 1 : 0;
    if (i % 3 === 0) { const a = random() * 6.283, r = 14.6 + random() * random() * 13; woods[kind].push({ at: V(Math.cos(a) * r, FOOT - 0.02, Math.sin(a) * r), spin: random() * 6, s: s * 1.5 }); continue; }
    if (t > 1 - LAP || t < pitsEnd - 0.02 || standAt.some((q) => Math.abs(q - t) < 0.0125) || !clear(t, 0.014)) continue;
    const from = beside(t, -shelf(t, pitsEnd) - 0.12), to = beside(t + LAP, 1.25), p = from.lerp(to, k);
    p.y = lerp(beside(t, 0).y, beside(t + LAP, 0).y, k * k * (3 - 2 * k)) - 0.06;
    woods[kind].push({ at: p, spin: random() * 6, s: s * 0.85 });
  }
  await breath();
  woods.forEach((list, kind) => every(side.tree(kind), list));
  await breath();

  const { ring } = createRing({ small }), glow = new THREE.PointLight('#ffcf7a', GLOW, 4.2, 1.5), basis = new THREE.Matrix4(), level = V();
  // what the pointer has to meet to touch the ring: the whole ball it fills, however it is turned. It is never drawn
  const reach = new THREE.Mesh(new THREE.SphereGeometry(RADIUS, 12, 8), new THREE.MeshBasicMaterial({ visible: false }));
  g.add(ring, glow, reach);
  for (const o of [...roads, ...ground]) o.receiveShadow = true;

  return {
    g, ring, heads, reach,
    // rolls the ring to t and moves everything that lives. lean: how far it tips toward the pointer. spun: how far a push has turned it on. warm: 0 to 1, how much it glows under the pointer
    set(t, time, { lean = 0, spun = 0, warm = 0 } = {}) {
      const { at, ahead, out } = frameAt(t);
      ring.position.copy(at).y += RADIUS;
      reach.position.copy(ring.position);
      ring.quaternion.setFromRotationMatrix(basis.makeBasis(ahead, level.copy(UP).addScaledVector(ahead, -ahead.y).normalize(), out));
      ring.rotateY(lean);
      ring.rotateZ((-t * 124) / 0.36 - spun);
      glow.position.copy(ring.position).y += 0.15;
      glow.intensity = GLOW * (1 + 0.9 * warm);
      people.clock.value = time;
      // the lamps come on one by one before the start, then go out together
      const start = stops[1].a, count = seg(t, start - 0.05, start - 0.012) * 5, off = t > start - 0.004;
      gantries[0].lamps.forEach((faces, i) => faces.forEach((m) => m.color.set('#ff2a1a').multiplyScalar(!off && count > i + 0.5 ? 4 : 0.12)));
    },
  };
}
