import type { CSSProperties } from 'react';
import profile from '../../content/profile.json';
import { SKILL_GROUPS } from '../lap/groups';
import type { TWheelPart } from './model/wheel';

/** One step of the take-apart: the layer it stops at and the group of skills that layer stands for. */
interface IStep {
  readonly skill: string;
  readonly layer: string;
}

// front to back, in the order the scroll reaches them
const STEPS: readonly IStep[] = [
  { skill: 'interfaces', layer: 'Buttons and dials' },
  { skill: '3d-data', layer: 'The screen' },
  { skill: 'ai', layer: 'The electronics' },
  { skill: 'shipping', layer: 'Shell and quick release' },
];

// what each layer is, named where it hangs; step is the one it belongs to
const PARTS: readonly { readonly part: TWheelPart; readonly name: string; readonly step: number }[] = [
  { part: 'buttons', name: '10 push buttons', step: 0 },
  { part: 'rotaries', name: '5 rotary dials', step: 0 },
  { part: 'screen', name: 'Display and shift lights', step: 1 },
  { part: 'insert', name: 'Control panel', step: 1 },
  { part: 'board', name: 'Main board', step: 2 },
  { part: 'frame', name: 'Carbon frame', step: 2 },
  { part: 'grips', name: 'Moulded grips', step: 2 },
  { part: 'shell', name: 'Rear shell', step: 3 },
  { part: 'paddles', name: 'Shift and clutch paddles', step: 3 },
  { part: 'hub', name: 'Quick release', step: 3 },
];

const ROWS = STEPS.flatMap((step) => {
  const skill = profile.skills.find((s) => s.id === step.skill);
  const group = SKILL_GROUPS.find((g) => g.id === step.skill);
  return skill && group ? [{ ...step, title: skill.title, proof: skill.proof, color: group.color }] : [];
});

/** The wheel's take-apart: a panel of four steps beside it and the names of its parts, both led by the scroll. */
const TakeApart = ({ step }: { step: number }) => (
  <>
    <ol className='apart' aria-label='What I build, layer by layer'>
      {ROWS.map((row, i) => (
        <li key={row.skill} className={`apart__step${i === step ? ' is-on' : i < step ? ' is-past' : ''}`} style={{ '--c': row.color } as CSSProperties}>
          <p className='apart__layer'>{row.layer}</p>
          <h2 className='apart__title'>{row.title}</h2>
          <ul className='apart__proof'>
            {row.proof.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        </li>
      ))}
    </ol>
    <div className='apart__dots' aria-hidden='true'>
      {ROWS.map((row, i) => (
        <i key={row.skill} className={i === step ? 'is-on' : undefined} style={{ '--c': row.color } as CSSProperties} />
      ))}
    </div>
    {PARTS.map(({ part, name, step: at }) => (
      <p key={part} className={`apart__part${step >= 0 ? ' is-out' : ''}${at === step ? ' is-on' : ''}`} data-part={part} aria-hidden='true'>
        <span>{name}</span>
      </p>
    ))}
  </>
);

export default TakeApart;
