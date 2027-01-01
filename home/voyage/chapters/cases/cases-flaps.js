// The film brand: a split flap board that says only checked facts. The scroll turns it: it rattles into place as you walk up to it, and is settled when you stand in front of it. The pointer ruffles it.
import * as THREE from 'three';
import { HEAD, TOP, block, fineFor, matte, metal, paint, put } from './cases-kit.js';

const LETTERS = ' ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789.', ACROSS = 8, DOWN = 5; // every sign a flap can show, and how they lie in the painted picture
const BIG = { cols: 8, wide: 0.58, high: 1.0 }, SMALL = { cols: 16, wide: 0.29, high: 0.5 };
const FLIP = 0.085, MOST_STEPS = 5, EVERY = 5.2; // seconds one flap takes, how many signs it passes on the way, and how often the last line changes
const SPREAD = 0.62, OWN = 0.38; // of the walk up to the board: how late the last flap starts, and how much of the walk one flap needs
// the last line goes through three more facts from the case
const LAST = ['0 COOKIES SET', '33 OF 33 FIXED', '1.04 S TO SETTLE'];
const centered = (text, cols) => text.padStart(Math.floor((cols + text.length) / 2)).padEnd(cols);

const cards = (small) => paint(ACROSS * 256, DOWN * 384, (x) => {
  x.textAlign = 'center'; x.textBaseline = 'alphabetic';
  [...LETTERS].forEach((sign, i) => {
    const left = (i % ACROSS) * 256, top = Math.floor(i / ACROSS) * 384, shade = x.createLinearGradient(0, top, 0, top + 384);
    shade.addColorStop(0, '#26272b'); shade.addColorStop(0.5, '#1b1c1f'); shade.addColorStop(0.5, '#222327'); shade.addColorStop(1, '#17181a');
    x.fillStyle = shade; x.fillRect(left, top, 256, 384);
    x.fillStyle = '#f3efe6'; x.font = `800 310px ${HEAD}`; x.fontStretch = 'condensed';
    x.fillText(sign, left + 128, top + 300);
    x.fillStyle = '#0b0b0c'; x.fillRect(left, top + 189, 256, 6);
  });
}, { fine: fineFor(small) });

