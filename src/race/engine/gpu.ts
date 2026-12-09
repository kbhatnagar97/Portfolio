import type { WebGLRenderer } from 'three';
import type { IDisposable, IGpuResident } from '../contracts';

export interface IContextHandlers {
  lost(): void;
  restored(): void;
  failed(): void; // no restore within 5 s, or a second loss
}

export interface IGpu {
  own<T extends IDisposable>(item: T): T;
  rebuild(): Promise<void>; // after a restore: every owned IGpuResident rebuilds its GPU contents
  watch(handlers: IContextHandlers): void;
  disposeAll(): void;
}

const RESTORE_MS = 5000;

const isResident = (item: IDisposable): item is IGpuResident => 'rebuildGpu' in item;

/**
 * Owns everything that holds GPU memory and follows the WebGL context (web-engineering 10.3 and 10.6).
 * three already prevents the default on loss and rebuilds its own state on restore; render target contents,
 * PMREM output and baked textures are rebuilt here through IGpuResident.
 */
export const createGpu = (renderer: WebGLRenderer): IGpu => {
  const owned: IDisposable[] = [];
  const canvas = renderer.domElement;
  let handlers: IContextHandlers | null = null;
  let losses = 0;
  let timer = 0;

  const onLost = () => {
    if (++losses > 1) {
      handlers?.failed();
      return;
    }
    handlers?.lost();
    timer = window.setTimeout(() => handlers?.failed(), RESTORE_MS);
  };
  const onRestored = () => {
    clearTimeout(timer);
    handlers?.restored();
  };

  return {
    own(item) {
      owned.push(item);
      return item;
    },
    async rebuild() {
      for (const item of owned) if (isResident(item)) await item.rebuildGpu(renderer);
    },
    watch(next) {
      handlers = next;
      canvas.addEventListener('webglcontextlost', onLost);
      canvas.addEventListener('webglcontextrestored', onRestored);
    },
    disposeAll() {
      canvas.removeEventListener('webglcontextlost', onLost);
      canvas.removeEventListener('webglcontextrestored', onRestored);
      clearTimeout(timer);
      for (let i = owned.length - 1; i >= 0; i--) owned[i].dispose();
      owned.length = 0;
      if (import.meta.env.DEV) {
        const { geometries, textures } = renderer.info.memory;
        if (geometries || textures) console.warn(`race: ${geometries} geometries and ${textures} textures outlived their owners`);
      }
      renderer.renderLists.dispose();
      renderer.dispose();
      // free the context now instead of at garbage collection: browsers cap live contexts
      if (!renderer.getContext().isContextLost()) renderer.forceContextLoss();
      canvas.remove();
    },
  };
};
