import type { CSSProperties } from 'react';
import { COPY } from '../../content';
import type { IHudSnapshot, IStore } from '../../contracts';
import { RewindDots } from './RewindDots';
import { useStoreValue } from './useStore';

/** Bottom right: the speed, the boost meter (lit when boost works, glowing while it runs) and the rewinds left. */
export const Speed = ({ hud }: { readonly hud: IStore<IHudSnapshot> }) => {
  const kmh = useStoreValue(hud, (s) => s.speedKmh);
  const boost = useStoreValue(hud, (s) => s.boost01);
  const boosting = useStoreValue(hud, (s) => s.boosting);
  const ready = useStoreValue(hud, (s) => s.boostReady);
  const towing = useStoreValue(hud, (s) => s.towing);
  const rewinds = useStoreValue(hud, (s) => s.rewinds);
  return (
    <div className='hud-speed' data-boosting={boosting || undefined} data-ready={ready || undefined} data-tow={towing || undefined}>
      <p className='hud-speed__kmh'>
        <b>{kmh}</b>
        <span>{COPY.hud.kmh}</span>
      </p>
      <div
        className='hud-meter'
        role='meter'
        aria-label={COPY.hud.boost}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(boost * 100)}
        style={{ '--fill': boost } as CSSProperties}
      >
        <span className='hud-meter__label' aria-hidden='true'>
          {COPY.hud.boost}
        </span>
        <i className='hud-meter__bar' />
      </div>
      <RewindDots left={rewinds} />
    </div>
  );
};
