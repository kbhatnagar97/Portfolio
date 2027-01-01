// What is inside a robot, built in code and fitted to whichever one is opened: frame ribs, cable looms, a motor and cells at the back, a circuit board
// with lit traces and its parts, a clockwork that ticks, a fan, actuators in the forearms, the sprung rails the pack slides on.
// All measures are the model's own (about a metre to one).
import * as THREE from 'three';
import { breath } from '../../../lib/breath.js';
import { WINDOW } from './body.js';
import { box, cable, fuse, metal, paint, piece, ring, rod, spring } from './parts.js';
import { createMovement } from './movement.js';
import { rng } from '../../engine/clock.js';

const [CX, CY] = WINDOW.at;
const GOLD = '#b98a3c', STEEL = '#aab0b8', DARK = '#1c1f24', BRASS = '#c9a24d', COPPER = '#b8672a';
const LOOMS = ['#c8372d', '#e0b02c', '#2a6fd6', '#e9e6df', '#1b1d21', '#2f9d5b'];
export const ARM = [0.966, -0.027, 0.258]; // the way a forearm points, for the left arm. The right one is its mirror
const HALF_PI = Math.PI / 2;
const BEAM = 0.046; // how far forward the beam across the shoulders lies
const REST = { board: 0.012, gears: 0.092, fan: 0.045 }, OUT = { board: 0.2, gears: 0.25, fan: 0.42 }; // where each layer lies when the chest is shut, and how far it comes out

// the board: its picture, and the same traces alone to light up
function paintBoard(labels, seed) {
  const W = 1024, H = 1280, U = 2, make = () => { const c = Object.assign(document.createElement('canvas'), { width: W, height: H }); return [c, c.getContext('2d')]; }, [face, x] = make(), [glow, g] = make(), random = rng(seed);
  x.fillStyle = '#0c2430'; x.fillRect(0, 0, W, H);
  g.fillStyle = '#000'; g.fillRect(0, 0, W, H);
  x.scale(U, U); g.scale(U, U);
  const chips = [[70, 80, 150, 110], [300, 70, 130, 130], [90, 300, 110, 150], [280, 320, 170, 100], [200, 500, 150, 90]];
  // traces run square from chip to chip
  for (const [ctx, color, wide] of [[x, '#c79a45', 5], [g, '#ffd27a', 4]]) {
    const r = rng(seed + 1);
    ctx.strokeStyle = color; ctx.lineWidth = wide; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    for (let i = 0; i < 26; i++) {
      const a = chips[Math.floor(r() * chips.length)], b = chips[Math.floor(r() * chips.length)], x0 = a[0] + r() * a[2], y0 = a[1] + r() * a[3], x1 = b[0] + r() * b[2], y1 = b[1] + r() * b[3], bend = 20 + r() * 40;
      ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x0, y0 + bend); ctx.lineTo(x1 - bend, y0 + bend); ctx.lineTo(x1 - bend, y1); ctx.lineTo(x1, y1); ctx.stroke();
      ctx.fillStyle = color; ctx.beginPath(); ctx.arc(x1 - bend, y0 + bend, wide * 1.3, 0, 7); ctx.fill();
    }
  }
  chips.forEach(([cx, cy, w, h], i) => {
    x.fillStyle = '#c9ccd0'; for (let p = 8; p < w - 4; p += 12) { x.fillRect(cx + p, cy - 7, 6, h + 14); } for (let p = 8; p < h - 4; p += 12) x.fillRect(cx - 7, cy + p, w + 14, 6);
    x.fillStyle = '#15171b'; x.beginPath(); x.roundRect(cx, cy, w, h, 6); x.fill();
    x.fillStyle = '#8f959d'; x.font = '500 15px "JetBrains Mono", monospace'; x.fillText((labels[i] || '').toUpperCase(), cx + 8, cy + h / 2 + 5, w - 14);
    x.beginPath(); x.arc(cx + 10, cy + 10, 3, 0, 7); x.fill();
  });
  for (let i = 0; i < 14; i++) { const lx = 30 + random() * (W / U - 60), ly = 30 + random() * (H / U - 60), on = ['#63f0a0', '#ffb347', '#6ab8ff'][i % 3]; x.fillStyle = '#e6e8ea'; x.fillRect(lx - 5, ly - 3, 10, 6); g.fillStyle = on; g.beginPath(); g.arc(lx, ly, 5, 0, 7); g.fill(); }
  x.strokeStyle = '#d7dadd'; x.lineWidth = 2; x.strokeRect(8, 8, W / U - 16, H / U - 16);
  for (const [sx, sy] of [[22, 22], [W / U - 22, 22], [22, H / U - 22], [W / U - 22, H / U - 22]]) { x.fillStyle = '#c79a45'; x.beginPath(); x.arc(sx, sy, 10, 0, 7); x.fill(); x.fillStyle = '#0c2430'; x.beginPath(); x.arc(sx, sy, 4, 0, 7); x.fill(); }
  return [face, glow];
}

