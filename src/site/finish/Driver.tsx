import { LIVE_COUNT, PROFILE, PROJECT_COUNT, YEARS_EXPERIENCE } from '../data';

const FACTS = [
  { value: YEARS_EXPERIENCE, label: 'years shipping' },
  { value: PROJECT_COUNT, label: 'builds' },
  { value: LIVE_COUNT, label: 'live now' },
];

/** Half the screen is his photo; the other half, three numbers. */
const Driver = () => (
  <section id='driver' className='driver' aria-labelledby='driver-title'>
    <div className='driver__photo'>
      <img src={PROFILE.photo} alt={PROFILE.name} width={1170} height={1170} loading='lazy' decoding='async' />
    </div>
    <div className='driver__text'>
      <h2 id='driver-title' className='driver__title'>
        The driver
      </h2>
      <ul className='driver__facts'>
        {FACTS.map((f) => (
          <li key={f.label}>
            <b>{f.value}</b> {f.label}
          </li>
        ))}
      </ul>
      <p className='driver__where'>{PROFILE.location}</p>
    </div>
  </section>
);

export default Driver;
