import { useEffect, useRef, type CSSProperties } from 'react';
import { drive } from '../drive-stage';
import { reducedMotion } from '../scroll';
import { tokenColor } from './groups';

const { tokens } = drive;
// the stretch of lap the strip shows ahead of the car, and a little behind it so a catch is seen
const AHEAD = 0.085;
const BEHIND = 0.012;
const CAR_AT = 0.84; // the car's height on the strip, from the top
const ROLL = 9000; // how far the lane marks travel across one lap, px

const TOKEN_STYLE = tokens.map((t) => ({ '--c': tokenColor(t), '--lane': t.lane }) as CSSProperties);
const RING: Keyframe[] = [
  { opacity: 0.9, scale: '0.4' },
  { opacity: 0, scale: '2.4' },
];

/** The road just ahead: the skills and the gold coins coming at the car. */
const RoadAhead = () => {
  const strip = useRef<HTMLDivElement>(null);
  const car = useRef<HTMLSpanElement>(null);
  const ring = useRef<HTMLElement>(null);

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
    // a ring of the token's colour runs out round the car on every catch
    const offCatch = drive.onMoment((m) => {
      if (m.kind !== 'catch' || !ring.current || reducedMotion()) return;
      ring.current.style.setProperty('--c', tokenColor(tokens[m.token]));
      ring.current.animate(RING, { duration: 420, easing: 'ease-out' });
    });
    return () => {
      off();
      offCatch();
      resize.disconnect();
    };
  }, []);

  return (
    <div className='road'>
      <div ref={strip} className='road__strip' aria-hidden='true'>
        {TOKEN_STYLE.map((style, i) => (
          <i key={i} className={tokens[i].skill === null ? 'road__token road__token--coin' : 'road__token'} style={style} />
        ))}
        <span ref={car} className='road__car'>
          <i ref={ring} className='road__ring' />
        </span>
      </div>
    </div>
  );
};

export default RoadAhead;