// from a place in the board's picture to the board itself
const onBoard = (px, py) => [(px / 512 - 0.5) * 0.2, (0.5 - py / 640) * 0.25];

// what stands on the board: a heat sink, a row of capacitors, two wound coils, a crystal and a row of pins
function boardParts() {
  const parts = [], [hx, hy] = onBoard(365, 135);
  parts.push(piece(box(0.05, 0.05, 0.003, 0.001), '#2a2d33', [hx, hy, 0.003]));
  for (let i = 0; i < 9; i++) parts.push(piece(box(0.048, 0.0026, 0.016, 0.0006), '#8d939b', [hx, hy - 0.022 + i * 0.0055, 0.012]));
  for (let i = 0; i < 6; i++) { const [x, y] = onBoard(52 + i * 40, 250); parts.push(piece(rod(0.0072, 0.02, 20), i % 2 ? '#1d3557' : '#16181c', [x, y, 0.011], [HALF_PI, 0, 0]), piece(rod(0.0066, 0.0012, 20), '#c9ccd0', [x, y, 0.0215], [HALF_PI, 0, 0]), piece(box(0.012, 0.0012, 0.0006, 0.0002), '#16181c', [x, y, 0.0222], [0, 0, i]));}
  for (const px of [62, 136]) { const [x, y] = onBoard(px, 548); parts.push(piece(ring(0.011, 0.0048, 30), COPPER, [x, y, 0.0056]), piece(rod(0.0045, 0.008, 12), '#2a2d33', [x, y, 0.004], [HALF_PI, 0, 0])); }
  const [qx, qy] = onBoard(474, 262);
  parts.push(piece(box(0.008, 0.02, 0.006, 0.002), '#c9ccd0', [qx, qy, 0.004]));
  for (let i = 0; i < 8; i++) { const [x, y] = onBoard(486, 446 + i * 21); parts.push(piece(rod(0.0011, 0.012, 6), GOLD, [x, y, 0.007], [HALF_PI, 0, 0])); }
  const [rx, ry] = onBoard(486, 520);
  parts.push(piece(box(0.007, 0.068, 0.004, 0.001), '#16181c', [rx, ry, 0.002]));
  return parts;
}

// the plate on the clockwork that says whose it is
function paintPlate(canvas, lines) {
  const x = canvas.getContext('2d'), { width: W, height: H } = canvas;
  x.fillStyle = '#14171c'; x.fillRect(0, 0, W, H);
  x.strokeStyle = '#d9b566'; x.lineWidth = 4; x.strokeRect(6, 6, W - 12, H - 12);
  x.fillStyle = '#e6c477'; x.textBaseline = 'alphabetic';
  x.font = '700 40px Archivo, system-ui, sans-serif'; x.fillText(lines[0] || '', 20, 54, W - 40);
  x.font = '500 26px "JetBrains Mono", monospace'; x.fillText(lines[1] || '', 20, 96, W - 40);
}

