import { useRef, type CSSProperties } from 'react';
import { preload } from 'react-dom';
import { PROFILE } from '../data';
import { WHEEL_BUTTONS } from '../wheel/buttons';
import { useWheel } from '../wheel/useWheel';
import '../wheel/hero.scss';

const NAME_FONT = '/fonts/saira-black-italic-caps.woff2';
const STILL_SRCSET = [640, 960, 1280].map((w) => `/wheel/wheel-${w}.webp ${w}w`).join(', ');
// the box's width in each layout (hero.scss), so the browser fetches the smallest still that stays sharp
const STILL_SIZES = '(max-width: 900px) min(100vw, 600px), (max-aspect-ratio: 4/5) min(100vw, 600px), min(50vw, 100vh - 96px, 780px)';
const LINE = 'AI native product builder. Every button on the wheel goes somewhere.';
const [FIRST_NAME, ...REST_NAME] = PROFILE.name.split(' ');

/** The landing hero: the name, the role, one line and a 3D racing wheel whose buttons are the site's navigation. */
const Hero = () => {
  const hero = useRef<HTMLElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const { lit, light, go } = useWheel(hero, box);
  preload(NAME_FONT, { as: 'font', type: 'font/woff2', crossOrigin: 'anonymous' });

  return (
    <section id='top' ref={hero} className='wheel-hero' aria-labelledby='hero-name'>
      <div className='wheel-hero__bar'>
        <span className='wheel-hero__mark' aria-hidden='true'>
          <i />
          {PROFILE.name}
        </span>
        <a className='wheel-hero__hello' href={`mailto:${PROFILE.email}`}>
          Say hello
        </a>
      </div>
      <div className='wheel-hero__copy'>
        <p className='wheel-hero__role'>
          <b>{PROFILE.role}</b>
          <span>
            {' '}
            at {PROFILE.company}, {PROFILE.location}
          </span>
        </p>
        <h1 id='hero-name' className='wheel-hero__name'>
          <span>{FIRST_NAME}</span> <span>{REST_NAME.join(' ')}</span>
        </h1>
        <p className='wheel-hero__line'>{LINE}</p>
      </div>
      <div ref={box} className='wheel-hero__box' aria-hidden='true'>
        <img src='/wheel/wheel-960.webp' srcSet={STILL_SRCSET} sizes={STILL_SIZES} width={1280} height={960} alt='' fetchPriority='high' />
      </div>
      <nav className='wheel-hero__legend' aria-label='Explore the site'>
        <ul>
          {WHEEL_BUTTONS.map((b) => (
            <li key={b.code}>
              <a
                href={b.href}
                data-wheel={b.code}
                data-track={b.track}
                className={lit === b.code ? 'is-lit' : undefined}
                style={{ '--cap': b.color } as CSSProperties}
                onPointerEnter={() => light(b.code)}
                onPointerLeave={() => light(null)}
                onFocus={() => light(b.code)}
                onBlur={() => light(null)}
                onClick={(e) => go(e, b)}
              >
                <span className='wheel-hero__cap' aria-hidden='true' />
                <span className='wheel-hero__code' aria-hidden='true'>
                  {b.code}
                </span>
                <span className='wheel-hero__to'>{b.label}</span>
              </a>
            </li>
          ))}
        </ul>
      </nav>
      <p className='wheel-hero__cue' aria-hidden='true'>
        Scroll for the overview
      </p>
    </section>
  );
};

export default Hero;
