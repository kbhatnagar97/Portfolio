// One unlit material for everything in the city mesh: towers whose windows are a deterministic pattern in metres,
// floodlit stone, podiums with shopfront glow and cornice lines, crown lights, lit iron lattice, the masts and their
// lamp heads, and the wheel. At night these surfaces show their own light, so the shader skips the lighting and keeps
// the fog. Where a pattern shrinks under a couple of pixels it gives way to its mean, so the strip never shimmers at speed.
import { ShaderMaterial, UniformsLib, UniformsUtils, type Color } from 'three';
import type { IFarBand } from './far';
import type { IPaint } from './geometry';

/** What a city vertex is, in aFacade.z. */
export const FACADE = { tower: 0, podium: 1, crown: 2, plain: 3, lamp: 4, wheel: 5, stone: 6, lattice: 7, lampBank: 8 } as const;
/** aFacade: seed 0..1, a kind's own number (lit share of a tower, below 0 for stone without windows, height of a
 * podium), kind, glow (linear radiance; for a tower, its height in metres when it carries a sign band, else 0). */
export const FACADE_EXTRAS = [{ name: 'aFacade', size: 4 }] as const;

/** A city part's paint, its aFacade in order. */
export const facadePaint = (colour: Color, seed: number, param: number, kind: number, glow = 0): IPaint => ({ colour, extras: [seed, param, kind, glow] });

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
void main() {
  vMetres = uv;
  vTint = color;
  vFacade = aFacade;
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

const vec2 CELL = vec2( 3.2, 3.5 ); // a bay and a storey
const float WINDOW = 0.55; // a lit window at its brightest, linear radiance
const float WALL = 0.35; // share of the tint a dark wall shows in the glow of the city

${PATTERN_GLSL}

// a room's light: mostly warm, some cool white, now and then a coloured screen or a gold suite
vec3 roomLight( float pick ) {
  return pick < 0.55 ? vec3( 1.0, 0.72, 0.42 ) : pick < 0.8 ? vec3( 0.85, 0.9, 1.0 ) : pick < 0.88 ? vec3( 1.0, 0.86, 0.5 )
    : pick < 0.94 ? vec3( 0.35, 0.55, 1.0 ) : vec3( 1.0, 0.45, 0.7 );
}

// a hotel tower: storeys of windows split by slab lines, a mechanical floor every dozen or so storeys, and, where the
// tower knows its height, a lit sign band along the top
vec3 tower( float seed, float lit, vec3 wall, vec3 glass, float height ) {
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
  // a mechanical floor: no rooms, a pale band with a light line along it
  float every = 10.0 + floor( seed * 7.0 );
  float plant = step( every - 1.0, mod( cell.y, every ) ) * step( 2.0, cell.y );
  vec3 tint = fract( seed * 7.3 ) > 0.7 ? vec3( 0.8, 0.88, 1.0 ) : vec3( 1.0, 0.74, 0.46 );
  vec3 room = mix( tint, roomLight( cityHash( cell * 2.3 + seed * 11.0 ) ), 0.65 );
  // curtains drawn or open: most lit windows are dim, a few bright; the low floors catch the street's glow
  float street = 1.0 + 0.6 * exp( -vMetres.y / 25.0 );
  vec3 light = room * ( 0.3 + 0.7 * cityHash( cell * 1.7 + seed ) ) * WINDOW * street;
  vec3 near = mix( wall, mix( glass, light, on ), inside * ( 1.0 - plant ) );
  near += plant * ( wall * 0.6 + tint * WINDOW * 0.5 * band( f.y, -0.08, 0.08 ) );
  // the slab edge between storeys, a thin pale line in the wall's colour
  near += wall * 0.8 * band( f.y, 0.44, 0.5 );
  float share = open.x * open.y;
  vec3 mean = wall * ( 1.0 - share ) + ( glass * ( 1.0 - lit ) + tint * 0.65 * WINDOW * lit ) * share;
  vec3 colour = mix( near, mean, smoothstep( 0.25, 0.6, max( fw.x, fw.y ) ) );
  // the sign band: the hotel's colour under its roof line, a slow shimmer along it
  float sign = height > 0.0 ? band( vMetres.y, height - 7.0, height - 1.5 ) : 0.0;
  vec3 signColour = 0.6 + 0.4 * cos( 6.2831 * ( seed * 3.7 + vec3( 0.0, 0.33, 0.67 ) ) );
  return colour + sign * signColour * ( 1.6 + 0.4 * sin( vMetres.x * 0.2 - uTime * 1.1 ) );
}

// pale stone washed by floodlights from the street, brightest low down; dark glass in its windows, if it has any
vec3 stone( float seed, float lit ) {
  vec3 wall = vTint * ( 0.45 + 0.55 * exp( -vMetres.y / 50.0 ) );
  return lit < 0.0 ? wall : tower( seed, lit, wall, vec3( 0.01, 0.012, 0.018 ), 0.0 );
}

// coverage of lines width wide (in cells) at every whole x, their mean once a cell is under a few pixels
float lines( float x, float width ) {
  float w = max( fwidth( x ), 1e-4 );
  float cover = smoothstep( 0.5 - 0.5 * width - w, 0.5 - 0.5 * width + w, abs( fract( x ) - 0.5 ) );
  return mix( cover, width, smoothstep( 0.2, 0.5, w ) );
}

// riveted iron lit from within: crossed braces and girders in the tint, dark between
vec3 lattice( float glow ) {
  vec2 q = vMetres / 3.0;
  float iron = max( max( lines( q.x + q.y, 0.16 ), lines( q.x - q.y, 0.16 ) ), lines( vMetres.y / 6.0, 0.14 ) );
  return vTint * ( 0.05 + glow * iron );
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

// a floodlight head: a bank of round lamps in a dark housing, each with a hot core, so a head near the camera reads as
// a fixture; LAMP_MEAN is the bank's mean, which a far head shows
const float LAMP_MEAN = 0.37;
vec3 lampBank( float glow ) {
  float r = length( fract( vMetres ) - 0.5 );
  float w = max( fwidth( vMetres.x ), fwidth( vMetres.y ) );
  float lit = ( 1.0 - smoothstep( 0.4 - w, 0.4 + w, r ) ) * ( 0.12 + 1.9 * exp( -18.0 * r * r ) );
  return vTint * glow * mix( lit, LAMP_MEAN, smoothstep( 0.25, 0.6, w ) );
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
  vec3 colour = kind < 0.5 ? tower( seed, vFacade.y, vTint * WALL, vTint * 0.6 + vec3( 0.004, 0.006, 0.01 ), glow )
    : kind < 1.5 ? podium( seed, vFacade.y, glow )
    : kind < 2.5 ? crown( glow )
    : kind < 3.5 ? vTint * WALL
    : kind < 4.5 ? vTint * glow
    : kind < 5.5 ? wheel( glow )
    : kind < 6.5 ? stone( seed, vFacade.y )
    : kind < 7.5 ? lattice( glow )
    : lampBank( glow );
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
