import { useEffect, useRef, useState, type CSSProperties, type MouseEvent } from 'react';
import { preload } from 'react-dom';
import { CV_HREF, PROFILE } from '../../site/data';
import { drive } from '../drive-stage';
import { plainClick, reducedMotion, scrollToHash } from '../scroll';
import { stepAt } from '../wheel/apart';
import { WHEEL_BUTTONS } from '../wheel/buttons';
import { restSpot } from '../wheel/model/framing';
import { CAP_TOP } from '../wheel/model/layout';
import TakeApart from '../wheel/TakeApart';
import { useWheel } from '../wheel/useWheel';
import '../wheel/hero.scss';

const NAME_FONT = '/fonts/saira-black-italic-caps.woff2';
const STILL_SRCSET = [640, 960, 1280].map((w) => `/wheel/wheel-${w}.webp ${w}w`).join(', ');
// the box's width in each layout (hero.scss), near enough for the browser to fetch the smallest still that stays sharp
const STILL_SIZES = '(max-width: 599px) 114vw, (max-width: 900px) 108vw, (max-aspect-ratio: 4/5) 108vw, min(58vw, 108vh)';
const [FIRST_NAME, ...REST_NAME] = PROFILE.name.split(' ');
// each line's advance in em at the face's 112.5% cut, measured in the browser; hero.scss sizes each line from it so both
// lines run the lockup's full width. Measure again if the name changes.
const FIRST_LINE = { text: FIRST_NAME, em: 3.855 };
const LAST_LINE = { text: REST_NAME.join(' '), em: 6.308 };
// where each cap sits on the still at rest, so its twin link covers it before and after three.js loads
const TWINS = WHEEL_BUTTONS.map((b) => {
  const at = restSpot(b.x, b.y, CAP_TOP);
  return { b, style: { left: `${(at.left * 100).toFixed(2)}%`, top: `${(at.top * 100).toFixed(2)}%`, '--cap': b.color } as CSSProperties };
});
const LABEL_GAP = 12;
const LABEL_EDGE = 12;

/** Puts each cap's label over its cap, or under it and inside the hero wherever the hero's edge would cut it. */
const placeLabels = (section: HTMLElement) => {
  const h = section.getBoundingClientRect();
  for (const el of section.querySelectorAll<HTMLElement>('.wheel-hero__label')) {
    const twin = section.querySelector<HTMLElement>(`.wheel-hero__twin[data-wheel="${el.dataset.for}"]`);
    if (!twin) continue;
    const t = twin.getBoundingClientRect();
    const x = Math.min(Math.max(LABEL_EDGE, t.left - h.left + t.width / 2 - el.offsetWidth / 2), h.width - el.offsetWidth - LABEL_EDGE);
    const above = t.top - h.top - LABEL_GAP - el.offsetHeight;
    el.style.translate = `${Math.round(x)}px ${Math.round(above >= LABEL_EDGE ? above : t.bottom - h.top + LABEL_GAP)}px`;
  }
};

/**
 * The landing hero: the name, role and three actions on the left, and a 3D racing wheel to steer whose buttons are the
 * site's navigation. It stays pinned for a few screens of scroll, which take the wheel apart and put it back together.
 */
