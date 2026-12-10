import { useEffect, useRef, type CSSProperties, type MouseEvent } from 'react';
import { preload } from 'react-dom';
import { CV_HREF, PROFILE } from '../../site/data';
import { drive } from '../drive-stage';
import { plainClick, scrollToHash } from '../scroll';
import { WHEEL_BUTTONS } from '../wheel/buttons';
import { restSpot } from '../wheel/model/framing';
import { CAP_TOP } from '../wheel/model/layout';
import { useWheel } from '../wheel/useWheel';
import '../wheel/hero.scss';

const NAME_FONT = '/fonts/saira-black-italic-caps.woff2';
const STILL_SRCSET = [640, 960, 1280].map((w) => `/wheel/wheel-${w}.webp ${w}w`).join(', ');
// the box's width in each layout (hero.scss), so the browser fetches the smallest still that stays sharp
const STILL_SIZES = '(max-width: 900px) min(100vw, 600px), (max-aspect-ratio: 4/5) min(100vw, 600px), min(50vw, 100vh - 96px, 780px)';
const [FIRST_NAME, ...REST_NAME] = PROFILE.name.split(' ');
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

/** The landing hero: the role, the name, three actions and a 3D racing wheel whose buttons are the site's navigation. */
const Hero = () => {
  const hero = useRef<HTMLElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const { lit, light, go } = useWheel(hero, box);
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

  // Start race arms the lights once the page reaches the grid; the arrow only takes you there
  const toGrid = (e: MouseEvent<HTMLAnchorElement>, arm: boolean) => {
    if (!plainClick(e)) return;
    e.preventDefault();
    void scrollToHash('#drive').then(() => arm && drive.arm());
  };

  return (
    <section id='top' ref={hero} className='wheel-hero' aria-labelledby='hero-name'>
      <div className='wheel-hero__copy'>
        <p className='wheel-hero__role'>
          {`${PROFILE.role}, `}
          <span>{PROFILE.company}</span>
        </p>
        <h1 id='hero-name' className='wheel-hero__name'>
          <span>{FIRST_NAME}</span> <span>{REST_NAME.join(' ')}</span>
        </h1>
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
      </div>
      {/* the caps' labels paint over the canvas, so a grip never hides one */}
      {WHEEL_BUTTONS.map((b) => (
        <p key={b.code} className={`wheel-hero__label${lit === b.code ? ' is-on' : ''}`} data-for={b.code} style={{ '--cap': b.color } as CSSProperties} aria-hidden='true'>
          <b>{b.label}</b> {b.hint}
        </p>
      ))}
      <a className='wheel-hero__down' href='#drive' aria-label='Scroll to the start line' data-track='hero_scroll' onClick={(e) => toGrid(e, false)}>
        <svg viewBox='0 0 24 24' aria-hidden='true'>
          <path d='M12 4v15m0 0-6.5-6.5M12 19l6.5-6.5' />
        </svg>
      </a>
    </section>
  );
};

export default Hero;
