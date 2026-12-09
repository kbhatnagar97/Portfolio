import { useEffect, useState } from 'react';

export interface IPresent<T> {
  readonly item: T;
  readonly leaving: boolean;
}

/**
 * Keeps items the store dropped on screen for exitMs more, flagged as leaving, so they can animate out.
 * Pass a stable array: a new array on every render would restart the bookkeeping each time.
 */
export const usePresence = <T extends { readonly id: number }>(items: readonly T[], exitMs: number): readonly IPresent<T>[] => {
  const [shown, setShown] = useState(items);
  const [leaving, setLeaving] = useState<readonly T[]>([]);
  // derived during render, the way React suggests for state that follows a prop
  if (items !== shown) {
    const gone = shown.filter((old) => !items.some((item) => item.id === old.id));
    setShown(items);
    if (gone.length > 0) setLeaving([...leaving.filter((old) => !items.some((item) => item.id === old.id)), ...gone]);
  }
  useEffect(() => {
    if (leaving.length === 0) return;
    const timer = window.setTimeout(() => setLeaving([]), exitMs);
    return () => clearTimeout(timer);
  }, [leaving, exitMs]);
  return [...leaving.map((item) => ({ item, leaving: true })), ...items.map((item) => ({ item, leaving: false }))];
};
