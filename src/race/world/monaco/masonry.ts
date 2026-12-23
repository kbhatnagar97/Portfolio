// Stonework for the walls that hold Monaco's roads up. A wall twenty metres high in one flat tone reads as cardboard, so
// the surface is laid in the shader: squared blocks in courses under a row of coping stones, blind arches between
// pilasters as the Riviera's old viaduct walls have them, weather stains running down, and gardens hanging over the
// top. A vertex says whether it is stonework; its uv is metres along the wall and metres down from the top. Every
// scale fades out before a pixel spans it.
import type { WebGLProgramParametersWithUniforms } from 'three';

/** The extra attribute of a builder whose walls may be stonework. */
export const MASONRY = { name: 'masonry', size: 1 } as const;

const PARS = /* glsl */ `
varying vec3 vMasonry;
float masonryHash( vec2 p ) {
  vec3 q = fract( p.xyx * 0.1031 );
  q += dot( q, q.yzx + 33.33 );
  return fract( ( q.x + q.y ) * q.z );
}
float masonryNoise( vec2 p ) {
  vec2 i = floor( p );
  vec2 f = fract( p );
  f = f * f * ( 3.0 - 2.0 * f );
  return mix( mix( masonryHash( i ), masonryHash( i + vec2( 1.0, 0.0 ) ), f.x ), mix( masonryHash( i + vec2( 0.0, 1.0 ) ), masonryHash( i + vec2( 1.0, 1.0 ) ), f.x ), f.y );
}
// blocks of a course height and a mean width: x their own tone, y the joint between them
vec2 masonryBlocks( vec2 at, float high, float wide, float blur ) {
  float course = floor( at.y / high );
  float width = wide * mix( 0.75, 1.3, masonryHash( vec2( course, 7.7 ) ) );
  vec2 block = vec2( at.x / width + masonryHash( vec2( course, 3.1 ) ) * 7.0, at.y / high );
  vec2 in01 = fract( block );
  vec2 edge = min( in01, 1.0 - in01 ) * vec2( width, high );
  return vec2( masonryHash( floor( block ) ), 1.0 - smoothstep( 0.008, 0.03 + blur, min( edge.x, edge.y ) ) );
}
vec3 masonryWall( vec3 stone, vec2 at, float blur ) {
  float close = 1.0 - smoothstep( 0.05, 0.28, blur );
  float grain = ( masonryNoise( at * 9.0 ) - 0.5 ) * ( 1.0 - smoothstep( 0.02, 0.1, blur ) );

  // the bay: an arch 6.4 m wide springing 5 m below the top, its crown 1.8 m below it
  float x = ( fract( at.x / 9.2 ) - 0.5 ) * 9.2;
  float inside = at.y > 5.0 ? 3.2 - abs( x ) : 3.2 - length( vec2( x, 5.0 - at.y ) );
  float recess = smoothstep( -0.5 * blur - 0.02, 0.5 * blur + 0.02, inside );
  float ring = smoothstep( -0.62 - blur, -0.62, inside ) * ( 1.0 - recess ) * step( at.y, 5.0 );

  vec2 blocks = masonryBlocks( at, 0.42, 0.85, blur );
  vec2 rubble = masonryBlocks( at + 3.7, 0.27, 0.42, blur );
  // the arch's own stones fan out round it
  float turn = atan( x, 5.0 - at.y ) * 3.5;
  float fan = 1.0 - smoothstep( 0.01, 0.05 + blur, min( fract( turn ), 1.0 - fract( turn ) ) );
  vec2 laid = mix( mix( blocks, vec2( masonryHash( vec2( floor( turn ), 1.0 ) ), fan ), ring ), rubble, recess );
  vec3 wall = stone * ( 1.0 + close * ( 0.3 * ( laid.x - 0.5 ) - 0.42 * laid.y ) + 0.3 * grain );
  wall *= mix( 1.0, 1.1, ring );
  // set back: its own shade, deepest under the crown and down the side away from the light
  wall *= 1.0 - recess * ( 0.24 + 0.3 * ( 1.0 - smoothstep( 0.0, 1.1, inside ) ) );
  // coping stones along the top
  float coping = 1.0 - smoothstep( 0.42, 0.46 + blur, at.y );
  float cut = min( fract( at.x / 1.4 ), 1.0 - fract( at.x / 1.4 ) ) * 1.4;
  wall = mix( wall, stone * ( 1.16 - 0.4 * close * ( 1.0 - smoothstep( 0.01, 0.03 + blur, cut ) ) ), coping );
  wall *= 1.0 - 0.35 * close * smoothstep( 0.42, 0.47, at.y ) * ( 1.0 - smoothstep( 0.47, 0.66, at.y ) );

  // rain runs down and leaves its marks, long and narrow, strongest under the coping
  float stain = masonryNoise( vec2( at.x * 1.3, at.y * 0.05 ) ) * 0.6 + masonryNoise( vec2( at.x * 0.37 + 5.0, at.y * 0.03 ) ) * 0.6;
  wall *= 1.0 - 0.42 * smoothstep( 0.55, 0.95, stain ) * mix( 0.55, 1.0, exp( -at.y * 0.16 ) );
  wall = mix( wall, wall * vec3( 0.86, 0.95, 0.8 ), smoothstep( 0.5, 0.8, masonryNoise( at * vec2( 0.16, 0.1 ) + 21.0 ) ) );

  // gardens over the top: they hang a few metres in places, frayed to leaves, some of them in flower
  float fall = masonryNoise( vec2( at.x * 0.16, 2.5 ) ) * 8.5 - 3.4;
  float leaves = ( masonryNoise( at * 1.7 ) - 0.5 ) * 2.6 + ( masonryNoise( at * 5.5 ) - 0.5 ) * 1.5 * close;
  float soft = 0.25 + 2.0 * blur;
  float cover = smoothstep( -soft, soft, fall - at.y + leaves );
  float leaf = masonryNoise( at * 8.0 + 3.0 );
  vec3 green = mix( vec3( 0.02, 0.045, 0.014 ), vec3( 0.11, 0.17, 0.045 ), mix( 0.4, leaf, close ) );
  float bloom = smoothstep( 0.52, 0.68, masonryNoise( at * 2.6 + 40.0 ) ) * smoothstep( 0.45, 0.6, masonryNoise( vec2( at.x * 0.09, 11.0 ) ) );
  return mix( wall, mix( green, vec3( 0.42, 0.03, 0.17 ) * ( 0.6 + 0.7 * leaf ), bloom ), cover );
}
`;

/** Lays the stonework into a material whose geometry carries MASONRY. */
export const layMasonry = (shader: WebGLProgramParametersWithUniforms) => {
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nattribute float masonry;\nvarying vec3 vMasonry;')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\nvMasonry = vec3( uv, masonry );');
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', `#include <common>\n${PARS}`)
    .replace(
      '#include <color_fragment>',
      '#include <color_fragment>\nvec2 masonrySpan = fwidth( vMasonry.xy );\nif ( vMasonry.z > 0.5 ) diffuseColor.rgb = masonryWall( diffuseColor.rgb, vMasonry.xy, max( masonrySpan.x, masonrySpan.y ) );',
    );
};
