import { useEffect, useId } from 'react';
import type { IRaceActions, IUiSnapshot } from '../../contracts';
import { Button } from './Button';
import { Choice } from './Choice';
import { COPY } from './copy';
import { focusLap } from './focus';
import { driveHelpOf, driveHelpOptions, setDriveHelp } from './options';
import { SoundSwitch } from './SoundSwitch';

/**
 * The minimal start card (gdd 8.1): the device's two control lines, the goal, Driving help, the Sound toggle with
 * its hint, and Go. It leaves focus on the lap, so any forward key starts the lights as well.
 */
export const StartCard = ({ view, actions }: { view: IUiSnapshot; actions: IRaceActions }) => {
  const id = useId();
  const touch = view.device === 'touch';
  // the card goes when the lights start; focus inside it would otherwise fall to the page
  useEffect(() => () => void (document.activeElement === document.body && focusLap()), []);
  return (
    <section className='hud-start hud-card' aria-labelledby={`${id}title`}>
      <h2 id={`${id}title`} className='hud-card__title'>
        {COPY.controls.title}
      </h2>
      <ul className='hud-start__controls'>
        {(touch ? COPY.controls.touch : COPY.controls.desktop).map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
      <p className='hud-start__goal'>{COPY.controls.goal}</p>
      <Choice
        legend={COPY.assist.title}
        options={driveHelpOptions(view.reducedMotion || view.calm)}
        value={driveHelpOf(view)}
        onChange={(value) => setDriveHelp(actions, view, value)}
        refocus
      />
      <div className='hud-start__sound'>
        <SoundSwitch on={view.sound} actions={actions} refocus />
        {view.hint && <p className='hud-start__hint'>{view.hint}</p>}
      </div>
      <div className='hud-start__go'>
        <Button className='hud-button hud-button--go' onClick={actions.go} aria-describedby={`${id}go`}>
          {COPY.start.go}
        </Button>
        <p id={`${id}go`} className='hud-start__caption'>
          {touch ? COPY.start.goTouch : COPY.start.goDesktop}
        </p>
      </div>
    </section>
  );
};
