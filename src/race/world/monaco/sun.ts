import { Color, DirectionalLight, HemisphereLight, Object3D, ShaderChunk, Vector3, type Material, type WebGLProgramParametersWithUniforms } from 'three';
import type { ITier } from '../../contracts';

// A late afternoon on race weekend: a warm sun in the west (azimuth 277.4, elevation 31 degrees), high enough to reach
// the road between the buildings, over a soft blue sky fill.
export const SUN_DIRECTION = new Vector3(-0.85, 0.515, -0.11).normalize();
export const SUN_COLOR = new Color('#ffd7a6');
export const SUN_INTENSITY = 4.3;
export const SKY_FILL = new Color('#ccd6e8');
export const GROUND_FILL = new Color('#b08e6a');
const FILL_INTENSITY = 0.95; // the light patches scale it by sky visibility, so it fades in the tunnel
const LIGHT_DISTANCE = 60; // from the car toward the sun, inside the shadow camera's far plane

/** The lights chunk with the sun's direct light scaled by a GLSL expression: how baked shade reaches a material. */
export const shadedLights = (factor: string) =>
  ShaderChunk.lights_fragment_begin.replace(
    'getDirectionalLightInfo( directionalLight, directLight );',
    `getDirectionalLightInfo( directionalLight, directLight );\n\t\tdirectLight.color *= ${factor};`,
  );

/** GDD 14.4: the one light patch of world materials, part of every world material's program key. */
export const WORLD_LIGHT = 'world-light-v1';
export const OPEN_SKY = '1.0'; // sky visibility of every surface out in the open

/** Applies the world light patch to a fragment shader: sun visibility scales the direct light, sky visibility the
 * hemisphere fill and the environment light. Both are GLSL expressions. */
export const worldLight = (fragmentShader: string, sun: string, sky: string) =>
  fragmentShader.replace('#include <lights_fragment_begin>', shadedLights(sun)).replace(
    '#include <lights_fragment_end>',
    `#if defined( RE_IndirectDiffuse )
  irradiance *= ${sky};
  iblIrradiance *= ${sky};
#endif
#if defined( RE_IndirectSpecular )
  radiance *= ${sky};
#endif
#include <lights_fragment_end>`,
  );

const FADE_SPAN = 60; // metres over which instances dissolve before the tier's far plane

// 4 by 4 ordered dither, so fading instances dissolve without sorting or blending
const DITHER = /* glsl */ `
float ditherThreshold( vec2 pixel ) {
  const float bayer[ 16 ] = float[ 16 ]( 0.0, 8.0, 2.0, 10.0, 12.0, 4.0, 14.0, 6.0, 3.0, 11.0, 1.0, 9.0, 15.0, 7.0, 13.0, 5.0 );
  ivec2 cell = ivec2( mod( pixel, 4.0 ) );
  return ( bayer[ cell.x + cell.y * 4 ] + 0.5 ) / 16.0;
}
`;

export interface ISunPatch {
  /** Dissolve over the last 60 m before this distance: whole instances, or per vertex on merged meshes. */
  readonly reach?: { value: number };
  /** Columns and rows of an atlas in the map; an aCell attribute (column, row) picks each instance's cell. */
  readonly atlas?: readonly [number, number];
  /** A further patch, applied after this one. */
  readonly then?: (shader: WebGLProgramParametersWithUniforms) => void;
}

/** Gives a lit material the world light patch, its sun visibility read from a sunVisibility attribute (0..1, per
 * vertex or per instance), with the options above. */
