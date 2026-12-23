// The road's four materials. The asphalt paints its own kerbs, lines, grid and rubber from track coordinates, so no
// line mesh ever sits on it; every lit surface reads its baked sun; inside the tunnel the sky's light fades and the
// two ceiling strips take over, with light pools only at low speed so nothing strobes (WCAG 2.3.1).
import { Color, DoubleSide, MeshBasicMaterial, MeshStandardMaterial, ShaderChunk, Vector2, type Material, type Texture, type WebGLProgramParametersWithUniforms } from 'three';
import { GRID, TUNNEL } from '../../../track/monaco/data';
import { shadedLights } from '../sun';
import { SURFACE_PARS, SURFACE_REFLECTION, SURFACE_UNIFORMS, SURFACE_VERTEX, SURFACE_VERTEX_PARS } from '../../surface';
import { PATTERN, RAIL, SURFACE, TUNNEL_SHELL } from './layout';
import { GROUND, GROUND_COLUMNS, groundBands } from './shade';
import { ASPHALT_MEAN, type TRoadTextures } from '../../road/textures';

const GRID_FRONT_S = 3.2; // pole's front line: the car starts with its origin on s 0
const KERB_STRIPE_M = 1;
const TUNNEL_LUX = 3; // each strip's
const TUNNEL_FALLOFF = 0.06; // per square metre from a strip
const TUNNEL_BOUNCE = 0.2; // light off the walls, ceiling and road, reaching every surface inside
const STRIP_H = TUNNEL_SHELL.ceiling - 0.05;
const SKY_DEEP = 0.12; // the world's sky visibility deep in the tunnel, eased over 25 m centred on each portal
const SKY_EASE_M = 12.5;
const POOL_EVERY_M = 6; // one luminaire's pool of light on the road every 6 m along each strip
const POOL_SIGMA_M = 1;
const POOL_DEPTH = 0.85;
// a pool's mean over its 6 m, so the pools move light about without changing the average as they fade with speed
const POOL_MEAN = (POOL_SIGMA_M * Math.sqrt(2 * Math.PI)) / POOL_EVERY_M;

const f = (x: number) => x.toFixed(5);
const v3 = (hex: string) => {
  const c = new Color(hex);
  return `vec3( ${f(c.r)}, ${f(c.g)}, ${f(c.b)} )`;
};

export interface IRoadUniforms {
  readonly uSpeed: { value: number }; // camera speed in m/s, estimated by the road
  readonly uLap: { value: number };
  readonly uTunnel: { value: Vector2 };
  readonly uShade: { value: Texture };
  readonly uBands: { value: number }; // 256 m bands of the ground shade texture
}

const COMMON = /* glsl */ `
uniform float uSpeed;
uniform float uLap;
uniform vec2 uTunnel;
varying vec3 vTrack;
varying vec2 vLeft;
varying float vSun;
varying vec3 vWorld;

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
// 0 outside the tunnel, 1 once a portal is reach metres behind
float tunnelDepth( float s, float reach ) {
  return smoothstep( uTunnel.x, uTunnel.x + reach, s ) * ( 1.0 - smoothstep( uTunnel.y - reach, uTunnel.y, s ) );
}
// the light pools along the strips at s: 0 on average, as calm (1 at rest, 0 by 58 km/h) fades them out
float tunnelPool( float s, float calm ) {
  float along = ( fract( ( s - ${f(TUNNEL.from + POOL_EVERY_M / 2)} ) / ${f(POOL_EVERY_M)} + 0.5 ) - 0.5 ) * ${f(POOL_EVERY_M)};
  return calm * ( exp( - along * along * ${f(1 / (2 * POOL_SIGMA_M ** 2))} ) / ${f(POOL_MEAN)} - 1.0 );
}
// 0 outside the tunnel, 1 inside, eased over ease metres either side of each portal
float tunnelCover( float s, float ease ) {
  return smoothstep( uTunnel.x - ease, uTunnel.x + ease, s ) * ( 1.0 - smoothstep( uTunnel.y - ease, uTunnel.y + ease, s ) );
}
const float TUNNEL_STRIPS[ 2 ] = float[ 2 ]( ${f(TUNNEL_SHELL.strips[0])}, ${f(TUNNEL_SHELL.strips[1])} );
`;

