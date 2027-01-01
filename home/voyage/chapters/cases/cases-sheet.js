// The architects: a drawing on a drafting board, and beside the plan its own record of issue, which fills itself in. Five cells by the machine, one stamp by the lead.
import * as THREE from 'three';
import { HEAD, MONO, TOP, block, matte, metal, fineFor, paint, paper, put } from './cases-kit.js';
import { rng } from '../../engine/clock.js';

const WIDE = 4.4, HIGH = 3.05, LEAN = 0.66; // the sheet, and how far the board leans back
const PX = 2048, PY = Math.round((PX * HIGH) / WIDE);
const PAPER = '#f4f0e6', INK = '#1f3a5f', RED = '#c0392b';
const RECORD = { x: 1420, y: 250, w: 540, h: 850 }, ROWS = 9, CELLS = 5, RATE = 5, REST = 14; // the record's place on the sheet in pixels, its rows, cells in a row, cells written in a second, and the pause before it starts over
const COLUMNS = [0, 0.3, 0.42, 0.66, 0.84, 1], HEADS = ['DRAWING', 'REV', 'ISSUED TO', 'DATE', 'LEAD'];

function plan(x, job) {
  x.fillStyle = PAPER; x.fillRect(0, 0, PX, PY);
  x.strokeStyle = 'rgba(31, 58, 95, 0.09)'; x.lineWidth = 1.5;
  for (let g = 40; g < PX; g += 40) { x.beginPath(); x.moveTo(g, 0); x.lineTo(g, PY); x.moveTo(0, g); x.lineTo(PX, g); x.stroke(); }
  x.strokeStyle = x.fillStyle = INK;
  x.lineWidth = 5; x.strokeRect(50, 50, PX - 100, PY - 100);
  x.lineWidth = 3; x.beginPath(); x.moveTo(1380, 50); x.lineTo(1380, PY - 50); x.stroke();

  x.font = `800 250px ${HEAD}`; x.fontStretch = 'condensed'; x.letterSpacing = '-8px';
  x.fillText(job.big, 96, 300);
  x.fontStretch = 'normal'; x.letterSpacing = '2px';
  x.font = `500 34px ${MONO}`;
  x.fillText(job.of.toUpperCase(), 104, 362);

  // the plan: outer walls, rooms, doors, a stair
  const wall = (ax, ay, bx, by) => { x.lineWidth = 15; x.beginPath(); x.moveTo(ax, ay); x.lineTo(bx, by); x.stroke(); };
  const door = (cx, cy, r, from, to) => { x.lineWidth = 3; x.beginPath(); x.moveTo(cx, cy); x.arc(cx, cy, r, from, to); x.closePath(); x.stroke(); };
  const L = 190, T = 470, R = 1290, B = 1290;
  x.lineCap = 'square';
  wall(L, T, R, T); wall(R, T, R, B); wall(R, B, 760, B); wall(600, B, L, B); wall(L, B, L, T);
  wall(640, T, 640, 800); wall(640, 920, 640, B); wall(L, 880, 500, 880); wall(940, T, 940, 700); wall(940, 820, 940, 1000); wall(940, 1000, R, 1000); wall(640, 1000, 760, 1000);
  door(640, 920, 118, -Math.PI / 2, 0); door(600, B, 158, -Math.PI / 2, 0); door(940, 820, 118, Math.PI, Math.PI * 1.5); door(500, 880, 138, 0, Math.PI / 2);
  x.lineWidth = 3;
  for (let i = 0; i < 11; i++) { x.beginPath(); x.moveTo(960 + i * 30, 1020); x.lineTo(960 + i * 30, 1160); x.stroke(); }
  x.beginPath(); x.moveTo(960, 1090); x.lineTo(1250, 1090); x.lineTo(1232, 1078); x.moveTo(1250, 1090); x.lineTo(1232, 1102); x.stroke();
  for (const [ax, ay, bx, by] of [[300, T, 520, T], [720, T, 880, T], [1030, T, 1210, T], [R, 560, R, 760], [L, 560, L, 780], [L, 980, L, 1180]]) { x.strokeStyle = PAPER; x.lineWidth = 15; x.beginPath(); x.moveTo(ax, ay); x.lineTo(bx, by); x.stroke(); x.strokeStyle = INK; x.lineWidth = 2.5; for (const o of [-6, 0, 6]) { x.beginPath(); x.moveTo(ax + (ay === by ? 0 : o), ay + (ay === by ? o : 0)); x.lineTo(bx + (ay === by ? 0 : o), by + (ay === by ? o : 0)); x.stroke(); } }
  // grid lines with their bubbles, and strings of dimension ticks
  x.lineWidth = 2; x.setLineDash([26, 8, 4, 8]); x.font = `500 30px ${MONO}`; x.textAlign = 'center';
  [[L, 'A'], [640, 'B'], [940, 'C'], [R, 'D']].forEach(([gx, name]) => { x.beginPath(); x.moveTo(gx, 420); x.lineTo(gx, 1330); x.stroke(); x.setLineDash([]); x.beginPath(); x.arc(gx, 398, 24, 0, 7); x.stroke(); x.fillText(name, gx, 409); x.setLineDash([26, 8, 4, 8]); });
  [[T, '1'], [880, '2'], [B, '3']].forEach(([gy, name]) => { x.beginPath(); x.moveTo(140, gy); x.lineTo(1340, gy); x.stroke(); x.setLineDash([]); x.beginPath(); x.arc(118, gy, 24, 0, 7); x.stroke(); x.fillText(name, 118, gy + 11); x.setLineDash([26, 8, 4, 8]); });
  x.setLineDash([]);
  x.font = `500 26px ${MONO}`; x.letterSpacing = '3px';
  [['STUDIO', 415, 690], ['OFFICE', 790, 650], ['STORE', 1115, 610], ['LOBBY', 415, 1100], ['HALL', 790, 1130]].forEach(([name, tx, ty]) => x.fillText(name, tx, ty));

  // the record's frame and the title block
  x.textAlign = 'left'; x.letterSpacing = '2px';
  x.font = `700 40px ${HEAD}`; x.fillText('RECORD OF ISSUE', RECORD.x, 150);
  x.font = `500 22px ${MONO}`; x.fillText('FILLED IN BY THE DRAWING ITSELF', RECORD.x, 196);
  x.lineWidth = 3; x.strokeRect(RECORD.x, 1150, RECORD.w, 190);
  x.beginPath(); x.moveTo(RECORD.x, 1245); x.lineTo(RECORD.x + RECORD.w, 1245); x.stroke();
  x.font = `800 58px ${HEAD}`; x.letterSpacing = '-1px'; x.fillText(job.name, RECORD.x + 20, 1222);
  x.font = `500 24px ${MONO}`; x.letterSpacing = '2px'; x.fillText(job.kind.toUpperCase(), RECORD.x + 20, 1305);
}

