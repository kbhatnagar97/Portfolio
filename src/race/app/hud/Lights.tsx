import { COPY, fill } from './copy';

const LAMPS = [1, 2, 3, 4, 5] as const;

/** The five start lamps in the message slot while the lights run. */
export const Lights = ({ lit }: { readonly lit: number }) => (
  <div className='hud-lights hud-box' role='img' aria-label={fill(COPY.hud.lights, { n: Math.max(0, lit) })}>
    {LAMPS.map((lamp) => (
      <i key={lamp} data-lit={lamp <= lit || undefined} />
    ))}
  </div>
);
