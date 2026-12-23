// The state of the road's surface that both circuits' asphalt reads: how wet it is, the mirror the engine draws of the
// scene under it, and the plane that mirror was drawn for. One set of uniforms for the page, as game/time.ts is one
// clock: the engine and the weather write it, the road materials share it by reference.
import { DataTexture, Matrix4, Vector3, Vector4, type Texture } from 'three';

/** Seen by the race's own camera and not by the mirror's: the asphalt the mirror lies in, and the names over the cars. */
export const VIEW_LAYER = 1;

const blank = new DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
blank.needsUpdate = true;

export const SURFACE_UNIFORMS = {
  uMirror: { value: blank as Texture },
  uMirrorOn: { value: 0 }, // 1 while the engine draws the mirror
  uMirrorMatrix: { value: new Matrix4() }, // world to the mirror's texture
  uMirrorPlane: { value: new Vector4(0, 1, 0, 0) },
  uWet: { value: 0 }, // 0 dry, 1 standing water
  uRain: { value: 0 }, // how hard it falls now, for the rings in the puddles
  uSurfaceTime: { value: 0 },
};

/** The final picture's grade, written by the world: the light's colour and exposure, and how rich the colours are. */
export const GRADE = { uGrade: { value: new Vector3(1, 1, 1) }, uRich: { value: 1.08 } };

/** The mirror switched off: a lost context, a lighter tier, or a scene without one. */
export const clearMirror = () => {
  SURFACE_UNIFORMS.uMirror.value = blank;
  SURFACE_UNIFORMS.uMirrorOn.value = 0;
};

export const SURFACE_VERTEX_PARS = /* glsl */ `
uniform mat4 uMirrorMatrix;
varying vec4 vMirror;
varying vec3 vRoadAt;
`;
export const SURFACE_VERTEX = /* glsl */ `
vRoadAt = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;
vMirror = uMirrorMatrix * vec4( vRoadAt, 1.0 );
`;

/** Declares the uniforms and the water. The including shader must define roadHash and roadNoise first. */
export const SURFACE_PARS = /* glsl */ `
uniform sampler2D uMirror;
uniform float uMirrorOn;
uniform vec4 uMirrorPlane;
uniform float uWet;
uniform float uRain;
uniform float uSurfaceTime;
varying vec4 vMirror;
varying vec3 vRoadAt;

// how deep water stands here: it gathers in broad shallow dips and along the edges, never on paint or kerbs
float roadPuddle( float s, float d, float edge ) {
  float dips = roadNoise( vec2( s * 0.11, d * 0.34 ) ) * 0.65 + roadNoise( vec2( s * 0.37 + 9.0, d * 0.8 ) ) * 0.35;
  float gutter = smoothstep( edge - 1.6, edge + 0.2, abs( d ) );
  return uWet * smoothstep( 0.5, 0.68, dips + 0.16 * gutter );
}

// rings from falling drops: a cell each, each on its own beat; the slope of the water in x and z
vec2 roadRings( vec2 at ) {
  vec2 cell = floor( at );
  vec2 local = fract( at ) - 0.5;
  float beat = fract( uSurfaceTime * 1.4 + roadHash( cell ) );
  vec2 from = local - 0.5 * ( vec2( roadHash( cell + 7.1 ), roadHash( cell + 3.7 ) ) - 0.5 );
  float r = length( from );
  float ring = sin( ( r - beat * 0.42 ) * 58.0 ) * smoothstep( 0.05, 0.0, abs( r - beat * 0.42 ) ) * ( 1.0 - beat );
  return from / max( r, 1e-3 ) * ring;
}
`;

/**
 * The reflection, after the lights: the scene under the road, smeared along the view by how rough the asphalt is and
 * weighed by the angle it is seen at. Reads roadPolish (0 dull to 1 glass), roadWater (0..1 standing water) and roadEdgeLight
 * (what the sky light is worth here) from the paint step.
 */
export const SURFACE_REFLECTION = /* glsl */ `
if ( uMirrorOn > 0.0 && roadPolish > 0.01 && vMirror.w > 0.0 ) {
  float off = abs( dot( uMirrorPlane.xyz, vRoadAt ) + uMirrorPlane.w );
  // the mirror is one flat plane: where the road climbs away from it, it lets go
  float flatness = 1.0 - smoothstep( 0.35, 2.2, off );
  float away = length( vViewPosition );
  float facing = saturate( dot( geometryNormal, geometryViewDir ) );
  float fresnel = 0.035 + 0.965 * pow( 1.0 - facing, 5.0 );
  vec2 at = vMirror.xy / vMirror.w;
  vec2 rough2 = ( normal.xy - nonPerturbedNormal.xy ) * ( 0.02 + 0.05 * roadWater );
  at += rough2 + roadRipple * 0.006;
  // a rough road draws what it mirrors out toward the eye: the duller, the longer and softer the streak, and the dimmer
  // a lamp spread along it; only water shows one as bright as it is
  float dull = 1.0 - roadPolish;
  float lod = dull * 5.6;
  float reach = dull * 0.085 + 0.004;
  vec3 most = vec3( mix( 1.6, 6.0, smoothstep( 0.6, 0.95, roadPolish ) ) );
  // each pixel looks at its own places along the streak, so no light shows twice
  float own = fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) );
  vec3 image = vec3( 0.0 );
  for ( int i = 0; i < 6; i++ ) image += min( textureLod( uMirror, at + vec2( 0.0, ( float( i ) + own - 2.4 ) * reach ), lod ).rgb, most );
  image /= 6.0;
  float weight = fresnel * flatness * mix( 0.1, 1.0, roadPolish );
  reflectedLight.indirectSpecular = mix( reflectedLight.indirectSpecular, image, weight * step( 0.0, at.x ) * step( at.x, 1.0 ) );
  reflectedLight.directDiffuse *= 1.0 - 0.6 * weight * roadWater;
}
`;
