import { useEffect, useRef } from 'react';
import { LIVE_COUNT, PROFILE, PROJECT_COUNT, YEARS_EXPERIENCE } from '../../site/data';
import { reducedMotion } from '../scroll';

const FACTS = [
  { value: YEARS_EXPERIENCE, label: 'years shipping' },
  { value: PROJECT_COUNT, label: 'builds' },
  { value: LIVE_COUNT, label: 'live now' },
];

const PORTRAIT_WIDTHS = [480, 780, 1170];
const portraitSet = (ext: 'webp' | 'jpg') => PORTRAIT_WIDTHS.map((w) => `/images/portrait/kshitij-bhatnagar-${w}.${ext} ${w}w`).join(', ');
// the square photo covers its box, so it draws as wide as the box's longer side (finish.scss): the taller side on phones
const PORTRAIT_SIZES = '(min-width: 900px) max(50vw, 100vh), 70vh';

/** Resolves once the half's photo, if it has one, can be drawn: the wipe must open on the photo, never on an empty frame. */
const photoReady = async (half: Element) => {
  const img = half.querySelector('img');
  if (!img) return;
  // by now it is on screen; some browsers hold back a lazy photo that is still wiped shut
  img.loading = 'eager';
  await img.decode().catch(() => undefined);
};

/** Arms the entrance once hydrated, then lets each half play it once as it scrolls into view. */
const useEntrance = () => {
  const section = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = section.current;
    if (!el || reducedMotion()) return;
    el.classList.add('is-armed');
    const sight = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (!e.isIntersecting) continue;
          sight.unobserve(e.target);
          void photoReady(e.target).then(() => e.target.classList.add('is-in'));
        }
      },
      { threshold: 0.35 },
    );
    for (const half of el.children) sight.observe(half);
    return () => sight.disconnect();
  }, []);
  return section;
};

/** Half the screen is the driver's photo; the other half, three numbers. */
const Driver = () => {
  const section = useEntrance();
  return (
    <section ref={section} id='driver' className='driver' aria-labelledby='driver-title'>
      <div className='driver__photo'>
        <picture>
          <source type='image/webp' srcSet={portraitSet('webp')} sizes={PORTRAIT_SIZES} />
          <img
            src='/images/portrait/kshitij-bhatnagar-1170.jpg'
            srcSet={portraitSet('jpg')}
            sizes={PORTRAIT_SIZES}
            alt={PROFILE.name}
            width={1170}
            height={1170}
            loading='lazy'
            decoding='async'
          />
        </picture>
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
};

export default Driver;