export function createFlaps({ job, small }) {
  const group = new THREE.Group(), board = new THREE.Group();
  const lines = [{ ...BIG, text: job.big.toUpperCase() }, { ...SMALL, text: centered(job.name.toUpperCase(), SMALL.cols) }, { ...SMALL, text: centered(job.of.toUpperCase(), SMALL.cols) }, { ...SMALL, text: centered(LAST[0], SMALL.cols) }];
  const wide = BIG.cols * BIG.wide, high = lines.reduce((sum, l) => sum + l.high, 0) + 0.24;
  const cells = [];
  let y = high / 2 - 0.06;
  lines.forEach((line, row) => {
    y -= line.high / 2;
    [...line.text.padEnd(line.cols)].forEach((sign, col) => cells.push({ row, col, x: (col + 0.5) * line.wide - wide / 2, y, w: line.wide * 0.94, h: line.high * 0.95, from: 0, to: 0, goal: LETTERS.indexOf(sign), f: 1, wait: 0, calm: 0, starts: ((col / line.cols) * 0.7 + (row / lines.length) * 0.3) * SPREAD }));
    line.hinge = y;
    y -= line.high / 2 + 0.04;
  });

  const material = new THREE.MeshStandardMaterial({ map: cards(small), roughness: 0.56, side: THREE.DoubleSide });
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 glyph;')
      .replace('#include <uv_vertex>', `#include <uv_vertex>\n vMapUv = vec2((glyph.x + uv.x) / ${ACROSS}.0, 1.0 - (glyph.y + glyph.z * 0.5 + (1.0 - uv.y) * 0.5) / ${DOWN}.0);`);
  };
  const half = (down) => { const g = new THREE.PlaneGeometry(1, 0.5); g.translate(0, down ? -0.25 : 0.25, 0); return g; };
  const sheet = (down) => {
    const mesh = new THREE.InstancedMesh(half(down), material, cells.length * 2), glyph = new THREE.InstancedBufferAttribute(new Float32Array(cells.length * 6), 3);
    glyph.setUsage(THREE.DynamicDrawUsage);
    mesh.geometry.setAttribute('glyph', glyph);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false;
    board.add(mesh);
    return { mesh, glyph };
  };
  const tops = sheet(false), bottoms = sheet(true);

  // the case around the flaps
  const dark = matte('#141518', 0.6), rail = metal('#3a3d42', 0.42);
  put(board, block(wide + 0.34, high + 0.3, 0.34, 0.04), dark, [0, 0, -0.2]);
  for (const side of [-1, 1]) { put(board, block(wide + 0.44, 0.1, 0.5, 0.025), rail, [0, side * (high / 2 + 0.14), -0.1]); put(board, block(0.1, high + 0.38, 0.5, 0.025), rail, [side * (wide / 2 + 0.17), 0, -0.1]); }
  for (const line of lines) put(board, block(wide + 0.02, 0.018, 0.02, 0.004), rail, [0, line.hinge, 0.012]);
  const foot = TOP + 0.34 + high / 2 + 0.19;
  for (const side of [-1, 1]) { put(group, block(0.1, 0.4, 0.1, 0.02), rail, [side * 1.7, TOP + 0.2, -0.1]); put(group, block(0.5, 0.05, 0.9, 0.02), rail, [side * 1.7, TOP + 0.025, -0.05]); }
  board.position.set(0, foot, 0);
  group.add(board);

  const m = new THREE.Matrix4(), turn = new THREE.Quaternion(), at = new THREE.Vector3(), size = new THREE.Vector3(), axis = new THREE.Vector3(1, 0, 0), none = new THREE.Vector3(0, 0, 0);
  const lay = ({ mesh, glyph }, i, cell, sign, angle, lift, down) => {
    turn.setFromAxisAngle(axis, angle);
    m.compose(at.set(cell.x, cell.y, lift), turn, lift < 0 ? none : size.set(cell.w, cell.h, 1));
    mesh.setMatrixAt(i, m);
    glyph.setXYZ(i, sign % ACROSS, Math.floor(sign / ACROSS), down);
  };
  // the sign a flap shows when the walk up to the board has gone this far: nothing, then the last few signs before its own, then its own
  const signAt = (cell, walked) => { const left = Math.ceil((1 - Math.min(1, Math.max(0, (walked - cell.starts) / OWN))) * MOST_STEPS); return walked <= cell.starts ? 0 : (cell.goal - left + LETTERS.length) % LETTERS.length; };
  const spot = new THREE.Vector3(), face = new THREE.Vector3(0, 0, 1), origin = new THREE.Vector3(), back = new THREE.Matrix4();
  let turned = -1;

  return {
    group, settled: 0, total: cells.length,
    // walked: how much of the way up to the board is done, 0 to 1
    set(ctx, warm, walked) {
      const { t, dt } = ctx;
      const fact = Math.floor(t / EVERY) % LAST.length;
      // a new fact ripples in from the left, but only on a board that has already settled: on the walk up, the scroll alone sets the pace
      if (fact !== turned) { turned = fact; const text = centered(LAST[fact], SMALL.cols); for (const cell of cells) if (cell.row === 3) { cell.goal = LETTERS.indexOf(text[cell.col]); cell.wait = walked < 1 ? 0 : cell.col * 0.05; } }
      // where the pointer touches the board, in the board's own measure
      board.updateWorldMatrix(true, false);
      const hit = warm > 0.5 && ctx.ptr.on(origin.setFromMatrixPosition(board.matrixWorld), ctx.camera, spot, face.set(0, 0, 1).transformDirection(board.matrixWorld));
      if (hit) spot.applyMatrix4(back.copy(board.matrixWorld).invert());
      let settled = 0;
      for (let i = 0; i < cells.length; i++) {
        const cell = cells[i];
        const wanted = ctx.calm ? cell.goal : signAt(cell, walked);
        cell.calm += dt;
        if (hit && cell.f >= 1 && cell.calm > 1.4 && Math.hypot(spot.x - cell.x, spot.y - cell.y) < 0.42) { cell.from = cell.to = (wanted - 3 + LETTERS.length) % LETTERS.length; cell.calm = 0; }
        if (ctx.calm) { cell.from = cell.to = wanted; cell.f = 1; }
        else if (cell.f >= 1 && cell.to !== wanted) { cell.wait -= dt; if (cell.wait <= 0) { cell.from = cell.to; cell.to = wanted; cell.f = 0; } }
        else if (cell.f < 1) { cell.f = Math.min(1, cell.f + dt / FLIP); if (cell.f >= 1) cell.from = cell.to; }
        if (cell.f >= 1 && cell.to === cell.goal) settled++;
        const falling = cell.f < 0.5;
        lay(tops, i * 2, cell, cell.to, 0, 0, 0);
        lay(bottoms, i * 2, cell, cell.from, 0, 0, 1);
        lay(tops, i * 2 + 1, cell, cell.from, cell.f * Math.PI, cell.f < 1 && falling ? 0.004 : -1, 0);
        lay(bottoms, i * 2 + 1, cell, cell.to, -(1 - cell.f) * Math.PI, cell.f < 1 && !falling ? 0.004 : -1, 1);
      }
      this.settled = settled;
      tops.mesh.instanceMatrix.needsUpdate = tops.glyph.needsUpdate = bottoms.mesh.instanceMatrix.needsUpdate = bottoms.glyph.needsUpdate = true;
    },
  };
}
