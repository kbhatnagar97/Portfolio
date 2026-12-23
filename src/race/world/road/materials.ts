// The asphalt paints its own kerbs, lines and grid from track coordinates, so no decal mesh ever fights it for depth.
import { Color, DoubleSide, MeshBasicMaterial, MeshStandardMaterial, ShaderChunk, Vector2, type Material, type WebGLProgramParametersWithUniforms } from 'three';
import { GRID, KERB_WIDTH } from '../../track/data';
import { shadedLights } from '../sun';
import { SURFACE_PARS, SURFACE_REFLECTION, SURFACE_UNIFORMS, SURFACE_VERTEX, SURFACE_VERTEX_PARS } from '../surface';
import { PATTERN, SURFACE } from './layout';
import type { TRoadTextures } from './textures';

const GRID_FRONT_M = 3.2; // a grid box's front line, ahead of the car's origin
const KERB_STRIPE_M = 1;

const f = (x: number) => x.toFixed(5);
const v3 = (hex: string) => {
  const c = new Color(hex);
  return `vec3( ${f(c.r)}, ${f(c.g)}, ${f(c.b)} )`;
};

export interface IRoadUniforms {
  readonly uSpeed: { value: number }; // camera speed in m/s, estimated by the road
  readonly uLap: { value: number };
}

const COMMON = /* glsl */ `
uniform float uSpeed;
uniform float uLap;
varying vec3 vTrack;
varying float vSun;

float roadHash( vec2 p ) {
  vec3 p3 = fract( vec3( p.xyx ) * 0.1031 );
  p3 += dot( p3, p3.yzx + 33.33 );
  return fract( ( p3.x + p3.y ) * p3.z );
}
float roadNoise( vec2 p ) {
  vec2 i = floor( p );
  vec2 u = fract( p );
  u = u * u * ( 3.0 - 2.0 * u );
  return mix( mix( roadHash( i ), roadHash( i + vec2( 1.0, 0.0 ) ), u.x ), mix( roadHash( i + vec2( 0.0, 1.0 ) ), roadHash( i + vec2( 1.0 ) ), u.x ), u.y );
}
// 1 inside [lo, hi], antialiased over aa
float roadInside( float x, float lo, float hi, float aa ) {
  return smoothstep( lo - aa, lo + aa, x ) * ( 1.0 - smoothstep( hi - aa, hi + aa, x ) );
}
`;

const VERTEX_COMMON = /* glsl */ `
attribute vec3 aTrack;
attribute float aSun;
varying vec3 vTrack;
varying float vSun;
`;

const VERTEX_ASSIGN = /* glsl */ `
vTrack = aTrack;
vSun = aSun;
`;

const ROAD_FRAGMENT_PARS = /* glsl */ `
varying vec3 vEdges;
varying vec2 vKerbs;

// box filtered square wave: share of [x - w / 2, x + w / 2] that falls in the second half of a period
float roadStripe( float x, float w ) {
  float a = x - 0.5 * w;
  float b = x + 0.5 * w;
  float ia = floor( a ) * 0.5 + max( fract( a ) - 0.5, 0.0 );
  float ib = floor( b ) * 0.5 + max( fract( b ) - 0.5, 0.0 );
  return ( ib - ia ) / w;
}
`;

