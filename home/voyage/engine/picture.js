// The lens. Solid things are painted first and brought in and out of focus. Then light is laid over them: grains, sparks and lines, which work out their own blur.
// Last comes what a camera would add:
// a glow around what is brighter than white, colors that part at the edges when it moves fast, grain.
import * as THREE from 'three';

const FULL = 'out vec2 uv0; void main() { uv0 = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 1.0, 1.0); }';
const HEAD = 'precision highp float; in vec2 uv0; out vec4 o; uniform sampler2D map; uniform vec2 px;';

const SHRINK = `${HEAD} uniform float first;
  vec3 at(vec2 d) { return min(texture(map, uv0 + d * px).rgb, vec3(24.0)); }
  void main() {
    vec3 c = at(vec2(0.0)) * 0.25 + (at(vec2(-1.0)) + at(vec2(1.0)) + at(vec2(-1.0, 1.0)) + at(vec2(1.0, -1.0))) * 0.125
           + (at(vec2(-2.0, 0.0)) + at(vec2(2.0, 0.0)) + at(vec2(0.0, -2.0)) + at(vec2(0.0, 2.0))) * 0.0625;
    if (first > 0.5) c *= smoothstep(0.85, 2.2, max(c.r, max(c.g, c.b)));
    o = vec4(c, 1.0);
  }`;
const GROW = `${HEAD}
  void main() {
    vec3 c = texture(map, uv0).rgb * 0.25;
    for (int i = 0; i < 4; i++) {
      vec2 d = vec2(i < 2 ? -1.0 : 1.0, i % 2 == 0 ? -1.0 : 1.0);
      c += (texture(map, uv0 + d * px).rgb + texture(map, uv0 + vec2(d.x, 0.0) * px).rgb + texture(map, uv0 + vec2(0.0, d.y) * px).rgb) * 0.0625;
    }
    o = vec4(c, 1.0);
  }`;

// how blurred something is, by how far away it is. In parts of the picture's height
const BLUR = `uniform sampler2D far; uniform vec4 lens; uniform vec2 range; // lens: focus distance, opening, most blur, height in pixels
  float distanceAt(vec2 uv) { float z = texture(far, uv).r * 2.0 - 1.0; return 2.0 * range.x * range.y / (range.y + range.x - z * (range.y - range.x)); }
  float blurOf(vec2 uv) { float d = distanceAt(uv); return clamp(lens.y * (d - lens.x) / max(d, 0.001), -lens.z, lens.z); }`;
const FOCUS = `${HEAD} ${BLUR}
  void main() {
    float here = blurOf(uv0), reach = max(abs(here), lens.z * 0.35), sum = 1.0, most = abs(here);
    vec3 c = min(texture(map, uv0).rgb, vec3(12.0));
    float turn = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) * 6.283;
    for (int i = 1; i < TAPS; i++) {
      float r = sqrt(float(i) / float(TAPS)), a = float(i) * 2.39996 + turn; vec2 uv = uv0 + vec2(cos(a), sin(a)) * r * reach * vec2(px.x / px.y, 1.0);
      float b = blurOf(uv), covers = smoothstep(r * reach * 0.6, r * reach, abs(b)); // only what is itself blurred this wide may spill over here
      if (b > here + 0.002) covers *= smoothstep(0.0, lens.z * 0.5, abs(here)); // and what lies behind never spills over something sharp in front
      vec3 s = min(texture(map, uv).rgb, vec3(12.0));
      covers *= 1.0 + 0.6 * smoothstep(0.7, 2.0, max(s.r, max(s.g, s.b))); // bright spots open into discs
      c += s * covers; sum += covers; most = max(most, abs(b) * step(0.5, covers));
    }
    o = vec4(c / sum, smoothstep(0.0006, 0.0035, most));
  }`;

// takes the sand out of the blur
const SETTLE = `${HEAD}
  void main() { vec4 c = texture(map, uv0) * 0.28; for (int i = 0; i < 4; i++) { vec2 d = vec2(i < 2 ? -1.0 : 1.0, i % 2 == 0 ? -1.0 : 1.0); c += texture(map, uv0 + d * px * 0.75) * 0.11 + texture(map, uv0 + vec2(d.x + d.y, d.x - d.y) * px * 0.95) * 0.07; } o = c; }`;

const MIX = `${HEAD} uniform sampler2D soft; uniform float focused; void main() { vec3 c = texture(map, uv0).rgb; if (focused > 0.0) { vec4 s = texture(soft, uv0); c = mix(c, s.rgb, s.a); } o = vec4(clamp(c, 0.0, 9.0), 1.0); }`; // a glint on polished metal is thousands of times brighter than paper, and would fog the whole picture

