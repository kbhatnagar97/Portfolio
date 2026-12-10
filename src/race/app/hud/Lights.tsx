import { COPY, fill } from '../../content';

const LAMPS = [1, 2, 3, 4, 5] as const;

/** The five start lamps at the top while the lights run, as the gantry over the grid shows them. */
export const Lights = ({ lit }: { readonly lit: number }) => (
  <div className='hud-lights' role='img' aria-label={fill(COPY.hud.lights, { n: Math.max(0, lit) })}>
    {LAMPS.map((lamp) => (
      <i key={lamp} data-lit={lamp <= lit || undefined} />
    ))}
  </div>
);