const ROAD_PAINT = /* glsl */ `
float roadRough = 0.78;
float roadBump = 1.0;
float roadSheen = 0.0;
float roadPolish = 0.0;
float roadWater = 0.0;
vec2 roadRipple = vec2( 0.0 );
{
  float s = vTrack.x;
  float d = vTrack.y;
  float surface = vTrack.z;
  float out_ = abs( d );
  float edge = d >= 0.0 ? vEdges.x : vEdges.y;
  float aaD = fwidth( d ) + 1e-4;
  float aaS = fwidth( s ) + 1e-4;
  float sd = s > 0.5 * uLap ? s - uLap : s;
  vec3 texel = diffuseColor.rgb;
  // broad patches of newer and older asphalt, so the tile never shows; the damp ones shine
  float patches = roadNoise( vec2( s * 0.045, d * 0.09 ) ) * 0.7 + roadNoise( vec2( s * 0.31, d * 0.5 ) ) * 0.3;
  vec3 paint = texel * ( 0.82 + 0.36 * patches );
  roadSheen = smoothstep( 0.35, 0.75, patches );
  if ( surface < ${f(SURFACE.verge - 0.5)} ) {
    // grit between the edge line and the wall, darker at the wall's foot
    float verge = smoothstep( edge + 0.05, edge + 0.3, out_ );
    paint = mix( paint, paint * 1.12 + vec3( 0.006 ), verge );
    roadRough = mix( roadRough, 0.92, verge );
    roadSheen *= 1.0 - verge;
    // rubber laid down by the racing line's two tyre tracks: darker and polished
    float rubber = roadInside( d, vEdges.z - 1.05, vEdges.z - 0.5, aaD ) + roadInside( d, vEdges.z + 0.5, vEdges.z + 1.05, aaD );
    rubber *= 0.75 + 0.25 * roadNoise( vec2( s * 0.2, d * 3.0 ) );
    paint *= 1.0 - 0.35 * rubber;
    roadRough -= 0.12 * rubber;
    roadSheen = max( roadSheen * ( 1.0 - 0.5 * rubber ), 0.35 * rubber );
    // tar seams between paving runs and a few patched cracks, and the dark streaks cars drag into the braking zones
    float seam = roadInside( abs( d - 0.12 ), 0.0, 0.018, aaD ) + roadInside( abs( fract( s / 46.0 + 0.3 ) - 0.5 ) * 46.0, 0.0, 0.02, aaS );
    paint *= 1.0 - 0.4 * clamp( seam, 0.0, 1.0 );
    float drag = roadNoise( vec2( s * 0.018, d * 5.5 ) ) * roadNoise( vec2( s * 0.07 + 4.0, d * 1.7 ) );
    paint *= 1.0 - 0.34 * smoothstep( 0.32, 0.6, drag ) * ( 1.0 - smoothstep( edge - 1.2, edge - 0.2, out_ ) );
    // a street polished by traffic holds the city's lights in a soft sheen, more where rubber went down
    roadPolish = 0.34 + 0.16 * smoothstep( 0.35, 0.75, patches ) + 0.14 * rubber;
    // red and white flat kerbs inside the edge line; their contrast fades with speed so the stripes never strobe
    float kerb = step( 0.5, d >= 0.0 ? vKerbs.x : vKerbs.y ) * roadInside( out_, edge - ${f(KERB_WIDTH)}, edge, aaD );
    float contrast = 1.0 - 0.75 * smoothstep( 20.0, 50.0, uSpeed );
    float stripe = mix( 0.5, roadStripe( s / ${f(2 * KERB_STRIPE_M)}, aaS / ${f(2 * KERB_STRIPE_M)} ), contrast );
    vec3 kerbPaint = mix( ${v3('#b3141c')}, ${v3('#e6e4df')}, stripe ) * ( 0.9 + 0.2 * patches );
    paint = mix( paint, kerbPaint, kerb );
    roadRough = mix( roadRough, 0.5, kerb );
    roadBump = mix( roadBump, 0.35, kerb );
    // white: the edge lines, the chequered control line and the grid boxes behind it
    float white = roadInside( out_, edge - 0.15, edge, aaD );
    float slot = clamp( floor( ( ${f(GRID.poleS + GRID_FRONT_M)} - sd ) / ${f(GRID.spacing)} + 0.5 ), 0.0, ${f(GRID.slots - 1)} );
    float u = sd - ( ${f(GRID.poleS + GRID_FRONT_M)} - slot * ${f(GRID.spacing)} );
    float v = d - ( mod( slot, 2.0 ) < 0.5 ? ${f(GRID.columnD)} : ${f(-GRID.columnD)} );
    float bracket = roadInside( u, -0.15, 0.0, aaS ) * roadInside( v, -1.0, 1.0, aaD )
      + roadInside( u, -1.1, 0.0, aaS ) * ( roadInside( v, -1.0, -0.85, aaD ) + roadInside( v, 0.85, 1.0, aaD ) );
    white = max( white, clamp( bracket, 0.0, 1.0 ) );
    vec3 lines = ${v3('#e4e4df')} * ( 0.88 + 0.12 * patches );
    float chequer = roadInside( sd, -0.45, 0.45, aaS ) * step( out_, edge - 0.15 );
    vec2 cell = floor( vec2( sd + 0.45, d ) / 0.3 );
    lines = mix( lines, ${v3('#141414')}, chequer * mod( cell.x + cell.y, 2.0 ) );
    white = max( white, chequer );
    paint = mix( paint, lines, white );
    roadRough = mix( roadRough, 0.5, white );
    roadBump = mix( roadBump, 0.4, white );
    // wet: the film darkens the stone and shines, standing water drowns its grain altogether
    roadWater = roadPuddle( s, d, edge ) * ( 1.0 - 0.6 * max( white, kerb ) );
    paint *= 1.0 - uWet * mix( 0.34, 0.1, max( white, kerb ) );
    roadPolish = mix( mix( roadPolish, 0.74, uWet ), 0.98, roadWater );
    roadRough = mix( mix( roadRough, 0.32, uWet ), 0.06, roadWater );
    roadBump *= mix( 1.0 - 0.45 * uWet, 0.04, roadWater );
    if ( uRain > 0.0 && length( vViewPosition ) < 34.0 ) roadRipple = uRain * ( 0.25 + roadWater ) * ( roadRings( vRoadAt.xz * 2.6 ) + roadRings( vRoadAt.zx * 1.9 + 5.0 ) );
  } else if ( surface < ${f(SURFACE.pitLane - 0.5)} ) {
    // the pavement behind the walls: pale concrete slabs
    vec2 slab = vec2( s / 1.5, d / 1.5 );
    vec2 joint = abs( fract( slab ) - 0.5 );
    vec2 jointAa = fwidth( slab ) + 1e-4;
    float seam = max( smoothstep( 0.48 - jointAa.x, 0.48 + jointAa.x, joint.x ), smoothstep( 0.48 - jointAa.y, 0.48 + jointAa.y, joint.y ) );
    paint = ${v3('#8e8b85')} * ( 0.88 + 0.24 * roadHash( floor( slab ) ) ) * ( 1.0 - 0.3 * seam );
    roadRough = 0.9;
    roadBump = 0.4;
    roadSheen = 0.0;
  } else {
    // the pit lane: younger, lighter asphalt
    paint *= 1.12;
    roadRough = 0.8;
  }
  diffuseColor.rgb = paint;
}
`;

