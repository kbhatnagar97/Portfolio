import type { CSSProperties, ReactNode } from 'react';
import './apart.scss';

/** A name in full, and in fewer words where the sheet has little room. */
const Name = ({ name, short }: Pick<IApartPart, 'name' | 'short'>) =>
  short ? (
    <>
      <i className='is-long'>{name}</i>
      <i className='is-short'>{short}</i>
    </>
  ) : (
    name
  );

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
  /** The same in fewer words, for a narrow screen. */
  readonly short?: string;
  /** The step it belongs to. */
  readonly step: number;
}

interface IProps {
  readonly label: string;
  readonly steps: readonly IApartStep[];
  readonly parts: readonly IApartPart[];
  /** The step the scroll is on, -1 for none. */
  readonly step: number;
  /** The names say things the lines do not: they are read out with each step, and shown there when no part carries them. */
  readonly telling?: boolean;
}

/** A take-apart's panel of steps and the names of its parts, both led by the scroll. */
const ApartPanel = ({ label, steps, parts, step, telling = false }: IProps) => (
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
          {telling && (
            <ul className='apart__facts'>
              {parts
                .filter((part) => part.step === i)
                .map((part) => (
                  <li key={part.part}>
                    <Name {...part} />
                  </li>
                ))}
            </ul>
          )}
          {row.more}
        </li>
      ))}
    </ol>
    <div className='apart__dots' aria-hidden='true'>
      {steps.map((row, i) => (
        <i key={row.id} className={i === step ? 'is-on' : undefined} style={{ '--c': row.color } as CSSProperties} />
      ))}
    </div>
    {parts.map(({ part, name, short, step: at }) => (
      <p key={part} className={`apart__part${at === step ? ' is-on' : ''}`} data-part={part} aria-hidden='true'>
        <span>
          <Name name={name} short={short} />
        </span>
      </p>
    ))}
  </>
);

export default ApartPanel;
