// The name, written in thousands of grains of light. They come in as a slow whirl, gather into letters, give way to a hand,
// turn to gold one letter after another as the page gets ready, and in the end all fall into one point.
// Plain WebGL without a library, because this has to be there before anything else is. It runs beside the page (see worker.js), so it moves while the page works.

const GATHER = 1.15, FALL = 0.95; // seconds it takes them to find their letters, and to fall together
const REACH = 92; // how far round the hand they give way, in pixels of the page
const LONGEST_STEP = 1 / 30;
const DARK = [0.0078, 0.0118, 0.0314]; // the page's own ground

const GRAIN = `#version 300 es
  in vec4 now; in vec4 seed; uniform vec2 half_; uniform float sharp, time; out vec3 tint;
  void main() {
    float big = pow(seed.z, 9.0), lively = 0.72 + 0.28 * sin(time * (1.2 + seed.w * 2.4) + seed.x * 80.0);
    vec3 blue = mix(vec3(0.05, 0.20, 1.0), vec3(0.22, 0.66, 1.0), seed.y), gold = mix(vec3(1.0, 0.42, 0.10), vec3(1.0, 0.80, 0.46), seed.y);
    tint = mix(blue, gold, now.z) * lively * (0.72 + 1.1 * big) + vec3(1.0, 0.86, 0.6) * now.w * 0.8;
    gl_PointSize = (1.35 + 2.4 * big + 2.0 * now.w) * sharp; gl_Position = vec4(now.x / half_.x, -now.y / half_.y, 0.0, 1.0);
  }`;
const DOT = `#version 300 es
  precision mediump float; in vec3 tint; out vec4 o;
  void main() { float d = length(gl_PointCoord - 0.5) * 2.0; o = vec4(tint * (1.0 - smoothstep(0.35, 1.0, d)), 1.0); }`;
const SHEET = `#version 300 es
  void main() { gl_Position = vec4(vec2(gl_VertexID & 1, gl_VertexID >> 1) * 4.0 - 1.0, 0.0, 1.0); }`;
const VEIL = `#version 300 es
  precision mediump float; uniform vec4 color; out vec4 o; void main() { o = color; }`;

const clamp = (v) => Math.min(1, Math.max(0, v));
const smooth = (v) => { const k = clamp(v); return k * k * (3 - 2 * k); };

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
  return program;
}