// the damp sheen: a cool grazing reflection of the floodlit air, only where the pools fall and only up close
const ROAD_SHEEN = /* glsl */ `
{
  float facing = saturate( dot( normal, normalize( vViewPosition ) ) );
  float grazing = pow( 1.0 - facing, 4.0 );
  float near = 1.0 - smoothstep( 40.0, 160.0, length( vViewPosition ) );
  totalEmissiveRadiance += ${v3('#c9d6ff')} * ( 0.18 * roadSheen * grazing * near * vSun );
}
`;

const SOLID_PATTERN = /* glsl */ `
{
  int pattern = int( vLook.z + 0.5 );
  vec2 uv = vPattern;
  if ( pattern == ${PATTERN.concrete} ) {
    // cast blocks: grain, a seam every 4 m, road grime low down
    float seam = roadInside( fract( uv.x / 4.0 ), 0.0, 0.006, fwidth( uv.x / 4.0 ) + 1e-4 );
    diffuseColor.rgb *= ( 0.82 + 0.36 * roadNoise( uv * 1.3 ) ) * ( 0.92 + 0.16 * roadNoise( uv * 9.0 ) ) * ( 1.0 - 0.45 * seam );
    diffuseColor.rgb *= mix( 0.55, 1.0, smoothstep( 0.0, 0.45, uv.y ) );
  }
}
`;

// masts on both sides light every face toward the track, where the one key light reaches only those turned to it
const SOLID_SPILL = /* glsl */ `
totalEmissiveRadiance += diffuseColor.rgb * ( 0.12 * vSun * vUpright );
`;

