// A renderer and a ready to render wheel at rest. The live stage and the still export both start here, so the poster
// still and the first live frame come out of the same settings.
import { NeutralToneMapping, PerspectiveCamera, Scene, SRGBColorSpace, WebGLRenderer } from 'three';
import { CAMERA_DISTANCE, REST_POSE } from './framing';
import { lightScene } from './light';
import { buildWheel } from './wheel';

/** Null where WebGL 2 is missing. */
export const createRenderer = (preserveDrawingBuffer = false): WebGLRenderer | null => {
  const canvas = document.createElement('canvas');
  // asking for the context first keeps three from logging errors on browsers without it
  const context = canvas.getContext('webgl2', { antialias: true, alpha: true, powerPreference: 'high-performance', preserveDrawingBuffer });
  if (!context) return null;
  const renderer = new WebGLRenderer({ canvas, context });
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = NeutralToneMapping;
  return renderer;
};

export const createStudio = (renderer: WebGLRenderer) => {
  const scene = new Scene();
  const unlight = lightScene(scene, renderer);
  const wheel = buildWheel(renderer.capabilities.getMaxAnisotropy());
  scene.add(wheel.root);
  wheel.setPose(REST_POSE.x, REST_POSE.y, REST_POSE.z);
  // let every eased light reach its resting level, so frame one matches the still
  for (let i = 0; i < 60; i++) wheel.update(1 / 60);
  const camera = new PerspectiveCamera(30, 1, 0.1, 60);
  camera.position.set(0, 0, CAMERA_DISTANCE);
  return {
    scene,
    camera,
    wheel,
    dispose() {
      wheel.dispose();
      unlight();
    },
  };
};
