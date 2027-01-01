// machine parts, built in code: gears, screws, springs, rings, boards, glass. Everything the eight apps are made of.
import * as THREE from 'three'; import { roundedBox } from './rounded.js'; import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { V, std, clamp, lerp, seg, FONT } from './kit.js'; import { painted } from './painted.js';
export const glow = (color, o = {}) => new THREE.MeshBasicMaterial({ color, toneMapped: false, ...o });
export const metal = (color, r = 0.28, o = {}) => std(color, { metalness: 1, roughness: r, ...o });
export const gloss = (color, o = {}) => std(color, { roughness: 0.3, clearcoat: 0.8, clearcoatRoughness: 0.2, ...o });
export const clear = (color, opacity = 0.3, o = {}) => std(color, { roughness: 0.06, metalness: 0.1, transparent: true, opacity, clearcoat: 1, side: THREE.DoubleSide, depthWrite: false, ...o });
export const mesh = (g, m, x = 0, y = 0, z = 0) => { const q = new THREE.Mesh(g, m); q.position.set(x, y, z); return q; };
// small corners need fewer steps to look round
export const rbox = (w, h, d, r, m, x, y, z) => mesh(roundedBox(w, h, d, r < 0.009 ? 1 : r < 0.022 ? 2 : 4, Math.min(r, w / 2.01, h / 2.01, d / 2.01)), m, x, y, z);
export const cyl = (r, h, m, x, y, z, n = 72, r2 = r) => mesh(new THREE.CylinderGeometry(r, r2, h, n), m, x, y, z);
export const ball = (r, m, x, y, z, n = 32) => mesh(new THREE.SphereGeometry(r, n, Math.round(n * 0.75)), m, x, y, z);
export const wire = (r, t, m, y = 0, n = 180) => { const q = mesh(new THREE.TorusGeometry(r, t, 10, n), m, 0, y, 0); q.rotation.x = Math.PI / 2; return q; };
export const turned = (pts, m, n = 128) => new THREE.Mesh(new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), n), m);
// a flat ring with bevelled edges, standing on the vertical axis
export const hoop = (R, r, h, m, y = 0, b = 0.014, n = 128) => { const a = h / 2, q = turned([[r + b, -a], [R - b, -a], [R, -a + b], [R, a - b], [R - b, a], [r + b, a], [r, a - b], [r, -a + b], [r + b, -a]], m, n); q.position.y = y; return q; };
// a gear lying flat, with lightening holes and a bore
export function gear(R, teeth, h, m, { bore = 0.08, holes = 5, tooth = 0.06, web = 0.55 } = {}) {
  const s = new THREE.Shape(), st = (Math.PI * 2) / teeth, r = R - tooth; for (let i = 0; i < teeth; i++) { const a = i * st; [[r, 0], [r, 0.26], [R, 0.36], [R, 0.62], [r, 0.74]].forEach(([q, k], j) => { const x = Math.cos(a + k * st) * q, y = Math.sin(a + k * st) * q; i || j ? s.lineTo(x, y) : s.moveTo(x, y); }); } s.closePath();
  const hole = (x, y, q) => { const p = new THREE.Path(); p.absarc(x, y, q, 0, 6.2832, true); s.holes.push(p); }; hole(0, 0, bore); if (holes) { const q = Math.min(r * 0.24, (r * web * 3.1) / holes / 1.35); for (let i = 0; i < holes; i++) hole(Math.cos((i / holes) * 6.283) * r * web, Math.sin((i / holes) * 6.283) * r * web, q); }
  const g = new THREE.ExtrudeGeometry(s, { depth: h, bevelEnabled: true, bevelSize: 0.006, bevelThickness: 0.008, bevelSegments: 2, curveSegments: 14 }); g.translate(0, 0, -h / 2); g.rotateX(-Math.PI / 2); return new THREE.Mesh(g, m); }
