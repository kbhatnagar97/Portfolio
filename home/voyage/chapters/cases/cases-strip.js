// The video studio: a strip of film standing on its edge in loose curves, every frame a clip that gets its tag, and a slate that carries the number.
import * as THREE from 'three';
import { HEAD, MONO, TOP, VOICE, block, fineFor, matte, metal, paint, put } from './cases-kit.js';
import { rng } from '../../engine/clock.js';

const HIGH = 0.875, TILE = 7; // the strip's height, and how much of its length one painted picture covers
const FRAMES = 8, CLIPS = 10; // frames in one picture. Ten real clips were tagged in the first test
const WAVE = [[-2.5, 0.95], [-1.7, 1.5], [-0.7, 0.95], [0.3, 1.5], [1.2, 1.05], [1.9, 0.45]], COIL = [1.75, -0.35];
const SKIES = [['#f6b26b', '#7a2e3b'], ['#8fd3f4', '#1f4e79'], ['#f9d976', '#f39f86'], ['#c3aed6', '#3a2a55'], ['#a8e6cf', '#22577a'], ['#ffb4a2', '#6d597a'], ['#ffe29a', '#b5651d'], ['#9ad0ec', '#274c77']];

function frames(x, w, h, lit) {
  const random = rng(3), pitch = w / FRAMES;
  x.fillStyle = lit ? '#000' : '#1b130e'; x.fillRect(0, 0, w, h);
  for (let i = 0; i < FRAMES; i++) {
    const fx = i * pitch + 36, fy = 106, fw = pitch - 72, fh = h - 212, [sky, low] = SKIES[i];
    x.save();
    x.beginPath(); x.roundRect(fx, fy, fw, fh, 10); x.clip();
    const air = x.createLinearGradient(0, fy, 0, fy + fh);
    air.addColorStop(0, low); air.addColorStop(0.72, sky);
    x.fillStyle = air; x.fillRect(fx, fy, fw, fh);
    x.fillStyle = 'rgba(255, 250, 235, 0.92)';
    x.beginPath(); x.arc(fx + fw * (0.25 + random() * 0.5), fy + fh * (0.42 + random() * 0.2), 22 + random() * 16, 0, 7); x.fill();
    for (let layer = 0; layer < 3; layer++) {
      x.fillStyle = `rgba(20, 14, 24, ${0.34 + layer * 0.26})`;
      x.beginPath(); x.moveTo(fx, fy + fh);
      for (let px = 0; px <= fw; px += 16) x.lineTo(fx + px, fy + fh * (0.62 + layer * 0.11) + Math.sin(px * 0.018 * (1 + layer) + i * 2 + layer) * 16 + Math.sin(px * 0.06 + i) * 5);
      x.lineTo(fx + fw, fy + fh); x.fill();
    }
    x.restore();
    if (lit) continue;
    x.fillStyle = '#e8a04a'; x.font = `500 21px ${MONO}`;
    x.fillText(`CLIP ${String(i + 1).padStart(2, '0')}   TAGGED`, fx + 2, 96);
    x.fillText(`${String(i + 1).padStart(2, '0')}A`, fx + fw - 40, h - 82);
  }
}
const holes = (x, w, h) => {
  x.fillStyle = '#fff'; x.fillRect(0, 0, w, h);
  x.fillStyle = '#000';
  const pitch = w / (FRAMES * 8);
  for (let i = 0; i < FRAMES * 8; i++) for (const y of [h * 0.045, h * 0.885]) { x.beginPath(); x.roundRect(i * pitch + pitch * 0.25, y, pitch * 0.5, h * 0.07, 3); x.fill(); }
};

