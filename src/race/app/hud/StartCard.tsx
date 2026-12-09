import { useEffect, useId } from 'react';
import type { IRaceActions, IUiSnapshot } from '../../contracts';
import { Button } from './Button';
import { Choice } from './Choice';
import { COPY } from './copy';
import { focusLap } from './focus';
import { ASSISTS } from './options';

/**
 * The start card on the grid: whose car, the controls in one line, Assisted or Pro, and Start. It leaves focus on the
 * lap, so any forward key starts the lights as well.
 */
export const StartCard = ({ view, actions }: { readonly view: IUiSnapshot; readonly actions: IRaceActions }) => {
  const id = useId();
  // the card goes when the lights start; focus inside it would otherwise fall to the page
  useEffect(() => () => void (document.activeElement === document.body && focusLap()), []);
  return (
    <section className='hud-start hud-box' aria-labelledby={`${id}title`}>
      <h2 id={`${id}title`} className='hud-start__title'>
        {COPY.start.title}
      </h2>
      <p className='hud-start__car'>{COPY.start.car}</p>
      <p className='hud-start__controls'>{view.device === 'touch' ? COPY.start.touch : COPY.start.desktop}</p>
      <div className='hud-start__row'>
        <Choice legend={COPY.start.driving} options={ASSISTS} value={view.assist} onChange={actions.setAssist} refocus />
        <Button className='hud-button hud-button--go' onClick={actions.go} refocus>
          {COPY.start.go}
        </Button>
      </div>
    </section>
  );
};
