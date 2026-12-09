// One unlit material for everything in the city mesh: towers whose windows are a deterministic pattern in metres,
// podiums with shopfront glow and cornice lines, crown lights, the masts and their lamp heads, the orb and the wheel.
// At night these surfaces show their own light, so the shader skips the lighting and keeps the fog. Where a pattern
// shrinks under a couple of pixels it gives way to its mean, so the strip never shimmers at speed.
import { ShaderMaterial, UniformsLib, UniformsUtils } from 'three';
import type { IFarBand } from './far';

/** What a city vertex is, in aFacade.z. */
export const FACADE = { tower: 0, podium: 1, crown: 2, plain: 3, lamp: 4, orb: 5, wheel: 6 } as const;
/** aFacade: seed 0..1, a kind's own number (lit share of a tower, height of a podium), kind, glow (linear radiance). */
export const FACADE_EXTRAS = [{ name: 'aFacade', size: 4 }] as const;

/** GLSL helpers the world's pattern shaders share: a cell hash, and a band's pixel coverage. */
export const PATTERN_GLSL = /* glsl */ `
float cityHash( vec2 p ) {
  vec3 q = fract( vec3( p.xyx ) * 0.1031 );
  q += dot( q, q.yzx + 33.33 );
  return fract( ( q.x + q.y ) * q.z );
}
// share of a pixel that a band from lo to hi covers along v: a box filter, exact for straight bands
float band( float v, float lo, float hi ) {
  float w = max( fwidth( v ), 1e-4 );
  return clamp( min( v + 0.5 * w, hi ) - max( v - 0.5 * w, lo ), 0.0, w ) / w;
}
`;

const VERTEX = /* glsl */ `
#include <common>
#include <fog_pars_vertex>
attribute vec4 aFacade;
varying vec2 vMetres;
varying vec3 vTint;
varying vec4 vFacade;
varying vec3 vNormalW;
void main() {
  vMetres = uv;
  vTint = color;
  vFacade = aFacade;
  vNormalW = normal;
  #include <begin_vertex>
  #include <project_vertex>
  #include <fog_vertex>
}
`;

