// Soft puffs in the air: tyre smoke off a locked or sliding wheel, and the plumes of spray every car pulls out of a wet
// road. One instanced quad with a fixed pool; a puff drifts, grows and fades, and nothing is allocated once built.
import { Color, DynamicDrawUsage, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, NormalBlending, PlaneGeometry, ShaderMaterial, type Vector3 } from 'three';

export interface IPuffKind {
  readonly life: number; // seconds
  readonly from: number; // metres across when it leaves the tyre
  readonly to: number; // and when it is gone
  readonly alpha: number;
  readonly rise: number; // m/s² upward
  readonly drag: number; // share of its speed lost per second
}

export const SMOKE: IPuffKind = { life: 1.5, from: 0.35, to: 3.2, alpha: 0.34, rise: 0.9, drag: 2.4 };
export const SPRAY: IPuffKind = { life: 0.75, from: 0.45, to: 3.6, alpha: 0.13, rise: -1.2, drag: 1.7 };

export interface IPuffs {
  readonly mesh: Mesh;
  /** False when the pool is full. */
  emit(kind: IPuffKind, at: Readonly<Vector3>, vx: number, vy: number, vz: number, strength: number): boolean;
  /** light is how bright the air is here, 0..1. */
  update(dt: number, light: number): void;
  clear(): void;
  dispose(): void;
}

const FIELDS = 5; // x y z size, alpha packed beside a turn

export const createPuffs = (pool: number, colour: Color): IPuffs => {
  const quad = new PlaneGeometry(1, 1);
  const geometry = new InstancedBufferGeometry();
  geometry.index = quad.index;
  geometry.setAttribute('position', quad.getAttribute('position'));
  const place = new InstancedBufferAttribute(new Float32Array(pool * 4), 4).setUsage(DynamicDrawUsage);
  const look = new InstancedBufferAttribute(new Float32Array(pool * 2), 2).setUsage(DynamicDrawUsage);
  geometry.setAttribute('aPlace', place);
  geometry.setAttribute('aLook', look);
  const uniforms = { uColour: { value: colour }, uLight: { value: 1 } };
  const material = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: NormalBlending,
    uniforms,
    vertexShader: /* glsl */ `
attribute vec4 aPlace;
attribute vec2 aLook;
varying vec2 vAt;
varying float vAlpha;
varying float vSeed;
void main() {
  float c = cos( aLook.y );
  float s = sin( aLook.y );
  vAt = position.xy * 2.0;
  vAlpha = aLook.x;
  vSeed = aLook.y;
  vec4 centre = viewMatrix * vec4( aPlace.xyz, 1.0 );
  // a puff right on the lens would fill the frame
  vAlpha *= smoothstep( 1.0, 4.0, -centre.z );
  centre.xy += mat2( c, s, -s, c ) * position.xy * aPlace.w;
  gl_Position = projectionMatrix * centre;
}`,
    fragmentShader: /* glsl */ `
uniform vec3 uColour;
uniform float uLight;
varying vec2 vAt;
varying float vAlpha;
varying float vSeed;
float puffHash( vec2 p ) { return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453 ); }
float puffNoise( vec2 p ) {
  vec2 i = floor( p );
  vec2 f = fract( p );
  f = f * f * ( 3.0 - 2.0 * f );
  return mix( mix( puffHash( i ), puffHash( i + vec2( 1.0, 0.0 ) ), f.x ), mix( puffHash( i + vec2( 0.0, 1.0 ) ), puffHash( i + 1.0 ), f.x ), f.y );
}
void main() {
  float r = length( vAt );
  float body = smoothstep( 1.0, 0.1, r + 0.55 * ( puffNoise( vAt * 1.9 + vSeed * 7.0 ) - 0.5 ) );
  float alpha = vAlpha * body;
  if ( alpha < 0.003 ) discard;
  gl_FragColor = vec4( uColour * uLight * ( 0.82 + 0.18 * vAt.y ), alpha );
}`,
  });
  const mesh = new Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 2;
  const body = new Float32Array(pool * FIELDS); // age, vx, vy, vz, strength
  const kinds = new Array<IPuffKind | null>(pool).fill(null);
  let next = 0;
  let live = 0;
  return {
    mesh,
    emit(kind, at, vx, vy, vz, strength) {
      for (let n = 0; n < 8; n++) {
        const i = (next + n) % pool;
        if (kinds[i]) continue;
        next = (i + 1) % pool;
        kinds[i] = kind;
        live++;
        body[i * FIELDS] = 0;
        body[i * FIELDS + 1] = vx;
        body[i * FIELDS + 2] = vy;
        body[i * FIELDS + 3] = vz;
        body[i * FIELDS + 4] = strength;
        place.setXYZW(i, at.x, at.y, at.z, kind.from);
        look.setXY(i, 0, Math.random() * 6.28);
        return true;
      }
      next = (next + 8) % pool;
      return false;
    },
    update(dt, light) {
      mesh.visible = live > 0;
      if (live === 0) return;
      uniforms.uLight.value = light;
      for (let i = 0; i < pool; i++) {
        const kind = kinds[i];
        if (!kind) continue;
        const b = i * FIELDS;
        const t = (body[b] += dt) / kind.life;
        if (t >= 1) {
          kinds[i] = null;
          live--;
          place.setW(i, 0);
          look.setX(i, 0);
          continue;
        }
        const slow = Math.exp(-kind.drag * dt);
        body[b + 1] *= slow;
        body[b + 2] = body[b + 2] * slow + kind.rise * dt;
        body[b + 3] *= slow;
        const y = place.getY(i) + body[b + 2] * dt;
        place.setXYZW(i, place.getX(i) + body[b + 1] * dt, y, place.getZ(i) + body[b + 3] * dt, kind.from + (kind.to - kind.from) * Math.sqrt(t));
        look.setX(i, kind.alpha * body[b + 4] * Math.min(1, t * 9) * (1 - t) * (1 - t));
      }
      place.needsUpdate = true;
      look.needsUpdate = true;
    },
    clear() {
      kinds.fill(null);
      live = 0;
      (place.array as Float32Array).fill(0);
      (look.array as Float32Array).fill(0);
      place.needsUpdate = look.needsUpdate = true;
    },
    dispose() {
      quad.dispose();
      geometry.dispose();
      material.dispose();
    },
  };
};
