import { useEffect, useRef, type CSSProperties } from 'react';
import { drive } from '../drive-stage';
import { SKILL_GROUPS } from './groups';

const { tokens } = drive;
// the stretch of lap the strip shows ahead of the car, and a little behind it so a catch is seen
const AHEAD = 0.085;
const BEHIND = 0.012;
const CAR_AT = 0.84; // the car's height on the strip, from the top
const ROLL = 9000; // how far the lane marks travel across one lap, px

const TOKEN_STYLE = tokens.map((t) => ({ '--c': SKILL_GROUPS[t.group]?.color ?? '#fff', '--lane': t.lane }) as CSSProperties);

const Chevron = ({ flip }: { flip?: boolean }) => (
  <svg viewBox='0 0 24 24' aria-hidden='true'>
    <path d={flip ? 'M9 5l7 7-7 7' : 'M15 5l-7 7 7 7'} />
  </svg>
);

/** The road just ahead in three lanes: the skills coming at the car, so steering into them is easy to judge. */
const RoadAhead = () => {
  const strip = useRef<HTMLDivElement>(null);
  const car = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const el = strip.current;
    if (!el) return;
    const items = Array.from(el.querySelectorAll<HTMLElement>('.road__token'));
    const shown = new Uint8Array(tokens.length);
    const caught = new Uint8Array(tokens.length);
    let height = el.clientHeight;
    const resize = new ResizeObserver(() => {
      height = el.clientHeight;
    });
    resize.observe(el);

    const draw = () => {
      const { progress, lane } = drive.state;
      el.style.setProperty('--roll', `${Math.round(progress * ROLL)}px`);
      car.current?.style.setProperty('--x', lane.toFixed(3));
      for (let i = 0; i < tokens.length; i++) {
        const d = tokens[i].at - progress;
        const on = d < AHEAD && d > -BEHIND ? 1 : 0;
        if (on !== shown[i]) {
          shown[i] = on;
          items[i].classList.toggle('is-on', !!on);
        }
        const got = tokens[i].caught ? 1 : 0;
        if (got !== caught[i]) {
          caught[i] = got;
          items[i].classList.toggle('is-caught', !!got);
        }
        if (on) items[i].style.setProperty('--y', `${Math.round(CAR_AT * height * (1 - d / AHEAD))}px`);
      }
    };
    draw();
    const off = drive.subscribe(draw);
    return () => {
      off();
      resize.disconnect();
    };
  }, []);

  return (
    <div className='road'>
      <div ref={strip} className='road__strip' aria-hidden='true'>
        {TOKEN_STYLE.map((style, i) => (
          <i key={i} className='road__token' style={style} />
        ))}
        <span ref={car} className='road__car' />
      </div>
      <div className='road__steer'>
        <button type='button' className='road__btn' aria-label='Steer left' onClick={() => drive.nudge(-1)}>
          <Chevron />
        </button>
        <p className='road__hint'>
          <span className='road__keys'>
            Steer
            <span className='road__caps'>
              <kbd>A</kbd>
              <kbd>D</kbd>
            </span>
          </span>
          <span className='road__touch'>Tap to steer</span>
        </p>
        <button type='button' className='road__btn' aria-label='Steer right' onClick={() => drive.nudge(1)}>
          <Chevron flip />
        </button>
      </div>
    </div>
  );
};

export default RoadAhead;
