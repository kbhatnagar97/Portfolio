import type { ComponentProps } from 'react';
import { focusLap } from './focus';

interface IButtonProps extends Omit<ComponentProps<'button'>, 'onClick' | 'type'> {
  readonly onClick: () => void;
  /** Opens no layer: after a pointer click the keys go back to the lap (gdd 4.5). */
  readonly refocus?: boolean;
}

/** Every overlay button: a real button marked [data-hud], so a press on it never drives (gdd 10.5). */
export const Button = ({ onClick, refocus = false, className = 'hud-button', ...rest }: IButtonProps) => (
  <button
    type='button'
    data-hud
    className={className}
    onClick={(event) => {
      onClick();
      // detail counts clicks: 0 means Enter or Space, which keep focus where the visitor put it
      if (refocus && event.detail > 0) focusLap();
    }}
    {...rest}
  />
);