const FINISH = `${HEAD} uniform sampler2D glow; uniform float amount, split, grain, dim, time, pull; uniform vec4 wash;
  vec3 rolloff(vec3 c) { vec3 over = step(vec3(0.85), c); return mix(c, 0.85 + 0.15 * (1.0 - exp(-(c - 0.85) / 0.4)), over); }
  vec3 toScreen(vec3 c) { c = clamp(c, 0.0, 1.0); return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), c)); }
  void main() {
    vec2 from = uv0 - 0.5; float edge = dot(from, from);
    vec2 uv = uv0 + from * pull * (1.0 - edge * 2.0); // drawn in toward the middle, as light is near something heavy
    vec3 c = texture(map, uv).rgb;
    if (split > 0.0004) { vec2 d = from * split * edge * 4.0; c.r = texture(map, uv - d).r; c.b = texture(map, uv + d).b; }
    c += texture(glow, uv).rgb * amount;
    c *= 1.0 - dim * smoothstep(0.1, 0.62, edge);
    vec3 shown = toScreen(rolloff(c));
    shown = mix(shown, wash.rgb, wash.a);
    shown += (fract(sin(dot(gl_FragCoord.xy + fract(time) * 61.0, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) * grain;
    o = vec4(clamp(shown, 0.0, 1.0), 1.0);
  }`;

export const LIGHT = 1; // the layer grains and lines live on
const LEVELS = 5, NEAR = 0.05, FAR = 4000;

export function createPicture(renderer, { samples = 4, taps = 20 } = {}) {
  const flat = new THREE.Camera(), scene = new THREE.Scene(), sheet = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)), size = new THREE.Vector2();
  sheet.frustumCulled = false;
  scene.add(sheet);
  const value = (v) => ({ value: v });
  const pass = (fragmentShader, uniforms, extra) => new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: FULL, fragmentShader, uniforms, depthTest: false, depthWrite: false, toneMapped: false, blending: THREE.NoBlending, ...extra });
  const target = (options) => new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false, ...options });

  const main = target({ depthBuffer: true, samples, depthTexture: new THREE.DepthTexture(4, 4, THREE.UnsignedIntType) }), sandy = target(), soft = target(), mixed = target(), steps = Array.from({ length: LEVELS }, () => target());
  const shrink = pass(SHRINK, { map: value(null), px: value(new THREE.Vector2()), first: value(0) });
  const grow = pass(GROW, { map: value(null), px: value(new THREE.Vector2()) }, { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor });
  const focus = pass(FOCUS.replaceAll('TAPS', String(taps)), { map: value(main.texture), px: value(new THREE.Vector2()), far: value(main.depthTexture), lens: value(new THREE.Vector4()), range: value(new THREE.Vector2(NEAR, FAR)) });
  const settle = pass(SETTLE, { map: value(sandy.texture), px: value(new THREE.Vector2()) });
  const mix = pass(MIX, { map: value(main.texture), px: value(new THREE.Vector2()), soft: value(soft.texture), focused: value(0) });
  const finish = pass(FINISH, { map: value(mixed.texture), px: value(new THREE.Vector2()), glow: value(steps[0].texture), amount: value(0), split: value(0), grain: value(0.02), dim: value(0.3), time: value(0), pull: value(0), wash: value(new THREE.Vector4()) });

  const draw = (material, to) => { sheet.material = material; renderer.setRenderTarget(to); renderer.render(scene, flat); };
  const resize = () => {
    renderer.getDrawingBufferSize(size);
    if (main.width === size.x && main.height === size.y) return;
    main.setSize(size.x, size.y);
    mixed.setSize(size.x, size.y);
    for (const half of [sandy, soft]) half.setSize(Math.max(2, size.x >> 1), Math.max(2, size.y >> 1));
    steps.forEach((step, i) => step.setSize(Math.max(2, size.x >> (i + 1)), Math.max(2, size.y >> (i + 1))));
  };
  const bloom = () => {
    let from = mixed;
    for (const [i, to] of steps.entries()) {
      shrink.uniforms.map.value = from.texture;
      shrink.uniforms.px.value.set(1 / from.width, 1 / from.height);
      shrink.uniforms.first.value = i ? 0 : 1;
      draw(shrink, to);
      from = to;
    }
    for (let i = LEVELS - 1; i > 0; i--) {
      grow.uniforms.map.value = steps[i].texture;
      grow.uniforms.px.value.set(1 / steps[i].width, 1 / steps[i].height);
      draw(grow, steps[i - 1]);
    }
  };

  return {
    main, deep: main.depthTexture, near: NEAR, far: FAR,
    // solids and lights: each fills the picture, scene after scene. look: how the lens is set right now
    shoot(solids, lights, { focusAt = 10, opening = 0, mostBlur = 0.02, glow = 0.12, split = 0, dim = 0.3, grain = 0.02, pull = 0, wash, time = 0 }) {
      resize();
      renderer.toneMapping = THREE.NoToneMapping;
      renderer.autoClear = false;
      renderer.setRenderTarget(main);
      renderer.setClearColor(0, 1);
      renderer.clear();
      solids();
      const blurred = opening > 0.0004;
      if (blurred) {
        focus.uniforms.px.value.set(1 / size.x, 1 / size.y);
        focus.uniforms.lens.value.set(focusAt, opening, mostBlur, size.y);
        draw(focus, sandy);
        settle.uniforms.px.value.set(1 / soft.width, 1 / soft.height);
        draw(settle, soft);
      }
      mix.uniforms.focused.value = blurred ? 1 : 0;
      draw(mix, mixed);
      lights();
      if (glow > 0) bloom();
      const f = finish.uniforms;
      f.amount.value = glow;
      f.split.value = split;
      f.dim.value = dim;
      f.grain.value = grain;
      f.pull.value = pull;
      f.time.value = time;
      if (wash) f.wash.value.fromArray(wash); else f.wash.value.set(0, 0, 0, 0);
      draw(finish, null);
    },
  };
}