// the record as it stands after so many cells were written
function record(x, w, h, written) {
  const random = rng(17), high = h / (ROWS + 1);
  x.fillStyle = PAPER; x.fillRect(0, 0, w, h);
  x.strokeStyle = x.fillStyle = INK; x.lineWidth = 3; x.strokeRect(1.5, 1.5, w - 3, h - 3);
  x.lineWidth = 1.5;
  for (let r = 1; r <= ROWS; r++) { x.beginPath(); x.moveTo(0, r * high); x.lineTo(w, r * high); x.stroke(); }
  for (const c of COLUMNS.slice(1, -1)) { x.beginPath(); x.moveTo(c * w, 0); x.lineTo(c * w, h); x.stroke(); }
  x.font = `500 17px ${MONO}`;
  HEADS.forEach((name, i) => x.fillText(name, COLUMNS[i] * w + 8, high * 0.62));
  for (let r = 0; r < ROWS; r++) {
    const y = (r + 1.5) * high, again = r % 3 === 2, done = written - r * (CELLS + 1);
    for (let c = 0; c < CELLS - 1; c++) {
      const left = COLUMNS[c] * w + 10, room = (COLUMNS[c + 1] - COLUMNS[c]) * w - 20, long = room * (0.55 + random() * 0.4);
      if (done <= c) continue;
      x.fillStyle = INK;
      if (c === 1) { x.font = `700 30px ${HEAD}`; x.fillText('ABCDE'[again ? 1 + (r % 4) : 0], left + 8, y + 10); continue; }
      x.beginPath(); x.roundRect(left, y - 7, long, 14, 7); x.fill();
      if (done === c + 1) { x.fillStyle = '#3d7bd9'; x.fillRect(left + long + 5, y - 13, 9, 26); }
    }
    if (done > CELLS - 1) { x.strokeStyle = RED; x.fillStyle = RED; x.lineWidth = 3.5; const cx = (COLUMNS[4] + COLUMNS[5]) * 0.5 * w; x.beginPath(); x.ellipse(cx, y, 36, 24, -0.14, 0, 7); x.stroke(); x.font = `800 19px ${HEAD}`; x.textAlign = 'center'; x.fillText('YES', cx, y + 7); x.textAlign = 'left'; x.strokeStyle = INK; }
    // a new revision never deletes the old one: it is struck through
    if (again && done > 1 && r >= 2) { x.strokeStyle = RED; x.lineWidth = 2.5; x.beginPath(); x.moveTo(8, y - 2 * high + 3); x.lineTo(COLUMNS[4] * w - 8, y - 2 * high - 3); x.stroke(); x.strokeStyle = INK; }
  }
}

