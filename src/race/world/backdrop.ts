// The valley floor in the far band: dark desert ground out to the mountains with the city's street lamps on it, drawn
// as a pattern in one shader. Near the camera a lamp is the soft pool it throws; further out the pool gives way to the
// lamp itself as a point, and where a pixel spans many lamps, to their mean, so the carpet never shimmers.
import { CircleGeometry, Color, Mesh, ShaderMaterial, UniformsLib, UniformsUtils, Vector2 } from 'three';
import type { IFarBand } from './far';

export const HAZE = 0.00022; // FogExp2 density over the whole scene: towers a few kilometres off sink into the haze

const RADIUS = 7600; // inside the sky dome
const GROUND = new Color(0.006, 0.0055, 0.005);

const VERTEX = /* glsl */ `
#include <common>
#include <fog_pars_vertex>
varying vec2 vGround;
void main() {
  #include <begin_vertex>
  vGround = ( modelMatrix * vec4( transformed, 1.0 ) ).xz;
  #include <project_vertex>
  #include <fog_vertex>
}
`;

const FRAGMENT = /* glsl */ `
#include <common>
#include <fog_pars_fragment>
uniform vec2 uStrip;
uniform vec3 uGround;
varying vec2 vGround;

const float CELL = 36.0; // one lamp per cell where the city allows
const float ROAD_CELLS = 22.0; // a lit arterial road every 22 cells, both ways
const vec3 SODIUM = vec3( 1.0, 0.5, 0.16 );
const vec3 LED = vec3( 0.85, 0.9, 1.0 );

float groundHash( vec2 p ) {
  vec3 q = fract( vec3( p.xyx ) * 0.1031 );
  q += dot( q, q.yzx + 33.33 );
  return fract( ( q.x + q.y ) * q.z );
}
float groundNoise( vec2 p ) {
  vec2 i = floor( p );
  vec2 f = fract( p );
  vec2 u = f * f * ( 3.0 - 2.0 * f );
  float a = groundHash( i );
  float b = groundHash( i + vec2( 1.0, 0.0 ) );
  float c = groundHash( i + vec2( 0.0, 1.0 ) );
  float d = groundHash( i + vec2( 1.0, 1.0 ) );
  return mix( mix( a, b, u.x ), mix( c, d, u.x ), u.y );
}

void main() {
  vec2 foot2 = fwidth( vGround );
  float foot = max( foot2.x, foot2.y );
  float city = ( 1.0 - smoothstep( 1800.0, 6800.0, length( vGround - uStrip ) ) ) * ( 0.35 + 0.65 * groundNoise( vGround / 420.0 ) );

  vec2 cell = floor( vGround / CELL );
  vec2 f = fract( vGround / CELL ) - 0.5;
  bool road = mod( cell.x, ROAD_CELLS ) < 0.5 || mod( cell.y, ROAD_CELLS ) < 0.5;
  float present = road ? step( 0.25, city + 0.3 ) : step( groundHash( cell ), city * 0.55 );
  // lamps stay near their cell's middle, so a pool fades out before the cell's edge cuts it
  vec2 offset = road ? vec2( 0.0 ) : ( vec2( groundHash( cell + 3.1 ), groundHash( cell + 7.7 ) ) - 0.5 ) * 0.24;
  vec3 tint = road || groundHash( cell + 1.7 ) < 0.55 ? SODIUM : LED;
  float d = length( f - offset ) * CELL;

  // near: the pool on the ground; further: the lamp as a point of about a pixel; far: the lattice's mean
  float pool = exp( -d * d / 60.0 ) * 0.06;
  float r = max( 1.6, foot * 0.9 );
  float point = ( 1.0 - smoothstep( r * 0.4, r, d ) ) * 5.0 * ( 1.6 / r ) * ( 1.6 / r );
  float lamp = mix( pool, point, smoothstep( 0.5, 2.0, foot ) );
  float mean = ( road ? 0.6 : city * 0.55 ) * 5.0 * 8.0 / ( CELL * CELL );
  vec3 light = tint * present * mix( lamp, mean, smoothstep( 0.3 * CELL, 0.8 * CELL, foot ) );

  gl_FragColor = vec4( uGround * ( 1.0 + city * 0.8 ) + light, 1.0 );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}
`;

export interface IBackdrop {
  readonly mesh: Mesh;
  dispose(): void;
}

export interface IBackdropDeps {
  readonly band: IFarBand;
  readonly centre: { readonly x: number; readonly z: number }; // the lap's middle
  readonly strip: { readonly x: number; readonly z: number }; // where the city is densest
  readonly groundY: number;
}

export const createBackdrop = (deps: IBackdropDeps): IBackdrop => {
  const { band, centre, strip, groundY } = deps;
  const geometry = new CircleGeometry(RADIUS, 64).rotateX(-Math.PI / 2).translate(centre.x, groundY, centre.z);
  const uniforms = UniformsUtils.merge([UniformsLib.fog, { uStrip: { value: null }, uGround: { value: null } }]);
  uniforms.uStrip.value = new Vector2(strip.x, strip.z);
  uniforms.uGround.value = GROUND;
  const material = new ShaderMaterial({ vertexShader: VERTEX, fragmentShader: FRAGMENT, uniforms, fog: true });
  material.onBeforeCompile = (shader) => band.patch(shader);
  material.customProgramCacheKey = () => 'world-ground';
  const mesh = new Mesh(geometry, material);
  mesh.name = 'ground';
  band.add(mesh);
  return {
    mesh,
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
};