/** Replaces the alpha test: crisp wires up close, and far off the mip level's true coverage instead of a cut at 0.5. */
const fenceCoverage = (size: number) => /* glsl */ `
{
  vec2 fenceTexel = vAlphaMapUv * ${f(size)};
  float fenceLod = 0.5 * log2( max( max( dot( dFdx( fenceTexel ), dFdx( fenceTexel ) ), dot( dFdy( fenceTexel ), dFdy( fenceTexel ) ) ), 1.0 ) );
  float crisp = smoothstep( 0.5 - fwidth( diffuseColor.a ), 0.5 + fwidth( diffuseColor.a ), diffuseColor.a );
  diffuseColor.a = mix( crisp, diffuseColor.a, smoothstep( 0.5, 2.0, fenceLod ) );
  if ( diffuseColor.a < 0.01 ) discard;
}
`;

const patch = (material: Material, key: string, apply: (shader: WebGLProgramParametersWithUniforms) => void) => {
  material.onBeforeCompile = apply;
  material.customProgramCacheKey = () => key;
  return material;
};

export const createRoadMaterials = (textures: TRoadTextures, lap: number) => {
  const uniforms: IRoadUniforms = { uSpeed: { value: 0 }, uLap: { value: lap } };
  const share = (shader: WebGLProgramParametersWithUniforms) => Object.assign(shader.uniforms, uniforms);

  const road = new MeshStandardMaterial({ map: textures.asphalt, normalMap: textures.asphaltNormal, normalScale: new Vector2(0.55, 0.55), roughness: 1, metalness: 0 });
  patch(road, 'road-surface-v4', (shader) => {
    share(shader);
    Object.assign(shader.uniforms, SURFACE_UNIFORMS);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${VERTEX_COMMON}\n${SURFACE_VERTEX_PARS}\nattribute vec3 aEdges;\nattribute vec2 aKerbs;\nvarying vec3 vEdges;\nvarying vec2 vKerbs;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${VERTEX_ASSIGN}\n${SURFACE_VERTEX}\nvEdges = aEdges;\nvKerbs = aKerbs;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${COMMON}\n${SURFACE_PARS}\n${ROAD_FRAGMENT_PARS}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${ROAD_PAINT}`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = clamp( roadRough, 0.04, 1.0 );')
      .replace('#include <normal_fragment_maps>', ShaderChunk.normal_fragment_maps.replace('mapN.xy *= normalScale;', 'mapN.xy *= normalScale * roadBump;'))
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${ROAD_SHEEN}`)
      .replace('#include <lights_fragment_begin>', shadedLights('vSun'))
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>\n${SURFACE_REFLECTION}`);
  });

  const solid = new MeshStandardMaterial({ vertexColors: true, side: DoubleSide });
  patch(solid, 'road-solid-v4', (shader) => {
    share(shader);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${VERTEX_COMMON}\nattribute vec3 aLook;\nvarying vec3 vLook;\nvarying vec2 vPattern;\nvarying float vUpright;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${VERTEX_ASSIGN}\nvLook = aLook;\nvPattern = uv;\nvUpright = 1.0 - abs( objectNormal.y );`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${COMMON}\nvarying vec3 vLook;\nvarying vec2 vPattern;\nvarying float vUpright;`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${SOLID_PATTERN}`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${SOLID_SPILL}`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = vLook.x;')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = vLook.y;')
      .replace('#include <lights_fragment_begin>', shadedLights('vSun'));
  });

  const fence = new MeshStandardMaterial({ color: '#aeb4ba', alphaMap: textures.fence, alphaTest: 0.5, alphaToCoverage: true, side: DoubleSide, roughness: 0.5, metalness: 0.55 });
  patch(fence, 'road-fence-v3', (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aSun;\nvarying float vSun;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSun = aSun;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vSun;')
      // near, the wires stay crisp; far, the coverage is the mesh's own share of wire, a haze the city shows through
      .replace('#include <alphatest_fragment>', fenceCoverage(textures.fenceSize))
      .replace('#include <lights_fragment_begin>', shadedLights('vSun'));
  });

  // the start lamps and the light panels' screens glow on their own
  const glow = new MeshBasicMaterial({ color: 0xffffff });

  return {
    uniforms,
    road,
    solid,
    fence,
    glow,
    dispose() {
      for (const material of [road, solid, fence, glow]) material.dispose();
    },
  };
};
