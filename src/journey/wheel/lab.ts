// Development only (/?wheel-lab): window.__wheelLab.still(width) renders the wheel at rest into a transparent WebP of
// the box's 4:3 shape, through the same studio and framing as the live stage. The poster stills in public/wheel/ are
// made with it, so they stay exact crops of the live view.
import { fontsReady } from './model/fonts';
import { frame } from './model/framing';
import { createRenderer, createStudio } from './model/studio';

const base64 = (bytes: Uint8Array) => {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
};

/** With a view, any pose and any share of the take-apart, for checking the model from every side. */
const still = async (width: number, quality = 0.8, view?: { x: number; y: number; z: number; explode?: number }) => {
  await fontsReady();
  const height = Math.round((width * 3) / 4);
  const renderer = createRenderer(true);
  if (!renderer) throw new Error('wheel lab: WebGL 2 is missing');
  renderer.setPixelRatio(1);
  renderer.setSize(width, height, false);
  const studio = createStudio(renderer);
  if (view) {
    studio.wheel.setPose(view.x, view.y, view.z);
    studio.wheel.explode(view.explode ?? 0);
    // the marks on the back arrive after the first draw
    await new Promise((resolve) => setTimeout(resolve, 600));
  }
  frame(studio.camera, { w: width, h: height, cx: width / 2, cy: height / 2, box: width });
  renderer.render(studio.scene, studio.camera);
  const blob = await new Promise<Blob | null>((resolve) => renderer.domElement.toBlob(resolve, 'image/webp', quality));
  studio.dispose();
  renderer.dispose();
  renderer.forceContextLoss();
  if (!blob) throw new Error('wheel lab: WebP encoding failed');
  const bytes = new Uint8Array(await blob.arrayBuffer());
  return { bytes: bytes.length, b64: base64(bytes) };
};

export const installLab = () => {
  (window as { __wheelLab?: unknown }).__wheelLab = { still };
};
