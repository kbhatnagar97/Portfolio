// Fireworks over the circuit: a pool of shells built once at load, every spark's flight worked out in the vertex shader
// from its shell's place and time, so firing one writes two uniforms and nothing is allocated while racing. Drawn in the
// far band, added over the sky and the city, so a burst over the Strip still shows from the far end of the boulevard.
// Game time drives them: slow motion slows the sparks with everything else.
import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  Points,
  ShaderMaterial,
  UniformsLib,
  UniformsUtils,
  Vector4,
  type PerspectiveCamera,
  type Vector3,
} from 'three';
import type { IFarBand } from './far';
import { createRandom } from './random';

const POOL = 24;
const SPARKS = 96; // per shell, before the tier's particle share
const TRAIL = 3; // points per spark: its head and two behind it
const COMET = 3; // points of the rising shell
export const RISE_S = 1.1; // from firing to the burst
const RISE_M = 70;
const SPARK_M = 2; // a spark's glow, metres across
const ORDER = -8; // after the sky, as the fountains: added over open sky and the city

export const FIREWORK = { peony: 0, ring: 1, willow: 2, glitter: 3 } as const;
export type TFirework = (typeof FIREWORK)[keyof typeof FIREWORK];

// linear radiance, bright enough to bloom
export const SHELLS = {
  red: new Color(4, 0.35, 0.3),
  gold: new Color(3.6, 2.2, 0.6),
  white: new Color(3.2, 3.2, 3.4),
  blue: new Color(0.6, 1.2, 4.5),
  magenta: new Color(3.8, 0.4, 2.4),
  cyan: new Color(0.5, 3, 3.6),
  green: new Color(0.6, 3.6, 1.2),
  yellow: new Color(3.8, 3, 0.4),
} as const;

const VERTEX = /* glsl */ `
#include <common>
#include <fog_pars_vertex>
uniform float uTime;
uniform vec4 uBursts[ POOL ]; // where the shell bursts, and when
uniform vec4 uLooks[ POOL ]; // its colour, and its kind
uniform float uDensity;
uniform float uScale; // pixels per metre at a metre away
attribute vec3 aDir;
attribute vec4 aSpark; // speed share, twinkle phase, rank, point: 0 to 2 along a spark's trail, 3 to 5 the rising shell
attribute float aBurst;
varying vec3 vGlow;
void main() {
  vec4 burst = uBursts[ int( aBurst ) ];
  vec4 look = uLooks[ int( aBurst ) ];
  float kind = look.w;
  float willow = kind > 1.5 && kind < 2.5 ? 1.0 : 0.0;
  float life = mix( 2.4, 3.8, willow );
  float behind = mod( aSpark.w, 3.0 );
  float age = uTime - burst.w - behind * 0.05;
  vec3 transformed;
  float glow;
  bool shell = aSpark.w > 2.5;
  if ( shell ) {
    float t = clamp( 1.0 + age / RISE_S, 0.0, 1.0 );
    transformed = burst.xyz - vec3( 0.0, RISE_M * ( 1.0 - t ) * ( 1.0 - t ), 0.0 );
    glow = age < -RISE_S || age > 0.0 ? 0.0 : 0.45 * ( 1.0 - behind * 0.3 );
  } else {
    vec3 dir = kind > 0.5 && kind < 1.5 ? normalize( vec3( aDir.x, aDir.y * 0.4, aDir.z ) ) : aDir;
    float speed = mix( 24.0, 15.0, willow ) * aSpark.x;
    float drag = mix( 1.4, 0.9, willow );
    float a = max( age, 0.0 );
    transformed = burst.xyz + dir * speed * ( 1.0 - exp( -drag * a ) ) / drag - vec3( 0.0, mix( 2.5, 5.0, willow ) * a * a, 0.0 );
    float fade = clamp( 1.0 - a / life, 0.0, 1.0 );
    glow = age < 0.0 || age > life || aSpark.z > uDensity ? 0.0 : fade * fade * ( 1.0 - behind * 0.33 );
    if ( kind > 2.5 ) glow *= 0.25 + 1.5 * step( 0.55, fract( a * 7.0 + aSpark.y ) ); // glitter crackles as it falls
    float open = min( a / 0.5, 1.0 );
    glow *= open * open; // held back while the sparks still overlap, or the burst floods the frame
  }
  vGlow = look.rgb * glow;
  #include <project_vertex>
  gl_PointSize = max( 1.5, SPARK_M * uScale / max( -mvPosition.z, 1.0 ) );
  #include <fog_vertex>
  if ( glow <= 0.0 ) {
    gl_Position = vec4( 0.0, 0.0, 2.0, 1.0 ); // beyond the far plane: drawn nowhere
    gl_PointSize = 0.0;
  }
}
`;