const VERTEX_COMMON = /* glsl */ `
attribute vec3 aTrack;
attribute vec2 aLeft;
attribute float aSun;
varying vec3 vTrack;
varying vec2 vLeft;
varying float vSun;
varying vec3 vWorld;
`;

const VERTEX_ASSIGN = /* glsl */ `
vTrack = aTrack;
vLeft = aLeft;
vSun = aSun;
vWorld = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;
`;

/** Tunnel lighting, after the lights: the sky's light fades as the world's sky visibility does; the two ceiling strips
 * light what faces them (their luminaires aim down), each with a pool of light under every luminaire that fades out by
 * 58 km/h, so pools pass at most 2.7 times a second (WCAG 2.3.1); bounce light fills the rest; and each strip's glossy
 * streak shows on the road toward the point of the strip nearest the reflected ray. */
const tunnelLight = (d: string, h: string) => /* glsl */ `
{
  float tunnelS = vTrack.x;
  float daylight = 1.0 - ${f(1 - SKY_DEEP)} * tunnelCover( tunnelS, ${f(SKY_EASE_M)} );
  reflectedLight.indirectDiffuse *= daylight;
  reflectedLight.indirectSpecular *= daylight;
  float lamps = tunnelDepth( tunnelS, 2.0 );
  if ( lamps > 0.0 ) {
    vec3 leftDir = vec3( vLeft.x, 0.0, vLeft.y );
    vec3 alongDir = vec3( - vLeft.y, 0.0, vLeft.x );
    vec3 nWorld = inverseTransformDirection( geometryNormal, viewMatrix );
    vec3 ray = reflect( normalize( vWorld - cameraPosition ), nWorld );
    float calm = 1.0 - smoothstep( 8.0, 16.0, uSpeed );
    float phase = ( tunnelS - ${f(TUNNEL.from + POOL_EVERY_M / 2)} ) / ${f(POOL_EVERY_M)};
    float pool = tunnelPool( tunnelS, calm );
    // neighbouring luminaires alternate warm and cool
    vec3 tint = mix( ${v3('#ffd9a8')}, ${v3('#e4ecff')}, 0.5 + 0.5 * calm * cos( 3.1415927 * phase ) );
    float lit = 0.0;
    vec3 shine = vec3( 0.0 );
    for ( int k = 0; k < 2; k++ ) {
      vec2 toStrip = vec2( TUNNEL_STRIPS[ k ] - ( ${d} ), ${f(STRIP_H)} - ( ${h} ) );
      float rho2 = max( dot( toStrip, toStrip ), 0.3 );
      float beam = 0.15 + 0.85 * pow( saturate( toStrip.y * inversesqrt( rho2 ) ), 1.5 );
      vec3 nearest = vWorld + leftDir * toStrip.x + vec3( 0.0, toStrip.y, 0.0 );
      float pools = 1.0 + ${f(POOL_DEPTH)} * pool * exp( - toStrip.x * toStrip.x * 0.12 );
      lit += beam * pools / ( 1.0 + rho2 * ${f(TUNNEL_FALLOFF)} ) * saturate( dot( nWorld, normalize( nearest - vWorld ) ) );
      vec3 w0 = nearest - vWorld;
      float cosA = dot( alongDir, ray );
      float t = clamp( ( cosA * dot( ray, w0 ) - dot( alongDir, w0 ) ) / max( 1.0 - cosA * cosA, 1e-3 ), -80.0, 80.0 );
      vec3 glint = w0 + alongDir * t;
      float glint2 = max( dot( glint, glint ), 0.3 );
      vec3 glintView = normalize( ( viewMatrix * vec4( glint, 0.0 ) ).xyz );
      float glintBeam = 0.15 + 0.85 * pow( saturate( glint.y * inversesqrt( glint2 ) ), 1.5 );
      // each luminaire's own highlight: the pools at the point of the strip the reflection meets
      float glintPools = 1.0 + ${f(POOL_DEPTH)} * tunnelPool( tunnelS + dot( glint, alongDir ), calm );
      shine += glintBeam * glintPools / ( 1.0 + glint2 * ${f(TUNNEL_FALLOFF)} ) * saturate( dot( geometryNormal, glintView ) ) * BRDF_GGX( glintView, geometryViewDir, geometryNormal, material );
    }
    reflectedLight.indirectDiffuse += tint * lamps * ( ${f(TUNNEL_LUX)} * lit + ${f(TUNNEL_BOUNCE)} ) * BRDF_Lambert( material.diffuseColor );
    reflectedLight.directSpecular += tint * lamps * ${f(TUNNEL_LUX)} * shine;
  }
}
`;

