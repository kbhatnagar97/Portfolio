// The loading screen's light: everything starts as one point, bursts, and settles into the sea of light round the hole. A ring closes round the dark middle as the page arrives.
// These are the very grains of the flight's own sea (lib/orbits.js), seen from the place where its camera begins (pose.js), so the flight only has to add the rest of them.
// Plain WebGL without a library, because this has to be there before anything else is. It runs beside the page (worker.js), so it moves while the page works.
import { AROUND, ORBIT } from '../lib/orbits.js';
import { FAR_OFF, lensAt } from './pose.js';

const BURST = 2.3; // seconds from the one point to the calm sea
const bornAt = (t) => { const k = clamp(t / BURST); return 0.16 + 0.84 * (1 - (1 - k) ** 1.9); }; // it has just burst when the first picture is painted, and settles slowly
const CLOSES = BURST * 0.8; // seconds before which the ring is not closed, however quickly the page is there
const HANDS = 10, WAKE = 0.045; // the last places the hand was at, and the seconds between two of them
const WAVE_SPEED = 9, WAVE_LASTS = 2.6; // as in the flight's sea (voyage/cast/sea.js)
const FLARE = 1.1, KINDLED = 0.12; // seconds the closed ring shines brighter, and how long it takes to get there
const LONGEST_STEP = 1 / 30;
const RICH = 4.2; // there are fewer grains here than in the flight, so each gives more
const DARK = [0.0078, 0.0118, 0.0314]; // the page's own ground

const GRAIN = `#version 300 es
  precision highp float; precision highp int;
  uniform vec3 eye; uniform mat3 turn; uniform vec2 zoom; uniform vec3 hands[${HANDS}]; uniform vec4 wave; uniform float tall, time, rich, part; out vec3 tint;
  ${ORBIT} ${AROUND}
  void main() {
    vec4 s = chance(gl_VertexID); vec3 home = homeOf(gl_VertexID, s); float seen = 1.0, lit = 0.0; // lit: how hard the hand just touched it
    vec2 d = home.xz - wave.xy; float far = length(d), band = exp(-pow((far - wave.z) * 0.8, 2.0)) * wave.w;
    home += vec3(d.x / max(far, 1e-3) * 0.5, 1.5, d.y / max(far, 1e-3) * 0.5) * band;
    vec3 v = turn * (around(home, eye, seen) - eye); float z = -v.z;
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 1.0; tint = vec3(0.0);
    if (z < 0.1) return;
    vec2 at = v.xy * zoom / z, wide = vec2(zoom.y / zoom.x, 1.0);
    // the hand parts the sea like water, and the furrow closes behind it. No two grains give way equally far, so it has no edge
    float gives = 0.15 + 1.05 * fract(s.w * 7.3);
    for (int i = 0; i < ${HANDS}; i++) {
      vec2 off = at * wide - hands[i].xy; float away = length(off), near = max(0.0, 1.0 - away / 0.2) * hands[i].z;
      at += off / max(away, 1e-3) * near * near * 0.085 * gives / wide; lit = max(lit, near * near * 0.8);
    }
    if (abs(at.x) > 1.05 || abs(at.y) > 1.05) return;
    float size = (0.0062 + 0.0135 * beadOf(s)) * zoom.y * tall / z, power = seen * min(1.0, size * size * 0.9) * smoothstep(0.08, 0.7, z) * glowOf(home, s, lit, time) * (1.0 + 1.6 * band) * rich;
    // before the fire comes round all of it is blue
    float crest = crestOf(home), around = fract(atan(at.x * wide.x, at.y) / 6.2831853), passed = mix(smoothstep(-0.01, 0.09, around) * (1.0 - smoothstep(part - 0.10, part + 0.01, around)), 1.0, smoothstep(0.88, 1.0, part)), deep = fract(s.z * 9.1);
    vec3 cold = mix(vec3(0.05, 0.20, 1.0), vec3(0.30, 0.78, 1.0), 0.35 * crest + 0.65 * deep * deep) * 1.15;
    tint = mix(cold, tintOf(home, s, lit) * vec3(1.0, 1.0, 1.25), passed); tint = mix(tint, vec3(1.0, 0.62, 0.24), band * passed) * power; // a wave carries the color of what it runs through
    gl_PointSize = min(max(size, 1.1) * 1.7, 60.0); gl_Position = vec4(at, 0.0, 1.0);
  }`;
const DOT = `#version 300 es
  precision highp float; in vec3 tint; out vec4 o;
  void main() { float d = length(gl_PointCoord - 0.5) * 2.0; if (d > 1.0) discard; o = vec4(tint * exp(-d * d * 3.4) * 1.5, 1.0); }`;
