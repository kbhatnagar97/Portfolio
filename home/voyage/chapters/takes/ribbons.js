// The lines of text themselves: long bands of light with a sentence running along each, and the grains their letters turn into on the way to the hole.
import * as THREE from 'three';
import { painted } from '../../../lib/painted.js';
import { LIGHT } from '../../engine/picture.js';
import { createGrains } from '../../engine/grains.js';
import { AROUND } from '../../../lib/orbits.js';
import { COUNT, SAMPLES, HOLE, ROAD_END, WAY_AT } from './way.js';

const WIDE = 0.44; // how broad a band is, in the chapter's own measure. The letters fill the middle 0.6 of it
const GAP = 3.2; // empty space between two rounds of the sentence, in letter heights
const RUN = 0.2, READ = 1.9; // how far the text runs in a second, and how far before the middle of its window a sentence begins when the lens comes to rest on it
const FACE = 'Instrument Serif';
const TINTS = ['#ffd9a6', '#fff3e2', '#ffb872', '#cfe1ff'];
const AWAY = `clamp((${(ROAD_END - 8).toFixed(1)} - P.z) / ${(ROAD_END - 8 - HOLE.z - 30).toFixed(1)}, 0.0, 1.0)`;

const pen = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d'); // only for measuring

// every sentence once, in two rows of one picture, so the letters stay sharp when the lens is right on them
function paintLetters(texts, small) {
  const W = small ? 2048 : 4096, H = W / 2, rowHigh = Math.floor(H / (COUNT * 2));
  pen.font = `400 100px "${FACE}"`;
  const per = texts.map((t) => pen.measureText(t).width / 100), size = Math.floor(Math.min((2 * W - 8) / (Math.max(...per) + GAP), rowHigh / 1.32));
  const rounds = texts.map((text, i) => ({ text, i, whole: (per[i] + GAP) * size }));
  // white on black: how much of a dot is inked is one number, so the card keeps one number a dot
  const map = painted(W, H, (x) => {
    x.fillStyle = '#000';
    x.fillRect(0, 0, W, H);
    x.fillStyle = '#fff';
    x.font = `400 ${size}px "${FACE}"`;
    x.textBaseline = 'alphabetic';
    for (const { text, i, whole } of rounds) for (const part of [0, 1]) {
      const top = (i * 2 + part) * rowHigh, left = (GAP * size) / 2 - (part * whole) / 2;
      x.save();
      x.beginPath(); x.rect(0, top, W, rowHigh); x.clip();
      x.fillText(text, left, top + rowHigh * 0.5 + size * 0.33);
      x.beginPath(); x.arc(left - (GAP * size) / 2 + (part ? whole : 0), top + rowHigh * 0.5, size * 0.07, 0, 7); x.fill(); // a dot where one round ends and the next begins
      x.restore();
    }
  }, { color: false });
  map.format = THREE.RedFormat;
  const rows = rounds.map(({ i, whole }) => ({ top: (i * 2 * rowHigh) / H, high: rowHigh / H, half: whole / 2 / W, whole: whole / W, long: (whole * WIDE * 0.6) / rowHigh }));
  return { map, rows };
}

const VERTEX = `
  uniform sampler2D way; uniform float row, time, readAt, readWide, ran, phase; uniform vec3 eye, right;
  out vec2 q; out float far0, fall, facing, win, level;
  ${WAY_AT}
  void main() {
    float i = position.x; vec4 a = wayAt(row, i); vec3 P = a.xyz, along = normalize(wayAt(row, i + 1.0).xyz - wayAt(row, i - 1.0).xyz);
    fall = ${AWAY};
    win = 1.0 - smoothstep(readWide * 0.7, readWide * 1.7, abs(i - readAt));
    // it never hangs still: slow waves run along it, wider where nobody has to read it
    float loose = (1.0 - 0.9 * win) * (0.10 + 0.55 * fall + 0.5 * smoothstep(-8.0, -40.0, P.y));
    P += vec3(sin(a.w * 0.31 + time * 0.40 + phase), sin(a.w * 0.23 - time * 0.33 + phase * 2.0), sin(a.w * 0.27 + time * 0.29 + phase * 3.0)) * loose;
    // a real band turns as it goes. Where it is read it faces the lens
    // and its letters stand upright whichever way it runs across the screen. Where it runs up or down it carries none
    vec3 toEye = normalize(eye - P), flat0 = normalize(along - toEye * dot(along, toEye)); float across = dot(flat0, right), sign0 = across < 0.0 ? -1.0 : 1.0;
    level = abs(across);
    vec3 reads = along * sign0, side = normalize(cross(toEye, reads));
    float turn = sin(a.w * 0.37 + time * 0.16 + phase * 5.0) * 1.35 * (1.0 - win);
    side = side * cos(turn) + cross(reads, side) * sin(turn);
    facing = abs(cos(turn));
    P += side * position.y * 0.5 * ${WIDE.toFixed(2)} * mix(1.0, 0.2, fall * fall * (3.0 - 2.0 * fall)) * (1.0 + clamp((distance(P, eye) - 14.0) / 22.0, 0.0, 2.6)); // from far away it is still a band, not a wire
    vec4 v = modelViewMatrix * vec4(P, 1.0);
    far0 = -v.z;
    q = vec2(sign0 * (a.w - ran), position.y * 0.5 + 0.5);
    gl_Position = projectionMatrix * v;
  }`;
