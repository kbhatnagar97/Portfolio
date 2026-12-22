import type { CSSProperties, ReactNode } from 'react';
import './apart.scss';

export interface IApartStep {
  readonly id: string;
  /** The layer the scroll stops at, over the title. */
  readonly layer: string;
  readonly title: string;
  readonly lines: readonly string[];
  readonly color: string;
  readonly more?: ReactNode;
}

export interface IApartPart {
  /** The model's own name for the part, which its stage finds the callout by. */
  readonly part: string;
  readonly name: string;
  /** The step it belongs to. */
  readonly step: number;
}

interface IProps {
  readonly label: string;
  readonly steps: readonly IApartStep[];
  readonly parts: readonly IApartPart[];
  /** The step the scroll is on, -1 for none. */
  readonly step: number;
}

/** A take-apart's panel of steps and the names of its parts, both led by the scroll. */
const ApartPanel = ({ label, steps, parts, step }: IProps) => (
  <>
    <ol className='apart' aria-label={label}>
      {steps.map((row, i) => (
        <li key={row.id} className={`apart__step${i === step ? ' is-on' : i < step ? ' is-past' : ''}`} style={{ '--c': row.color } as CSSProperties}>
          <p className='apart__layer'>{row.layer}</p>
          <h3 className='apart__title'>{row.title}</h3>
          <ul className='apart__proof'>
            {row.lines.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
          {row.more}
        </li>
      ))}
    </ol>
    <div className='apart__dots' aria-hidden='true'>
      {steps.map((row, i) => (
        <i key={row.id} className={i === step ? 'is-on' : undefined} style={{ '--c': row.color } as CSSProperties} />
      ))}
    </div>
    {parts.map(({ part, name, step: at }) => (
      <p key={part} className={`apart__part${at === step ? ' is-on' : ''}`} data-part={part} aria-hidden='true'>
        <span>{name}</span>
      </p>
    ))}
  </>
);

export default ApartPanel;
