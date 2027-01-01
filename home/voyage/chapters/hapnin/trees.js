// Street trees: a trunk that forks, and a crown made of many small clusters of leaves, darker inside and underneath, dappled where the sun gets in.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const LEAVES = ['#6f8f52', '#87a262', '#5d7d49', '#9bb072', '#7a9858'];
const CLUSTERS = 13;

// a trunk one unit tall with three boughs, standing on the ground
function trunk() {
  const bough = (lean, turn, from, long) => new THREE.CylinderGeometry(0.035, 0.06, long, 6).translate(0, long / 2, 0).rotateZ(lean).rotateY(turn).translate(0, from, 0);
  return mergeGeometries([new THREE.CylinderGeometry(0.075, 0.12, 0.62, 8).translate(0, 0.31, 0), bough(0.6, 0.4, 0.5, 0.5), bough(-0.55, 1.9, 0.52, 0.46), bough(0.5, 3.6, 0.46, 0.5)]);
}

// one cluster of leaves: a ball with a broken outline, so that many of them never add up to a smooth lump
function cluster(detail) {
  const g = new THREE.IcosahedronGeometry(0.5, detail), at = g.attributes.position, normal = g.attributes.normal, v = new THREE.Vector3();
  for (let i = 0; i < at.count; i++) {
    v.fromBufferAttribute(at, i);
    normal.setXYZ(i, v.x * 2, v.y * 2, v.z * 2); // the light falls on it as on a round ball, so the facets do not show
    const bump = 1 + 0.16 * Math.sin(v.x * 17 + v.y * 9) * Math.sin(v.z * 15 + v.x * 5) + 0.07 * Math.sin(v.y * 31 + v.z * 23);
    at.setXYZ(i, v.x * bump, v.y * bump * 0.86, v.z * bump);
  }
  return g;
}

function leaves(sway) {
  const material = new THREE.MeshStandardMaterial({ roughness: 0.9 });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.sway = sway;
    shader.vertexShader = `uniform float sway; varying vec3 vLeaf; varying float vDeep;\n${shader.vertexShader}`
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vec3 leafAt = (instanceMatrix * vec4(position, 1.0)).xyz;
        transformed += vec3(sin(sway + leafAt.x * 3.0 + leafAt.y * 5.0), 0.0, cos(sway * 0.8 + leafAt.z * 4.0)) * 0.012;
        vLeaf = leafAt; vDeep = position.y;`);
    shader.fragmentShader = `varying vec3 vLeaf; varying float vDeep;
      float leafHash(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
      float leafNoise(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(mix(leafHash(i), leafHash(i + vec3(1, 0, 0)), f.x), mix(leafHash(i + vec3(0, 1, 0)), leafHash(i + vec3(1, 1, 0)), f.x), f.y), mix(mix(leafHash(i + vec3(0, 0, 1)), leafHash(i + vec3(1, 0, 1)), f.x), mix(leafHash(i + vec3(0, 1, 1)), leafHash(i + vec3(1, 1, 1)), f.x), f.y), f.z); }\n${shader.fragmentShader}`
      .replace('#include <color_fragment>', `#include <color_fragment>
        float leafy = leafNoise(vLeaf * 46.0) * 0.6 + leafNoise(vLeaf * 110.0) * 0.4;
        diffuseColor.rgb *= (0.62 + 0.62 * leafy) * mix(0.55, 1.12, smoothstep(-0.45, 0.35, vDeep));
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.25, 1.2, 0.8), smoothstep(0.62, 0.9, leafy) * 0.5);`);
  };
  material.customProgramCacheKey = () => 'hapnin leaves';
  return material;
}

// spots: [[x, z, size]]. ground: the height they stand on. small: a phone, which gets plainer clusters
export function createTrees(spots, ground, random, small) {
  const group = new THREE.Group(), sway = { value: 0 }, m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), at = new THREE.Vector3(), size = new THREE.Vector3(), tint = new THREE.Color();
  const wood = new THREE.InstancedMesh(trunk(), new THREE.MeshStandardMaterial({ color: '#5f4a3b', roughness: 0.95 }), spots.length);
  const crown = new THREE.InstancedMesh(cluster(small ? 1 : 2), leaves(sway), spots.length * CLUSTERS);
  spots.forEach(([x, z, s], i) => {
    wood.setMatrixAt(i, m.compose(at.set(x, ground, z), q.setFromEuler(e.set(0, random() * 6.3, 0)), size.set(s * 0.42, s * 0.62, s * 0.42)));
    const shade = random() * 0.16 - 0.08;
    for (let k = 0; k < CLUSTERS; k++) {
      // the first few make the body of the crown, the rest sit on it
      const far = k < 4 ? 0.1 : 0.2, turn = random() * 6.3, high = k < 4 ? 0.5 + random() * 0.14 : 0.42 + random() * 0.36, big = (k < 4 ? 0.3 + random() * 0.08 : 0.15 + random() * 0.12) * s;
      crown.setMatrixAt(i * CLUSTERS + k, m.compose(at.set(x + Math.cos(turn) * far * s * (0.6 + random() * 0.5), ground + high * s, z + Math.sin(turn) * far * s * (0.6 + random() * 0.5)), q.setFromEuler(e.set(random() * 3, random() * 6.3, random() * 3)), size.setScalar(big)));
      crown.setColorAt(i * CLUSTERS + k, tint.set(LEAVES[Math.floor(random() * LEAVES.length)]).offsetHSL(0, 0, shade));
    }
  });
  wood.frustumCulled = crown.frustumCulled = false;
  group.add(wood, crown);
  return { group, set(t) { sway.value = t * 1.1; } };
}