const FRAGMENT = `precision highp float;
  in vec2 q; in float far0, fall, facing, win, level; out vec4 o;
  uniform sampler2D letters, deep; uniform vec4 lens, rows; uniform vec3 tint, hot; uniform float found, shown, focusAt, opening, time, phase, sentence; uniform vec2 quiet;
  float hash(float n) { return fract(sin(n * 127.1) * 43758.5453); }
  void main() {
    float z = texture(deep, gl_FragCoord.xy / lens.zw).r * 2.0 - 1.0, wall = 2.0 * lens.x * lens.y / (lens.y + lens.x - z * (lens.y - lens.x));
    if (wall < far0 * 0.997) discard; // something solid stands in front
    float e = abs(q.y * 2.0 - 1.0), round0 = q.x / sentence, part = fract(round0), ty = (q.y - 0.2) / 0.6;
    float at = part * rows.w, second = step(rows.z, at);
    vec2 uv = vec2(at - second * rows.z, 1.0 - (rows.x + (second + 1.0 - ty) * rows.y));
    vec2 gx = vec2(dFdx(round0) * rows.w, dFdx(ty) * rows.y), gy = vec2(dFdy(round0) * rows.w, dFdy(ty) * rows.y);
    float soft = exp2(clamp(abs(far0 - focusAt) / far0 * opening * 90.0 * (1.0 - 0.8 * win * found), 0.0, 3.5)); // out of focus the letters go soft
    float ink = ty > 0.0 && ty < 1.0 ? textureGrad(letters, uv, gx * soft, gy * soft).r * smoothstep(0.16, 0.42, level) : 0.0;
    // on the long way the letters let go, one after another
    float loose = hash(floor(q.x * 2.4) + phase * 17.0), gone = smoothstep(0.22, 0.8, fall + (loose - 0.6) * 0.3);
    float body = (1.0 - smoothstep(0.5, 1.0, e)) * 0.055 + exp(-pow((e - 0.88) / 0.07, 2.0)) * 0.3;
    float pulse = 1.0 + 1.5 * exp(-pow((fract(round0 * 0.13 - time * 0.04 + phase) - 0.5) * 8.0, 2.0)); // light keeps running along it
    vec3 c = mix(tint, hot, smoothstep(0.05, 0.6, fall)) * (body * (0.5 + 0.5 * facing) * (1.0 + 2.0 * fall) + ink * (1.15 + 1.6 * found * win)) * pulse;
    c *= (1.0 - gone) * shown * smoothstep(0.8, 3.2, far0) * mix(1.0, 0.4, (1.0 - win) * found);
    // the long way is seen end on from the road, where all of it lay on one spot as a bright knot behind the words. So it is only there near the lens, and ends well before the hole
    c *= (1.0 - smoothstep(0.5, 0.82, fall)) * mix(1.0, smoothstep(60.0, 22.0, far0), smoothstep(0.0, 0.12, fall));
    // the corner where the page's own words stand stays dark behind them
    vec2 on = gl_FragCoord.xy / lens.zw; float in0 = quiet.x < 0.0 ? on.x : 1.0 - on.x;
    c *= 1.0 - 0.97 * quiet.y * (quiet.x == 0.0 ? 1.0 - smoothstep(0.3, 0.4, on.y) : (1.0 - smoothstep(0.4, 0.52, in0)) * smoothstep(0.56, 0.68, on.y));
    // and no other line passes in front of the picture being looked at
    float overPrint = quiet.x == 0.0 ? smoothstep(0.34, 0.44, on.y) : smoothstep(0.46, 0.56, in0);
    c *= 1.0 - quiet.y * (1.0 - found) * overPrint * (1.0 - smoothstep(focusAt + 0.3, focusAt + 0.9, far0));
    o = vec4(c, 0.0);
  }`;

// the grains the letters become. They keep to their line, spread out, and wind into the disc with it
const GRAINS = `
  float row = more.x, k = fract(seed.x + flow * 0.011 * (0.7 + 0.6 * seed.w)), i = mix(from[int(row)], ${(SAMPLES - 1).toFixed(1)}, pow(k, 0.92));
  vec4 a = wayAt(row, i), b = wayAt(row, i + 2.0); vec3 P = a.xyz;
  float fall = ${AWAY}, close = 1.0 - smoothstep(5.0, 22.0, distance(P, hole));
  P += (vec3(seed.y, seed.z, fract(seed.w * 7.3)) - 0.5) * mix(0.3, 2.4, fall) * (1.0 - 0.6 * close);
  float seen = 1.0; g.at = around(P - hole, eye - hole, seen) + hole;
  g.speed = (b.xyz - a.xyz) * 0.5 * (${(SAMPLES - 1).toFixed(1)} - from[int(row)]) * 0.011 * rate;
  g.size = 0.02 + 0.06 * pow(fract(seed.w * 5.3), 4.0);
  g.color = mix(tints[int(row)] * 1.3, vec3(1.0, 0.5, 0.15) * 2.0, smoothstep(0.45, 1.0, k)) * (0.7 + 0.8 * fract(seed.w * 9.1));
  g.power = seen * smoothstep(0.0, 0.07, k) * smoothstep(1.0, 0.95, k) * 1.25 * amount * (1.0 - 0.55 * close) * smoothstep(64.0, 24.0, distance(eye, P));`; // from far away every grain is at least a dot, and the whole long way lay on one spot as a bright knot

