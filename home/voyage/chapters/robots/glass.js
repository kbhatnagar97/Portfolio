// The dark glass the chapter ends on: the next room as it shows in the carrier's visor, and the same picture laid over the whole screen for the handover.
import * as THREE from 'three';

// the control room's own colors (#171c23 above, #0b0e12 below) and the glow of its warm lamp (#ffb347), in linear light. uv: 0..1 across the screen, y up.
// lamp: where on the screen the lamp is. The chapter puts it under the gold spark, so the spark is the lamp
export const ROOM_GLSL = `
  vec3 nextRoom(vec2 uv, vec2 lamp) {
    vec3 c = mix(vec3(0.0033, 0.0044, 0.0060), vec3(0.0086, 0.0116, 0.0168), smoothstep(0.0, 1.0, uv.y));
    vec2 d = (uv - lamp) * vec2(1.6, 1.0); float r = dot(d, d);
    return c + vec3(1.0, 0.451, 0.063) * (exp(-r * 7.0) * 0.05 + exp(-r * 60.0) * 0.1);
  }`;

// the picture over everything, for the moments around the end when the glass has filled the screen.
// clear: 0..1, the glass opens from the middle outward, softly, onto the room that was mirrored in it
export function createGlass() {
  const u = { amount: { value: 0 }, clear: { value: 0 }, screen: { value: new THREE.Vector2(1, 1) }, lampAt: { value: new THREE.Vector2(0.68, 0.6) } };
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ uniforms: u, transparent: true, depthTest: false, depthWrite: true, toneMapped: false,
    vertexShader: 'void main() { gl_Position = vec4(position.xy, -1.0, 1.0); }', // right at the lens, so nothing behind it is painted over it
    fragmentShader: `uniform float amount, clear; uniform vec2 screen, lampAt; ${ROOM_GLSL} void main() { vec2 uv = gl_FragCoord.xy / screen; float r = length((uv - 0.5) * vec2(screen.x / screen.y, 1.0)) / length(vec2(screen.x / screen.y, 1.0) * 0.5), reach = clear * 1.9; gl_FragColor = vec4(nextRoom(uv, lampAt), amount * smoothstep(reach - 0.9, reach, r)); }` }));
  mesh.frustumCulled = false;
  mesh.renderOrder = 50;
  return { mesh, u };
}
