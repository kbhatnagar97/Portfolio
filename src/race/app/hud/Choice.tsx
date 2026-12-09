import { useId, useRef } from 'react';
import { focusLap } from './focus';

export interface IChoiceOption<T extends string> {
  readonly value: T;
  readonly label: string;
  readonly note?: string;
}

interface IChoiceProps<T extends string> {
  readonly legend: string;
  readonly options: readonly IChoiceOption<T>[];
  readonly value: T;
  readonly onChange: (value: T) => void;
  /** Outside a menu: after a pointer pick the keys go back to the lap, so W still drives. */
  readonly refocus?: boolean;
}

/**
 * A segmented control on native radios: arrow keys move the choice, and the key router leaves inputs alone, so
 * choosing never steers the car. The chosen option's note is read out with it.
 */
export const Choice = <T extends string>({ legend, options, value, onChange, refocus = false }: IChoiceProps<T>) => {
  const id = useId();
  const byPointer = useRef(false);
  const note = options.find((option) => option.value === value)?.note;
  return (
    <fieldset className='hud-choice'>
      <legend className='hud-choice__legend'>{legend}</legend>
      <div
        className='hud-choice__track'
        onPointerDown={() => (byPointer.current = true)}
        onKeyDown={() => (byPointer.current = false)}
        onPointerUp={() => {
          // queued behind the click, after the label has handed focus to its radio
          if (refocus && byPointer.current) setTimeout(focusLap);
        }}
      >
        {options.map((option) => (
          <label key={option.value} className='hud-choice__option' data-hud>
            <input
              type='radio'
              name={id}
              value={option.value}
              checked={option.value === value}
              onChange={() => onChange(option.value)}
              aria-describedby={note ? `${id}note` : undefined}
            />
            <span>{option.label}</span>
          </label>
        ))}
      </div>
      {note && (
        <p id={`${id}note`} className='hud-choice__note'>
          {note}
        </p>
      )}
    </fieldset>
  );
};