export const helix = (r, h, turns, t, m, n = 18) => { const pts = []; for (let i = 0; i <= turns * n; i++) { const a = (i / n) * 6.2832; pts.push(V(Math.cos(a) * r, -h / 2 + (i / (turns * n)) * h, Math.sin(a) * r)); } return new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), turns * n, t, 7), m); };
export function many(geo, m, list) { const q = new THREE.InstancedMesh(geo, m, list.length), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), S = V(1, 1, 1); list.forEach((l, i) => { E.set(l.rx || 0, l.ry || 0, l.rz || 0); Q.setFromEuler(E); const s = l.s ?? 1; S.set(l.sx ?? s, l.sy ?? s, l.sz ?? s); M.compose(V(l.x || 0, l.y || 0, l.z || 0), Q, S); q.setMatrixAt(i, M); if (l.c) q.setColorAt(i, new THREE.Color(l.c)); }); q.frustumCulled = false; return q; }
export const around = (n, r, f = {}) => Array.from({ length: n }, (_, i) => { const a = (i / n) * Math.PI * 2 + (f.turn || 0); return { x: Math.cos(a) * r, z: Math.sin(a) * r, ry: -a, ...f }; });
const socket = glow('#050505');
export const bolts = (n, r, y, s, m, turn = 0) => { const g = new THREE.Group(); g.add(many(mergeGeometries([new THREE.CylinderGeometry(s, s, s * 0.7, 24), new THREE.CylinderGeometry(s * 0.45, s * 0.45, s * 4, 12).translate(0, -s * 2, 0)]), m, around(n, r, { y, turn })), many(new THREE.CylinderGeometry(s * 0.52, s * 0.52, 0.004, 6), socket, around(n, r, { y: y + s * 0.36, turn }))); return g; };
export const boltsAt = (pts, y, s, m) => { const g = new THREE.Group(), l = pts.map(([x, z]) => ({ x, y, z })); g.add(many(mergeGeometries([new THREE.CylinderGeometry(s, s, s * 0.7, 24), new THREE.CylinderGeometry(s * 0.45, s * 0.45, s * 5, 12).translate(0, -s * 2.4, 0)]), m, l), many(new THREE.CylinderGeometry(s * 0.52, s * 0.52, 0.004, 6), socket, l.map((q) => ({ ...q, y: y + s * 0.36 })))); return g; };
export const bearing = (R, r, h, m, bm, n = 18) => { const g = new THREE.Group(), w = (R - r) * 0.28, c = (R + r) / 2; g.add(hoop(R, R - w, h, m), hoop(r + w, r, h, m), many(new THREE.SphereGeometry((R - r - w * 2) * 0.52, 18, 14), bm, around(n, c))); return g; };
// a painted plate: draw(x, w, h) paints it
export const paint = painted;
export const card = (w, h, draw, { px = 360, d = 0.03, side = '#e9e2d4', rough = 0.6 } = {}) => { const map = paint(px, Math.round((px * h) / w), draw), g = new THREE.Group(); g.add(rbox(w, h, d, 0.03, std(side, { roughness: rough }))); const a = mesh(new THREE.PlaneGeometry(w * 0.985, h * 0.985), std('#ffffff', { map, roughness: rough, emissive: '#ffffff', emissiveMap: map, emissiveIntensity: 0.22 }), 0, 0, d / 2 + 0.0015), b = a.clone(); b.rotation.y = Math.PI; b.position.z = -d / 2 - 0.0015; g.add(a, b); return g; };
// words running round a ring
export const band = (r, h, text, { ink = '#f6efe4', bg = '#15161a', repeat = 1, weight = 600 } = {}) => { const W = 4096, H = Math.max(48, Math.round((W * h) / (6.283 * r))); const map = paint(W, H, (x) => { x.fillStyle = bg; x.fillRect(0, 0, W, H); x.fillStyle = ink; x.font = `${weight} ${Math.round(H * 0.5)}px ${FONT}`; x.textBaseline = 'middle'; x.textAlign = 'center'; const L = Array.isArray(text) ? text : [text], n = L.length * repeat; for (let i = 0; i < n; i++) x.fillText(L[i % L.length], ((i + 0.5) / n) * W, H * 0.53); }); const q = mesh(new THREE.CylinderGeometry(r, r, h, 160, 1, true), std('#ffffff', { map, roughness: 0.35, metalness: 0.5, side: THREE.DoubleSide, emissive: '#ffffff', emissiveMap: map, emissiveIntensity: 0.12 })); return q; };
export const mark = (x, w, y, color, frac = 0.7, h = 12, left = 0.1) => { x.fillStyle = color; x.beginPath(); x.roundRect(w * left, y, w * frac, h, h / 2); x.fill(); };
export const say = (x, t, px, py, size, color, weight = 700, align = 'left') => { x.fillStyle = color; x.font = `${weight} ${size}px ${FONT}`; x.textAlign = align; x.textBaseline = 'alphabetic'; x.fillText(t, px, py); };

// one thing that comes apart. add() a layer with where it goes; label() what it does; set() opens it, 0 to 1
export function opener() {
  const g = new THREE.Group(), P = [], L = [], F = [];
  return { g, L, add(kids, away = V(), from = 0, to = 1, more = {}) { const p = new THREE.Group(); kids.forEach((k) => p.add(k)); if (more.at) p.position.copy(more.at); (more.host || g).add(p); P.push({ p, home: p.position.clone(), away, from, to, spin: more.spin || 0, tip: more.tip || null, turn: more.turn || 0 }); return p; },
    label(o, text, at = V()) { L.push({ o, text, at }); }, also(f) { F.push(f); },
    set(e, t = 0) { for (const { p, home, away, from, to, spin, tip, turn } of P) { const k = seg(e, from, to), s = k * k * k * (k * (k * 6 - 15) + 10); p.position.set(home.x + away.x * s, home.y + away.y * s, home.z + away.z * s); if (tip) p.rotation.set(tip.x * s, spin * s + turn * t, tip.z * s); else if (spin || turn) p.rotation.y = spin * s + turn * t; } F.forEach((f) => f(e, t)); } };
}
export { mergeGeometries, roundedBox, clamp, lerp, seg };
