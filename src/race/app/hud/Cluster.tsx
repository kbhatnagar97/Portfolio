import type { IHudSnapshot, IStore } from '../../contracts';
import { COPY } from './copy';
import { useStore } from './useStore';

/** Bottom centre: speed, gear and the battery, with the quiet states of autodrive, aero, tow and overtake above it. */
export const Cluster = ({ hud, autodrive }: { readonly hud: IStore<IHudSnapshot>; readonly autodrive: boolean }) => {
  const { speedKmh, gear, energy01, boosting, overtakeReady, towing, aeroOpen } = useStore(hud);
  return (
    <div className='hud-cluster hud-box' data-boosting={boosting || undefined}>
      <p className='hud-cluster__tags'>
        {autodrive && <span className='hud-tag'>{COPY.hud.autodrive}</span>}
        {aeroOpen && <span className='hud-tag'>{COPY.hud.aero}</span>}
        {towing && <span className='hud-tag'>{COPY.hud.tow}</span>}
        {overtakeReady && <span className='hud-tag hud-tag--accent'>{COPY.hud.overtake}</span>}
      </p>
      <p className='hud-cluster__speed'>
        {speedKmh}
        <small>{COPY.hud.kmh}</small>
      </p>
      <p className='hud-cluster__gear'>
        <span className='hud-sr'>{COPY.hud.gear} </span>
        {gear > 0 ? gear : COPY.hud.neutral}
      </p>
      <div className='hud-cluster__energy'>
        <span aria-hidden='true'>{COPY.hud.energy}</span>
        <div role='meter' aria-label={COPY.hud.energy} aria-valuenow={Math.round(energy01 * 100)} aria-valuemin={0} aria-valuemax={100}>
          <i style={{ transform: `scaleX(${energy01})` }} />
        </div>
      </div>
    </div>
  );
};