export async function createInside() {
  const steel = metal(), color = paint(), time = { value: 0 }, random = rng(21);
  const mesh = (pieces, material) => new THREE.Mesh(fuse(pieces), material);

  // ---- fixed in the chest: back wall, ribs, spars, looms, lamps ----
  const fixed = [piece(box(0.4, 0.46, 0.012, 0.004), DARK, [CX, CY, -0.085])];
  for (const y of [-0.17, -0.06, 0.06, 0.17]) fixed.push(piece(box(0.4, 0.022, 0.05, 0.006), GOLD, [CX, CY + y, -0.055]));
  for (const x of [-0.175, 0.175]) fixed.push(piece(box(0.018, 0.44, 0.16, 0.005), GOLD, [x, CY, 0.0]));
  for (const x of [-0.12, 0.12]) for (const y of [-0.17, 0.17]) fixed.push(piece(rod(0.007, 0.012, 6), STEEL, [x, CY + y, -0.026], [HALF_PI, 0, 0]));
  // two actuators under the neck
  for (const x of [-0.07, 0.07]) fixed.push(piece(rod(0.022, 0.11), DARK, [x, CY + 0.13, -0.02], [0, 0, HALF_PI * 0.2 * Math.sign(x)]), piece(rod(0.009, 0.1), STEEL, [x * 1.25, CY + 0.2, -0.02], [0, 0, HALF_PI * 0.2 * Math.sign(x)]), piece(ring(0.023, 0.004), BRASS, [x, CY + 0.075, -0.02], [HALF_PI, 0, 0]));
  await breath();
  const looms = [];
  LOOMS.forEach((tint, i) => {
    const x = -0.15 + i * 0.012, sway = (random() - 0.5) * 0.03;
    looms.push(piece(cable([[x, CY - 0.2, -0.05], [x + sway, CY - 0.08, -0.025 + i * 0.004], [x - sway, CY + 0.06, -0.03], [x + 0.03 + i * 0.012, CY + 0.17, -0.04], [0.02 + i * 0.008 - 0.03, CY + 0.24, -0.05]], 0.0046), tint));
  });
  for (const y of [-0.12, 0.0, 0.11]) looms.push(piece(box(0.09, 0.008, 0.016, 0.002), '#101114', [-0.118, CY + y, -0.028]));
  LOOMS.slice(0, 4).forEach((tint, i) => looms.push(piece(cable([[0.15, CY - 0.19 + i * 0.012, -0.05], [0.13, CY - 0.1, -0.03 + i * 0.006], [0.15 - i * 0.01, CY + 0.02, -0.045], [0.165, CY + 0.12 + i * 0.01, -0.05]], 0.004), tint)));
  // behind the board a motor with its windings, behind the fan a row of cells, behind the clockwork two springs and a tank
  fixed.push(piece(ring(0.062, 0.008, 40), DARK, [-0.05, CY - 0.01, -0.07]), piece(rod(0.03, 0.03, 28), STEEL, [-0.05, CY - 0.01, -0.062], [HALF_PI, 0, 0]), piece(rod(0.012, 0.04, 16), BRASS, [-0.05, CY - 0.01, -0.055], [HALF_PI, 0, 0]));
  for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; looms.push(piece(rod(0.0125, 0.024, 14), COPPER, [-0.05 + Math.cos(a) * 0.046, CY - 0.01 + Math.sin(a) * 0.046, -0.066], [HALF_PI, 0, 0])); }
  for (let i = 0; i < 4; i++) { const x = 0.05 + i * 0.031; looms.push(piece(rod(0.0145, 0.1, 20), LOOMS[5], [x, CY - 0.125, -0.05])); fixed.push(piece(rod(0.0148, 0.012, 20), STEEL, [x, CY - 0.071, -0.05]), piece(rod(0.006, 0.006, 12), STEEL, [x, CY - 0.063, -0.05]), piece(rod(0.0148, 0.008, 20), DARK, [x, CY - 0.178, -0.05])); }
  // a beam across the shoulders hides the roots of the arms. On it, behind the clockwork, two springs and a tank
  fixed.push(piece(box(0.37, 0.15, 0.008, 0.003), '#2a2e35', [CX, CY + 0.135, BEAM]));
  for (const x of [-0.15, -0.05, 0.05, 0.15]) fixed.push(piece(rod(0.005, 0.004, 10), STEEL, [x, CY + 0.07, BEAM + 0.005], [HALF_PI, 0, 0]));
  for (const x of [0.058, 0.138]) fixed.push(piece(spring(0.0105, 0.1, 9), STEEL, [x, CY + 0.12, BEAM + 0.017]), piece(rod(0.0035, 0.12, 8), DARK, [x, CY + 0.12, BEAM + 0.017]), piece(rod(0.013, 0.006, 16), BRASS, [x, CY + 0.173, BEAM + 0.017]), piece(rod(0.013, 0.006, 16), BRASS, [x, CY + 0.067, BEAM + 0.017]));
  fixed.push(piece(rod(0.014, 0.085, 24), BRASS, [0.098, CY + 0.12, BEAM + 0.018]), piece(new THREE.SphereGeometry(0.014, 20, 10), BRASS, [0.098, CY + 0.1625, BEAM + 0.018]), piece(ring(0.0145, 0.002, 24), STEEL, [0.098, CY + 0.095, BEAM + 0.018], [HALF_PI, 0, 0]), piece(ring(0.0145, 0.002, 24), STEEL, [0.098, CY + 0.145, BEAM + 0.018], [HALF_PI, 0, 0]));
  for (const x of [-0.13, -0.09, -0.05]) fixed.push(piece(box(0.028, 0.1, 0.004, 0.0015), '#14171c', [x, CY + 0.13, BEAM + 0.006]), ...[0, 1, 2, 3, 4, 5].map((i) => piece(box(0.022, 0.004, 0.005, 0.001), i % 2 ? STEEL : GOLD, [x, CY + 0.09 + i * 0.016, BEAM + 0.009])));
  await breath();
  const chest = new THREE.Group().add(mesh(fixed, steel), mesh(looms, color));
  await breath();

  // ---- layers that come forward out of the chest: the board, the gears, the fan ----
  let pictures = paintBoard([], 3);
  const face = new THREE.CanvasTexture(pictures[0]), glow = new THREE.CanvasTexture(pictures[1]);
  face.colorSpace = glow.colorSpace = THREE.SRGBColorSpace; face.anisotropy = glow.anisotropy = 8;
  const boardMaterial = new THREE.MeshStandardMaterial({ map: face, emissiveMap: glow, emissive: '#ffffff', emissiveIntensity: 2.4, roughness: 0.42, metalness: 0.25 });
  // light runs along the traces
  boardMaterial.onBeforeCompile = (s) => { s.uniforms.time = time; s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float time;').replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance *= 0.18 + 1.5 * smoothstep(0.55, 1.0, sin((vMapUv.x * 2.0 + vMapUv.y * 3.0) * 6.2832 - time * 2.0) * 0.5 + 0.5);'); };
  const board = new THREE.Group().add(new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.25), boardMaterial), mesh([piece(box(0.208, 0.258, 0.006, 0.002), '#0a1a22', [0, 0, -0.004]), ...[[-0.09, 0.115], [0.09, 0.115], [-0.09, -0.115], [0.09, -0.115]].map(([x, y]) => piece(rod(0.005, 0.03, 6), STEEL, [x, y, -0.014], [HALF_PI, 0, 0])), piece(box(0.03, 0.05, 0.012, 0.003), '#2d3138', [-0.06, -0.02, 0.006]), ...boardParts()], steel));
  board.position.set(-0.052, CY - 0.01, REST.board);

  await breath();
  const movement = await createMovement(), gears = movement.group, plateCanvas = Object.assign(document.createElement('canvas'), { width: 320, height: 120 }), plateMap = new THREE.CanvasTexture(plateCanvas);
  plateMap.colorSpace = THREE.SRGBColorSpace; plateMap.anisotropy = 8;
  const plate = new THREE.Mesh(new THREE.PlaneGeometry(0.04, 0.015), new THREE.MeshStandardMaterial({ map: plateMap, roughness: 0.4, metalness: 0.6 }));
  plate.position.set(0.04, 0.071, 0.0004);
  gears.add(plate);
  gears.position.set(0.098, CY + 0.1, REST.gears);

  const blades = [];
  for (let i = 0; i < 7; i++) { const a = (i / 7) * Math.PI * 2; blades.push(piece(box(0.036, 0.016, 0.002, 0.0008), '#2a2d33', [Math.cos(a) * 0.03, Math.sin(a) * 0.03, 0], [0.5, 0, a])); }
  await breath();
  const rotor = mesh([...blades, piece(rod(0.014, 0.014, 16), DARK, [0, 0, 0], [HALF_PI, 0, 0]), piece(rod(0.006, 0.016, 12), BRASS, [0, 0, 0.001], [HALF_PI, 0, 0])], steel);
  const fan = new THREE.Group().add(mesh([piece(ring(0.054, 0.005), DARK), piece(box(0.125, 0.125, 0.004, 0.002), '#33373e', [0, 0, -0.012]), ...[0, 1, 2, 3].map((i) => piece(box(0.11, 0.004, 0.003, 0.001), STEEL, [0, 0, 0.011], [0, 0, i * HALF_PI * 0.5])), ...[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([x, y]) => piece(rod(0.004, 0.03, 6), STEEL, [x * 0.054, y * 0.054, -0.002], [HALF_PI, 0, 0]))], steel), rotor);
  fan.position.set(0.098, CY - 0.125, REST.fan);
  chest.add(board, gears, fan);
  const lamp = new THREE.PointLight('#ffe9c8', 0, 1.6, 1.8);
  lamp.position.set(CX, CY, 0.12);
  chest.add(lamp);

  await breath();
  // ---- on the pack: the rails it slides out on. In the neck: the post the head lifts on. In each forearm: the core the shell slides off ----
  const rails = mesh([...[-1, 1].flatMap((s) => [piece(rod(0.008, 0.26), STEEL, [s * 0.2, CY + 0.07, -0.05], [HALF_PI, 0, 0]), piece(spring(0.0135, 0.13, 10), BRASS, [s * 0.2, CY + 0.07, -0.1], [HALF_PI, 0, 0]), piece(spring(0.0135, 0.13, 10), BRASS, [s * 0.2, CY - 0.13, -0.1], [HALF_PI, 0, 0]), piece(box(0.03, 0.03, 0.04, 0.006), DARK, [s * 0.2, CY + 0.07, 0.06]), piece(rod(0.008, 0.26), STEEL, [s * 0.2, CY - 0.13, -0.05], [HALF_PI, 0, 0])]), piece(cable([[0, CY, -0.17], [0.03, CY - 0.02, -0.09], [-0.02, CY + 0.01, -0.02], [0, CY, 0.04]], 0.007), '#101114')], steel);
  await breath();
  const post = mesh([piece(rod(0.014, 0.26), STEEL, [0, 2.2, 0.025]), piece(rod(0.022, 0.03), DARK, [0, 2.1, 0.025]), ...Array.from({ length: 9 }, (_, i) => piece(ring(0.02, 0.0032, 16), i % 2 ? '#e0b02c' : '#1b1d21', [0, 2.125 + i * 0.022, 0.025], [HALF_PI, 0, 0]))], steel);
  const cores = [1, -1].map((way) => {
    const at = (k, off = [0, 0, 0]) => [way * (0.64 + ARM[0] * k + off[0]), 1.8335 + ARM[1] * k + off[1], 0.1244 + ARM[2] * k + off[2]], turn = [0, -way * Math.atan2(ARM[2], ARM[0]), HALF_PI * way], pieces = [piece(rod(0.024, 0.3), DARK, at(0.2), turn), piece(rod(0.03, 0.02), BRASS, at(0.06), turn), piece(rod(0.03, 0.014), BRASS, at(0.3), turn)];
    for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2, off = [0, Math.cos(a) * 0.034, Math.sin(a) * 0.034]; pieces.push(piece(rod(0.0055, 0.27, 8), i % 2 ? STEEL : GOLD, at(0.2, off), turn)); }
    return mesh(pieces, steel);
  });
  // quarter turn latches on the cover, where the paint shows them
  await breath();
  const latches = [0.16, 0.5, 0.84].map((k) => { const l = mesh([piece(rod(0.0125, 0.008, 20), STEEL, [0, 0, 0], [HALF_PI, 0, 0]), piece(box(0.022, 0.0045, 0.006, 0.001), DARK, [0, 0, 0.004])], steel); l.position.set(CX - WINDOW.half[0] - 0.02 + 0.0166, CY + WINDOW.half[1] + 0.02 - k * (WINDOW.half[1] * 2 + 0.04), 0.146); return l; });

  const groups = { torso: chest, pack: rails, neckPitch: post, elbowL: cores[0], elbowR: cores[1], cover: new THREE.Group().add(...latches) }, holders = {};
  for (const [name, thing] of Object.entries(groups)) { holders[name] = new THREE.Group().add(thing); thing.traverse((o) => { if (o.isMesh) o.castShadow = o.receiveShadow = true; }); }
  let spin = 0;

  return {
    board, fan, gears, latches, lamp,
    // fit it into another robot, and print that robot's steps on the board
    fit(robot, labels, seed, lines = []) {
      for (const [name, holder] of Object.entries(holders)) robot.fix(name, holder);
      paintPlate(plateCanvas, lines);
      plateMap.needsUpdate = true;
      pictures = paintBoard(labels, seed);
      face.image = pictures[0]; glow.image = pictures[1]; face.needsUpdate = glow.needsUpdate = true;
    },
    show(on) { for (const holder of Object.values(holders)) holder.visible = on; },
    // out: 0..1 how far the layers have come forward. latch: 0..1 how far the latches are turned. Gives back the fan's turns a minute and the clockwork's ticks a second
    set(t, dt, { out, latch, power }) {
      time.value = t;
      const speed = 5 + 9 * power; // turns a second
      spin += dt * speed;
      rotor.rotation.z = spin * Math.PI * 2;
      const ticks = movement.set(dt, power);
      board.position.z = REST.board + out * OUT.board;
      gears.position.z = REST.gears + out * OUT.gears;
      fan.position.z = REST.fan + out * OUT.fan;
      for (const l of latches) l.rotation.z = latch * HALF_PI;
      lamp.intensity = power * 0.5;
      return [speed * 60, ticks];
    },
  };
}