const SHEET = `#version 300 es
  void main() { gl_Position = vec4(vec2(gl_VertexID & 1, gl_VertexID >> 1) * 4.0 - 1.0, 0.0, 1.0); }`;
const VEIL = `#version 300 es
  precision mediump float; uniform vec4 color; out vec4 o; void main() { o = color; }`;
// The ring where light circles the hole. What has arrived burns, the rest is a cold hairline
const RING = `#version 300 es
  precision highp float; uniform vec2 middle; uniform float ring, sharp, part, there, flare, time; out vec4 o;
  void main() {
    vec2 p = gl_FragCoord.xy - middle; float d = length(p), off = (d - ring) / sharp, around = fract(atan(p.x, p.y) / 6.2831853), lit = 1.0 - smoothstep(part - 0.002, part + 0.002, around);
    float warm = mix(smoothstep(-0.01, 0.10, around) * (1.0 - smoothstep(part - 0.09, part + 0.012, around)), 1.0, smoothstep(0.9, 1.0, part)); // the glow fades in and out along the ring, only the line itself has ends
    float line = exp(-off * off * 0.55), soft = exp(-abs(off) * (off < 0.0 ? 0.16 : 0.045)), wide = exp(-abs(off) * (off < 0.0 ? 0.08 : 0.011));
    float alive = 0.82 + 0.18 * sin(around * 50.0 - time * 2.2) * sin(around * 23.0 + time * 1.3);
    vec3 fire = vec3(1.0, 0.82, 0.56) * line * 1.25 * lit + (vec3(1.0, 0.50, 0.16) * soft * 0.30 + vec3(1.0, 0.36, 0.08) * wide * 0.10) * warm;
    vec3 cold = vec3(0.16, 0.38, 1.0) * (line * 0.5 * (1.0 - lit) + (soft * 0.10 + wide * 0.04) * (1.0 - warm));
    float turned = fract(part - around), behind = min(turned, 1.0 - turned) * 6.2831853; vec2 tip = vec2(sin(part * 6.2831853), cos(part * 6.2831853)) * ring; float head = exp(-length(p - tip) / sharp * 0.20) + 0.45 * exp(-length(p - tip) / sharp * 0.05);
    vec3 color = cold + fire * alive * (1.0 + 0.9 * exp(-behind * 3.0)) + vec3(1.0, 0.86, 0.64) * head * 0.9 * smoothstep(0.0, 0.02, part) * (1.0 - flare);
    o = vec4(color * there * (1.0 + flare * 1.9), 1.0);
  }`;

const clamp = (v) => Math.min(1, Math.max(0, v));
const smooth = (v) => { const k = clamp(v); return k * k * (3 - 2 * k); };
const lerp = (a, b, k) => a + (b - a) * k;

function programOf(gl, vertex, fragment) {
  const program = gl.createProgram();
  for (const [kind, text] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
    const shader = gl.createShader(kind);
    gl.shaderSource(shader, text);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) || 'the light could not be made');
  const at = {};
  for (let i = 0; i < gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS); i++) { const { name } = gl.getActiveUniform(program, i); at[name.replace('[0]', '')] = gl.getUniformLocation(program, name); }
  return { program, at };
}

