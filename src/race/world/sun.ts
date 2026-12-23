// The key light of the night race: the floodlight pools over the circuit, drawn as one directional light from mast
// height whose share on each surface is its baked pool visibility (the module keeps the day race's name, which the
// road imports).
import { Color, DirectionalLight, HemisphereLight, Object3D, ShaderChunk, Vector3, type Material, type WebGLProgramParametersWithUniforms } from 'three';
import type { ITier } from '../contracts';

// Toward the light: a bank of masts to one side, about 46 degrees up, so it rakes a car's flank, models its bodywork
// and lays a shadow beside it as Monaco's low sun does.
export const SUN_DIRECTION = new Vector3(0.55, 0.72, 0.42).normalize();
export const SUN_COLOR = new Color('#f3eee0'); // broadcast floodlights, a warm white
export const SUN_INTENSITY = 4;
export const SKY_FILL = new Color('#5a6690'); // the night sky and the city glow above
export const GROUND_FILL = new Color('#5a3f2c'); // warm street light bouncing off the asphalt
const FILL_INTENSITY = 0.7; // the light patches scale it by sky visibility
const LIGHT_DISTANCE = 60; // from the car toward the light, inside the shadow camera's far plane

/** The lights chunk with the key light's direct share scaled by a GLSL expression: how baked pools reach a material. */
export const shadedLights = (factor: string) =>
  ShaderChunk.lights_fragment_begin.replace(
    'getDirectionalLightInfo( directionalLight, directLight );',
    `getDirectionalLightInfo( directionalLight, directLight );\n\t\tdirectLight.color *= ${factor};`,
  );

/** The one light patch of world materials, part of every world material's program key. */
export const WORLD_LIGHT = 'world-light-v1';
export const OPEN_SKY = '1.0'; // sky visibility of every surface out in the open

/** Applies the world light patch to a fragment shader: pool visibility scales the key light, sky visibility the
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

export const FADE_SPAN = 60; // metres over which near objects dissolve before the tier's far plane

// 4 by 4 ordered dither, so fading objects dissolve without sorting or blending
export const DITHER = /* glsl */ `
float ditherThreshold( vec2 pixel ) {
  const float bayer[ 16 ] = float[ 16 ]( 0.0, 8.0, 2.0, 10.0, 12.0, 4.0, 14.0, 6.0, 3.0, 11.0, 1.0, 9.0, 15.0, 7.0, 13.0, 5.0 );
  ivec2 cell = ivec2( mod( pixel, 4.0 ) );
  return ( bayer[ cell.x + cell.y * 4 ] + 0.5 ) / 16.0;
}
`;

/** Vertex lines that set vFade from a world position named by centre: 1 near the camera, 0 at the reach. */
export const fadeVertex = (centre: string) =>
  `vFade = 1.0 - smoothstep( fadeReach - ${FADE_SPAN.toFixed(1)}, fadeReach, distance( ${centre}, cameraPosition ) );`;

export interface ISunPatch {
  /** Dissolve over the last 60 m before this distance: whole instances, or per vertex on merged meshes. */
  readonly reach?: { value: number };
  /** A further patch, applied after this one. */
  readonly then?: (shader: WebGLProgramParametersWithUniforms) => void;
}

/** Gives a lit material the world light patch, its pool visibility read from a sunVisibility attribute (0..1, per
 * vertex or per instance), with the options above. */
export const withSunVisibility = <T extends Material>(material: T, key: string, options: ISunPatch = {}): T => {
  const { reach, then } = options;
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
        fadeVertex('fadeCentre'),
      );
    }
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${pars.join('\n')}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${main.join('\n')}`);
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
  readonly root: Object3D; // key light, its target and the hemisphere fill
  follow(position: Vector3): void; // re-centres the car's shadow box on whole shadow texels
  setTier(tier: ITier): void; // map size and box only: no compile
  /** Shares of the dry strength: rain cloud takes the key light and spreads it over the sky. */
  dim(key: number, sky: number): void;
  dispose(): void;
}

/** The key light and sky fill of the main scene. The car is the only shadow caster, in a box that follows it. */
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
