// The scene seen from under the road: the camera turned upside down through the plane of the asphalt beneath the
// player's car, drawn small, then blurred by its own mip levels. The road's shader looks it up (world/surface.ts), so
// headlight streaks, neon, the rings and the cars all lie on the tarmac. A handful of draw calls make the whole scene, so
// a second look at it costs little; the lightest tier goes without.
import { HalfFloatType, LinearFilter, LinearMipmapLinearFilter, Matrix4, PerspectiveCamera, Plane, Quaternion, Vector3, Vector4, WebGLRenderTarget, type Scene, type WebGLRenderer } from 'three';
import type { IDisposable, ITier } from '../contracts';
import { clearMirror, SURFACE_UNIFORMS } from '../world/surface';

export interface IMirror extends IDisposable {
  setSize(width: number, height: number): void;
  setTier(tier: ITier): void;
  /** Draws the mirror for this frame's camera and the ground the car stands on. */
  render(camera: PerspectiveCamera, ground: Readonly<Vector3>, turned: Readonly<Quaternion>): void;
}

const CLIP_BIAS = 0.02; // metres above the plane where the mirrored world starts, so tyres meet their images
const UP = new Vector3(0, 1, 0);

export const createMirror = (renderer: WebGLRenderer, scene: Scene): IMirror => {
  const target = new WebGLRenderTarget(2, 2, { type: HalfFloatType, generateMipmaps: true, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter });
  target.texture.name = 'race.mirror';
  const eye = new PerspectiveCamera();
  const normal = new Vector3();
  const from = new Vector3();
  const view = new Vector3();
  const look = new Vector3();
  const turn = new Matrix4();
  const plane = new Plane();
  const clip = new Vector4();
  const q = new Vector4();
  let share = 0;
  let width = 2;
  let height = 2;

  const size = () => {
    if (share > 0) target.setSize(Math.max(2, Math.round(width * share)), Math.max(2, Math.round(height * share)));
  };

  return {
    setSize(w, h) {
      width = w;
      height = h;
      size();
    },
    setTier(tier) {
      share = tier.mirror;
      size();
      if (share === 0) clearMirror();
    },
    render(camera, ground, turned) {
      if (share === 0) return;
      normal.copy(UP).applyQuaternion(turned);
      from.setFromMatrixPosition(camera.matrixWorld);
      view.copy(ground).sub(from);
      // the camera under the road, as a low cinematic shot can dip: nothing to mirror
      if (view.dot(normal) > -0.05) {
        SURFACE_UNIFORMS.uMirrorOn.value = 0;
        return;
      }
      // the camera, its aim and its up all reflected through the plane, as three's Reflector does
      view.reflect(normal).negate().add(ground);
      turn.extractRotation(camera.matrixWorld);
      look.set(0, 0, -1).applyMatrix4(turn).add(from);
      look.subVectors(ground, look).reflect(normal).negate().add(ground);
      eye.position.copy(view);
      eye.up.set(0, 1, 0).applyMatrix4(turn).reflect(normal);
      eye.lookAt(look);
      eye.near = camera.near;
      eye.far = camera.far;
      eye.updateMatrixWorld();
      eye.projectionMatrix.copy(camera.projectionMatrix);
      SURFACE_UNIFORMS.uMirrorMatrix.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(eye.projectionMatrix).multiply(eye.matrixWorldInverse);
      SURFACE_UNIFORMS.uMirrorPlane.value.set(normal.x, normal.y, normal.z, -normal.dot(ground));

      // the near plane laid onto the road (Lengyel's oblique clipping), so nothing under it blocks the view
      plane.setFromNormalAndCoplanarPoint(normal, ground).applyMatrix4(eye.matrixWorldInverse);
      clip.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
      const p = eye.projectionMatrix.elements;
      q.set((Math.sign(clip.x) + p[8]) / p[0], (Math.sign(clip.y) + p[9]) / p[5], -1, (1 + p[10]) / p[14]);
      clip.multiplyScalar(2 / clip.dot(q));
      p[2] = clip.x;
      p[6] = clip.y;
      p[10] = clip.z + 1 - CLIP_BIAS;
      p[14] = clip.w;
      eye.projectionMatrixInverse.copy(eye.projectionMatrix).invert();

      SURFACE_UNIFORMS.uMirrorOn.value = 0; // a surface never looks up the texture it is being drawn into
      const shadows = renderer.shadowMap.autoUpdate;
      renderer.shadowMap.autoUpdate = false;
      renderer.setRenderTarget(target);
      renderer.render(scene, eye);
      renderer.setRenderTarget(null);
      renderer.shadowMap.autoUpdate = shadows;
      SURFACE_UNIFORMS.uMirror.value = target.texture;
      SURFACE_UNIFORMS.uMirrorOn.value = 1;
    },
    dispose() {
      clearMirror();
      target.dispose();
    },
  };
};
