import type { CSSProperties, MouseEvent } from 'react';
import { plainClick, scrollToHash } from '../scroll';
import { MILESTONES, passedAt, type TCardVisual } from './milestones';
import { useDriveFrame } from './useDrive';

const SHOWN = 2; // cards on screen at once; the newest sits at the bottom
const TILES = [0, 1, 2, 3, 4, 5, 6, 7, 8];

const Visual = ({ visual }: { visual: TCardVisual }) => {
  switch (visual.kind) {
    case 'grid':
      return (
        <span className='lcard__grid' aria-hidden='true'>
          {TILES.map((t) => (
            <i key={t} />
          ))}
        </span>
      );
    case 'flow':
      return (
        <svg className='lcard__flow' viewBox='0 0 64 48' aria-hidden='true'>
          <path className='lcard__wire' d='M10 24h14M30 24c8 0 8-12 16-12M30 24c8 0 8 12 16 12' />
          <circle cx='8' cy='24' r='5' />
          <rect x='22' y='18' width='12' height='12' rx='3' />
          <circle cx='52' cy='12' r='5' />
          <circle cx='52' cy='36' r='5' />
        </svg>
      );
    case 'shots':
    case 'certs':
      return (
        <span className={`lcard__pics lcard__pics--${visual.kind}`}>
          {visual.images.map((img) => (
            <img key={img.src} src={img.src} alt='' loading='lazy' decoding='async' width={160} height={100} />
          ))}
        </span>
      );
  }
};

const follow = (e: MouseEvent<HTMLAnchorElement>, href: string) => {
  if (!href.startsWith('#') || !plainClick(e)) return;
  e.preventDefault();
  void scrollToHash(href);
};

/** The achievements, one card each: each slides up as the car passes it and pushes the card before it up and the one before that out. */
const LapCards = () => {
  const passed = useDriveFrame((s) => passedAt(s.progress), 0);

  return (
    <ol className='lcards' aria-label='What the lap passes, in order'>
      {MILESTONES.map((m, i) => {
        const slot = passed - 1 - i;
        const shown = slot >= 0 && slot < SHOWN;
        return (
          <li key={m.id} className='lcard' data-slot={slot < 0 ? 'next' : shown ? slot : 'gone'} style={{ '--slot': Math.min(slot, SHOWN) } as CSSProperties}>
            <Visual visual={m.visual} />
            <div className='lcard__body'>
              <p className='lcard__date'>{m.date}</p>
              <h3 className='lcard__title'>{m.title}</h3>
              <p className='lcard__line'>{m.line}</p>
              {m.link && (
                <a className='lcard__link' href={m.link.href} tabIndex={shown ? undefined : -1} onClick={(e) => follow(e, m.link?.href ?? '')} data-track={`lap_${m.id}`}>
                  {m.link.label}
                </a>
              )}
            </div>
          </li>
        );
      })}
    </ol>
  );
};

export default LapCards;
