import type { TTierName } from './contracts';

// Renderer strings of software rasterisers: they draw the lap at a few frames a second.
const SOFTWARE = /swiftshader|llvmpipe|softpipe|lavapipe|basic render|software/i;
// A nudge only: calibration on the grid decides (web-engineering 9.2).
const WEAK_GPU = /Mali-(T|G[357]\d\b)|Adreno \(TM\) [1-5]\d\d\b|PowerVR|Intel\(R\) HD Graphics/i;

interface IGpuInfo {
  readonly renderer: string;
  // the scene target is half float: without EXT_color_buffer_float the lap draws straight to an antialiased canvas (gdd 15.2)
  readonly floatBuffers: boolean;
}

export type TProbe = IGpuInfo & ({ readonly ok: true; readonly software: boolean } | { readonly ok: false; readonly reason: 'no-webgl2' | 'caveat' });

const context = (caveat: boolean) => {
  try {
    return document
      .createElement('canvas')
      .getContext('webgl2', { failIfMajorPerformanceCaveat: caveat, depth: false, antialias: false });
  } catch {
    return null;
  }
};

const gpuInfo = (gl: WebGL2RenderingContext): IGpuInfo => {
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  const renderer = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
  const floatBuffers = gl.getExtension('EXT_color_buffer_float') !== null;
  // browsers cap live contexts, so the probe frees its own at once
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  return { renderer, floatBuffers };
};

export const probeWebgl2 = (): TProbe => {
  const gl = context(true);
  if (gl) {
    const info = gpuInfo(gl);
    return { ok: true, ...info, software: SOFTWARE.test(info.renderer) };
  }
  const slow = context(false);
  return slow ? { ok: false, reason: 'caveat', ...gpuInfo(slow) } : { ok: false, reason: 'no-webgl2', renderer: '', floatBuffers: false };
};

export const guessTier = (renderer: string, coarse: boolean): TTierName => {
  // Chromium only; Safari reports neither memory nor more than 8 cores, so phones fall through to the coarse pointer rule
  const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
  const cores = navigator.hardwareConcurrency || 4;
  if (WEAK_GPU.test(renderer) || (memory !== undefined && memory <= 4)) return 'low';
  if (coarse) return 'medium';
  return cores >= 8 && (memory === undefined || memory >= 8) ? 'high' : 'medium';
};
