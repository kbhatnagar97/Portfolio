// The little theatre that stands up from the coin once it lies flat: the day's film on one clean screen, the question on strips of paper tape,
// and the show's cut-paper presenter holding out a coin. Everything is paper with a white cut edge, as the show draws its cartoons.
import * as THREE from 'three';
import { createScreen } from '../../engine/screen.js';
import { clamp, seg, swing } from '../../engine/clock.js';

const PAPER = { cream: '#f7e7c4', yellow: '#f2b63d', red: '#e2513a', teal: '#2f8f83', deep: '#1f4f6b', skin: '#ffd2a3', ink: '#2a1d18', edge: '#fffaf0' }; // the show's own paper colors, from lib/machines/twocents.js
export const QUESTION = ['Would', 'you', 'take it?']; // the question the old theatre played
const SCREEN = 3.3; // how tall the film stands: it is what this theatre is for, so it is far larger than the man beside it

const drawing = (w, h, draw) => {
  const canvas = Object.assign(document.createElement('canvas'), { width: w, height: h }), x = canvas.getContext('2d');
  draw(x, w, h);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  return map;
};
// a sheet of paper cut to the shape that is drawn on it
const cutout = (map, wide, high) => {
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(wide, high), new THREE.MeshStandardMaterial({ map, alphaTest: 0.5, roughness: 0.94, side: THREE.DoubleSide }));
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
};
// every shape is drawn twice: once fatter in white, so the cut leaves a white edge around it
const cut = (x, edge, shapes) => {
  x.lineJoin = x.lineCap = 'round';
  for (const [, path] of shapes) { x.fillStyle = x.strokeStyle = PAPER.edge; x.lineWidth = edge * 2; x.stroke(path); x.fill(path); }
  for (const [color, path] of shapes) { x.fillStyle = color; x.fill(path); }
};

// a strip of torn tape with one word on it
function tape(word, { lit = false, px = 150 } = {}) {
  const probe = document.createElement('canvas').getContext('2d'), font = `800 ${px}px Archivo, system-ui, sans-serif`;
  probe.font = font;
  const w = Math.ceil(probe.measureText(word).width + px * 1.1), h = Math.ceil(px * 1.5);
  const map = drawing(w, h, (x) => {
    const strip = new Path2D(), teeth = 9, top = h * 0.12, low = h * 0.88, dent = px * 0.09;
    strip.moveTo(px * 0.18, top);
    strip.lineTo(w - px * 0.18, top);
    for (let i = 1; i <= teeth; i++) strip.lineTo(w - px * 0.18 - (i % 2 ? dent : 0), top + ((low - top) * i) / teeth);
    strip.lineTo(px * 0.18, low);
    for (let i = teeth - 1; i >= 0; i--) strip.lineTo(px * 0.18 + (i % 2 ? dent : 0), top + ((low - top) * i) / teeth);
    x.fillStyle = PAPER.cream;
    x.fill(strip);
    if (lit) { x.fillStyle = PAPER.yellow; x.fillRect(px * 0.42, h * 0.24, w - px * 0.84, h * 0.52); }
    x.fillStyle = PAPER.ink;
    x.font = font;
    x.textAlign = 'center';
    x.textBaseline = 'alphabetic';
    x.fillText(word, w / 2, h * 0.5 + px * 0.36);
  });
  const high = 0.34, mesh = cutout(map, (high * w) / h, high);
  return { mesh, wide: (high * w) / h, high };
}