export function createLight(canvas, { count, size }) {
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, preserveDrawingBuffer: true }); // the last picture stays and fades, so whatever moves draws a trail
  if (!gl) throw new Error('no WebGL 2');
  const grains = programOf(gl, GRAIN, DOT), veil = programOf(gl, SHEET, VEIL), at = (program, name) => gl.getUniformLocation(program, name);
  const places = { half: at(grains, 'half_'), sharp: at(grains, 'sharp'), time: at(grains, 'time'), color: at(veil, 'color') };

  // now: x, y, how golden, how bright from having just turned. seed: four chances that stay with a grain
  const now = new Float32Array(count * 4), speed = new Float32Array(count * 2), seed = new Float32Array(count * 4).map(() => Math.random()), from = new Float32Array(count * 2);
  let letters = null; // x, y and the place in reading order, 0 to 1, of every grain
  let W = 1, H = 1, D = 1, t = 0, gatheredFor = 0, part = 0, goal = 0, falling = -1, fallen = null;
  const hand = { x: 0, y: 0, vx: 0, vy: 0, strength: 0 };

  const vertices = gl.createVertexArray(), moving = gl.createBuffer(), fixed = gl.createBuffer(), bare = gl.createVertexArray();
  gl.bindVertexArray(vertices);
  for (const [buffer, data, name, use] of [[moving, now, 'now', gl.DYNAMIC_DRAW], [fixed, seed, 'seed', gl.STATIC_DRAW]]) {
    const place = gl.getAttribLocation(grains, name);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, data, use);
    gl.enableVertexAttribArray(place);
    gl.vertexAttribPointer(place, 4, gl.FLOAT, false, 0, 0);
  }

  // where a grain drifts while it has no letter yet: a wide flat whirl
  const whirl = (i) => {
    const r = Math.max(W, H) * (0.08 + 0.52 * seed[i * 4] ** 0.7), a = seed[i * 4 + 1] * Math.PI * 2 + t * 60 / (40 + r) + r * 0.006;
    return [Math.cos(a) * r, Math.sin(a) * r * 0.42 + (seed[i * 4 + 2] - 0.5) * 30];
  };
  const resize = ({ W: w, H: h, D: d }) => {
    const first = W === 1;
    [W, H, D] = [w, h, d];
    canvas.width = Math.round(W * D);
    canvas.height = Math.round(H * D);
    gl.viewport(0, 0, canvas.width, canvas.height);
    if (first) for (let i = 0; i < count; i++) [now[i * 4], now[i * 4 + 1]] = whirl(i);
  };

  const drift = (dt) => {
    const sure = letters ? smooth(gatheredFor / GATHER) : 0, pull = 5 + sure * 34, hold = Math.exp(-(2.2 + sure * 4.6) * dt), { x: hx, y: hy, strength } = hand;
    for (let i = 0; i < count; i++) {
      const p = i * 4, q = i * 2, late = clamp((sure - seed[p + 3] * 0.35) / 0.65);
      let hx0 = 0, hy0 = 0;
      if (late < 1) [hx0, hy0] = whirl(i);
      if (letters) {
        const lx = letters[i * 3], ly = letters[i * 3 + 1] + Math.sin(lx * 0.011 - t * 2.1) * 2.2; // even at rest a slow wave runs through the name
        hx0 += (lx - hx0) * late;
        hy0 += (ly - hy0) * late;
      }
      let vx = speed[q] * hold + (hx0 - now[p]) * pull * dt, vy = speed[q + 1] * hold + (hy0 - now[p + 1]) * pull * dt;
      const dx = now[p] - hx, dy = now[p + 1] - hy, near = 1 - Math.hypot(dx, dy) / REACH;
      if (near > 0 && strength > 0.01) {
        const shove = near * strength, far = Math.hypot(dx, dy) || 1;
        vx += (dx / far * 2600 * shove + hand.vx * 5 * shove - dy / far * 900 * shove) * dt;
        vy += (dy / far * 2600 * shove + hand.vy * 5 * shove + dx / far * 900 * shove) * dt;
      }
      speed[q] = vx;
      speed[q + 1] = vy;
      now[p] += vx * dt;
      now[p + 1] += vy * dt;
      // it turns to gold when as much of the page has arrived as lies before it in the name
      const lit = letters && part > letters[i * 3 + 2] ? 1 : 0;
      if (lit && now[p + 2] === 0) now[p + 3] = seed[p + 3] > 0.55 ? 1 : 0.25;
      now[p + 2] = lit ? Math.min(1, now[p + 2] + dt * 3.4) : 0;
      now[p + 3] *= Math.exp(-4.5 * dt);
    }
  };
  // everything winds down into the middle, the nearest first
  const fall = (dt) => {
    falling += dt / FALL;
    const wide = Math.hypot(W, H) / 2;
    for (let i = 0; i < count; i++) {
      const p = i * 4, x = from[i * 2], y = from[i * 2 + 1], wait = Math.min(0.34, (Math.hypot(x, y) / wide) * 0.3 + seed[p + 3] * 0.08), k = clamp((falling - wait) / (1 - wait)), left = 1 - k * k * k, turn = k * k * 3.4, c = Math.cos(turn), s = Math.sin(turn);
      now[p] = (x * c - y * s) * left;
      now[p + 1] = (x * s + y * c) * left;
      now[p + 2] = Math.min(1, now[p + 2] + dt * 4);
      now[p + 3] = Math.max(now[p + 3] * Math.exp(-4.5 * dt), k * k * 0.35);
    }
    if (falling >= 1 && fallen) { fallen(); fallen = null; }
  };

  const paint = () => {
    gl.enable(gl.BLEND);
    gl.useProgram(veil);
    gl.bindVertexArray(bare);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.uniform4f(places.color, ...DARK, 0.36);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.useProgram(grains);
    gl.bindVertexArray(vertices);
    gl.blendFunc(gl.ONE, gl.ONE);
    gl.bindBuffer(gl.ARRAY_BUFFER, moving);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, now);
    gl.uniform2f(places.half, W / 2, H / 2);
    gl.uniform1f(places.sharp, D);
    gl.uniform1f(places.time, t);
    // packed into one point each of them gives less, or the middle would only be a white square
    gl.drawArrays(gl.POINTS, 0, falling < 0 ? count : Math.max(600, Math.round(count * (1 - 0.9 * clamp(falling) ** 6))));
  };

  resize(size);
  gl.clearColor(...DARK, 1);
  gl.clear(gl.COLOR_BUFFER_BIT);
  return {
    resize,
    write(dots) { if (!letters) gatheredFor = 0; letters = dots; },
    told(much) { goal = Math.max(goal, much); },
    touch({ x, y }) { hand.vx += (x - hand.x) * 14; hand.vy += (y - hand.y) * 14; Object.assign(hand, { x, y, strength: 1 }); },
    leave(done) { if (falling >= 0) return; falling = 0; fallen = done; for (let i = 0; i < count; i++) { from[i * 2] = now[i * 4]; from[i * 2 + 1] = now[i * 4 + 1]; } },
    step(seconds) {
      const dt = Math.min(seconds, LONGEST_STEP);
      t += dt;
      gatheredFor += letters ? dt : 0;
      // it never stands still while it waits for the next step to be done, and never claims to be finished either
      part += Math.max(0, goal - part) * (1 - Math.exp(-4 * dt)) + (goal < 1 ? Math.max(0, Math.min(0.96, goal + 0.3) - part) * 0.22 * dt : 0);
      hand.strength *= Math.exp(-2.4 * dt);
      hand.vx *= Math.exp(-9 * dt);
      hand.vy *= Math.exp(-9 * dt);
      if (falling < 0) drift(dt); else fall(dt);
      paint();
      return falling < 1.15;
    },
    free() { gl.getExtension('WEBGL_lose_context')?.loseContext(); },
  };
}
