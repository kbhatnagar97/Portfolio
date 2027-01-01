// Three giant figures of polished gold, and what becomes of them: they count up, one figure flowing into the next, then they melt.
// Everything is one body described by distances and found by walking along each line of sight: the figures, the drools that hang from them,
// the drops that let go, and the pool they fall into, all joined softly as liquid metal joins. It mirrors a dark studio with a few bright lamps.
import * as THREE from 'three';
import { CELL, CELLS, createDigits } from './digits.js';
import { compileFor } from '../../engine/compile.js';
import { nextPicture } from '../../../lib/breath.js';

export const DRIPS = 7; // drools, each with its drop and the ring that drop makes
export const SIZE = 10; // how tall one figure's field is, in the chapter's own measure. The figure itself is 0.62 of it
export const ADVANCE = 0.56; // from one figure to the next, in fields
export const DEEP = 0.85; // half of how thick the figures are
export const BASE = -0.315 * SIZE; // the foot of the figures, measured from their middle
export const SAG = 1.7; // how far the top of a figure runs down while it melts

const VERTEX = 'out vec2 uv0; void main() { uv0 = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 1.0, 1.0); }';
const FRAGMENT = `precision highp float; in vec2 uv0; out vec4 o;
  uniform mat4 unproject, toChapter; uniform sampler2D atlas; uniform vec3 centre, from, to, mixes;
  uniform float melt, time, pool, lake, gain, grain, broad; vec3 lens; uniform vec4 tips[${DRIPS}], drops[${DRIPS}], rings[${DRIPS + 1}];
  const float SIZE = ${SIZE.toFixed(1)}, ADV = ${ADVANCE}, DEEP = ${DEEP}, RATIO = ${(CELL.wide / CELL.high).toFixed(5)}, CELLS = ${CELLS.toFixed(1)}, ROUND = 0.2, PILLOW = 0.3, SAG = ${SAG.toFixed(2)};
  const vec3 GOLD = vec3(1.0, 0.74, 0.3);

  float smin(float a, float b, float k) { float h = max(k - abs(a - b), 0.0) / k; return min(a, b) - h * h * k * 0.25; }
  // one figure's field. Outside it, the way back to its edge is added
  float field(vec2 g, float n) {
    vec2 c = clamp(g, vec2(-RATIO * 0.5 + 0.01, -0.495), vec2(RATIO * 0.5 - 0.01, 0.495));
    return texture(atlas, vec2((c.x / RATIO + 0.5 + n) / CELLS, c.y + 0.5)).r + length(g - c);
  }
  // one of the three figures, on its way to the next it shows
  float figure(vec2 own, int i) { float a = field(own, from[i]); return mixes[i] > 0.001 ? mix(a, field(own, to[i]), mixes[i]) : a; }
  float figures(vec2 g) {
    float slot = clamp(floor(g.x / ADV + 0.5), -1.0, 1.0), off = g.x - slot * ADV, d = figure(vec2(off, g.y), int(slot) + 1), next = slot + sign(off);
    // near where two figures meet, the neighbour may be the nearer one
    if (abs(off) > ADV * 0.5 - 0.15 && abs(next) < 1.5) d = min(d, figure(vec2(g.x - next * ADV, g.y), int(next) + 1));
    return d;
  }
  // the pool's surface. Fine ripples are left out far from the lens, where they would only flicker
  float waves(vec2 at) {
    float fine = 1.0 / (1.0 + dot(at + centre.xz - lens.xz, at + centre.xz - lens.xz) * 0.004);
    float h = 0.035 * sin(at.x * 0.7 + time * 0.6) * sin(at.y * 0.9 - time * 0.5) + 0.012 * fine * sin(at.x * 2.3 - time * 1.1 + at.y * 1.7);
    for (int i = 0; i < ${DRIPS + 1}; i++) { vec4 r = rings[i]; if (r.w <= 0.001) continue; float far = length(at - r.xy), front = r.z * 2.6; h += r.w * fine * sin(far * 5.2 - r.z * 7.0) * smoothstep(front + 0.6, front - 0.4, far) * exp(-far * 0.32) / (1.0 + r.z * 0.9); }
    return h;
  }
  // the figures with what hangs from them, measured from their middle
  float body(vec3 q) {
    float lift = melt * SAG * smoothstep(-0.25 * SIZE, 0.36 * SIZE, q.y) * (0.62 + 0.38 * sin(q.x * 0.83 + 1.3));
    float d2 = figures(vec2(q.x, q.y + lift) / SIZE) * SIZE + melt * (0.26 + 0.14 * sin(q.x * 1.9 + q.y * 0.7) + 0.05 * sin(q.y * 2.4 + time * 0.7 + sin(q.x * 3.1) * 2.0));
    float thick = DEEP * (1.0 - 0.4 * melt) + PILLOW * (1.0 - exp(min(d2, 0.0) * 1.0));
    vec2 w = vec2(d2 + ROUND, abs(q.z) - thick + ROUND);
    float d = min(max(w.x, w.y), 0.0) + length(max(w, 0.0)) - ROUND;
    if (melt > 0.004) for (int i = 0; i < ${DRIPS}; i++) {
      vec4 t = tips[i], b = drops[i];
      if (t.w > 0.001) { vec3 c = q - vec3(t.x, clamp(q.y, t.z, t.y), 0.0); d = smin(d, length(c) - t.w * mix(0.62, 1.0, smoothstep(t.z, t.y, q.y)), 0.5); }
      if (b.z > 0.001) { vec3 c = (q - vec3(b.x, b.y, 0.0)) * vec3(1.0, 1.0 / b.w, 1.0); d = smin(d, length(c) - b.z, 0.2); }
    }
    return d * 0.7;
  }
  // lakeToo: with the pool. What the gold mirrors is looked for without it, the pool is found by itself there
  float whole(vec3 p, bool lakeToo) {
    float d = body(p - centre);
    if (lakeToo && lake > 0.001 && p.y - pool < 1.2) d = smin(d, (p.y - pool - waves(p.xz - centre.xz)) * 0.8, 0.55);
    return d;
  }
  vec3 normalAt(vec3 p, float e, bool lakeToo) { vec2 k = vec2(1.0, -1.0); return normalize(k.xyy * whole(p + k.xyy * e, lakeToo) + k.yyx * whole(p + k.yyx * e, lakeToo) + k.yxy * whole(p + k.yxy * e, lakeToo) + k.xxx * whole(p + k.xxx * e, lakeToo)); }

  // broad: 0 for hard studio lamps, 1 for wide soft ones. Small figures on a phone turn thin lamps into mere outlines
  float band(float a, float at, float wide) { float d = abs(mod(a - at + 3.14159, 6.28318) - 3.14159); return 1.0 - smoothstep(wide * mix(0.8, 0.25, broad), wide, d); }
  // the room the gold mirrors: dark, a soft box overhead, two tall strips in front, a warm wall behind
  vec3 studio(vec3 d) {
    vec3 c = mix(vec3(0.016, 0.009, 0.003), mix(vec3(0.1, 0.06, 0.024), vec3(0.3, 0.17, 0.055), broad), smoothstep(-0.5, 0.9, d.y));
    if (d.y > 0.02) { vec2 s = d.xz / d.y - vec2(0.15, 0.62); c += vec3(1.0, 0.93, 0.8) * mix(3.6, 1.7, broad) * (1.0 - smoothstep(mix(0.8, 0.5, broad), mix(0.95, 1.5, broad), abs(s.x))) * (1.0 - smoothstep(mix(0.26, 0.2, broad), mix(0.36, 0.8, broad), abs(s.y))); }
    float a = atan(d.x, d.z);
    c += vec3(1.0, 0.85, 0.6) * mix(9.0, 2.6, broad) * band(a, 1.2, mix(0.075, 0.42, broad)) * (1.0 - smoothstep(0.5, mix(0.56, 0.9, broad), abs(d.y - 0.12)));
    c += vec3(0.82, 0.9, 1.0) * mix(5.0, 1.5, broad) * band(a, -0.9, mix(0.05, 0.34, broad)) * (1.0 - smoothstep(0.66, mix(0.72, 1.0, broad), abs(d.y - 0.05)));
    c += vec3(1.0, 0.72, 0.4) * 0.14 * band(a, 2.9, 0.9) * (1.0 - smoothstep(0.05, 0.5, abs(d.y - 0.15)));
    // on small screens a wide soft panel behind the lens, so the faces of the figures are lit as a whole and read as solid metal
    c += vec3(1.0, 0.68, 0.3) * 0.95 * broad * band(a, 0.62, 1.1) * (1.0 - smoothstep(0.1, 1.0, abs(d.y - 0.2)));
    // a row of small lamps along the far wall: the points of light the pool draws out into streaks
    float row = abs(a) > 1.7 ? pow(max(0.0, cos(a * 19.0)), 48.0) * exp(-pow((d.y - 0.3) * 16.0, 2.0)) : 0.0;
    c += vec3(1.0, 0.8, 0.5) * 12.0 * row * (1.0 - 0.6 * broad) + vec3(1.0, 0.6, 0.25) * 0.1 * exp(-abs(d.y) * 7.0);
    return c;
  }
  // where a line of sight meets the box the figures stand in. x: where it goes in, y: where it comes out, or no way through
  vec2 box(vec3 ro, vec3 rd, vec3 low, vec3 high) { vec3 a = (low - ro) / rd, b = (high - ro) / rd, n = min(a, b), f = max(a, b); return vec2(max(max(n.x, n.y), max(n.z, 0.0)), min(min(f.x, f.y), f.z)); }

  // walks along a line of sight. Gives back how far the gold is, or -1. close: the nearest it came, measured against how far it had gone
  float walk(vec3 ro, vec3 rd, vec2 span, int steps, bool lakeToo, out float close, out float closeAt) {
    float t = span.x; close = 1.0; closeAt = t;
    for (int i = 0; i < steps; i++) {
      float d = whole(ro + rd * t, lakeToo);
      if (d < 0.0015 * t) return t;
      if (d / t < close) { close = d / t; closeAt = t; }
      t += d;
      if (t > span.y) break;
    }
    return -1.0;
  }
  vec3 mirrored(vec3 p, vec3 n, vec3 rd, vec3 low, vec3 high) {
    vec3 r = reflect(rd, n); float face = max(0.0, dot(n, -rd)); vec3 shine = GOLD + (1.0 - GOLD) * pow(1.0 - face, 5.0), seen = studio(r);
    // gold seen in gold: the figures in the pool, the pool under the figures
    vec3 start = p + n * 0.03; vec2 span = box(start, r, low, high); float close, closeAt, hit = -1.0;
    if (span.y > span.x) hit = walk(start, r, span, SECOND, false, close, closeAt);
    if (hit < 0.0 && lake > 0.001 && r.y < -0.02) { float t = (pool - start.y) / r.y; if (t > 0.0) { vec3 at = start + r * t; float e = 0.05, here = waves(at.xz - centre.xz); vec3 up = normalize(vec3(here - waves(at.xz - centre.xz + vec2(e, 0.0)), e, here - waves(at.xz - centre.xz + vec2(0.0, e)))); seen = studio(reflect(r, up)) * GOLD * lake + seen * (1.0 - lake); } }
    if (hit > 0.0) { vec3 at = start + r * hit, m = normalAt(at, 0.03, false); seen = studio(reflect(r, m)) * (GOLD + (1.0 - GOLD) * pow(1.0 - max(0.0, dot(m, -r)), 5.0)) * 0.92; }
    return seen * shine;
  }
  void main() {
    vec4 far = unproject * vec4(uv0 * 2.0 - 1.0, 1.0, 1.0); vec3 rd = normalize(mat3(toChapter) * (far.xyz / far.w)), ro = toChapter[3].xyz; lens = ro;
    float hang = lake > 0.001 ? pool - centre.y - 0.3 : BASE_Y - 4.6;
    vec3 low = centre + vec3(-1.5 * ADV * SIZE - 0.8, hang, -DEEP - PILLOW - 0.5), high = centre + vec3(1.5 * ADV * SIZE + 0.8, 0.36 * SIZE, DEEP + PILLOW + 0.5);
    vec2 span = box(ro, rd, low, high); float close = 1.0, closeAt = 0.0, t = -1.0, px = grain;
    if (span.y > span.x) t = walk(ro, rd, span, FIRST, true, close, closeAt);
    float cover = 1.0; vec3 c = vec3(0.0);
    // a line that only just misses the figures: the soft edge. One that only just misses the pool on its way out of the box meets it further on
    if (t < 0.0 && close < px && (lake < 0.001 || body(ro + rd * closeAt - centre) < 2.0 * px * closeAt)) { t = closeAt; cover = 1.0 - close / px; }
    if (t > 0.0) { vec3 p = ro + rd * t; c = mirrored(p, normalAt(p, EDGE, true), rd, low, high); }
    else if (lake > 0.001 && rd.y < -0.001) { // the open pool, beyond where the figures stand
      float s = (pool - ro.y) / (rd.y - 0.0019); vec3 p = ro + rd * s; // as high as the walk inside the box stops over the surface, so no line shows where the box ends
      vec2 at = p.xz - centre.xz; float e = EDGE, here = waves(at);
      vec3 n = normalize(vec3(here - waves(at + vec2(e, 0.0)), e, here - waves(at + vec2(0.0, e))));
      c = mirrored(p + vec3(0.0, here, 0.0), n, rd, low, high); cover = lake * (1.0 - smoothstep(20.0, 44.0, length(at)));
    } else cover = 0.0;
    // the pool comes up out of the dark as one sheet, under the figures as beyond them
    if (t > 0.0 && lake > 0.001) cover *= mix(1.0, lake * (1.0 - smoothstep(20.0, 44.0, length((ro + rd * t).xz - centre.xz))), step((ro + rd * t).y, pool + 0.6));
    o = vec4(c * gain * cover, cover);
  }`;