export function createLight(canvas, { count, size }) {
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, preserveDrawingBuffer: true }); // the last picture stays and fades, so whatever moves draws a trail
  if (!gl) throw new Error('no WebGL 2');
  const grains = programOf(gl, GRAIN, DOT), veil = programOf(gl, SHEET, VEIL), ring = programOf(gl, SHEET, RING);
  gl.bindVertexArray(gl.createVertexArray()); // the grains have no corners of their own, only a number

  let W = 1, H = 1, D = 1, t = 0, flow = 0, part = 0, goal = 0, closed = 0, whenClosed = null, dropped = 0, next = 0;
  const hand = { x: 0, y: 0, strength: 0, own: 0 }, trail = Array.from({ length: HANDS }, () => ({ x: 0, y: 0, strength: 0 })), hands = new Float32Array(HANDS * 3), wave = { age: WAVE_LASTS, x: 0, z: 0 };

  const resize = ({ W: w, H: h, D: d }) => {
    [W, H, D] = [w, h, d];
    canvas.width = Math.round(W * D);
    canvas.height = Math.round(H * D);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(...DARK, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
  };
  const lens = () => lensAt(W, H, lerp(FAR_OFF, 1, smooth(part)));
  // from the middle of the screen in pixels to a part of half its height, which is how the shader measures
  const measured = ({ x, y }) => ({ x: x / (H / 2), y: -y / (H / 2) });

  // where no hand is, a ghost draws slow loops through the sea
  const moveHand = (dt) => {
    hand.own *= Math.exp(-0.9 * dt);
    const ghost = { x: Math.sin(t * 0.9) * 0.62 * Math.min(1.5, W / H), y: Math.sin(t * 1.43) * 0.55 }, at = hand.own > 0.08 ? hand : ghost, strength = Math.max(hand.own, 0.4 * smooth((t - BURST) / 1.2));
    hand.strength += (strength - hand.strength) * (1 - Math.exp(-6 * dt));
    for (const one of trail) one.strength *= Math.exp(-3.2 * dt);
    dropped += dt;
    if (dropped > WAKE) { dropped = 0; Object.assign(trail[next], { x: at.x, y: at.y, strength: hand.strength }); next = (next + 1) % HANDS; }
    trail.forEach((one, i) => hands.set([one.x, one.y, one.strength], i * 3));
  };
  const arrive = (dt) => {
    // it never stands still while it waits for the next step to be done, and never claims to be finished either
    part = goal < 1 ? part + Math.max(0, goal - part) * (1 - Math.exp(-4 * dt)) + Math.max(0, Math.min(0.94, goal + 0.3) - part) * 0.22 * dt : Math.min(1, part + Math.max((1 - part) * 5 * dt, 0.35 * dt));
    part = Math.min(part, clamp(t / CLOSES));
    if (part < 1) return;
    if (!closed) { Object.assign(wave, { age: 0, x: 0, z: 0 }); whenClosed?.(flow); }
    closed += dt;
  };

  const paint = () => {
    const { eye, turn, tan, ring: wide } = lens(), born = bornAt(t), spent = wave.age / WAVE_LASTS;
    gl.enable(gl.BLEND);
    gl.useProgram(veil.program);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.uniform4f(veil.at.color, ...DARK, 0.42);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.blendFunc(gl.ONE, gl.ONE);
    gl.useProgram(grains.program);
    gl.uniform3fv(grains.at.eye, eye);
    gl.uniformMatrix3fv(grains.at.turn, false, turn);
    gl.uniform2f(grains.at.zoom, H / W / tan, 1 / tan);
    gl.uniform3fv(grains.at.hands, hands);
    gl.uniform4f(grains.at.wave, wave.x, wave.z, 0.4 + wave.age * WAVE_SPEED, spent < 1 ? (1 - spent) ** 2 : 0);
    gl.uniform1f(grains.at.tall, H * D * 0.5);
    gl.uniform1f(grains.at.time, t);
    gl.uniform1f(grains.at.flow, flow);
    gl.uniform1f(grains.at.born, born);
    gl.uniform1f(grains.at.part, part);
    gl.uniform1f(grains.at.rich, lerp(46, RICH, smooth((born - 0.16) / 0.5))); // while they are packed together the sea's own shader holds them back, and here the burst is the first thing to be seen
    gl.drawArrays(gl.POINTS, 0, count);
    gl.useProgram(ring.program);
    gl.uniform2f(ring.at.middle, canvas.width / 2, canvas.height / 2);
    gl.uniform1f(ring.at.ring, wide * D);
    gl.uniform1f(ring.at.sharp, D);
    gl.uniform1f(ring.at.part, part >= 1 ? 1.01 : part);
    gl.uniform1f(ring.at.there, smooth((born - 0.35) / 0.35));
    gl.uniform1f(ring.at.flare, closed ? smooth(closed / KINDLED) * (1 - clamp(closed / FLARE)) ** 2 : 0);
    gl.uniform1f(ring.at.time, t);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  };

  resize(size);
  return {
    resize,
    told(much) { goal = Math.max(goal, much); },
    touch(at) { Object.assign(hand, measured(at), { own: 1 }); },
    // a press sends a wave out from that place on the water
    press(at) {
      const { eye, turn, tan } = lens(), { x, y } = measured(at), way = [0, 1, 2].map((i) => turn[i * 3] * x * tan + turn[i * 3 + 1] * y * tan - turn[i * 3 + 2]), far = -eye[1] / way[1];
      Object.assign(wave, { age: 0, x: eye[0] + way[0] * far, z: eye[2] + way[2] * far });
    },
    // closes the ring, and says when it is closed and how far the sea has turned
    leave(done) { goal = 1; whenClosed = done; },
    step(seconds) {
      const dt = Math.min(seconds, LONGEST_STEP);
      t += dt;
      flow += dt * lerp(3, 1, smooth(part)); // it whirls while it waits and slows down to the pace of the flight
      wave.age = Math.min(WAVE_LASTS, wave.age + dt);
      moveHand(dt);
      arrive(dt);
      paint();
      return closed < 3;
    },
  };
}
