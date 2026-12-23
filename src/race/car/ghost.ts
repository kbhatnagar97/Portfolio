// The ghost: the best lap of this device driving along, a car of light over the road. The rivals' near mesh in one
// see through material that glows at its edges, fading out where it would sit on the player's own car.
import { AddEquation, Color, CustomBlending, Mesh, OneFactor, ShaderMaterial, ZeroFactor, type BufferGeometry } from 'three';
import type { IBuildJob, IDisposable, IGhostPose } from '../contracts';
import { nearMeshJobs } from './rival-mesh';

export interface IGhostView extends IDisposable {
  readonly root: Mesh;
  jobs(): IBuildJob[];
  update(pose: Readonly<IGhostPose>): void;
}

const HIDE_M = 3; // this close along the lap the ghost would only cover the car
const SHOW_M = 9;

export const createGhost = (): IGhostView => {
  const material = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    // light added to the picture, with alpha 0 so the motion blur leaves its edges sharp, as it does the cars'
    blending: CustomBlending,
    blendEquation: AddEquation,
    blendSrc: OneFactor,
    blendDst: OneFactor,
    blendSrcAlpha: ZeroFactor,
    blendDstAlpha: ZeroFactor,
    uniforms: { uColour: { value: new Color(0x3fd4ff) }, uShow: { value: 0 } },
    vertexShader: /* glsl */ `
varying vec3 vNormalView;
varying vec3 vToEye;
varying float vHeight;
void main() {
  vec4 at = modelViewMatrix * vec4( position, 1.0 );
  vNormalView = normalMatrix * normal;
  vToEye = - at.xyz;
  vHeight = position.y;
  gl_Position = projectionMatrix * at;
}`,
    fragmentShader: /* glsl */ `
uniform vec3 uColour;
uniform float uShow;
varying vec3 vNormalView;
varying vec3 vToEye;
varying float vHeight;
void main() {
  float edge = 1.0 - abs( dot( normalize( vNormalView ), normalize( vToEye ) ) );
  float glow = 0.05 + 0.85 * edge * edge * edge;
  gl_FragColor = vec4( uColour * glow * uShow, 1.0 );
}`,
  });
  const root = new Mesh(undefined, material);
  root.name = 'ghost';
  root.visible = false;
  root.frustumCulled = false;
  let geometry: BufferGeometry | null = null;
  return {
    root,
    jobs: () =>
      nearMeshJobs((built) => {
        geometry = built;
        root.geometry.dispose();
        root.geometry = built;
      }),
    update(pose) {
      // only ahead: a ghost behind would stand between the car and its camera
      const show = pose.visible ? Math.min(1, Math.max(0, (pose.gap - HIDE_M) / (SHOW_M - HIDE_M))) : 0;
      root.visible = geometry !== null && show > 0;
      if (!root.visible) return;
      material.uniforms.uShow.value = show;
      root.position.copy(pose.position);
      root.rotation.set(0, pose.heading, 0);
    },
    dispose() {
      geometry?.dispose();
      material.dispose();
    },
  };
};