export const withSunVisibility = <T extends Material>(material: T, key: string, options: ISunPatch = {}): T => {
  const { reach, atlas, then } = options;
  material.onBeforeCompile = (shader) => {
    const fade = reach !== undefined;
    if (fade) shader.uniforms.fadeReach = reach;
    const pars = ['attribute float sunVisibility;', 'varying float vSunVisibility;'];
    const main = ['vSunVisibility = sunVisibility;'];
    if (fade) {
      pars.push('uniform float fadeReach;', 'varying float vFade;');
      main.push(
        '#ifdef USE_INSTANCING',
        'vec3 fadeCentre = ( modelMatrix * instanceMatrix * vec4( 0.0, 0.0, 0.0, 1.0 ) ).xyz;',
        '#else',
        'vec3 fadeCentre = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;',
        '#endif',
        `vFade = 1.0 - smoothstep( fadeReach - ${FADE_SPAN.toFixed(1)}, fadeReach, distance( fadeCentre, cameraPosition ) );`,
      );
    }
    if (atlas) pars.push('attribute vec2 aCell;');
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${pars.join('\n')}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${main.join('\n')}`);
    if (atlas) {
      shader.vertexShader = shader.vertexShader.replace(
        '#include <uv_vertex>',
        `#include <uv_vertex>\nvMapUv = ( uv + aCell ) / vec2( ${atlas[0].toFixed(1)}, ${atlas[1].toFixed(1)} );`,
      );
    }
    shader.fragmentShader = worldLight(
      shader.fragmentShader
        .replace('#include <common>', `#include <common>\nvarying float vSunVisibility;\n${fade ? `varying float vFade;\n${DITHER}` : ''}`)
        .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>\n${fade ? 'if ( vFade < 1.0 && vFade <= ditherThreshold( gl_FragCoord.xy ) ) discard;' : ''}`),
      'vSunVisibility',
      OPEN_SKY,
    );
    then?.(shader);
  };
  material.customProgramCacheKey = () => `${WORLD_LIGHT}/${key}`;
  return material;
};

export interface ISun {
  readonly root: Object3D; // light, its target and the hemisphere fill
  follow(position: Vector3): void; // re-centres the car's shadow box on whole shadow texels
  setTier(tier: ITier): void; // map size and box only: no compile
  /** Shares of the dry strength: rain cloud takes the key light and spreads it over the sky. */
  dim(key: number, sky: number): void;
  dispose(): void;
}

/** The sun and sky fill of the main scene. The car is the only shadow caster, in a box that follows it. */
export const createSun = (tier: ITier): ISun => {
  const root = new Object3D();
  const light = new DirectionalLight(SUN_COLOR, SUN_INTENSITY);
  light.castShadow = true;
  light.shadow.bias = -0.0004;
  light.shadow.normalBias = 0.02;
  light.shadow.camera.near = 1;
  light.shadow.camera.far = LIGHT_DISTANCE * 2;
  const fill = new HemisphereLight(SKY_FILL, GROUND_FILL, FILL_INTENSITY);
  root.add(light, light.target, fill);

  // light space axes as DirectionalLightShadow's lookAt builds them, so snapping lands on its texel grid
  const right = new Vector3().crossVectors(new Vector3(0, 1, 0), SUN_DIRECTION).normalize();
  const up = new Vector3().crossVectors(SUN_DIRECTION, right);
  let texel = 1;

  const setTier = (next: ITier) => {
    const box = next.shadowBox;
    const camera = light.shadow.camera;
    camera.left = camera.bottom = -box;
    camera.right = camera.top = box;
    camera.updateProjectionMatrix();
    if (light.shadow.mapSize.x !== next.shadowMapSize) {
      light.shadow.mapSize.set(next.shadowMapSize, next.shadowMapSize);
      light.shadow.map?.dispose();
      light.shadow.map = null;
    }
    texel = (2 * box) / next.shadowMapSize;
  };
  setTier(tier);

  return {
    root,
    follow(position) {
      const x = position.dot(right);
      const y = position.dot(up);
      const target = light.target.position.copy(position);
      target.addScaledVector(right, Math.round(x / texel) * texel - x);
      target.addScaledVector(up, Math.round(y / texel) * texel - y);
      light.position.copy(target).addScaledVector(SUN_DIRECTION, LIGHT_DISTANCE);
    },
    setTier,
    dim(key, open) {
      light.intensity = SUN_INTENSITY * key;
      fill.intensity = FILL_INTENSITY * open;
    },
    dispose() {
      light.shadow.map?.dispose();
      light.dispose();
      fill.dispose();
    },
  };
};
