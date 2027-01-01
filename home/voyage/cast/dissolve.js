// Lets any model come apart into nothing, grain by grain, with a bright edge where it is being eaten away.
import * as THREE from 'three';

export function dissolving(group, tint = '#ffffff') {
  const u = { eaten: { value: 0 }, eatenTint: { value: new THREE.Color(tint) } }, seen = new Set(), rest = [];
  group.traverse((o) => {
    if (!o.isMesh) return;
    for (const m of [o.material].flat()) {
      if (seen.has(m)) continue;
      seen.add(m);
      if (m.isShaderMaterial) { rest.push(o); continue; }
      const before = m.onBeforeCompile, key = m.customProgramCacheKey?.bind(m);
      m.onBeforeCompile = (s, r) => {
        before?.call(m, s, r);
        Object.assign(s.uniforms, u);
        s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vEaten;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvEaten = (modelMatrix * vec4(transformed, 1.0)).xyz - modelMatrix[3].xyz;');
        s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
          varying vec3 vEaten; uniform float eaten; uniform vec3 eatenTint;
          float eatHash(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
          float eatNoise(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(mix(eatHash(i), eatHash(i + vec3(1, 0, 0)), f.x), mix(eatHash(i + vec3(0, 1, 0)), eatHash(i + vec3(1, 1, 0)), f.x), f.y), mix(mix(eatHash(i + vec3(0, 0, 1)), eatHash(i + vec3(1, 0, 1)), f.x), mix(eatHash(i + vec3(0, 1, 1)), eatHash(i + vec3(1, 1, 1)), f.x), f.y), f.z); }`)
          .replace('void main() {', 'void main() {\nfloat eatenAt = eaten > 0.001 ? eatNoise(vEaten * 26.0) * 0.6 + eatNoise(vEaten * 90.0) * 0.4 - eaten * 1.1 + 0.05 : 1.0; if (eatenAt < 0.0) discard;')
          .replace('#include <opaque_fragment>', 'outgoingLight += eatenTint * 3.0 * smoothstep(0.09, 0.0, eatenAt);\n#include <opaque_fragment>');
      };
      m.customProgramCacheKey = () => (key ? key() : '') + ' eaten';
      m.needsUpdate = true;
    }
  });
  // painted by a shader of their own: these fade if they can, or shrink away
  return { u, set(k) { u.eaten.value = k; group.visible = k < 0.995; for (const o of rest) { if (o.material.uniforms.shown) { o.material.uniforms.shown.value = 1 - k; continue; } o.userData.whole ??= o.scale.clone(); o.scale.copy(o.userData.whole).multiplyScalar(Math.max(0.001, 1 - k * k)); } } };
}