const ROAD_FRAGMENT_PARS = /* glsl */ `
uniform sampler2D uShade;
uniform float uBands;
varying vec4 vEdges;
varying vec2 vKerbs;

// box filtered square wave: share of [x - w / 2, x + w / 2] that falls in the second half of a period
float roadStripe( float x, float w ) {
  float a = x - 0.5 * w;
  float b = x + 0.5 * w;
  float ia = floor( a ) * 0.5 + max( fract( a ) - 0.5, 0.0 );
  float ib = floor( b ) * 0.5 + max( fract( b ) - 0.5, 0.0 );
  return ( ib - ia ) / w;
}
// crisp ground shade from the band of the track space texture that holds s
float roadShade( float s, float d ) {
  vec2 coord = vec2( clamp( s, 0.0, uLap ), d + ${f(GROUND.half)} ) / ${f(GROUND.step)};
  float band = min( floor( coord.x / ${f(GROUND.band)} ), uBands - 1.0 );
  vec2 size = vec2( ${f(GROUND.band)}, ${f(GROUND_COLUMNS)} * uBands );
  vec2 texel = vec2( coord.x - band * ${f(GROUND.band)}, clamp( coord.y, 0.5, ${f(GROUND_COLUMNS - 0.5)} ) + band * ${f(GROUND_COLUMNS)} );
  return textureGrad( uShade, texel / size, dFdx( coord ) / size, dFdy( coord ) / size ).r;
}
`;

