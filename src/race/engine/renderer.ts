import { PCFSoftShadowMap, WebGLRenderer } from 'three';
import type { ITier } from '../contracts';

export interface ISurface {
  readonly renderer: WebGLRenderer;
  readonly width: number; // drawing buffer pixels
  readonly height: number;
  readonly dpr: number;
  setTier(tier: ITier): void;
  // settled is false on every change and true once 150 ms pass without one: cameras follow at once, targets reallocate when settled
  onResize(listener: (settled: boolean) => void): void;
  dispose(): void;
}

const SETTLE_MS = 150;

/**
 * The renderer and its canvas, sized to the stage within the tier's DPR cap and pixel budget (web-engineering 8.1).
 * antialias is for devices without float colour buffers, which draw straight to the canvas (gdd 15.2).
 */
export const createSurface = (stage: HTMLElement, tier: ITier, antialias: boolean): ISurface => {
  // otherwise anti aliasing comes from the multisampled scene target; the stencil is unused
  const renderer = new WebGLRenderer({
    antialias,
    alpha: false,
    stencil: false,
    depth: true,
    powerPreference: 'high-performance',
    // the probe already decided; Load 3D anyway must still get a context
    failIfMajorPerformanceCaveat: false,
  });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFSoftShadowMap;
  // reading back every program's log stalls compileAsync; production shaders are already proven in development
  renderer.debug.checkShaderErrors = import.meta.env.DEV;
  const canvas = renderer.domElement;
  Object.assign(canvas.style, { display: 'block', width: '100%', height: '100%' });
  stage.append(canvas);

  let limits = tier;
  let cssWidth = 0;
  let cssHeight = 0;
  let dpr = 1;
  let timer = 0;
  let listener: (settled: boolean) => void = () => {};

  const apply = () => {
    dpr = Math.min(window.devicePixelRatio || 1, limits.dprCap, Math.sqrt(limits.pixelBudget / (cssWidth * cssHeight)));
    renderer.setPixelRatio(dpr);
    renderer.setSize(cssWidth, cssHeight, false);
    listener(false);
    clearTimeout(timer);
    timer = window.setTimeout(() => listener(true), SETTLE_MS);
  };
  const measure = (width: number, height: number) => {
    const w = Math.max(1, Math.round(width));
    const h = Math.max(1, Math.round(height));
    if (w === cssWidth && h === cssHeight) return;
    cssWidth = w;
    cssHeight = h;
    apply();
  };

  const rect = stage.getBoundingClientRect();
  measure(rect.width, rect.height);
  const observer = new ResizeObserver(([entry]) => measure(entry.contentRect.width, entry.contentRect.height));
  observer.observe(stage);

  return {
    renderer,
    get width() {
      return canvas.width;
    },
    get height() {
      return canvas.height;
    },
    get dpr() {
      return dpr;
    },
    setTier(next) {
      limits = next;
      apply();
    },
    onResize(next) {
      listener = next;
    },
    dispose() {
      observer.disconnect();
      clearTimeout(timer);
    },
  };
};
