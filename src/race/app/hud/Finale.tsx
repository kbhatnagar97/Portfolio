import { useId, type CSSProperties } from 'react';
import type { IFinaleView, IRaceActions } from '../../contracts';
import { Button } from './Button';
import { COPY } from './copy';
import { useDialogFocus } from './useDialogFocus';

interface IFinaleProps {
  readonly finale: IFinaleView;
  readonly gold: readonly boolean[];
  /** The finale timeline reached its end state, at 3.5 s or on a skip; mount runs the clock through ui.celebration. */
  readonly ended: boolean;
  readonly actions: IRaceActions;
}

/**
 * The full set (gdd 7.3): the 50 titles slot in from 1 s, the title lands at 2.8 s, and at the end state "Open the
 * dossier" takes focus beside "Stay on the track". The dossier never opens by itself.
 */
export const Finale = ({ finale, gold, ended, actions }: IFinaleProps) => {
  const id = useId();
  const panel = useDialogFocus<HTMLElement>(ended);
  return (
    <section
      ref={panel}
      className='hud-finale'
      data-ended={ended || undefined}
      role='dialog'
      aria-modal='true'
      aria-labelledby={`${id}title`}
      tabIndex={-1}
    >
      <div className='hud-finale__text'>
        <h2 id={`${id}title`} className='hud-finale__title'>
          {finale.title}
        </h2>
        <p className='hud-finale__body'>{finale.body}</p>
      </div>
      <ol className='hud-finale__tiles' data-native-scroll>
        {finale.tiles.map((tile, i) => (
          <li key={tile} data-gold={gold[i] || undefined} style={{ '--i': i } as CSSProperties}>
            {tile}
          </li>
        ))}
      </ol>
      <div className='hud-finale__actions' inert={!ended}>
        <Button className='hud-button hud-button--gold' onClick={actions.openDossier} data-autofocus>
          {COPY.finale.open}
        </Button>
        <Button onClick={actions.closeFinale}>{COPY.finale.stay}</Button>
      </div>
    </section>
  );
};