const FRAGMENT = /* glsl */ `
#include <common>
#include <fog_pars_fragment>
uniform float uTime;
varying vec2 vMetres;
varying vec3 vTint;
varying vec4 vFacade;
varying vec3 vNormalW;

const vec2 CELL = vec2( 3.2, 3.5 ); // a bay and a storey
const float WINDOW = 0.55; // a lit window at its brightest, linear radiance
const float WALL = 0.35; // share of the tint a dark wall shows in the glow of the city

${PATTERN_GLSL}

vec3 tower( float seed, float lit ) {
  vec2 q = vMetres / CELL;
  vec2 cell = floor( q );
  vec2 f = fract( q ) - 0.5;
  // punched windows, ribbon bands, a mullioned curtain wall or tall slots, by building
  float style = floor( seed * 4.0 );
  vec2 open = style < 1.0 ? vec2( 0.5, 0.48 ) : style < 2.0 ? vec2( 1.0, 0.4 ) : style < 3.0 ? vec2( 0.84, 0.62 ) : vec2( 0.3, 0.74 );
  vec2 fw = fwidth( q );
  vec2 edge = 0.5 * open;
  vec2 inside2 = 1.0 - smoothstep( edge - fw, edge + fw, abs( f ) );
  float inside = inside2.x * inside2.y;
  // whole floors dark or lit, as a hotel at night, else window by window
  float storey = cityHash( vec2( cell.y, seed * 31.0 ) );
  float on = storey < 0.1 ? 0.0 : storey > 0.96 ? 1.0 : step( cityHash( cell + seed * 97.0 ), lit );
  vec3 warm = fract( seed * 7.3 ) > 0.7 ? vec3( 0.8, 0.88, 1.0 ) : vec3( 1.0, 0.74, 0.46 );
  // curtains drawn or open: most lit windows are dim, a few bright
  vec3 light = warm * ( 0.3 + 0.7 * cityHash( cell * 1.7 + seed ) ) * WINDOW;
  vec3 glass = vTint * 0.6 + vec3( 0.004, 0.006, 0.01 );
  vec3 near = mix( vTint * WALL, mix( glass, light, on ), inside );
  float share = open.x * open.y;
  vec3 mean = vTint * WALL * ( 1.0 - share ) + ( glass * ( 1.0 - lit ) + warm * 0.65 * WINDOW * lit ) * share;
  return mix( near, mean, smoothstep( 0.25, 0.6, max( fw.x, fw.y ) ) );
}

vec3 podium( float seed, float height, float glow ) {
  float v = vMetres.y;
  vec3 wall = vTint * 0.03 + vec3( 0.008, 0.007, 0.008 );
  // shopfronts along the street, bays of warm light with dark piers
  float bay = band( fract( vMetres.x / 9.0 + seed ), 0.08, 1.0 );
  vec3 shops = vec3( 1.0, 0.75, 0.5 ) * 0.45 * bay * band( v, 0.6, 4.6 );
  // a cornice line in the podium's own colour, a second fainter one below it
  vec3 cornice = vTint * glow * ( band( v, height - 1.4, height - 0.6 ) + 0.4 * band( v, height - 4.2, height - 3.8 ) );
  return wall + shops + cornice;
}

// upright light fins round the top of a tower, a slow chase running through them
vec3 crown( float glow ) {
  float fins = band( fract( vMetres.x / 2.4 ), 0.2, 0.6 );
  float chase = 0.78 + 0.22 * sin( vMetres.x * 0.12 - uTime * 0.8 );
  return vTint * glow * chase * ( 0.25 + 0.75 * fins );
}

// the orb's skin: a band of colour climbing it and a swirl turning round it, each about half a minute a cycle
vec3 orb( float glow ) {
  vec3 n = normalize( vNormalW );
  float t = uTime * 0.02;
  float climb = sin( n.y * 3.2 - t * 9.0 );
  float swirl = sin( atan( n.z, n.x ) * 2.0 + n.y * 2.5 + t * 6.0 );
  float k = 0.5 + 0.25 * ( climb + swirl );
  vec3 deep = vec3( 0.03, 0.08, 0.6 );
  vec3 magenta = vec3( 0.8, 0.08, 0.5 );
  vec3 amber = vec3( 1.0, 0.45, 0.1 );
  vec3 colour = k < 0.5 ? mix( deep, magenta, k * 2.0 ) : mix( magenta, amber, k * 2.0 - 1.0 );
  // the skin's lamp grid (its uv counts lamps), which melts into the mean further off
  vec2 grid = vMetres;
  vec2 g = abs( fract( grid ) - 0.5 );
  vec2 gw = fwidth( grid );
  float pucks = mix( 1.0 - smoothstep( 0.25, 0.25 + gw.x + gw.y, max( g.x, g.y ) ), 0.25, smoothstep( 0.2, 0.5, max( gw.x, gw.y ) ) );
  return colour * glow * ( 0.35 + 1.2 * pucks );
}

vec3 wheel( float glow ) {
  float hue = vMetres.x * 6.2831 + uTime * 0.15;
  vec3 colour = 0.55 + 0.45 * cos( hue + vec3( 0.0, 2.1, 4.2 ) );
  return mix( vTint, colour, 0.7 ) * glow;
}

void main() {
  float seed = vFacade.x;
  float kind = vFacade.z;
  float glow = vFacade.w;
  vec3 colour = kind < 0.5 ? tower( seed, vFacade.y )
    : kind < 1.5 ? podium( seed, vFacade.y, glow )
    : kind < 2.5 ? crown( glow )
    : kind < 3.5 ? vTint * WALL
    : kind < 4.5 ? vTint * glow
    : kind < 5.5 ? orb( glow )
    : wheel( glow );
  gl_FragColor = vec4( colour, 1.0 );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}
`;

/** The city material in the far band; time is shared with the other animated world materials. */
export const createFacadeMaterial = (band: IFarBand, time: { value: number }) => {
  const uniforms = UniformsUtils.merge([UniformsLib.fog, { uTime: { value: 0 } }]);
  uniforms.uTime = time;
  const material = new ShaderMaterial({ vertexShader: VERTEX, fragmentShader: FRAGMENT, uniforms, fog: true, vertexColors: true });
  material.onBeforeCompile = (shader) => band.patch(shader);
  material.customProgramCacheKey = () => 'world-city';
  return material;
};