const Hero = () => {
  const pin = useRef<HTMLDivElement>(null);
  const hero = useRef<HTMLElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const share = useRef(0);
  const [step, setStep] = useState(-1);
  const { lit, light, go, apart } = useWheel(hero, box, share);
  preload(NAME_FONT, { as: 'font', type: 'font/woff2', crossOrigin: 'anonymous' });

  useEffect(() => {
    const section = hero.current;
    if (!section) return;
    const place = () => placeLabels(section);
    const resize = new ResizeObserver(place);
    resize.observe(section);
    void document.fonts.ready.then(place);
    return () => resize.disconnect();
  }, []);

  // the scroll through the pin, as a share, drives the take-apart; calm visitors get the steps as a plain list instead
  useEffect(() => {
    const track = pin.current;
    const section = hero.current;
    if (!track || !section || reducedMotion()) return;
    const follow = () => {
      const height = section.offsetHeight;
      // a hero taller than the screen scrolls to its end first, then pins by its bottom edge
      const over = Math.max(0, height - innerHeight);
      section.style.setProperty('--pin-top', `${-over}px`);
      const room = track.offsetHeight - height;
      const p = room > 0 ? Math.min(1, Math.max(0, (-track.getBoundingClientRect().top - over) / room)) : 0;
      if (p === share.current) return;
      share.current = p;
      section.style.setProperty('--apart', p.toFixed(4));
      section.classList.toggle('is-apart', p > 0.1);
      setStep(stepAt(p));
      apart(p);
    };
    follow();
    addEventListener('scroll', follow, { passive: true });
    const resize = new ResizeObserver(follow);
    resize.observe(section);
    return () => {
      removeEventListener('scroll', follow);
      resize.disconnect();
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps -- apart only reads the stage's ref

  // Start race arms the lights once the page reaches the grid; the arrow only takes you there
  const toGrid = (e: MouseEvent<HTMLAnchorElement>, arm: boolean) => {
    if (!plainClick(e)) return;
    e.preventDefault();
    void scrollToHash('#drive').then(() => arm && drive.arm());
  };

  return (
    <div ref={pin} className='wheel-pin'>
    <section id='top' ref={hero} className='wheel-hero' aria-labelledby='hero-name'>
      <div className='wheel-hero__copy'>
        <h1 id='hero-name' className='wheel-hero__name'>
          <span style={{ '--em': FIRST_LINE.em } as CSSProperties}>{FIRST_LINE.text}</span>{' '}
          <span style={{ '--em': LAST_LINE.em } as CSSProperties}>{LAST_LINE.text}</span>
        </h1>
        <div className='wheel-hero__foot'>
          <p className='wheel-hero__role'>
            {PROFILE.role}
            <span className='sr-only'>, </span>
            <span className='wheel-hero__company'>{PROFILE.company}</span>
          </p>
          <div className='wheel-hero__actions'>
            <a className='wheel-hero__btn wheel-hero__btn--go' href='#drive' data-track='hero_start_race' onClick={(e) => toGrid(e, true)}>
              <i aria-hidden='true' />
              Start race
            </a>
            <a className='wheel-hero__btn' href={CV_HREF} download data-track='hero_cv'>
              Download CV
            </a>
            <a className='wheel-hero__btn' href={`mailto:${PROFILE.email}`} data-track='hero_email'>
              Send email
            </a>
            <a className='wheel-hero__down' href='#drive' aria-label='Scroll to the start line' data-track='hero_scroll' onClick={(e) => toGrid(e, false)}>
              <svg viewBox='0 0 24 24' aria-hidden='true'>
                <path d='M12 4v15m0 0-6.5-6.5M12 19l6.5-6.5' />
              </svg>
            </a>
          </div>
        </div>
      </div>
      <div ref={box} className='wheel-hero__box'>
        <img src='/wheel/wheel-960.webp' srcSet={STILL_SRCSET} sizes={STILL_SIZES} width={1280} height={960} alt='' aria-hidden='true' fetchPriority='high' />
        <nav className='wheel-hero__twins' aria-label='Wheel buttons'>
          {TWINS.map(({ b, style }) => (
            <a
              key={b.code}
              href={b.href}
              data-wheel={b.code}
              data-track={b.track}
              className={`wheel-hero__twin${lit === b.code ? ' is-lit' : ''}`}
              style={style}
              aria-label={`${b.label}: ${b.hint}`}
              onPointerEnter={() => light(b.code)}
              onPointerLeave={() => light(null)}
              onFocus={() => light(b.code)}
              onBlur={() => light(null)}
              onClick={(e) => go(e, b)}
            />
          ))}
        </nav>
        <p className='wheel-hero__hint' aria-hidden='true'>
          <span>
            <b>Grab the wheel</b> and steer, press a button to go
          </span>
          <span>
            <b>Swipe the wheel</b> to steer, tap a button to go
          </span>
        </p>
      </div>
      {/* the caps' labels paint over the canvas, so a grip never hides one */}
      {WHEEL_BUTTONS.map((b) => (
        <p key={b.code} className={`wheel-hero__label${lit === b.code ? ' is-on' : ''}`} data-for={b.code} style={{ '--cap': b.color } as CSSProperties} aria-hidden='true'>
          <b>{b.label}</b> {b.hint}
        </p>
      ))}
      <TakeApart step={step} />
    </section>
    </div>
  );
};

export default Hero;