// the presenter, from the old theatre: round head, a sweep of hair, red coat, yellow tie
function presenter() {
  const body = drawing(420, 640, (x) => {
    x.translate(210, 600);
    x.scale(600, -600); // he is drawn about 1 tall, feet at 0, y up
    const p = (draw) => { const path = new Path2D(); draw(path); return path; }, round = (cx, cy, r) => p((q) => q.arc(cx, cy, r, 0, 7));
    const box = (cx, cy, w, h, r) => p((q) => q.roundRect(cx - w / 2, cy - h / 2, w, h, r));
    cut(x, 0.012, [
      [PAPER.deep, box(-0.05, 0.11, 0.06, 0.22, 0.027)], [PAPER.deep, box(0.05, 0.11, 0.06, 0.22, 0.027)], [PAPER.ink, box(-0.058, 0.012, 0.085, 0.03, 0.014)], [PAPER.ink, box(0.058, 0.012, 0.085, 0.03, 0.014)],
      [PAPER.red, p((q) => { q.moveTo(-0.13, 0.19); q.lineTo(0.13, 0.19); q.quadraticCurveTo(0.125, 0.4, 0.078, 0.48); q.lineTo(-0.078, 0.48); q.quadraticCurveTo(-0.125, 0.4, -0.13, 0.19); })],
      [PAPER.red, box(-0.135, 0.33, 0.055, 0.24, 0.026)], [PAPER.skin, round(-0.137, 0.2, 0.03)],
      [PAPER.yellow, p((q) => { q.moveTo(-0.022, 0.47); q.lineTo(0.022, 0.47); q.lineTo(0.012, 0.43); q.lineTo(0.03, 0.32); q.lineTo(0, 0.29); q.lineTo(-0.03, 0.32); q.lineTo(-0.012, 0.43); })],
      [PAPER.skin, round(0, 0.6, 0.122)],
      [PAPER.ink, p((q) => { q.moveTo(-0.128, 0.6); q.quadraticCurveTo(-0.14, 0.77, 0.02, 0.765); q.quadraticCurveTo(0.14, 0.75, 0.128, 0.6); q.quadraticCurveTo(0.07, 0.68, -0.02, 0.67); q.quadraticCurveTo(-0.09, 0.67, -0.128, 0.6); })],
    ]);
    for (const [cx, cy, r, color] of [[-0.045, 0.612, 0.014, PAPER.ink], [0.045, 0.612, 0.014, PAPER.ink], [-0.085, 0.57, 0.021, '#f59a7a'], [0.085, 0.57, 0.021, '#f59a7a']]) { x.fillStyle = color; x.fill(round(cx, cy, r)); }
    x.fillStyle = PAPER.ink;
    x.fill(p((q) => q.arc(0, 0.56, 0.04, Math.PI, 0)));
  });
  // the arm that holds the coin out is a sheet of its own, pinned at the shoulder
  const arm = drawing(120, 300, (x) => {
    x.translate(60, 270);
    x.scale(600, -600);
    const sleeve = new Path2D(), hand = new Path2D(), coin = new Path2D();
    sleeve.roundRect(-0.028, 0, 0.056, 0.25, 0.026);
    hand.arc(0, 0.26, 0.032, 0, 7);
    coin.arc(0, 0.33, 0.05, 0, 7);
    cut(x, 0.012, [[PAPER.red, sleeve], [PAPER.skin, hand], ['#f3b431', coin]]);
  });
  const g = new THREE.Group(), high = 1.25, man = cutout(body, (high * 420) / 640, high), reach = new THREE.Group(), held = cutout(arm, ((high * 300) / 640) * 0.4, (high * 300) / 640);
  man.position.y = high * (0.5 - 40 / 640);
  held.position.set(0, (high * 300) / 640 / 2 - (high * 30) / 640, 0);
  reach.position.set(0.16 * high * (600 / 640), 0.445 * high * (600 / 640), 0.02);
  reach.add(held);
  g.add(man, reach);
  return { g, reach };
}

// what stands on the table, in its own space: y is up from the face of the coin, z is toward whoever watches
export async function createStage({ films }) {
  const g = new THREE.Group(), card = new THREE.MeshStandardMaterial({ color: PAPER.cream, roughness: 0.93 });
  const screen = await createScreen(films, 'twocents', { high: SCREEN, ratio: 9 / 16, corner: 0.03 }), flap = new THREE.Group(), board = new THREE.Mesh(new THREE.BoxGeometry(screen.wide + 0.16, SCREEN + 0.16, 0.035), card);
  board.position.set(0, SCREEN / 2 + 0.09, -0.03);
  board.castShadow = board.receiveShadow = true;
  screen.mesh.position.set(0, SCREEN / 2 + 0.09, 0);
  screen.mesh.renderOrder = 2;
  const poster = screen.u.map.value;
  flap.position.set(0, 0.012, -0.9);
  flap.add(board, screen.mesh);
  const tapes = QUESTION.map((word, i) => {
    const strip = tape(word, { lit: i === 1 }), stand = new THREE.Group(), rod = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 1, 8), new THREE.MeshStandardMaterial({ color: '#d9a441', metalness: 1, roughness: 0.3 })), at = [[-1.62, 1.5, 0.3], [-1.42, 1.06, 0.56], [-1.56, 0.62, 0.82]][i];
    rod.scale.y = at[1];
    rod.position.y = at[1] / 2;
    rod.castShadow = true;
    strip.mesh.position.y = at[1];
    strip.mesh.position.z = 0.012;
    strip.mesh.rotation.z = [0.05, -0.04, 0.03][i];
    stand.position.set(at[0], 0.012, at[2]);
    stand.add(rod, strip.mesh);
    g.add(stand);
    return { stand, mesh: strip.mesh, lean: strip.mesh.rotation.z };
  });
  const man = presenter();
  man.g.position.set(1.56, 0.012, 0.3);
  man.g.rotation.y = -0.22;
  g.add(flap, man.g);
  return {
    g, screen,
    // up: 0 everything lies flat in the coin, 1 the theatre stands
    set(up, t) {
      g.visible = up > 0.001;
      if (!g.visible) return;
      const rise = (from, to) => swing(clamp(seg(up, from, to)));
      flap.rotation.x = -Math.PI / 2 * (1 - rise(0, 0.6));
      flap.scale.setScalar(0.4 + 0.6 * seg(up, 0, 0.3));
      tapes.forEach(({ stand, mesh, lean }, i) => { stand.scale.setScalar(Math.max(0.001, rise(0.3 + i * 0.12, 0.7 + i * 0.12))); mesh.rotation.z = lean + 0.02 * Math.sin(t * 1.3 + i * 2); });
      man.g.rotation.x = -Math.PI / 2 * (1 - rise(0.35, 0.85));
      man.g.scale.setScalar(Math.max(0.001, seg(up, 0.3, 0.5)));
      man.reach.rotation.z = -1.25 + 0.16 * Math.sin(t * 1.7);
      // the poster stays whenever the film has no picture to give (not loaded yet, or winding back), or the screen would go black
      const reel = up > 0.5 && films.now('twocents'), running = reel && reel.readyState >= 2 && !reel.seeking && reel.currentTime > 0.05;
      if (running) screen.play(); else screen.u.map.value = poster;
    },
  };
}
