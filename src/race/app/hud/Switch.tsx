import type { ComponentProps } from 'react';
import { Button } from './Button';

interface ISwitchProps extends Omit<ComponentProps<typeof Button>, 'role' | 'className' | 'children'> {
  readonly label: string;
  readonly on: boolean;
}

/** An on and off toggle: a switch with a sliding knob, the label always in words. */
export const Switch = ({ label, on, ...rest }: ISwitchProps) => (
  <Button className='hud-button hud-switch' role='switch' aria-checked={on} {...rest}>
    <span>{label}</span>
    <i className='hud-switch__knob' aria-hidden='true' />
  </Button>
);
