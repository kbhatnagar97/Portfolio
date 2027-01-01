// The pictures of the posts: large prints behind glass in thin dark frames. They hang still and can be pressed.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { damp, drift, fit } from '../../engine/clock.js';
import { STATIONS } from './way.js';

export const HIGH = 2.5, BROAD = 2.0; // the pictures are 4 wide and 5 high
const OUT = 2.3, UP = 0.35, TURN = 0.3, EDGE = 0.045, THICK = 0.07;
const DARK = 17, LIT = 12.5; // a picture lights up as you come to it: from so far, to so near
export const printAt = ({ z, side }) => [side * OUT, UP, z];

// a soft streak of light that slides over the glass as you pass
const GLASS = {
  vertexShader: 'varying vec2 vUv; varying vec3 vN, vV; void main() { vUv = uv; vec4 v = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-v.xyz); gl_Position = projectionMatrix * v; }',
  fragmentShader: 'varying vec2 vUv; varying vec3 vN, vV; uniform float lit, shade; void main() { vec3 r = reflect(-vV, normalize(vN)); float band = exp(-pow((vUv.x * 0.8 + vUv.y * 0.5 - 0.65 + r.x * 1.6) * 3.2, 2.0)); float rim = pow(1.0 - max(0.0, dot(normalize(vN), vV)), 3.0); gl_FragColor = vec4(vec3(1.0, 0.95, 0.88) * (band * 0.05 + rim * 0.25 + lit * 0.05) * shade, 0.0); }',
};

export async function createPrints({ stock, posts }) {
  const group = new THREE.Group(), slab = new RoundedBoxGeometry(BROAD + EDGE * 2, HIGH + EDGE * 2, THICK, 4, 0.03), face = new THREE.PlaneGeometry(BROAD, HIGH);
  const frame = new THREE.MeshStandardMaterial({ color: '#15130f', metalness: 0.9, roughness: 0.32 }), maps = await Promise.all(posts.map((post) => stock.picture(post.pic)));
  const list = posts.map((post, j) => {
    const one = new THREE.Group(), station = STATIONS[j], lit = { value: 0 }, shade = { value: 0 };
    const picture = new THREE.Mesh(face, new THREE.MeshBasicMaterial({ map: maps[j], color: new THREE.Color(0.9, 0.9, 0.9), toneMapped: false }));
    const glass = new THREE.Mesh(face, new THREE.ShaderMaterial({ ...GLASS, uniforms: { lit, shade }, transparent: true, depthWrite: false, toneMapped: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor }));
    picture.position.z = THICK / 2 + 0.001;
    glass.position.z = THICK / 2 + 0.004;
    one.add(new THREE.Mesh(slab, frame), picture, glass);
    one.position.set(...printAt(station));
    group.add(one);
    return { one, picture, post, station, lit, shade, warm: 0 };
  });
  return {
    group, list,
    solids: list.map((p) => p.one),
    // here: the camera in the chapter's own space. over: the print under the pointer, or null. all: how much every print is lit whatever its distance, for the first sight of the row
    set(ctx, here, over, all = 0) {
      for (const [j, p] of list.entries()) {
        p.warm = damp(p.warm, p === over ? 1 : 0, 8, ctx.dt);
        p.one.position.y = UP + drift(ctx.t * 0.3, j + 11) * 0.06;
        p.one.rotation.set(drift(ctx.t * 0.22, j + 17) * 0.02, -p.station.side * TURN + drift(ctx.t * 0.19, j + 23) * 0.03 - ctx.ptr.sx * 0.04, drift(ctx.t * 0.17, j + 29) * 0.012);
        p.lit.value = p.warm;
        const far = here.distanceTo(p.one.position);
        p.shade.value = Math.max(fit(far, DARK, LIT, 0, 1), all);
        p.one.visible = p.shade.value > 0.004; // further off it would only be a grey smear behind the words
        p.one.scale.setScalar(0.82 + 0.18 * p.shade.value + p.warm * 0.03); // it comes forward out of the dark as it lights
        p.picture.material.color.setScalar(p.shade.value * 0.9 + p.warm * 0.08);
      }
    },
  };
}
