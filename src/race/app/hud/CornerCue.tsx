import { COPY } from '../../content';
import type { IHudSnapshot, IStore } from '../../contracts';
import { useStoreValue } from './useStore';

// near enough to act on, late enough to leave the straights quiet
const SHOW_WITHIN_M = 220;

/** A red Brake call when the car is too fast for the next heavy braking zone; the boards beside the road count the rest. */
export const CornerCue = ({ hud }: { readonly hud: IStore<IHudSnapshot> }) => {
  const corner = useStoreValue(hud, (s) => s.corner);
  if (!corner?.brake || !corner.tooFast || corner.inM > SHOW_WITHIN_M) return null;
  return (
    <p className='hud-corner' data-turn={corner.turn} data-hot>
      <svg viewBox='0 0 24 24' width={18} height={18} aria-hidden='true'>
        <path d='M15 5l-7 7 7 7' />
      </svg>
      <b>{COPY.hud.brakeNow}</b>
    </p>
  );
};
