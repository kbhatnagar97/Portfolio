import { COPY } from '../../content';
import type { IRaceActions } from '../../contracts';
import { Button } from './Button';

const ICON = { viewBox: '0 0 24 24', width: 20, height: 20, fill: 'none', stroke: 'currentColor', strokeWidth: 2, 'aria-hidden': true } as const;

interface IChromeProps {
  readonly sound: boolean;
  readonly actions: IRaceActions;
}

/** The sound toggle: the speaker and its name, so it reads as sound at a glance. */
export const SoundButton = ({ sound, actions }: IChromeProps) => (
  <Button className='hud-icon hud-icon--named' aria-pressed={sound} onClick={() => actions.setSound(!sound)} refocus>
    <svg {...ICON}>
      <path d='M4 9.5h3.5L12 5.5v13l-4.5-4H4z' strokeLinejoin='round' />
      {sound ? <path d='M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11' strokeLinecap='round' /> : <path d='M16 9.5l5 5M21 9.5l-5 5' strokeLinecap='round' />}
    </svg>
    {COPY.hud.sound}
  </Button>
);

/** Top right while racing: the sound toggle and the pause button. */
export const Chrome = ({ sound, actions }: IChromeProps) => (
  <div className='hud-chrome'>
    <SoundButton sound={sound} actions={actions} />
    <Button className='hud-icon' aria-label={COPY.hud.pause} onClick={actions.pause}>
      <svg {...ICON}>
        <path d='M9 5.5v13M15 5.5v13' strokeLinecap='round' />
      </svg>
    </Button>
  </div>
);
