import type { WebGLRenderer } from 'three';
import type { IRaceAudio } from '../audio';
import type { ICameraRig, ICarView, IDisposable, IGame, IGovernor, ILoadQuality, IRaceStats, IRivalViews, ITier, IWorld, TRenderMode, TTierName } from '../contracts';
import type { IGhostView } from '../car/ghost';
import type { IFx } from '../fx';
import { restStats } from '../testing';
import { createGpu, type IContextHandlers } from './gpu';
import { runJobs } from './jobs';
import { createLoop, type ILoop, type THold } from './loop';
import { createPost, type IPost } from './post';
import { createGovernor, LOADS, TIERS } from './quality';
import { createSurface } from './renderer';

export type { IContextHandlers } from './gpu';
export type { THold } from './loop';

export interface IEngineDeps {
  readonly stage: HTMLElement; // #race-stage, receives the canvas
  readonly tier: TTierName;
  readonly floatBuffers: boolean; // EXT_color_buffer_float, from the probe: without it the scene draws straight to the canvas
  readonly onSteady: () => void; // once, after 10 s of drawn frames
}

export interface IEngineParts {
  readonly world: IWorld;
  readonly car: ICarView;
  readonly rivals: IRivalViews;
  readonly rig: ICameraRig;
  readonly game: IGame;
  readonly audio: IRaceAudio;
  readonly fx: IFx;
  readonly ghost: IGhostView | null;
}

export interface IEngine {
  readonly renderer: WebGLRenderer;
  readonly load: ILoadQuality; // fixed at load from the first tier
  readonly governor: IGovernor;
  own<T extends IDisposable>(item: T): T; // disposed with the engine, rebuilt after a context restore when IGpuResident
  prepare(parts: IEngineParts, onProgress: (share: number) => void): Promise<void>;
  hold(reason: THold, on: boolean): void;
  setIntro(t01: number, snap?: boolean): void; // the hero dive's target; the camera eases toward it unless snapped
  renderOnce(): void;
  setCalm(on: boolean): void;
  watch(handlers: IContextHandlers): void;
  stats(mode: TRenderMode, reducedMotion: boolean): IRaceStats;
  dispose(): void;
}

const SETTLE_MS = 1500;
const BUILD_SLICE_MS = 8;

/**
 * Renderer, post pipeline, tiers and governor, the fixed step loop and the WebGL context, behind one seam:
 * the page and the engine lab both build their parts with `renderer` and `load`, then hand them to `prepare`.
 */
export const createEngine = (deps: IEngineDeps): IEngine => {
  const governor = createGovernor(TIERS[deps.tier]);
  const surface = createSurface(deps.stage, governor.tier, !deps.floatBuffers);
  const { renderer } = surface;
  const gl = renderer.getContext();
  const debugInfo = gl.getExtension('WEBGL_debug_renderer_info');
  const rendererName = String(gl.getParameter(debugInfo ? debugInfo.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
  const gpu = createGpu(renderer);
  let parts: IEngineParts | null = null;
  let post: IPost | null = null;
  let loop: ILoop | null = null;
  let calm = false;
  // holds asked for while the race still builds, such as a hidden tab or the stage scrolled away
  const early = new Map<THold, boolean>();
  let intro = 0;

  const applyTier = (tier: ITier) => {
    if (!parts || !post || !loop) return;
    surface.setTier(tier);
    post.setTier(tier);
    parts.world.setTier(tier);
    parts.car.setTier(tier);
    parts.rivals.setTier(tier);
    parts.fx.setTier(tier);
    parts.rig.camera.far = tier.far;
    parts.rig.camera.updateProjectionMatrix();
    parts.game.setEffects(calm ? 0 : tier.particles);
    loop.tier = tier;
  };

  return {
    renderer,
    load: LOADS[deps.tier],
    governor,
    own: gpu.own,
    async prepare(next, onProgress) {
      parts = next;
      const { world, car, rivals, rig, game, fx, ghost } = next;
      world.scene.add(car.root, rivals.root, game.view, fx.root);
      if (ghost) world.scene.add(ghost.root);
      await runJobs([...world.jobs(), ...car.jobs(), ...rivals.jobs(), ...(ghost?.jobs() ?? []), ...game.jobs()], BUILD_SLICE_MS, (share) => onProgress(share * 0.9));
      const pipeline = gpu.own(createPost(renderer, world.scene, rig.camera, deps.floatBuffers));
      const frames = createLoop({ ...next, renderer, post: pipeline, governor, onSteady: deps.onSteady }, governor.tier);
      post = pipeline;
      loop = frames;
      frames.calm = calm;
      fx.setCalm(calm);
      frames.intro(intro, true);
      early.forEach((on, reason) => frames.hold(reason, on));
      applyTier(governor.tier);
      governor.onChange((tier, reason) => {
        if (reason !== 'slow') applyTier(tier);
      });
      surface.onResize((settled) => {
        rig.resize(surface.width, surface.height);
        if (settled) pipeline.setSize(surface.width, surface.height);
        governor.settle(SETTLE_MS);
        frames.renderOnce();
      });
      rig.resize(surface.width, surface.height);
      pipeline.setSize(surface.width, surface.height);
      await pipeline.compile();
      onProgress(0.95);
      pipeline.upload();
      // two frames under the cover: first draws stall without them
      frames.warm();
      frames.warm();
      onProgress(1);
    },
    hold(reason, on) {
      if (loop) loop.hold(reason, on);
      else early.set(reason, on);
    },
    setIntro(t01, snap = false) {
      intro = t01;
      loop?.intro(t01, snap);
    },
    renderOnce() {
      loop?.renderOnce();
    },
    setCalm(on) {
      calm = on;
      if (loop) loop.calm = on;
      parts?.game.setEffects(on ? 0 : governor.tier.particles);
      parts?.fx.setCalm(on);
    },
    watch(handlers) {
      gpu.watch({
        lost: () => {
          loop?.hold('lost', true);
          handlers.lost();
        },
        restored: () => {
          const restore = async () => {
            await gpu.rebuild();
            await post?.compile();
            post?.upload();
            loop?.hold('lost', false);
            governor.settle(SETTLE_MS);
            loop?.renderOnce();
          };
          restore().then(handlers.restored, handlers.failed);
        },
        failed: handlers.failed,
      });
    },
    stats(mode, reducedMotion) {
      const out = restStats(mode, reducedMotion);
      parts?.game.stats(out);
      loop?.frameStats(out);
      const { memory, programs } = renderer.info;
      return Object.assign(out, {
        tier: governor.tier.name,
        camera: parts?.rig.mode ?? 'chase',
        fovDeg: parts?.rig.fovDeg ?? 0,
        dpr: surface.dpr,
        renderPixels: surface.width * surface.height,
        calls: post?.calls ?? 0,
        triangles: post?.triangles ?? 0,
        geometries: memory.geometries,
        textures: memory.textures,
        programs: programs?.length ?? 0,
        renderer: rendererName,
        capped30: governor.capped30,
        contextLost: renderer.getContext().isContextLost(),
        calm,
      });
    },
    dispose() {
      loop?.hold('loading', true);
      surface.dispose();
      gpu.disposeAll();
    },
  };
};