// texts: one sentence for each line. way: from way.js
export function createRibbons({ texts, way, small }) {
  const value = (v) => ({ value: v }), group = new THREE.Group(), { map, rows } = paintLetters(texts, small);
  const places = new Float32Array(SAMPLES * 2 * 3), index = [];
  for (let k = 0; k < SAMPLES; k++) {
    places.set([k, -1, 0, k, 1, 0], k * 6);
    if (k < SAMPLES - 1) index.push(k * 2, k * 2 + 1, k * 2 + 2, k * 2 + 1, k * 2 + 3, k * 2 + 2);
  }
  const strip = new THREE.BufferGeometry();
  strip.setAttribute('position', new THREE.BufferAttribute(places, 3));
  strip.setIndex(index);
  const eye = value(new THREE.Vector3()), right = value(new THREE.Vector3(1, 0, 0)), time = value(0), shared = { right, way: value(way.picture), letters: value(map), deep: value(null), lens: value(new THREE.Vector4()), eye, time, focusAt: value(10), opening: value(0), shown: value(1), quiet: value(new THREE.Vector2(-1, 0)), hot: value(new THREE.Color(1.0, 0.45, 0.14)) };
  const bands = way.lines.map((line, i) => {
    const row = rows[i], u = { ...shared, row: value(i), readAt: value(line.readIndex), readWide: value(40), ran: value(i * 2.7), phase: value(i * 1.37 + 0.3), found: value(0), tint: value(new THREE.Color(TINTS[i])), rows: value(new THREE.Vector4(row.top, row.high, row.half, row.whole)), sentence: value(row.long) };
    const mesh = new THREE.Mesh(strip, new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: u, vertexShader: VERTEX, fragmentShader: FRAGMENT, transparent: true, depthTest: false, depthWrite: false, toneMapped: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor }));
    mesh.frustumCulled = false;
    mesh.layers.set(LIGHT);
    mesh.renderOrder = 1;
    group.add(mesh);
    // where along the line a sentence has to begin so that it starts at the left of the screen
    const first = way.at(i, line.readIndex - line.side * READ * 9, new THREE.Vector4()).w;
    return { mesh, u, first, long: row.long, was: 0 };
  });

  const per = small ? 520 : 1500, flow = value(0), rate = value(1), amount = value(1);
  const grains = createGrains({
    count: COUNT * per, seed: 21, more: (n) => [Math.floor(n / per), 0, 0, 0],
    uniforms: { way: shared.way, flow, rate, amount, eye, hole: value(HOLE), from: value(way.lines.map((l) => l.breakIndex)), tints: value(TINTS.map((t) => new THREE.Color(t))) },
    declare: `uniform sampler2D way; uniform float flow, rate, amount, from[${COUNT}]; uniform vec3 eye, hole, tints[${COUNT}]; ${WAY_AT} ${AROUND}`, place: GRAINS,
  });
  grains.mesh.renderOrder = 2;
  group.add(grains.mesh);

  return {
    group, bands, grains, quiet: shared.quiet.value, // x: which top corner the words stand in, left under zero, or zero for the foot of a tall screen. y: how much they are there
    // here: the camera in the chapter's own space, and which way is right for it. found: for each line, how much the lens is on it. shown: how much of the bands is left. grainy: how much of the grains
    set(ctx, here, toRight, found, shown, grainy = 1) {
      amount.value = grainy;
      const speed = 1 + ctx.heat * 4;
      flow.value += ctx.dt * speed;
      rate.value = speed;
      time.value = ctx.t;
      eye.value.copy(here);
      right.value.copy(toRight);
      shared.deep.value = ctx.deep;
      shared.lens.value.set(ctx.camera.near, ctx.camera.far, ctx.W * ctx.D, ctx.H * ctx.D);
      shared.focusAt.value = ctx.lens.focusAt;
      shared.opening.value = ctx.lens.opening;
      shared.shown.value = shown;
      for (const [i, band] of bands.entries()) {
        // the text runs all the time, slower while it is read. As the lens arrives it slides so that the sentence starts at the left
        const f = found[i], arriving = f > band.was ? f * (1 - f) * 4 : 0, off = ((band.first - band.u.ran.value) % band.long + band.long * 1.5) % band.long - band.long * 0.5;
        band.u.ran.value += ctx.dt * (RUN * speed * (1 - 0.65 * f) + off * arriving * 5);
        band.was = f;
        band.u.found.value = f;
        band.mesh.visible = shown > 0.002;
      }
      grains.set(ctx);
    },
  };
}