// the strip's way over the table: a few waves, then wound up
function way() {
  const points = WAVE.map(([x, z]) => new THREE.Vector3(x, 0, z)), turns = 2.6, steps = 30;
  for (let i = 1; i <= steps; i++) { const s = i / steps, a = (79 - s * turns * 360) * (Math.PI / 180), r = 0.81 - s * 0.5; points.push(new THREE.Vector3(COIL[0] + Math.cos(a) * r, 0, COIL[1] + Math.sin(a) * r)); }
  return new THREE.CatmullRomCurve3(points, false, 'centripetal');
}
function ribbon(curve, steps) {
  const long = curve.getLength(), at = new Float32Array((steps + 1) * 6), uv = new Float32Array((steps + 1) * 4), index = [], spot = new THREE.Vector3();
  for (let i = 0; i <= steps; i++) {
    curve.getPointAt(i / steps, spot);
    at.set([spot.x, 0, spot.z, spot.x, HIGH, spot.z], i * 6);
    uv.set([((i / steps) * long) / TILE, 0, ((i / steps) * long) / TILE, 1], i * 4);
    if (i < steps) index.push(i * 2, i * 2 + 2, i * 2 + 1, i * 2 + 1, i * 2 + 2, i * 2 + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(at, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setIndex(index);
  g.computeVertexNormals();
  return { g, long };
}

const slate = (job, small) => paint(1024, 780, (x, w, h) => {
  x.fillStyle = '#16171a'; x.fillRect(0, 0, w, h);
  x.strokeStyle = x.fillStyle = '#efeadf'; x.lineWidth = 5;
  x.strokeRect(34, 34, w - 68, h - 68);
  x.beginPath(); x.moveTo(34, 150); x.lineTo(w - 34, 150); x.moveTo(34, h - 150); x.lineTo(w - 34, h - 150); x.moveTo(w / 2, h - 150); x.lineTo(w / 2, h - 34); x.stroke();
  x.font = `500 24px ${MONO}`;
  x.fillText('PRODUCTION', 58, 76); x.fillText('FROM', 58, h - 112); x.fillText('TO', w / 2 + 24, h - 112);
  x.font = `700 50px ${HEAD}`;
  x.fillText(`${job.name}, Mumbai`, 58, 132);
  x.fillText('12 Oct 2026', 58, h - 58); x.fillText('24 Oct 2026', w / 2 + 24, h - 58);
  x.textAlign = 'center';
  x.font = `italic 400 330px ${VOICE}`;
  x.fillText(job.big, w / 2, 452);
  x.font = `400 40px ${HEAD}`;
  x.fillText(job.of, w / 2, 560);
}, { fine: fineFor(small) });
const stripes = (small) => paint(1024, 96, (x, w, h) => {
  x.fillStyle = '#f1ede4'; x.fillRect(0, 0, w, h);
  x.fillStyle = '#17181b';
  for (let i = -1; i < 9; i++) { x.beginPath(); x.moveTo(i * 128, h); x.lineTo(i * 128 + 64, h); x.lineTo(i * 128 + 64 + 70, 0); x.lineTo(i * 128 + 70, 0); x.fill(); }
}, { fine: fineFor(small) });

export function createStrip({ job, small }) {
  const group = new THREE.Group(), value = (v) => ({ value: v }), u = { head: value(0), lift: value(0) };

  const { g, long } = ribbon(way(), small ? 260 : 520);
  const wrap = (map) => { map.wrapS = THREE.RepeatWrapping; return map; };
  const film = new THREE.MeshPhysicalMaterial({ map: wrap(paint(4096, 512, (x, w, h) => frames(x, w, h, false), { fine: fineFor(small) })), emissiveMap: wrap(paint(2048, 256, (x, w, h) => frames(x, w, h, true))), emissive: '#ffffff', alphaMap: wrap(paint(2048, 256, holes, { color: false })), alphaTest: 0.5, roughness: 0.2, clearcoat: 1, clearcoatRoughness: 0.12, side: THREE.DoubleSide });
  // the frame that is being tagged glows. The light runs along the strip
  film.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, u);
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nuniform float head, lift;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n float at = floor(fract(vEmissiveMapUv.x) * ${FRAMES}.0), lit = 1.0 - smoothstep(0.0, 2.2, abs(at - head)); totalEmissiveRadiance *= 0.22 + lit * 1.1 + lift;`);
  };
  put(group, g, film, [0, TOP + 0.004, 0]);
  put(group, new THREE.CylinderGeometry(0.2, 0.2, HIGH * 1.02, 40), matte('#d8472f', 0.45), [COIL[0], TOP + HIGH * 0.51, COIL[1]]);

  // two film cans, and the slate standing on them
  const can = new THREE.LatheGeometry([[0, 0], [0.93, 0], [0.95, 0.02], [0.95, 0.2], [0.93, 0.24], [0.88, 0.24], [0.86, 0.225], [0.62, 0.225], [0.6, 0.238], [0.55, 0.238], [0.53, 0.225], [0, 0.225]].map(([r, y]) => new THREE.Vector2(r, y)), 72), tin = metal('#c2c5c9', 0.36, 2);
  put(group, can, tin, [-0.95, TOP, -0.75]);
  put(group, can, tin, [-0.88, TOP + 0.24, -0.7], [0, 0.7, 0]);
  const board = new THREE.Group(), dark = matte('#16171a', 0.62), face = new THREE.MeshStandardMaterial({ map: slate(job, small), roughness: 0.66 }), bars = new THREE.MeshStandardMaterial({ map: stripes(small), roughness: 0.5 });
  put(board, block(2.3, 1.75, 0.07, 0.02), [dark, dark, dark, dark, face, dark], [0, 0.875, 0]);
  put(board, block(2.3, 0.2, 0.09, 0.02), [dark, dark, dark, dark, bars, dark], [0, 1.86, 0]);
  const arm = new THREE.Group();
  put(arm, block(2.3, 0.2, 0.09, 0.02), [dark, dark, dark, dark, bars, dark], [1.15, 0.1, 0]);
  arm.position.set(-1.15, 1.97, 0);
  put(board, new THREE.CylinderGeometry(0.05, 0.05, 0.13, 20), metal('#d6d8da', 0.25), [-1.1, 1.97, 0], [Math.PI / 2, 0, 0]);
  board.add(arm);
  board.position.set(-0.9, TOP + 0.48, -0.72);
  board.rotation.set(-0.1, 0.1, 0);
  group.add(board);

  return {
    group, long,
    clip: 1,
    set(ctx, warm) {
      const { t } = ctx, beat = (t * 0.55) % CLIPS;
      this.clip = Math.floor(beat) + 1;
      u.head.value = beat % FRAMES;
      u.lift.value = warm * 0.5;
      arm.rotation.z = 0.2 + Math.sin(t * 0.6) * 0.035 + warm * 0.12;
    },
  };
}