const ROAD_PAINT = /* glsl */ `
float roadRough = 0.86;
float roadBump = 1.0;
float roadSun = 1.0;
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
  // broad patches of newer and older asphalt, so the tile never shows
  float patches = roadNoise( vec2( s * 0.045, d * 0.09 ) ) * 0.7 + roadNoise( vec2( s * 0.31, d * 0.5 ) ) * 0.3;
  vec3 paint = texel * ( 0.8 + 0.4 * patches );
  if ( surface < ${f(SURFACE.pavement - 0.5)} ) {
    // grit between the edge line and the barrier, darker under the rails
    float verge = smoothstep( edge + 0.05, edge + 0.3, out_ );
    paint = mix( paint, paint * 1.16 + vec3( 0.010, 0.009, 0.007 ), verge );
    paint *= 1.0 - 0.35 * smoothstep( edge + 0.45, edge + 0.6, out_ );
    roadRough = mix( roadRough, 0.93, verge );
    // rubber laid down by the racing line's two tyre tracks
    float rubber = roadInside( d, vEdges.z - 1.05, vEdges.z - 0.5, aaD ) + roadInside( d, vEdges.z + 0.5, vEdges.z + 1.05, aaD );
    rubber *= 0.75 + 0.25 * roadNoise( vec2( s * 0.2, d * 3.0 ) );
    paint *= 1.0 - 0.3 * rubber;
    roadRough -= 0.16 * rubber;
    // tar seams between paving runs, and the dark streaks cars drag into the braking zones
    float seam = roadInside( abs( d + 0.2 ), 0.0, 0.018, aaD ) + roadInside( abs( fract( s / 38.0 + 0.3 ) - 0.5 ) * 38.0, 0.0, 0.02, aaS );
    paint *= 1.0 - 0.35 * clamp( seam, 0.0, 1.0 );
    float drag = roadNoise( vec2( s * 0.018, d * 5.5 ) ) * roadNoise( vec2( s * 0.07 + 4.0, d * 1.7 ) );
    paint *= 1.0 - 0.3 * smoothstep( 0.32, 0.6, drag ) * ( 1.0 - smoothstep( edge - 1.2, edge - 0.2, out_ ) );
    roadPolish = 0.12 + 0.1 * patches + 0.12 * rubber;
    // red and white kerbs inside the edge line; their contrast fades with speed so the stripes never strobe
    float kerb = step( 0.5, d >= 0.0 ? vKerbs.x : vKerbs.y ) * roadInside( out_, edge - 0.9, edge, aaD );
    float contrast = 1.0 - 0.75 * smoothstep( 20.0, 50.0, uSpeed );
    float stripe = mix( 0.5, roadStripe( s / ${f(2 * KERB_STRIPE_M)}, aaS / ${f(2 * KERB_STRIPE_M)} ), contrast );
    vec3 kerbPaint = mix( ${v3('#b8181f')}, ${v3('#e9e7e2')}, stripe ) * ( 0.9 + 0.2 * patches );
    paint = mix( paint, kerbPaint, kerb );
    roadRough = mix( roadRough, 0.55, kerb );
    roadBump = mix( roadBump, 0.35, kerb );
    // the hairpin's painted apron between its kerb and the island
    float apron = vEdges.w * step( 0.0, d ) * smoothstep( edge + 0.02, edge + 0.1, out_ );
    paint = mix( paint, ${v3('#6b3b35')} * ( 0.85 + 0.3 * patches ), apron );
    // white: the edge lines, the chequered control line and the grid slots behind it
    float white = roadInside( out_, edge - 0.15, edge, aaD );
    float slot = clamp( floor( ( ${f(GRID_FRONT_S)} - sd ) / ${f(GRID.spacing)} + 0.5 ), 0.0, ${f(GRID.slots - 1)} );
    float u = sd - ( ${f(GRID_FRONT_S)} - slot * ${f(GRID.spacing)} );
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
    // wet: the film darkens the stone and shines, standing water drowns its grain; the tunnel stays dry
    float wet = uWet * ( 1.0 - tunnelCover( s, 18.0 ) );
    roadWater = roadPuddle( s, d, edge ) * ( 1.0 - 0.6 * max( white, kerb ) ) * ( 1.0 - tunnelCover( s, 18.0 ) );
    paint *= 1.0 - wet * mix( 0.34, 0.1, max( white, kerb ) );
    roadPolish = mix( mix( roadPolish, 0.7, wet ), 0.98, roadWater );
    roadRough = mix( mix( roadRough, 0.32, wet ), 0.06, roadWater );
    roadBump *= mix( 1.0 - 0.45 * wet, 0.04, roadWater );
    if ( uRain > 0.0 && length( vViewPosition ) < 34.0 ) roadRipple = uRain * wet * ( 0.25 + roadWater ) * ( roadRings( vRoadAt.xz * 2.6 ) + roadRings( vRoadAt.zx * 1.9 + 5.0 ) );
  } else if ( surface < ${f(SURFACE.pitLane - 0.5)} ) {
    // pavement slabs with mortar joints, each slab its own tone
    vec2 slab = vec2( s / 0.6, d / 0.4 );
    vec2 joint = abs( fract( slab ) - 0.5 );
    vec2 jointAa = fwidth( slab ) + 1e-4;
    float mortar = max( smoothstep( 0.47 - jointAa.x, 0.47 + jointAa.x, joint.x ), smoothstep( 0.46 - jointAa.y, 0.46 + jointAa.y, joint.y ) );
    float grain = clamp( dot( texel, vec3( 0.3333 ) ) / ${f(ASPHALT_MEAN)}, 0.6, 1.4 );
    vec3 stone = ${v3('#b9b1a3')} * ( 0.86 + 0.28 * roadHash( floor( slab ) ) ) * sqrt( grain );
    paint = mix( stone, stone * 0.6, mortar );
    roadRough = 0.88;
    roadBump = 0.6;
  } else {
    // the pit lane: younger, lighter asphalt
    paint *= 1.12;
    roadRough = 0.8;
  }
  diffuseColor.rgb = paint;
  // at speed the vertices' shade, averaged over 32 m of s, so shade bands never strobe
  roadSun = mix( mix( roadShade( s, d ), vSun, smoothstep( 28.0, 50.0, uSpeed ) ), vSun, smoothstep( ${f(GROUND.half - 0.75)}, ${f(GROUND.half)}, out_ ) );
}
`;