const SHOW = { vertexShader: 'out vec2 uv0; uniform float deep; void main() { uv0 = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, deep, 1.0); }', fragmentShader: 'precision highp float; in vec2 uv0; out vec4 o; uniform sampler2D map; void main() { o = texture(map, uv0); if (o.a < 0.004) discard; }' };

// done once the graphics card has carried out all it was sent so far. The page is not held up meanwhile
async function carriedOut(renderer) {
  const gl = renderer.getContext();
  if (!gl.fenceSync) return;
  const sent = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
  gl.flush();
  for (let i = 0; i < 900 && gl.clientWaitSync(sent, 0, 0) === gl.TIMEOUT_EXPIRED; i++) await nextPicture();
  gl.deleteSync(sent);
}

// part: how many of the screen's dots it is worked out for. steps: how far the walk may go, first for the eye, then for what the gold mirrors
// edge: how wide a stretch of surface one reading of its slope takes in. Wider on small screens, so thin glints do not break into dots
// broad: how wide and soft the lamps of the mirrored room are, 0 to 1
export async function createGold(renderer, { part = 0.62, steps = [72, 26], edge = 0.045, broad = 0 } = {}) {
  const value = (v) => ({ value: v }), list = (n) => value(Array.from({ length: n }, () => new THREE.Vector4())), atlas = await createDigits();
  const u = { unproject: value(new THREE.Matrix4()), toChapter: value(new THREE.Matrix4()), atlas: value(atlas), centre: value(new THREE.Vector3()), from: value(new THREE.Vector3(10, 10, 10)), to: value(new THREE.Vector3(10, 10, 10)), mixes: value(new THREE.Vector3()), melt: value(0), time: value(0), pool: value(-99), lake: value(0), gain: value(1), grain: value(0.002), broad: value(broad), tips: list(DRIPS), drops: list(DRIPS), rings: list(DRIPS + 1) };
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: u, vertexShader: VERTEX, fragmentShader: FRAGMENT.replace('FIRST', steps[0]).replace('SECOND', steps[1]).replace('BASE_Y', BASE.toFixed(3)).replaceAll('EDGE', edge.toFixed(3)), depthTest: false, depthWrite: false, toneMapped: false, blending: THREE.NoBlending }));
  quad.frustumCulled = false;
  const target = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false }), scene = new THREE.Scene(), flat = new THREE.Camera();
  scene.add(quad);
  // laid behind everything else at a distance of its own, so the lens can find it
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, ...SHOW, uniforms: { map: value(target.texture), deep: value(1) }, transparent: true, depthWrite: true, toneMapped: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor }));
  mesh.frustumCulled = false;
  mesh.renderOrder = -10;
  mesh.userData.holds = [target, scene];
  const turn = new THREE.Matrix4();
  const draw = () => {
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.setRenderTarget(target);
    renderer.render(scene, flat);
    renderer.setRenderTarget(null);
  };
  return {
    mesh, u,
    // A card gets a program ready for good only when something is first drawn with it, and this program is a long one.
    // So it is drawn here once, four dots wide, and while the card is busy with it the page goes on
    async warm() {
      await compileFor(renderer, target, scene, flat);
      draw();
      await carriedOut(renderer);
    },
    // paints the gold as the camera sees it. away: how far off the lens should think it is
    paint(ctx, away) {
      const { near, far } = ctx.camera, w = Math.max(2, Math.round(ctx.W * ctx.D * part)), h = Math.max(2, Math.round(ctx.H * ctx.D * part));
      mesh.material.uniforms.deep.value = (far + near - (2 * far * near) / away) / (far - near);
      if (target.width !== w || target.height !== h) target.setSize(w, h);
      u.unproject.value.copy(ctx.camera.projectionMatrixInverse);
      u.toChapter.value.copy(ctx.inverse).multiply(turn.copy(ctx.camera.matrixWorld));
      u.time.value = ctx.t;
      u.grain.value = 2.2 / h * Math.tan((ctx.camera.fov * Math.PI) / 360) * 2; // one dot of the picture, at one unit away
      draw();
    },
  };
}
