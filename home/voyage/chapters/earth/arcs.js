// Arcs of light from city to city, rising off the ground. They follow the planet as it turns and show only where the line has passed.
import * as THREE from 'three';
import { LIGHT } from '../../engine/picture.js';
import { RADIUS, UNROLL } from './globe.js';

const STEPS = 44, WIDE = 0.03;
const RAD = Math.PI / 180;
const onBall = (lat, lon) => new THREE.Vector3(Math.cos(lat * RAD) * Math.sin(lon * RAD), Math.sin(lat * RAD), Math.cos(lat * RAD) * Math.cos(lon * RAD));

const SHADER = {
  vertexShader: `attribute vec2 ll, way; attribute float lift, seed; varying vec2 vWay; varying float vAway, vX, vSeed; uniform float turn; ${UNROLL}
    void main() { vec3 at = placeAt(ll - vec2(turn, 0.0), lift); vWay = way; vSeed = seed; vX = at.x / radius; gl_Position = projectionMatrix * modelViewMatrix * vec4(at, 1.0); vAway = gl_Position.w; }`,
  fragmentShader: `precision highp float; varying vec2 vWay; varying float vAway, vX, vSeed; uniform float time, amount; uniform vec4 scan, lens; uniform sampler2D deep;
    void main() {
      float z = texture2D(deep, gl_FragCoord.xy / lens.zw).r * 2.0 - 1.0; if (2.0 * lens.x * lens.y / (lens.y + lens.x - z * (lens.y - lens.x)) < vAway * 0.999) discard;
      float shown = smoothstep(0.0, 0.012, scan.z - vX) * (1.0 - smoothstep(0.0, 0.012, scan.w - vX)) * amount; if (shown < 0.003) discard;
      float across = 1.0 - abs(vWay.y), run = fract(vWay.x - time * 0.11 - vSeed), head = pow(run, 9.0);
      vec3 c = vec3(0.35, 0.75, 1.0) * (0.28 + head * 2.6) + vec3(1.0) * pow(run, 40.0) * 2.0;
      gl_FragColor = vec4(c * across * across * shown * sin(vWay.x * 3.14159), 0.0);
    }`,
};

// cities: [[lat, lon]], links: pairs of places in that list
export function createArcs({ cities, links }) {
  const ll = [], way = [], lift = [], seed = [], index = [], p = new THREE.Vector3(), next = new THREE.Vector3(), side = new THREE.Vector3();
  links.forEach(([from, to], n) => {
    const a = onBall(...cities[from]), b = onBall(...cities[to]), angle = a.angleTo(b), high = angle * RADIUS * 0.3, base = ll.length / 2;
    let before = null;
    for (let i = 0; i <= STEPS; i++) {
      const t = i / STEPS;
      p.copy(a).multiplyScalar(Math.sin((1 - t) * angle)).addScaledVector(b, Math.sin(t * angle)).normalize();
      next.copy(a).multiplyScalar(Math.sin((1 - t - 0.01) * angle)).addScaledVector(b, Math.sin((t + 0.01) * angle)).normalize();
      side.crossVectors(next.sub(p), p).normalize();
      for (const s of [-1, 1]) {
        next.copy(p).addScaledVector(side, (s * WIDE) / RADIUS).normalize();
        let lon = Math.atan2(next.x, next.z);
        if (before !== null) lon += Math.round((before - lon) / (Math.PI * 2)) * Math.PI * 2; // no jump where east meets west
        before = lon;
        ll.push(lon, Math.asin(next.y)); way.push(t, s); lift.push(0.02 + Math.sin(t * Math.PI) * high); seed.push((n * 0.37) % 1);
      }
      if (i < STEPS) index.push(base + i * 2, base + i * 2 + 1, base + i * 2 + 2, base + i * 2 + 1, base + i * 2 + 3, base + i * 2 + 2);
    }
  });
  const g = new THREE.BufferGeometry(), value = (v) => ({ value: v });
  g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array((ll.length / 2) * 3), 3));
  g.setAttribute('ll', new THREE.Float32BufferAttribute(ll, 2));
  g.setAttribute('way', new THREE.Float32BufferAttribute(way, 2));
  g.setAttribute('lift', new THREE.Float32BufferAttribute(lift, 1));
  g.setAttribute('seed', new THREE.Float32BufferAttribute(seed, 1));
  g.setIndex(index);
  const u = { time: value(0), amount: value(0), turn: value(0), flatten: value(0), radius: value(RADIUS), scan: value(new THREE.Vector4()), lens: value(new THREE.Vector4()), deep: value(null) };
  const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ ...SHADER, uniforms: u, transparent: true, depthWrite: false, depthTest: false, side: THREE.DoubleSide, toneMapped: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor }));
  mesh.frustumCulled = false;
  mesh.layers.set(LIGHT);
  return {
    mesh, u,
    // globe: the planet's own numbers, so the arcs turn and unroll with it
    set(ctx, globe, amount) {
      mesh.visible = amount > 0.003;
      if (!mesh.visible) return;
      u.amount.value = amount; u.time.value = ctx.t; u.turn.value = globe.turn.value; u.flatten.value = globe.flatten.value; u.scan.value.copy(globe.scan.value); u.deep.value = ctx.deep;
      u.lens.value.set(ctx.camera.near, ctx.camera.far, ctx.W * ctx.D, ctx.H * ctx.D);
    },
  };
}
