import { useSyncExternalStore } from 'react';
import type { IStore } from '../../contracts';

/** The whole snapshot: a render only when the store hands out a new object. */
export const useStore = <T>(store: IStore<T>): T => useSyncExternalStore(store.subscribe, store.get);

/** One value of the snapshot: a render only when that value changes, so pick primitives or stored references. */
export const useStoreValue = <T, V>(store: IStore<T>, pick: (snapshot: T) => V): V =>
  useSyncExternalStore(store.subscribe, () => pick(store.get()));