const FRAGMENT = /* glsl */ `
#include <common>
#include <fog_pars_fragment>
varying vec3 vGlow;
void main() {
  vec2 p = gl_PointCoord * 2.0 - 1.0;
  float r2 = dot( p, p );
  if ( r2 > 1.0 ) discard;
  gl_FragColor = vec4( vGlow * exp( -r2 * 4.0 ), 1.0 );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  // added light fades out in the haze rather than mixing toward the haze colour
  #ifdef FOG_EXP2
    gl_FragColor.rgb *= exp( -fogDensity * fogDensity * vFogDepth * vFogDepth );
  #endif
}
`;

export interface IFireworks {
  readonly points: Points; // in the far band
  /** One shell bursting at (x, y, z) after delay seconds of game time, its rise drawn before that. */
  fire(x: number, y: number, z: number, colour: Color, kind: TFirework, delay?: number): void;
  /** count shells round a point, spread metres apart and seconds over, in turn from the colours given. */
  volley(at: Vector3, count: number, spread: number, seconds: number, colours: readonly Color[]): void;
  update(camera: PerspectiveCamera, timeS: number, heightPx: number): void; // after the camera moved
  setDensity(share: number): void; // the tier's particle share
  clear(): void; // a rewind: shells in the air are gone
  dispose(): void;
}

export const createFireworks = (band: IFarBand, time: { value: number }): IFireworks => {
  const random = createRandom(7);
  const perShell = SPARKS * TRAIL + COMET;
  const count = POOL * perShell;
  const dirs = new Float32Array(count * 3);
  const sparks = new Float32Array(count * 4);
  const shells = new Float32Array(count);
  for (let b = 0; b < POOL; b++) {
    for (let k = 0; k < perShell; k++) {
      const i = b * perShell + k;
      const spark = Math.floor(k / TRAIL);
      const comet = k >= SPARKS * TRAIL;
      // one direction per spark, shared by its trail; points on a sphere, evenly by the golden angle
      const y = 1 - (2 * (spark + 0.5)) / SPARKS;
      const r = Math.sqrt(1 - y * y);
      const a = spark * 2.39996 + b;
      dirs.set([Math.cos(a) * r, y, Math.sin(a) * r], i * 3);
      sparks.set([0.85 + 0.3 * random(), random(), comet ? 0 : (spark * 7919 % SPARKS) / SPARKS, comet ? 3 + (k - SPARKS * TRAIL) : k % TRAIL], i * 4);
      shells[i] = b;
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(count * 3), 3));
  geometry.setAttribute('aDir', new BufferAttribute(dirs, 3));
  geometry.setAttribute('aSpark', new BufferAttribute(sparks, 4));
  geometry.setAttribute('aBurst', new BufferAttribute(shells, 1));

  const bursts = Array.from({ length: POOL }, () => new Vector4(0, -1e4, 0, -1e4));
  const looks = Array.from({ length: POOL }, () => new Vector4());
  const uniforms = UniformsUtils.merge([UniformsLib.fog, { uBursts: { value: bursts }, uLooks: { value: looks }, uDensity: { value: 1 }, uScale: { value: 1000 } }]);
  uniforms.uTime = time;
  uniforms.uBursts.value = bursts; // merge clones arrays; the pool writes these very vectors
  uniforms.uLooks.value = looks;
  // in the opaque list on purpose: a transparent band mesh would draw after the depth reset, against the wrong depth
  const material = new ShaderMaterial({
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    uniforms,
    defines: { POOL, RISE_S: RISE_S.toFixed(2), RISE_M: RISE_M.toFixed(1), SPARK_M: SPARK_M.toFixed(2) },
    fog: true,
    blending: AdditiveBlending,
    depthWrite: false,
  });
  material.onBeforeCompile = (shader) => band.patch(shader);
  material.customProgramCacheKey = () => 'world-fireworks';
  const points = new Points(geometry, material);
  points.name = 'fireworks';
  band.add(points);
  points.renderOrder = ORDER;

  let next = 0;
  let now = 0;
  const fire = (x: number, y: number, z: number, colour: Color, kind: TFirework, delay = 0) => {
    bursts[next].set(x, y, z, now + delay + RISE_S);
    looks[next].set(colour.r, colour.g, colour.b, kind);
    next = (next + 1) % POOL;
  };

  return {
    points,
    fire,
    volley(at, shots, spread, seconds, colours) {
      for (let k = 0; k < shots; k++) {
        const angle = random() * Math.PI * 2;
        const out = spread * Math.sqrt(random());
        const kind = (k % 4) as TFirework;
        fire(at.x + Math.cos(angle) * out, at.y + random() * spread * 0.4, at.z + Math.sin(angle) * out, colours[k % colours.length], kind, (seconds * k) / Math.max(1, shots - 1));
      }
    },
    update(camera, timeS, heightPx) {
      now = timeS;
      uniforms.uScale.value = 0.5 * heightPx * camera.projectionMatrix.elements[5];
    },
    setDensity(share) {
      uniforms.uDensity.value = share;
    },
    clear() {
      for (const burst of bursts) burst.w = -1e4;
    },
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
};
