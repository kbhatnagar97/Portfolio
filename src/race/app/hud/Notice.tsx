import { useId } from 'react';
import { COPY } from '../../content';
import type { IRaceActions } from '../../contracts';
import { Button } from './Button';
import { useDialogFocus } from './useDialogFocus';

/** The two notices that reach a live race: the 3D view stopped, or the race runs too slowly here. */
export const Notice = ({ notice, actions }: { readonly notice: 'lost' | 'slow'; readonly actions: IRaceActions }) => {
  const id = useId();
  const panel = useDialogFocus<HTMLElement>();
  const slow = notice === 'slow';
  return (
    <section ref={panel} className='hud-panel hud-notice' role='alertdialog' aria-modal='true' aria-labelledby={`${id}text`} tabIndex={-1}>
      <p id={`${id}text`}>{slow ? COPY.notice.slow : COPY.notice.lost}</p>
      <Button className='hud-button hud-button--go' onClick={slow ? actions.keepDriving : actions.resume} data-autofocus>
        {slow ? COPY.notice.keepDriving : COPY.notice.resume}
      </Button>
    </section>
  );
};
