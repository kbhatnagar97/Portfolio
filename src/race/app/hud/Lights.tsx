import { COPY, fill } from './copy';

const LAMPS = [1, 2, 3, 4, 5];

/** The five start lamps at the top centre, in place of the chips counter while the lights run (gdd 8.2); race.scss draws them, as in the lights test. */
export const Lights = ({ lit }: { lit: number }) => {
  const count = Math.max(0, lit);
  return (
    <div className='hud-lights race-lights__lamps' role='img' aria-label={fill(COPY.hud.announceLights, { n: count })}>
      {LAMPS.map((lamp) => (
        <i key={lamp} className={lamp <= count ? 'race-lights__lamp is-lit' : 'race-lights__lamp'} />
      ))}
    </div>
  );
};
