import { useEffect, type PointerEvent } from 'react';
import type { IHudSnapshot, IRaceActions, IStore } from '../../contracts';
import { COPY } from './copy';
import { useStoreValue } from './useStore';

/** Touch only, bottom right: held, it boosts. Pointer capture keeps the hold when the thumb slides off the button. */
export const BoostButton = ({ hud, actions }: { readonly hud: IStore<IHudSnapshot>; readonly actions: IRaceActions }) => {
  const boosting = useStoreValue(hud, (snapshot) => snapshot.boosting);
  const release = () => actions.boost(false);
  // a release with nothing held is a no op, so leaving mid hold simply lets go
  useEffect(() => () => actions.boost(false), [actions]);
  return (
    <button
      type='button'
      data-hud
      className='hud-boost'
      data-on={boosting || undefined}
      onPointerDown={(event: PointerEvent<HTMLButtonElement>) => {
        event.currentTarget.setPointerCapture(event.pointerId);
        actions.boost(true);
      }}
      onPointerUp={release}
      onPointerCancel={release}
      onLostPointerCapture={release}
      onContextMenu={(event) => event.preventDefault()}
    >
      {COPY.hud.boost}
    </button>
  );
};
