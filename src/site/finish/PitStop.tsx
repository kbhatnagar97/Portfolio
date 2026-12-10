import { useId, type CSSProperties } from 'react';
import { SKILL_COUNT, SKILL_GROUPS } from '../lap/groups';

const Tyre = ({ compound }: { compound: string }) => {
  // React's ids carry characters a URL fragment would escape
  const ring = `tyre${useId().replace(/[^\w-]/g, '')}`;
  return (
    <svg className='tyre' viewBox='0 0 200 200' aria-hidden='true'>
      {/* the wheel turns inside the svg's box, so its corners never push the page wider */}
      <g className='tyre__spin'>
        <circle className='tyre__rubber' cx='100' cy='100' r='96' />
        <circle className='tyre__band' cx='100' cy='100' r='74' />
        <path id={ring} d='M100 100m-62 0a62 62 0 1 1 124 0a62 62 0 1 1 -124 0' fill='none' />
        <text className='tyre__word'>
          <textPath href={`#${ring}`} startOffset='0'>
            {compound.toUpperCase()}
          </textPath>
          <textPath href={`#${ring}`} startOffset='50%'>
            {compound.toUpperCase()}
          </textPath>
        </text>
        <circle className='tyre__rim' cx='100' cy='100' r='44' />
        <circle className='tyre__nut' cx='100' cy='100' r='12' />
      </g>
    </svg>
  );
};

/** The skills as four sets of tyres. */
const PitStop = () => (
  <section id='pit' className='pit' aria-labelledby='pit-title'>
    <header className='fin-head'>
      <h2 id='pit-title' className='fin-title'>
        Pit stop: <em>skills</em>
      </h2>
      <p className='fin-note'>{SKILL_COUNT} skills, four sets of tyres.</p>
    </header>
    <ul className='pit__sets'>
      {SKILL_GROUPS.map((g) => (
        <li key={g.id} className='pit__set' style={{ '--c': g.color } as CSSProperties}>
          <Tyre compound={g.compound} />
          <h3 className='pit__name'>{g.name}</h3>
          <ul className='pit__skills'>
            {g.skills.map((skill) => (
              <li key={skill}>{skill}</li>
            ))}
          </ul>
        </li>
      ))}
    </ul>
  </section>
);

export default PitStop;
