import { drive } from '../drive-stage';
import DotMatrix from '../ui/DotMatrix';
import { seconds } from './format';
import { useDriveFrame, useDriveMoment } from './useDrive';

const LAMPS = [0, 1, 2, 3, 4];

/** The five red lamps on the grid. They wait at the start line and fade once the car pulls away. */
const Lights = () => {
  const phase = useDriveMoment((s) => s.lights, 'idle');
  const lit = useDriveMoment((s) => s.lit, 0);
  const reaction = useDriveMoment((s) => s.reactionMs, null);
  const best = useDriveMoment((s) => s.bestMs, null);
  const away = useDriveFrame((s) => s.progress > 0.02, false);
  const arm = () => drive.arm();

  return (
    <div className={`lights lights--${phase}${away ? ' is-away' : ''}`} inert={away}>
      <p className='lights__title'>Lights out</p>
      <div className='lights__gantry' aria-hidden='true'>
        {LAMPS.map((i) => (
          <span key={i} className={`lights__pod${i < lit ? ' is-on' : ''}`}>
            <i />
            <i />
          </span>
        ))}
      </div>
      <div className='lights__readout' aria-live='polite'>
        {phase === 'idle' && (
          <>
            <button type='button' className='lights__start' onClick={arm} data-track='lights_start'>
              Start the race
            </button>
            <p className='lights__hint'>React when all five go out. Or just scroll to drive.</p>
          </>
        )}
        {phase === 'armed' && <p className='lights__hint'>Click, tap or press Space when they go out</p>}
        {phase === 'out' && <p className='lights__go'>Go</p>}
        {phase === 'done' && reaction !== null && (
          <>
            <DotMatrix className='lights__time' text={seconds(reaction)} label={`Reaction ${seconds(reaction)} seconds`} />
            <p className='lights__hint'>{best !== null && best < reaction ? `Your best is ${seconds(best)} s` : 'Your best start yet'}</p>
          </>
        )}
        {phase === 'jump' && (
          <>
            <p className='lights__go lights__go--jump'>Jump start</p>
            <button type='button' className='lights__start' onClick={arm}>
              Try again
            </button>
          </>
        )}
      </div>
    </div>
  );
};

export default Lights;