function pencil() {
  const g = new THREE.Group(), turn = [0, 0, Math.PI / 2];
  put(g, new THREE.CylinderGeometry(0.036, 0.036, 1.05, 6), matte('#22467a', 0.35), [0, 0, 0], turn);
  put(g, new THREE.CylinderGeometry(0.037, 0.037, 0.09, 24), metal('#d9b45a', 0.25), [0.57, 0, 0], turn);
  put(g, new THREE.CylinderGeometry(0.033, 0.033, 0.07, 24), matte('#d98a8a', 0.8), [0.65, 0, 0], turn);
  put(g, new THREE.CylinderGeometry(0.036, 0.012, 0.13, 24), matte('#e2c59a', 0.75), [-0.59, 0, 0], turn);
  put(g, new THREE.CylinderGeometry(0.012, 0.002, 0.045, 12), matte('#2a2a2e', 0.4), [-0.676, 0, 0], turn);
  return g;
}

export function createSheet({ job, small }) {
  const group = new THREE.Group(), board = new THREE.Group();
  const drawing = paint(PX, PY, (x) => plan(x, job), { fine: fineFor(small) });
  put(board, block(WIDE + 0.36, HIGH + 0.3, 0.1, 0.03), matte('#aeb9ae', 0.74), [0, (HIGH + 0.3) / 2, 0]);
  put(board, new THREE.PlaneGeometry(WIDE, HIGH), paper(drawing), [0, (HIGH + 0.3) / 2, 0.052]);
  const live = Object.assign(document.createElement('canvas'), { width: RECORD.w, height: RECORD.h }), brush = live.getContext('2d'), filled = new THREE.CanvasTexture(live);
  filled.colorSpace = THREE.SRGBColorSpace; filled.anisotropy = 8;
  const unit = WIDE / PX;
  put(board, new THREE.PlaneGeometry(RECORD.w * unit, RECORD.h * unit), paper(filled), [(RECORD.x + RECORD.w / 2 - PX / 2) * unit, (HIGH + 0.3) / 2 + (PY / 2 - RECORD.y - RECORD.h / 2) * unit, 0.054]);
  // tape at the corners, a rail to rest on, and the straightedge
  const tape = new THREE.MeshStandardMaterial({ color: '#e9dfc4', roughness: 0.6, transparent: true, opacity: 0.82 });
  for (const [sx, sy] of [[-1, 1], [1, 1], [-1, -1], [1, -1]]) put(board, new THREE.PlaneGeometry(0.42, 0.13), tape, [sx * (WIDE / 2 - 0.02), (HIGH + 0.3) / 2 + sy * (HIGH / 2 - 0.02), 0.056], [0, 0, -sx * sy * 0.78]);
  const steel = metal('#c9ccd0', 0.3);
  put(board, block(WIDE + 0.5, 0.1, 0.2, 0.02), steel, [0, 0.02, 0.08]);
  put(board, block(WIDE + 0.3, 0.085, 0.016, 0.006), steel, [0, 0.42, 0.064]);
  for (const side of [-1, 1]) put(board, block(0.13, 0.17, 0.05, 0.015), matte('#1d1e21', 0.5), [side * (WIDE / 2 + 0.13), 0.42, 0.08]);
  board.position.set(0, TOP + 0.08, 0.5);
  board.rotation.x = -LEAN;
  // what holds the board up
  const prop = put(group, block(WIDE * 0.86, 0.09, 2.5, 0.03), matte('#8f9a90', 0.7), [0, TOP + 0.95, -0.52], [0.98, 0, 0]);
  prop.scale.z = 0.9;
  group.add(board);

  const pen = pencil();
  pen.position.set(1.35, TOP + 0.036, 1.75); pen.rotation.y = 0.5;
  group.add(pen);
  // a rolled drawing lying in front
  const roll = put(group, new THREE.CylinderGeometry(0.13, 0.13, 2.1, 40, 1, true), new THREE.MeshStandardMaterial({ color: '#f6f2e8', roughness: 0.9, side: THREE.DoubleSide }), [-1.5, TOP + 0.13, 1.7], [0, 0.22, Math.PI / 2]);
  put(roll, new THREE.TorusGeometry(0.132, 0.012, 10, 40), matte(RED, 0.6), [0, 0.3, 0], [Math.PI / 2, 0, 0]);

  let shown = -1;
  return {
    group, rows: 0, stamps: 0,
    set(ctx) {
      const cycle = ROWS * (CELLS + 1), written = Math.min(cycle, Math.floor(ctx.t * RATE) % (cycle + REST));
      if (written === shown) return;
      shown = written;
      record(brush, RECORD.w, RECORD.h, written);
      filled.needsUpdate = true;
      this.rows = Math.min(ROWS, Math.ceil(written / (CELLS + 1)));
      this.stamps = Math.floor(written / (CELLS + 1));
    },
  };
}
