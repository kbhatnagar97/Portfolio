// The backdrop drawn inside the main scene, which the integration renders once with the tier's far plane. Backdrop
// meshes draw first (negative render order) through their own projection with a far plane at 9 km; a full screen quad
// then resets the depth buffer, so the track world draws over them at any distance. Ground that must still hide track
// world objects (the hills) is drawn again into depth alone, through the camera's own projection.
import {
  AlwaysDepth,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  ShaderMaterial,
  type BufferGeometry,
  type Object3D,
  type PerspectiveCamera,
  type WebGLProgramParametersWithUniforms,
} from 'three';

export const FAR_PLANE = 9000;
// GDD 15.2: the backdrop at -10, the reset quad at -1, then the depth twins ahead of everything at 0 or above
const BAND_ORDER = -10;
const RESET_ORDER = -1;
const DEPTH_ORDER = -0.5;

export interface IFarBand {
  readonly reset: Mesh; // the depth reset quad; createWorld adds it to the scene
  /** Vertex patch: after project_vertex, gl_Position comes from the far projection. Run it after other patches of
   * project_vertex so later statements (such as collapsing hidden instances) still win. */
  patch(shader: WebGLProgramParametersWithUniforms): void;
  add(object: Object3D): void; // draws a mesh or points in the band, before the reset
  /** Band ground drawn again into depth alone, in the camera's own projection, right after the reset; three culls it
   * against the camera's frustum, so tiles of it cost nothing out of view or reach. */
  depthTwin(geometry: BufferGeometry): Mesh;
  /** Copies the camera's projection with the far plane moved out; call once per frame after the camera moved. */
  follow(camera: PerspectiveCamera): void;

  dispose(): void;
}

export const createFarBand = (): IFarBand => {
  const projection = { value: new Matrix4() };
  const depthOnly = new MeshBasicMaterial({ colorWrite: false });
  // z = w lands every fragment on the far plane, and Always lets it overwrite whatever the band left there
  const reset = new Mesh(
    new PlaneGeometry(2, 2),
    new ShaderMaterial({
      vertexShader: 'void main() { gl_Position = vec4( position.xy, 1.0, 1.0 ); }',
      fragmentShader: 'void main() { gl_FragColor = vec4( 0.0 ); }',
      colorWrite: false,
      depthFunc: AlwaysDepth,
    }),
  );
  reset.renderOrder = RESET_ORDER;
  reset.frustumCulled = false;
  return {
    reset,
    patch(shader) {
      shader.uniforms.farProjection = projection;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nuniform mat4 farProjection;')
        .replace('#include <project_vertex>', '#include <project_vertex>\ngl_Position = farProjection * mvPosition;');
    },
    add(object) {
      object.renderOrder = BAND_ORDER;
      object.frustumCulled = false;
    },
    depthTwin(geometry) {
      const twin = new Mesh(geometry, depthOnly);
      twin.renderOrder = DEPTH_ORDER;
      return twin;
    },
    follow(camera) {
      // a perspective matrix keeps near and far in two elements only
      const near = camera.near;
      const e = projection.value.copy(camera.projectionMatrix).elements;
      e[10] = -(FAR_PLANE + near) / (FAR_PLANE - near);
      e[14] = (-2 * FAR_PLANE * near) / (FAR_PLANE - near);
    },
    dispose() {
      depthOnly.dispose();
      reset.geometry.dispose();
      reset.material.dispose();
    },
  };
};
