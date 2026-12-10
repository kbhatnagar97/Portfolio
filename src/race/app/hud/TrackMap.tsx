import { COPY } from '../../content';
import type { IHudSnapshot, IStore } from '../../contracts';
import type { ITrackMap } from './map';
import { useStoreValue } from './useStore';

/** The lap from above with the start line and the player's dot, which glides between the 10 Hz updates. */
export const TrackMap = ({ hud, map }: { readonly hud: IStore<IHudSnapshot>; readonly map: ITrackMap }) => {
  const progress = useStoreValue(hud, (s) => s.progress);
  const at = (Math.round(progress * map.samples) % map.samples) * 2;
  return (
    <svg className='hud-map' viewBox={`0 0 ${map.width} ${map.height}`} role='img' aria-label={COPY.hud.map}>
      <path className='hud-map__track' d={map.path} />
      <circle className='hud-map__start' cx={map.points[0]} cy={map.points[1]} r={2.2} />
      <circle className='hud-map__you' r={3.4} style={{ transform: `translate(${map.points[at]}px, ${map.points[at + 1]}px)` }} />
    </svg>
  );
};
