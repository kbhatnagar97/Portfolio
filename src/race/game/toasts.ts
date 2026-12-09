// The toast queue of gdd 9.5: first in, first out, at most two on screen, each held for its minimum time before a
// waiting one may take its place. Three or more waiting chip toasts merge into one. Runs on game time at 10 Hz.
import type { IToast } from '../contracts';

const VISIBLE = 2;
const MIN_MS = { chip: 1500, gold: 1500, trail: 1200, set: 1500, style: 1200, warn: 1000 } as const;
const IDLE_MS = 2600; // with nothing waiting a toast stays this long
const BURST = 3;

type TKind = IToast['kind'];

interface IWaiting {
  text: string;
  readonly kind: TKind;
  readonly fresh: boolean;
  readonly group: string | null; // chip toasts of one sector merge under this name; null never merges
  readonly key: string | null; // a waiting toast with the same key is replaced, not queued twice
}

export interface IToastQueue {
  push(text: string, kind: TKind, fresh: boolean, group: string | null, key: string | null): void;
  /** Moves the queue on to game time now; returns the visible list, a new array only when it changed. */
  tick(nowMs: number, merge: (count: number, group: string) => string): readonly IToast[];
  clear(): void;
}

export const createToastQueue = (): IToastQueue => {
  let nextId = 1;
  let shown: readonly IToast[] = [];
  const shownAt: number[] = [];
  let waiting: IWaiting[] = [];
  const stays = (i: number, nowMs: number) => {
    const age = nowMs - shownAt[i];
    return age < shown[i].ms || (waiting.length === 0 && age < IDLE_MS);
  };
  return {
    push(text, kind, fresh, group, key) {
      const same = key === null ? -1 : waiting.findIndex((toast) => toast.key === key);
      if (same >= 0) waiting[same].text = text;
      else waiting.push({ text, kind, fresh, group, key });
    },
    tick(nowMs, merge) {
      let chipsWaiting = 0;
      for (let i = 0; i < waiting.length; i++) if (waiting[i].group !== null) chipsWaiting++;
      if (chipsWaiting >= BURST) {
        const chips = waiting.filter((toast) => toast.group !== null);
        const group = chips[chips.length - 1].group ?? '';
        const fresh = chips.some((toast) => toast.fresh);
        waiting = waiting.filter((toast) => toast.group === null);
        waiting.unshift({ text: merge(chips.length, group), kind: 'chip', fresh, group: null, key: null });
      }
      // most ticks change nothing: they return before building anything
      let expired = false;
      for (let i = 0; i < shown.length; i++) if (!stays(i, nowMs)) expired = true;
      if (!expired && (shown.length >= VISIBLE || waiting.length === 0)) return shown;
      let changed = expired;
      const kept: IToast[] = [];
      const keptAt: number[] = [];
      for (let i = 0; i < shown.length; i++) {
        if (!stays(i, nowMs)) continue;
        kept.push(shown[i]);
        keptAt.push(shownAt[i]);
      }
      while (kept.length < VISIBLE && waiting.length > 0) {
        const next = waiting.shift() as IWaiting;
        kept.push({ id: nextId++, text: next.text, kind: next.kind, fresh: next.fresh, ms: MIN_MS[next.kind] });
        keptAt.push(nowMs);
        changed = true;
      }
      if (!changed) return shown;
      shown = kept;
      shownAt.length = 0;
      shownAt.push(...keptAt);
      return shown;
    },
    clear() {
      shown = [];
      shownAt.length = 0;
      waiting = [];
    },
  };
};
