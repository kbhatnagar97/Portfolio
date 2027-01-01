// A glass bead with something small inside. The back of it shows the world behind, upside down, as a real glass ball does.
import * as THREE from 'three';

const PASS = `varying vec3 vN, vV; varying vec4 vC; void main() { vec4 v = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = -v.xyz; gl_Position = projectionMatrix * v; vC = gl_Position; }`;
// the far wall: whatever is behind, bent
const BACK = `varying vec3 vN, vV; varying vec4 vC; uniform sampler2D behind; uniform vec4 centre; uniform vec3 tint; uniform float amount, squeeze;
  void main() { vec2 uv = vC.xy / vC.w * 0.5 + 0.5, off = uv - centre.xy; float d = length(off * centre.zw);
    vec2 bent = centre.xy - off * (0.6 + squeeze * d * d); vec3 c = texture2D(behind, clamp(bent, 0.002, 0.998)).rgb;
    float edge = smoothstep(0.55, 1.0, d); c = c * mix(vec3(1.0), tint * 1.4, 0.35) * (1.0 - 0.75 * edge) + tint * 0.05 * (1.0 - d);
    gl_FragColor = vec4(c * amount, amount); }`;
// the near wall: soft lamps, a rim, and color running over it like oil on water
const FRONT = `varying vec3 vN, vV; uniform vec3 tint, warm; uniform float time, amount, hue, heat;
  float panel(vec3 r, vec3 at, vec2 size, vec3 up) { vec3 x = normalize(cross(up, at)), y = cross(at, x); float f = dot(r, at); if (f <= 0.0) return 0.0; vec2 p = abs(vec2(dot(r, x), dot(r, y)) / f) / size; return (1.0 - smoothstep(0.82, 1.0, p.x)) * (1.0 - smoothstep(0.82, 1.0, p.y)); }
  void main() { vec3 n = normalize(vN), v = normalize(vV), r = reflect(-v, n); float face = max(0.0, dot(n, v)), rim = pow(1.0 - face, 3.4);
    vec3 film = 0.5 + 0.5 * cos(6.28318 * (vec3(0.0, 0.33, 0.67) + face * 1.35 + n.y * 0.25 + sin(n.x * 2.4 + time * 0.21) * 0.12 + hue));
    float light = panel(r, normalize(vec3(-0.55, 0.72, 0.42)), vec2(0.42, 0.26), vec3(0.0, 1.0, 0.0)) * 1.5 + panel(r, normalize(vec3(0.8, 0.15, 0.35)), vec2(0.10, 0.6), vec3(0.0, 1.0, 0.0)) * 0.7;
    vec3 c = film * mix(tint, vec3(1.0), 0.3) * rim * 1.3 + vec3(light) * (0.35 + 0.65 * rim) + tint * rim * rim * 1.1 + warm * pow(max(0.0, -n.y * 0.5 + 0.5), 3.0) * rim * 2.0 + film * pow(1.0 - face, 1.4) * 0.10;
    c += tint * heat * (0.35 + rim * 3.0); gl_FragColor = vec4(c * amount, clamp(rim * 0.55 + light * 0.25, 0.0, 0.9) * amount); }`;

export function createBead({ radius, tint, behind, hue = 0 }) {
  const value = (v) => ({ value: v }), g = new THREE.Group(), ball = new THREE.SphereGeometry(radius, 64, 44), color = new THREE.Color(tint);
  const u = { behind: value(behind), centre: value(new THREE.Vector4(0.5, 0.5, 1, 1)), tint: value(color), warm: value(new THREE.Color('#ff9a4a')), time: value(0), amount: value(1), squeeze: value(0.9), hue: value(hue), heat: value(0) };
  const pass = (fragmentShader, o) => new THREE.ShaderMaterial({ vertexShader: PASS, fragmentShader, uniforms: u, transparent: true, toneMapped: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, ...o });
  const back = new THREE.Mesh(ball, pass(BACK, { depthWrite: false, side: THREE.BackSide })), front = new THREE.Mesh(ball, pass(FRONT, { depthWrite: true }));
  back.renderOrder = -2;
  front.renderOrder = 6;
  g.add(back, front);
  const at = new THREE.Vector3(), edge = new THREE.Vector3();
  return {
    g, u, back, front, radius,
    // where the bead sits on the screen, so its far wall knows what to show
    set(ctx) {
      u.time.value = ctx.t;
      const { camera } = ctx, dist = g.getWorldPosition(at).distanceTo(camera.position), size = radius * g.getWorldScale(edge).x, tall = (size / Math.sqrt(Math.max(1e-4, dist * dist - size * size))) * camera.projectionMatrix.elements[5] * 0.5;
      at.project(camera);
      u.centre.value.set(at.x * 0.5 + 0.5, at.y * 0.5 + 0.5, camera.aspect / tall, 1 / tall);
    },
  };
}
