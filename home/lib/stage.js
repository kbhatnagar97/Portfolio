// one stage: a full-screen canvas every scene paints on. Words, pressable things, clips and springs live here.
import { spring, cubicBezier, backOut, anticipate, circOut } from './motion.js';
export const TAU = Math.PI * 2, clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), lerp = (a, b, t) => a + (b - a) * t, seg = (t, a, b) => clamp((t - a) / (b - a)), smooth = (t) => t * t * (3 - 2 * t), smoother = (t) => t * t * t * (t * (t * 6 - 15) + 10);
export const rng = (s) => () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
// Framer Motion's own springs, sampled once, so the scroll can play them forwards and backwards
const table = (stiffness, damping, ms) => { const s = spring({ keyframes: [0, 1], stiffness, damping, mass: 1 }), L = Array.from({ length: 241 }, (_, i) => s.next((i / 240) * ms).value); L[240] = 1; return (t) => { const x = clamp(t) * 240, i = Math.min(239, Math.floor(x)); return lerp(L[i], L[i + 1], x - i); }; };
export const snap = table(300, 21, 620), soft = table(150, 22, 900), pop = table(260, 13, 1000), glide = cubicBezier(0.32, 0.72, 0, 1), out = cubicBezier(0.16, 1, 0.3, 1), inout = cubicBezier(0.76, 0, 0.24, 1), back = backOut, wind = anticipate, arc = circOut;
// a list of things, one after another: i of n, each taking `w` of the time
export const turn = (t, i, n, w = 0.4) => clamp((t - (i / Math.max(1, n - 1 || 1)) * (1 - w)) / w);
export const hex = (c) => { const n = parseInt(c.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; };
export const tone = (a, b, t) => { const p = hex(a), q = hex(b); return `rgb(${p.map((v, i) => Math.round(lerp(v, q[i], t))).join(',')})`; };
export const fade = (c, a) => { const p = hex(c); return `rgba(${p.join(',')},${a})`; };
export const F = { outfit: 'Outfit', bric: '"Bricolage Grotesque"', barlow: '"Barlow Condensed"', mono: '"JetBrains Mono"', frau: 'Fraunces', serif: '"Instrument Serif"', hindi: '"Tiro Devanagari Hindi"' };
const tail = ', "Tiro Devanagari Hindi", system-ui, sans-serif';
export const font = (fam, weight, size, italic) => globalThis.FACE ? `${Math.max(1, size).toFixed(2)}px "${globalThis.FACE(fam, weight, italic)}"${tail}` : `${italic ? 'italic ' : ''}${weight} ${Math.max(1, size).toFixed(2)}px ${F[fam]}${tail}`;

export function createStage(canvas, { film = () => null } = {}) {
  const x = canvas.getContext('2d', { alpha: false }), kept = new Map(), hot = {}; let D = 1;
  const S = { x, W: 1, H: 1, D: 1, t: 0, dt: 0, px: 0, py: 0, mx: -1e4, my: -1e4, tall: false, hits: [], hov: null, state: {}, live: false, film, calm: false,
    size(w, h, d) { S.W = w; S.H = h; S.D = D = d; S.tall = w / h < 0.82; canvas.width = Math.round(w * d); canvas.height = Math.round(h * d); S.k = S.tall ? Math.min(1, w / 390) : clamp(Math.min(w / 1440, h / 860), 0.62, 1.5); S.m = S.tall ? 22 : Math.round(clamp(w * 0.045, 28, 84)); },
    begin() { x.setTransform(D, 0, 0, D, 0, 0); x.globalAlpha = 1; x.globalCompositeOperation = 'source-over'; S.hits.length = 0; },
    // a value that eases toward its goal: hover, press, choice
    ease(id, to, rate = 12) { const v = hot[id] ?? to, n = S.calm ? to : v + (to - v) * (1 - Math.exp(-S.dt * rate)); return (hot[id] = Math.abs(n - to) < 5e-4 ? to : n); },
    // paints where nobody can see it, and leaves every press and every eased value as it was
    unseen(paint) {
      const { live, dt } = S, pressed = S.hits.length, eased = { ...hot };
      Object.assign(S, { live: false, dt: 0 });
      x.save();
      x.beginPath();
      x.clip(); // an empty clip lets nothing through
      paint();
      x.restore();
      S.hits.length = pressed;
      for (const id in hot) if (!(id in eased)) delete hot[id];
      Object.assign(hot, eased);
      Object.assign(S, { live, dt });
    },
    // paints without anything to press
    unpressed(paint) { const { live } = S; S.live = false; paint(); S.live = live; },
    // something a person can press. The page lays a real button or link exactly over it
    hit(id, label, X, Y, w, h, act, o = {}) { if (S.live) { if (X + w < 0 || Y + h < 0 || X > S.W || Y > S.H) return 0; S.hits.push({ id, label, x: X, y: Y, w, h, act, ...o }); } return S.ease('h' + id, S.live && S.hov === id ? 1 : 0, 16); },
    fill(c) { x.fillStyle = c; x.fillRect(-2, -2, S.W + 4, S.H + 4); },
    wide(s, f, track = 0) { const k = f + '|' + track + '|' + s; let v = kept.get(k); if (v === undefined) { if (kept.size > 6000) kept.clear(); const was = x.font; x.font = f; v = x.measureText(s).width + track * Math.max(0, [...s].length - 1); x.font = was; kept.set(k, v); } return v; },
    // where each letter sits, kerning kept
    spots(s, f, track = 0) { const k = '#' + f + '|' + track + '|' + s; let v = kept.get(k); if (!v) { const C = [...s]; v = C.map((c, i) => [c, S.wide(C.slice(0, i + 1).join(''), f) - S.wide(c, f) + i * track, S.wide(c, f)]); kept.set(k, v); } return v; },
    say(s, X, Y, f, color, o = {}) { x.font = f; x.fillStyle = color; x.textBaseline = o.base || 'alphabetic'; const w = S.wide(s, f, o.track || 0); X -= o.align === 'center' ? w / 2 : o.align === 'right' ? w : 0; if (o.a !== undefined) { x.save(); x.globalAlpha *= clamp(o.a); } x.textAlign = 'left'; if (o.track) for (const [c, dx] of S.spots(s, f, o.track)) x.fillText(c, X + dx, Y); else x.fillText(s, X, Y); if (o.a !== undefined) x.restore(); return w; },
    // letter by letter: move(i, n) says how far each one is from home
    letters(s, X, Y, f, color, move, o = {}) { const L = S.spots(s, f, o.track || 0), w = S.wide(s, f, o.track || 0); X -= o.align === 'center' ? w / 2 : o.align === 'right' ? w : 0; x.font = f; x.fillStyle = color; x.textAlign = 'center'; x.textBaseline = 'alphabetic'; const up = o.cap ?? 0.36 * (parseFloat(f.match(/([\d.]+)px/)[1]) || 16); L.forEach(([c, dx, cw], i) => { if (c === ' ') return; const m = move(i, L.length, c) || {}; if (m.a !== undefined && m.a <= 0.002) return; x.save(); x.translate(X + dx + cw / 2 + (m.x || 0), Y - up + (m.y || 0)); if (m.r) x.rotate(m.r); x.scale(m.sx ?? m.s ?? 1, m.sy ?? m.s ?? 1); if (m.a !== undefined) x.globalAlpha *= clamp(m.a); if (m.color) x.fillStyle = m.color; if (o.stroke) { x.strokeStyle = color; x.lineWidth = o.stroke; x.strokeText(c, 0, up); } else x.fillText(c, 0, up); x.restore(); }); x.textAlign = 'left'; return w; },
    // letters that rise out of a line, as if the page were cut there
    rise(s, X, Y, f, color, k, o = {}) { if (k <= 0) return S.wide(s, f, o.track || 0); const z = parseFloat(f.match(/([\d.]+)px/)[1]), w = S.wide(s, f, o.track || 0), x0 = X - (o.align === 'center' ? w / 2 : o.align === 'right' ? w : 0); if (k >= 1) return S.say(s, X, Y, f, color, o); x.save(); x.beginPath(); x.rect(x0 - z * 0.2, Y - z * 1.0, w + z * 0.4, z * 1.28); x.clip(); S.letters(s, X, Y, f, color, (i, n) => ({ y: z * 1.25 * (1 - out(turn(k, i, n, 0.55))), r: 0.12 * (1 - out(turn(k, i, n, 0.55))) }), o); x.restore(); return w; },
    lines(s, w, f) { const k = '¶' + w + '|' + f + '|' + s; let v = kept.get(k); if (!v) { v = []; for (const part of s.split('\n')) { let l = ''; for (const q of part.split(' ')) { const n = l ? l + ' ' + q : q; if (l && S.wide(n, f) > w) { v.push(l); l = q; } else l = n; } v.push(l); } kept.set(k, v); } return v; },
    // the same number of lines, but even ones, so no word is left alone
    even(s, w, f) { const k = '=' + w + '|' + f + '|' + s; let v = kept.get(k); if (!v) { v = S.lines(s, w, f); const n = v.length; if (n > 1 && n < 5) { let lo = w * 0.5, hi = w; for (let i = 0; i < 9; i++) { const m = (lo + hi) / 2; S.lines(s, m, f).length > n ? (lo = m) : (hi = m); } v = S.lines(s, hi, f); } kept.set(k, v); } return v; },
    // a short paragraph, its lines arriving one by one
    para(s, X, Y, w, f, color, o = {}) { const L = S.even(s, w, f), z = parseFloat(f.match(/([\d.]+)px/)[1]), lh = (o.lh || 1.36) * z, k = o.k ?? 1; if (o.up) Y -= (L.length - 1) * lh; if (k > 0) L.forEach((l, i) => { const q = k >= 1 ? 1 : out(turn(k, i, L.length, 0.6)); S.say(l, X, Y + i * lh + (1 - q) * z * 0.8, f, color, { align: o.align, a: q * (o.a ?? 1) }); }); return L.length * lh; },
    round(X, Y, w, h, r) { x.beginPath(); x.roundRect(X, Y, Math.max(0, w), Math.max(0, h), Math.max(0, Math.min(r, w / 2, h / 2))); },
    // a pill to press
    button(id, label, X, Y, act, o = {}) { const k = o.k ?? 1; if (k <= 0) return [0, 0]; const z = o.size || (S.tall ? 15.5 : 16), h = o.h || (S.tall ? 48 : 50), f = font(o.fam || 'outfit', o.weight || 500, z), w = S.wide(label, f) + h * 1.05, e = S.hit(id, o.say || label, X, Y, w, h, act, o); x.save(); x.globalAlpha *= clamp(k); x.translate(X + w / 2, Y + h / 2 + (1 - out(clamp(k))) * 16); const s = 1 + e * 0.03; x.scale(s, s); S.round(-w / 2, -h / 2, w, h, o.r ?? h / 2); if (o.bg) { x.fillStyle = o.bg; x.fill(); } if (o.line) { x.lineWidth = 1.5; x.strokeStyle = o.line; x.stroke(); } if (e > 0.01 && o.over) { x.save(); x.clip(); x.fillStyle = o.over; x.beginPath(); x.arc(clamp(S.mx - X - w / 2, -w / 2, w / 2), clamp(S.my - Y - h / 2, -h / 2, h / 2), w * 1.15 * e, 0, TAU); x.fill(); x.restore(); } S.say(label, 0, z * 0.35, f, e > 0.5 && o.overInk ? o.overInk : o.ink, { align: 'center' }); x.restore(); return [w, h]; },
    // the venom button: its edge stretches toward the cursor before you touch it
    venom(id, label, X, Y, act, o) { const z = o.size || 17, h = o.h || 56, f = font(o.fam || 'outfit', 600, z), w = S.wide(label, f) + h * 1.15, k = o.k ?? 1; if (k <= 0) return [w, h]; S.hit(id, o.say || label, X, Y, w, h, act, o); const cx = X + w / 2, cy = Y + h / 2, nx = clamp(S.mx, X + h / 2, X + w - h / 2), dx = S.mx - nx, dy = S.my - cy, d = Math.hypot(dx, dy), near = S.ease('v' + id, S.live ? clamp(1 - (d - h / 2) / 130) : 0, 9); x.save(); x.globalAlpha *= clamp(k); x.fillStyle = o.bg; S.round(X, Y, w, h, h / 2); x.fill(); const wob = (i) => Math.sin(S.t * 2.1 + i * 1.7) * 2.2; for (let i = 0; i < 5; i++) { x.beginPath(); x.ellipse(X + h / 2 + ((w - h) * i) / 4, Y + 4 + wob(i) * 0.7, h * 0.42, 6 + wob(i), 0, 0, TAU); x.ellipse(X + h / 2 + ((w - h) * i) / 4, Y + h - 4 - wob(i + 3) * 0.7, h * 0.42, 6 + wob(i + 2), 0, 0, TAU); x.fill(); } if (near > 0.02 && d > h * 0.3) { const a = Math.atan2(dy, dx); for (let q = -1; q <= 1; q++) { const an = a + q * 0.5, L = Math.min(d, h / 2 + (q ? 20 : 42) * near), r1 = q ? 9 : 15, r2 = q ? 4 : 7, bx = nx + Math.cos(an) * (h / 2 - 8), by = cy + Math.sin(an) * (h / 2 - 8), tx = nx + Math.cos(an) * L, ty = cy + Math.sin(an) * L, ox = -Math.sin(an), oy = Math.cos(an), mx = (bx + tx) / 2, my = (by + ty) / 2; x.beginPath(); x.moveTo(bx + ox * r1, by + oy * r1); x.quadraticCurveTo(mx + ox * r2 * 0.7, my + oy * r2 * 0.7, tx + ox * r2, ty + oy * r2); x.arc(tx, ty, r2, an + Math.PI / 2, an - Math.PI / 2, true); x.quadraticCurveTo(mx - ox * r2 * 0.7, my - oy * r2 * 0.7, bx - ox * r1, by - oy * r1); x.fill(); } } S.say(label, cx, cy + z * 0.35, f, o.ink, { align: 'center' }); x.restore(); return [w, h]; },
    // draw through a shape
    through(shape, draw) { x.save(); x.beginPath(); shape(x); x.clip(); draw(); x.restore(); },
    // a picture that covers its box
    cover(im, X, Y, w, h, r = 0, o = {}) { if (!im || w < 1 || h < 1) return; const iw = im.videoWidth || im.naturalWidth || im.width, ih = im.videoHeight || im.naturalHeight || im.height; if (!iw) return; const s = Math.max(w / iw, h / ih) * (o.zoom || 1), sw = w / s, sh = h / s; x.save(); if (r) { S.round(X, Y, w, h, r); x.clip(); } x.drawImage(im, (iw - sw) * (o.fx ?? 0.5), (ih - sh) * (o.fy ?? 0.5), sw, sh, X, Y, w, h); x.restore(); },
    shade(X, Y, w, h, a = 0.3, c = '0,0,0') { x.save(); x.translate(X, Y); x.scale(w, h); const g = x.createRadialGradient(0, 0, 0, 0, 0, 1); g.addColorStop(0, `rgba(${c},${a})`); g.addColorStop(0.5, `rgba(${c},${a * 0.45})`); g.addColorStop(1, `rgba(${c},0)`); x.fillStyle = g; x.fillRect(-1, -1, 2, 2); x.restore(); },
    ring(X, Y, r, w, c, a0 = 0, a1 = TAU) { if (r <= 0 || w <= 0) return; x.beginPath(); x.arc(X, Y, r, a0, a1); x.lineWidth = w; x.strokeStyle = c; x.stroke(); } };
  return S;
}
