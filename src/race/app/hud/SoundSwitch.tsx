import type { IRaceActions } from '../../contracts';
import { Button } from './Button';
import { COPY } from './copy';

interface ISwitchProps {
  readonly label: string;
  readonly on: boolean;
  readonly onClick: () => void;
  readonly refocus?: boolean;
}

/** An on and off toggle: a switch button with a sliding knob, the label always in words. */
export const Switch = ({ label, on, onClick, refocus }: ISwitchProps) => (
  <Button className='hud-button hud-switch' role='switch' aria-checked={on} onClick={onClick} refocus={refocus}>
    <span>{label}</span>
    <i className='hud-switch__knob' aria-hidden='true' />
  </Button>
);

/** Reads "Sound off" or "Sound on"; the click is the user gesture that unlocks audio. */
export const SoundSwitch = ({ on, actions, refocus }: { on: boolean; actions: IRaceActions; refocus?: boolean }) => (
  <Switch label={on ? COPY.sound.on : COPY.sound.off} on={on} onClick={() => actions.setSound(!on)} refocus={refocus} />
);
