import { useEffect, type CSSProperties, type PointerEvent, type ReactNode } from 'react';
import { COPY } from '../../content';
import type { IHudSnapshot, IRaceActions, IStore } from '../../contracts';
import { Button } from './Button';
import { RewindDots } from './RewindDots';
import { useStoreValue } from './useStore';

interface IHoldProps {
  readonly className: string;
  readonly onHold: (down: boolean) => void;
  readonly on?: boolean;
  readonly style?: CSSProperties;
  readonly children: ReactNode;
}

/** Held, it acts; pointer capture keeps the hold when the thumb slides off, and leaving the race lets go. */
const Hold = ({ className, onHold, on, style, children }: IHoldProps) => {
  const release = () => onHold(false);
  useEffect(() => () => onHold(false), [onHold]);
  return (
    <button
      type='button'
      data-hud
      className={className}
      data-on={on || undefined}
      style={style}
      onPointerDown={(event: PointerEvent<HTMLButtonElement>) => {
        event.currentTarget.setPointerCapture(event.pointerId);
        onHold(true);
      }}
      onPointerUp={release}
      onPointerCancel={release}
      onLostPointerCapture={release}
      onContextMenu={(event) => event.preventDefault()}
    >
      {children}
    </button>
  );
};

/** Phones and tablets: Rewind and Brake under the left thumb, Boost under the right with its charge as a ring. */
export const TouchPad = ({ hud, actions }: { readonly hud: IStore<IHudSnapshot>; readonly actions: IRaceActions }) => {
  const boost = useStoreValue(hud, (s) => s.boost01);
  const boosting = useStoreValue(hud, (s) => s.boosting);
  const rewinds = useStoreValue(hud, (s) => s.rewinds);
  return (
    <div className='hud-pad'>
      <div className='hud-pad__left'>
        <Button className='hud-pad__rewind' onClick={actions.rewind} disabled={rewinds === 0}>
          {COPY.hud.rewind}
          <RewindDots left={rewinds} />
        </Button>
        <Hold className='hud-pad__brake' onHold={actions.steady}>
          {COPY.hud.brake}
        </Hold>
      </div>
      <Hold className='hud-pad__boost' onHold={actions.boost} on={boosting} style={{ '--fill': boost } as CSSProperties}>
        {COPY.hud.boost}
      </Hold>
    </div>
  );
};
