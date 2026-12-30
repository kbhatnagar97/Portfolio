// the eight machines, one stage for all of them. Ask for one, say where it stands and how far it is open
import * as THREE from 'three'; import { MACHINES } from './apart.js'; import { studio } from './objects.js'; import { FORM } from '../rooms.js'; import { V } from './kit.js'; import { clamp, lerp, smooth } from './stage.js';
export function createMachines(K) {
  const { S, GL, small } = K, scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(36, 1, 0.1, 200), M = {}, jobs = {}, T = Math.tan((36 * Math.PI) / 360); scene.environment = studio(GL.r, { top: 3.6, side: 2.2, amb: '#3a3632', warm: '#fff0da' });
  const key = new THREE.DirectionalLight('#fff0dc', 3), fill = new THREE.DirectionalLight('#ffffff', 1.4), rim = new THREE.DirectionalLight('#a9c2ff', 1.6); key.position.set(-4.5, 7, 5.5); fill.position.set(3.5, 1.5, 9); rim.position.set(5, 2.5, -6); scene.add(key, fill, rim);
  const load = (id) => (jobs[id] ??= (async () => { const make = MACHINES[id]; if (!make) return; const m = await make(), root = new THREE.Group(); root.add(m.g); scene.add(root); root.visible = false; m.set(0, 1); M[id] = { m, root, f: FORM[id] || [0.5, 3, 2.6, 3, 5, 0] }; })());
  const p = V(), r = V();
  return { load, names: (id) => (M[id]?.m.L || []).map((l) => l.text), has: (id) => !!M[id],
    // cx, cy: the middle, in pixels. w, h: the box it may fill. Gives back where every label points
    draw(id, { cx, cy, w, h, open = 0, lin = open, turn = 0, tilt = 0, scale = 1, dark, rimc = '#a9c2ff', roll = 0 }) {
      const q = M[id]; if (!q) return []; for (const k in M) M[k].root.visible = k === id; const f = q.f, e = smooth(clamp(open)), fw = lerp(f[1], f[3], e), fh = lerp(f[2], f[4] * 0.93 + f[3] * 0.3, e), d = Math.max(fw / (2 * T * (S.W / S.H) * (w / S.W)), fh / (2 * T * (h / S.H)));
      q.m.set(lin, S.t); q.root.rotation.set(lerp(f[0], 0.4, e) + tilt, f[5] + turn, roll); q.root.position.set(0, id === 'orbitalspace' ? 0.3 * e : 0, 0); q.root.scale.setScalar(scale); q.root.updateMatrixWorld(true);
      scene.environmentIntensity = dark ? 0.95 : 1.35; key.intensity = dark ? 3.0 : 3.4; fill.intensity = dark ? 1.2 : 2.2; rim.color.set(rimc); rim.intensity = dark ? 3.2 : 1.2;
      cam.aspect = S.W / S.H; cam.position.set(0, d * 0.03, d); cam.lookAt(0, 0, 0); cam.setViewOffset(S.W, S.H, S.W / 2 - cx, S.H / 2 - cy, S.W, S.H); cam.updateProjectionMatrix(); cam.updateMatrixWorld(true); GL.paint(scene, cam);
      r.setFromMatrixColumn(cam.matrixWorld, 0); return q.m.L.map((L, i) => { let side = i % 2 ? -1 : 1; L.o.updateWorldMatrix(true, false); p.set(0, L.at.y, 0).applyMatrix4(L.o.matrixWorld); const off = p.dot(r); if (Math.abs(off) > 0.35) side = Math.sign(off); p.addScaledVector(r, side * Math.hypot(L.at.x, L.at.z) * scale).project(cam); return { text: L.text, side, x: (p.x * 0.5 + 0.5) * S.W, y: (0.5 - p.y * 0.5) * S.H }; }); } };
}
