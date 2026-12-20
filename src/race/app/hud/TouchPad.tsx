import { COPY } from '../../content';
import type { IHudSnapshot, IRaceActions, IStore } from '../../contracts';
import { Button } from './Button';
import { RewindDots } from './RewindDots';
import { useStoreValue } from './useStore';

/** Phones and tablets: Rewind under the left thumb. The car brakes itself, and the rings deploy the boost. */
export const TouchPad = ({ hud, actions }: { readonly hud: IStore<IHudSnapshot>; readonly actions: IRaceActions }) => {
  const rewinds = useStoreValue(hud, (s) => s.rewinds);
  return (
    <div className='hud-pad'>
      <Button className='hud-pad__rewind' onClick={actions.rewind} disabled={rewinds === 0}>
        {COPY.hud.rewind}
        <RewindDots left={rewinds} />
      </Button>
    </div>
  );
};