const SOLID_PATTERN = /* glsl */ `
{
  int pattern = int( vLook.z + 0.5 );
  vec2 uv = vPattern;
  vec2 aa = fwidth( uv ) + 1e-4;
  if ( pattern == ${PATTERN.tiles} ) {
    // 150 mm glazed tiles, grout lines, grime toward the floor
    vec2 cell = uv / 0.15;
    vec2 g = abs( fract( cell ) - 0.5 );
    float grout = max( smoothstep( 0.44 - aa.x / 0.15, 0.44, g.x ), smoothstep( 0.44 - aa.y / 0.15, 0.44, g.y ) );
    diffuseColor.rgb *= ( 0.94 + 0.12 * roadHash( floor( cell ) ) ) * mix( 1.0, 0.6, grout ) * mix( 0.62, 1.0, smoothstep( 0.1, 1.2, uv.y ) );
    solidRough = mix( solidRough, 0.8, grout );
    // a steel service door every 47 m, and a louvred vent midway between doors
    float doorU = mod( uv.x - uTunnel.x, 47.0 );
    float door = roadInside( doorU, 20.0, 21.1, aa.x ) * roadInside( uv.y, 0.0, 2.05, aa.y );
    float leaf = roadInside( doorU, 20.06, 21.04, aa.x ) * roadInside( uv.y, 0.0, 1.99, aa.y );
    float vent = roadInside( mod( doorU + 23.5, 47.0 ), 20.0, 21.6, aa.x ) * roadInside( uv.y, 1.25, 1.85, aa.y );
    float slats = mix( 0.5, smoothstep( 0.2, 0.45, abs( fract( uv.y / 0.06 ) - 0.5 ) ), 1.0 - smoothstep( 0.015, 0.04, aa.y ) );
    diffuseColor.rgb = mix( diffuseColor.rgb, mix( ${v3('#3a413e')}, ${v3('#56615b')}, leaf ), door );
    diffuseColor.rgb = mix( diffuseColor.rgb, ${v3('#7a7d7c')} * ( 0.35 + 0.65 * slats ), vent );
    solidRough = mix( solidRough, 0.55, max( door, vent ) );
  } else if ( pattern == ${PATTERN.concrete} ) {
    diffuseColor.rgb *= ( 0.8 + 0.4 * roadNoise( uv * 1.3 ) ) * ( 0.92 + 0.16 * roadNoise( uv * 9.0 ) );
  } else if ( pattern == ${PATTERN.armco} ) {
    // galvanised steel: long streaks, a darker band of road grime low down
    diffuseColor.rgb *= ( 0.86 + 0.2 * roadNoise( vec2( uv.x * 0.2, uv.y * 24.0 ) ) ) * mix( 0.75, 1.0, smoothstep( 0.05, 0.5, uv.y ) );
    // each beam's W profile, two waves up its height: the faces below a crest look down, those above it look up;
    // halved, as the rolled crests and the light bounced off the road soften it, and faded well before a pixel
    // spans a wave, so far rails never sparkle
    float beam = ( uv.y - ${f(RAIL.base)} ) / ${f(RAIL.pitch)};
    float slope = ${f((2 * Math.PI * RAIL.depth) / RAIL.pitch)} * sin( 4.0 * PI * beam );
    solidTilt = - 0.5 * atan( slope ) * ( 1.0 - smoothstep( 0.05, 0.18, fwidth( beam ) ) );
  } else if ( pattern == ${PATTERN.stone} ) {
    vec2 cell = vec2( uv.x / 0.5, uv.y / 0.25 );
    cell.x += 0.5 * mod( floor( cell.y ), 2.0 );
    vec2 g = abs( fract( cell ) - 0.5 );
    float joint = max( smoothstep( 0.45, 0.48, g.x ), smoothstep( 0.42, 0.47, g.y ) );
    diffuseColor.rgb *= ( 0.85 + 0.3 * roadHash( floor( cell ) ) ) * mix( 1.0, 0.55, joint );
  }
}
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

// the armco's folded profile, as a turn of the flat strip's normal toward or away from the sky
const SOLID_TILT = /* glsl */ `
if ( solidTilt != 0.0 ) {
  vec3 upView = normalize( ( viewMatrix * vec4( 0.0, 1.0, 0.0, 0.0 ) ).xyz );
  normal = normalize( normal * cos( solidTilt ) + upView * sin( solidTilt ) );
}
`;

const patch = (material: Material, key: string, apply: (shader: WebGLProgramParametersWithUniforms) => void) => {
  material.onBeforeCompile = apply;
  material.customProgramCacheKey = () => key;
  return material;
};

export const createRoadMaterials = (textures: TRoadTextures, shade: Texture, lap: number) => {
  const uniforms: IRoadUniforms = {
    uSpeed: { value: 0 },
    uLap: { value: lap },
    uTunnel: { value: new Vector2(TUNNEL.from, TUNNEL.to) },
    uShade: { value: shade },
    uBands: { value: groundBands(lap) },
  };
  const share = (shader: WebGLProgramParametersWithUniforms) => Object.assign(shader.uniforms, uniforms);

  const road = new MeshStandardMaterial({ map: textures.asphalt, normalMap: textures.asphaltNormal, normalScale: new Vector2(0.55, 0.55), roughness: 1, metalness: 0 });
  patch(road, 'road-surface-v2', (shader) => {
    share(shader);
    Object.assign(shader.uniforms, SURFACE_UNIFORMS);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${VERTEX_COMMON}\n${SURFACE_VERTEX_PARS}\nattribute vec4 aEdges;\nattribute vec2 aKerbs;\nvarying vec4 vEdges;\nvarying vec2 vKerbs;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${VERTEX_ASSIGN}\n${SURFACE_VERTEX}\nvEdges = aEdges;\nvKerbs = aKerbs;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${COMMON}\n${SURFACE_PARS}\n${ROAD_FRAGMENT_PARS}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${ROAD_PAINT}`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = clamp( roadRough, 0.04, 1.0 );')
      .replace('#include <normal_fragment_maps>', ShaderChunk.normal_fragment_maps.replace('mapN.xy *= normalScale;', 'mapN.xy *= normalScale * roadBump;'))
      .replace('#include <lights_fragment_begin>', shadedLights('roadSun'))
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>\n${SURFACE_REFLECTION}\n${tunnelLight('vTrack.y', '0.0')}`);
  });

  const solid = new MeshStandardMaterial({ vertexColors: true, side: DoubleSide });
  patch(solid, 'road-solid', (shader) => {
    share(shader);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${VERTEX_COMMON}\nattribute vec4 aLook;\nvarying vec4 vLook;\nvarying vec2 vPattern;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${VERTEX_ASSIGN}\nvLook = aLook;\nvPattern = uv;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${COMMON}\nvarying vec4 vLook;\nvarying vec2 vPattern;`)
      .replace('#include <color_fragment>', `#include <color_fragment>\nfloat solidRough = vLook.x;\nfloat solidTilt = 0.0;\n${SOLID_PATTERN}`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = solidRough;')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = vLook.y;')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${SOLID_TILT}`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * vLook.w;')
      .replace('#include <lights_fragment_begin>', shadedLights('vSun'))
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>\n${tunnelLight('vTrack.y', 'vTrack.z')}`);
  });

  const fence = new MeshStandardMaterial({ color: '#b9bec4', alphaMap: textures.fence, alphaTest: 0.5, alphaToCoverage: true, side: DoubleSide, roughness: 0.5, metalness: 0.55 });
  patch(fence, 'road-fence', (shader) => {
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

export type TRoadMaterials = ReturnType<typeof createRoadMaterials>;
