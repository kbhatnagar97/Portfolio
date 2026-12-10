import { COPY, fill } from '../../content';

const SLOTS = [0, 1, 2] as const;

/** The rewinds left as three dots, with the count in words for screen readers. */
export const RewindDots = ({ left }: { readonly left: number }) => (
  <span className='hud-rewinds'>
    <span className='hud-sr'>{fill(COPY.hud.rewindsLeft, { n: left })}</span>
    {SLOTS.map((i) => (
      <i key={i} aria-hidden='true' data-on={i < left || undefined} />
    ))}
  </span>
);
