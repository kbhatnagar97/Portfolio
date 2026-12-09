import { useId } from 'react';
import type { IRaceActions } from '../../contracts';
import { Button } from './Button';
import { COPY } from './copy';
import { useDialogFocus } from './useDialogFocus';

/** The two notices that reach a live lap (gdd 10.3): the 3D view stopped, or the lap runs too slowly here. */
export const Notice = ({ notice, actions }: { notice: 'lost' | 'slow'; actions: IRaceActions }) => {
  const id = useId();
  const panel = useDialogFocus<HTMLElement>();
  const slow = notice === 'slow';
  return (
    <section ref={panel} className='hud-notice hud-card' role='alertdialog' aria-modal='true' aria-labelledby={`${id}text`} tabIndex={-1}>
      <p id={`${id}text`} className='hud-notice__text'>
        {slow ? COPY.errors.slow : COPY.errors.contextLost}
      </p>
      <div className='hud-notice__actions'>
        {slow ? (
          <>
            <Button className='hud-button hud-button--go' onClick={actions.openDossier} data-autofocus>
              {COPY.errors.toDossier}
            </Button>
            <Button onClick={actions.keepDriving}>{COPY.errors.keepDriving}</Button>
          </>
        ) : (
          <Button className='hud-button hud-button--go' onClick={actions.resume} data-autofocus>
            {COPY.errors.resume}
          </Button>
        )}
      </div>
    </section>
  );
};
