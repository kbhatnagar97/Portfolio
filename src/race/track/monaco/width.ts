// The road width of the Monaco lap, blended as track/real.ts blends the Las Vegas one. Importing that helper would load
// the whole Las Vegas lap on the Monaco page, past its script budget: notes/monaco.md asks for one shared home for both.
import { MathUtils } from 'three';
import type { IWidthZone } from '../real';

const BLEND_M = 40;

/** Road width edge to edge at s from zones that tile the lap in order, blended over 40 m centred on each change. */
export const makeRoadWidth =
  (widths: readonly IWidthZone[]) =>
  (s: number, length: number): number => {
    const n = widths.length;
    const half = BLEND_M / 2;
    for (let i = 0; i < n; i++) {
      const cur = widths[i];
      const span = (((cur.to - cur.from) % length) + length) % length;
      const into = (((s - cur.from) % length) + length) % length;
      if (into >= span) continue;
      if (into < half) {
        const prev = widths[(i + n - 1) % n];
        return prev.width + (cur.width - prev.width) * MathUtils.smoothstep(into + half, 0, BLEND_M);
      }
      if (span - into < half) {
        const next = widths[(i + 1) % n];
        return cur.width + (next.width - cur.width) * MathUtils.smoothstep(into - (span - half), 0, BLEND_M);
      }
      return cur.width;
    }
    return widths[0].width;
  };
