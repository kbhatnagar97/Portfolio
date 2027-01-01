// The inside of his helmet, for the half screen in which we look out through his eyes: the soft dark rim of the opening, his breath on the glass,
// and a fine display drawn on it. It is one sheet of light laid over the picture, so it costs a single draw and no second view of the scene.
import * as THREE from 'three';
import { LIGHT } from '../../engine/picture.js';
import { RIVER } from './mirror.js';

const BREATH = 4.4; // seconds from one breath to the next
export const VIEW = 46; // how wide he sees from in there, in degrees
const VERTEX = 'out vec2 p; void main() { p = position.xy; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const FRAGMENT = `precision highp float; in vec2 p; out vec4 o;
  uniform float inside, through, wide, dot0, time, breath, beat, roll, slide, open, tall; uniform vec2 sparkAt, lean; uniform vec3 worldSpots[8]; uniform vec3 lookRight, lookUp, lookAhead, sparkWay;
  ${RIVER}
  float cloud(vec2 v) { vec2 i = floor(v), f = fract(v); f = f * f * (3.0 - 2.0 * f); return mix(mix(chance(i), chance(i + vec2(1.0, 0.0)), f.x), mix(chance(i + vec2(0.0, 1.0)), chance(i + 1.0), f.x), f.y); }
  float stroke(float d, float w) { return 1.0 - smoothstep(w, w + dot0 * 1.5, abs(d)); }
  // one heartbeat, drawn the way a monitor draws it
  float pulse(float u) { return exp(-pow((u - 0.2) / 0.016, 2.0)) - 0.32 * exp(-pow((u - 0.245) / 0.02, 2.0)) + 0.16 * exp(-pow((u - 0.44) / 0.06, 2.0)) + 0.07 * exp(-pow((u - 0.08) / 0.03, 2.0)); }
  void main() {
    vec2 q = p * vec2(wide, 1.0); vec3 c = vec3(0.0); float a = 0.0;
    if (inside > 0.001) {
      // the opening: an oval with flattened sides, a little lower than the middle because the brow hangs over it
      vec2 box = vec2(wide, 1.0) * open, e = abs(q - vec2(0.0, -0.03) - lean) / box; float rim = pow(pow(e.x, 3.4) + pow(e.y, 3.4), 1.0 / 3.4), shell = smoothstep(0.9, 1.02, rim), glass = 1.0 - shell;
      float turn = atan(q.x / box.x, -(q.y + 0.03) / box.y); // 0 at the bottom of the opening, growing to both sides
      // padding, and the edge of the glass catching the spark's light
      vec3 pad = vec3(0.011, 0.013, 0.02) * (0.7 + 0.5 * cloud(q * 40.0)) + vec3(1.0, 0.78, 0.5) * 0.06 * exp(-pow((rim - 0.93) / 0.03, 2.0)) * (0.5 + 0.5 * cos(turn - 2.2));
      // his breath: it blooms on the lower glass and clears again
      float mist = breath * smoothstep(1.0, 0.25, length((q - vec2(0.0, -0.95)) / vec2(wide * 0.9, 0.62))) * (0.45 + 0.55 * cloud(q * 3.0 + vec2(time * 0.05, -time * 0.08)) * cloud(q * 9.0 - time * 0.03));
      // the display: pale lines, one gold thing per reading
      vec3 pale = vec3(0.55, 0.8, 1.0), gold = vec3(1.0, 0.72, 0.3); float lines = 0.0, warm = 0.0;
      // the level. On a narrow screen it would be a line across the middle of everything
      vec2 h = mat2(cos(roll), -sin(roll), sin(roll), cos(roll)) * q; float span = abs(h.x) / wide;
      if (tall < 0.5) lines += stroke(h.y, dot0) * step(0.3, span) * step(span, 0.62) * 0.5 + stroke(span - 0.62, dot0) * step(abs(h.y), 0.022) * 0.7 + stroke(span - 0.3, dot0) * step(abs(h.y), 0.012) * 0.7;
      // a scale along the lower rim that runs on as the scroll does
      float low = smoothstep(0.95, 0.75, abs(turn)), mark = fract(turn / 0.045 + slide), fifth = step(fract((floor(turn / 0.045 + slide) + 0.5) / 5.0), 0.2);
      lines += (stroke(rim - 0.8, dot0) * 0.55 + step(mark, 0.1) * step(0.8 - 0.018 - 0.018 * fifth, rim) * step(rim, 0.8) * 0.8) * low;
      warm += smoothstep(0.014, 0.008, abs(turn)) * step(0.805, rim) * step(rim, 0.835) * low;
      // a ring that keeps the spark, and one in its own color round each world ahead, as large as it stands there
      vec2 s = q - sparkAt * vec2(wide, 1.0); float around = atan(s.y, s.x) + time * 0.25;
      lines += stroke(length(s) - 0.085, dot0) * step(0.22, fract(around / 1.5708)) * 0.8 + stroke(length(s) - 0.105, dot0 * 0.6) * step(fract(around / 0.19635 + 0.5), 0.12) * 0.6;
      vec3 rings = vec3(0.0);
      for (int i = 0; i < 8; i++) { float far = length(q - worldSpots[i].xy * vec2(wide, 1.0)), size = worldSpots[i].z; rings += worldTints[i] * (stroke(far - size, dot0 * 1.2) + 0.5 * smoothstep(0.006, 0.002, far) + 0.1 * smoothstep(size, size * 0.6, far)); }
      // his heart
      vec2 heart = tall > 0.5 ? vec2(0.0, -0.74) : vec2(wide * 0.56, -0.66); float reach = tall > 0.5 ? wide * 0.62 : 0.2, x = (q.x - heart.x) / reach;
      if (abs(x) < 1.0) { float u = fract(x * 1.25 - beat), y = heart.y + pulse(u) * 0.05; warm += stroke(q.y - y, dot0 * 1.2) * smoothstep(1.0, 0.7, abs(x)) * (0.35 + 0.65 * smoothstep(-1.0, 1.0, x)); }
      c = (pale * lines * 0.55 + gold * warm * 0.9 + rings * 0.9) * glass + vec3(0.72, 0.84, 1.0) * mist * 0.2 * glass + pad * shell;
      a = shell + mist * 0.16 * glass;
      c *= inside; a *= inside;
    }
    if (through > 0.001) {
      // in the glass itself the mirror's picture goes on, over the whole screen, and lets go of its gold as we come out on the other side
      vec3 ray = normalize(lookAhead + lookRight * p.x + lookUp * p.y), seen = riverMirrored(ray, sparkWay) * vec3(1.0, 1.25, 2.1);
      float edge = length(q) / length(vec2(wide, 1.0)); vec3 film = 0.5 + 0.5 * cos(6.28318 * (vec3(0.0, 0.33, 0.67) + edge * 1.4 - through * 0.8));
      vec3 coat = seen * mix(vec3(1.0, 0.72, 0.34), film, 0.12 * edge) * 0.8 + vec3(1.0, 0.7, 0.3) * 0.03;
      c = mix(c, coat, through); a = mix(a, 1.0, through);
    }
    o = vec4(c, a);
  }`;

// river: the mirror's own numbers, shared so both show one picture
export function createHelmet(river) {
  const value = (v) => ({ value: v }), u = { inside: value(0), through: value(0), wide: value(1.6), dot0: value(0.002), time: value(0), breath: value(0), beat: value(0), roll: value(0), slide: value(0), open: value(0.96), tall: value(0), sparkAt: value(new THREE.Vector2()), worldSpots: value(Array.from({ length: 8 }, () => new THREE.Vector3())), lean: value(new THREE.Vector2()), lookRight: value(new THREE.Vector3()), lookUp: value(new THREE.Vector3()), lookAhead: value(new THREE.Vector3()), sparkWay: value(new THREE.Vector3()), ...river };
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: u, vertexShader: VERTEX, fragmentShader: FRAGMENT, transparent: true, depthTest: false, depthWrite: false, toneMapped: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendEquation: THREE.AddEquation }));
  mesh.frustumCulled = false;
  mesh.renderOrder = 9; // over the river, which is seen through the glass
  mesh.layers.set(LIGHT);
  const spot = new THREE.Vector3();
  let beat = 0;
  const onScreen = (place, camera, out) => { spot.copy(place).project(camera); if (spot.z > 1) out.setX(9).setY(9); else out.setX(spot.x).setY(spot.y); };
  return {
    mesh, u,
    // inside: how far we are in the helmet. through: how far in the glass. open: how wide the opening is, more than 1 once we leave it
    // spark, worlds: places the display keeps. pulse: heartbeats a minute. slide: how far the scale has run. eye: where his eyes are
    set(ctx, { inside, through, open, spark, worlds, pulse, slide, eye }) {
      mesh.visible = inside > 0.001 || through > 0.001;
      beat += (ctx.dt * pulse) / 60;
      if (!mesh.visible) return;
      const breath = ((ctx.t / BREATH) % 1 + 1) % 1;
      u.inside.value = inside; u.through.value = through; u.open.value = open; u.slide.value = slide;
      u.wide.value = ctx.W / ctx.H; u.dot0.value = 1 / ctx.H; u.tall.value = ctx.tall ? 1 : 0;
      u.time.value = ctx.t; u.beat.value = beat % 1;
      u.breath.value = ctx.calm ? 0.5 : Math.min(1, breath / 0.22) * Math.max(0, 1 - breath) ** 1.6;
      u.roll.value = ctx.camera.rotation.z;
      onScreen(spark, ctx.camera, u.sparkAt.value);
      const tan = Math.tan((ctx.camera.fov * Math.PI) / 360);
      worlds.forEach((place, i) => { onScreen(place, ctx.camera, u.worldSpots.value[i]); u.worldSpots.value[i].z = river.worldsAt.value[i].w / tan; });
      u.lean.value.set(-ctx.ptr.sx * 0.03, -ctx.ptr.sy * 0.03); // the eye moves in the helmet, the rim stays on the head
      // the view out of his eyes toward where he is going, whichever way the lens itself looks at this moment
      const wide = Math.tan((VIEW * Math.PI) / 360);
      u.lookAhead.value.copy(worlds[0]).sub(eye).normalize();
      u.lookRight.value.crossVectors(u.lookAhead.value, ctx.up).normalize();
      u.lookUp.value.crossVectors(u.lookRight.value, u.lookAhead.value).multiplyScalar(wide);
      u.lookRight.value.multiplyScalar(wide * u.wide.value);
      u.sparkWay.value.copy(spark).sub(eye).normalize();
    },
  };
}
