import { useId } from 'react';
import type { IRaceActions } from '../../contracts';
import { Button } from './Button';
import { COPY } from './copy';
import { useDialogFocus } from './useDialogFocus';

/** The two notices that reach a live race: the 3D view stopped, or the race runs too slowly here. */
export const Notice = ({ notice, actions }: { readonly notice: 'lost' | 'slow'; readonly actions: IRaceActions }) => {
  const id = useId();
  const panel = useDialogFocus<HTMLElement>();
  const slow = notice === 'slow';
  return (
    <section ref={panel} className='hud-notice hud-box' role='alertdialog' aria-modal='true' aria-labelledby={`${id}text`} tabIndex={-1}>
      <p id={`${id}text`}>{slow ? COPY.notice.slow : COPY.notice.lost}</p>
      <div className='hud-actions'>
        {slow ? (
          <>
            <Button className='hud-button hud-button--go' onClick={actions.openDossier} data-autofocus>
              {COPY.pause.chapters}
            </Button>
            <Button onClick={actions.keepDriving}>{COPY.notice.keepDriving}</Button>
          </>
        ) : (
          <Button className='hud-button hud-button--go' onClick={actions.resume} data-autofocus>
            {COPY.notice.resume}
          </Button>
        )}
      </div>
    </section>
  );
};
