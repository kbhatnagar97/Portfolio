import { useEffect, useRef } from 'react';
import { drive } from '../drive-stage';
import { reducedMotion } from '../scroll';
import { lapClock } from './format';
import { SKILL_GROUPS } from './groups';

const POP: Keyframe[] = [
  { opacity: 0, transform: 'translateY(10px) scale(0.94)' },
  { opacity: 1, transform: 'none', offset: 0.14 },
  { opacity: 1, transform: 'none', offset: 0.8 },
  { opacity: 0, transform: 'translateY(-6px)' },
];
const STILL: Keyframe[] = [{ opacity: 1 }, { opacity: 1, offset: 0.8 }, { opacity: 0 }];

/** Speed, lap clock and the skill just collected. It writes into the DOM each frame, so React never renders per frame. */
const Hud = () => {
  const speed = useRef<HTMLSpanElement>(null);
  const clock = useRef<HTMLSpanElement>(null);
  const toast = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    let shownSpeed = -1;
    let shownClock = -1;
    const draw = () => {
      const s = drive.state;
      const kmh = Math.round(s.speed);
      const ms = Math.floor(s.clockMs);
      if (kmh !== shownSpeed && speed.current) speed.current.textContent = String((shownSpeed = kmh));
      if (ms !== shownClock && clock.current) clock.current.textContent = lapClock((shownClock = ms));
    };
    const offFrame = drive.subscribe(draw);
    const offMoment = drive.onMoment((m) => {
      const el = toast.current;
      if (m.kind !== 'catch' || !el) return;
      const t = drive.tokens[m.token];
      el.textContent = t.skill;
      el.style.setProperty('--c', SKILL_GROUPS[t.group]?.color ?? '#fff');
      el.getAnimations().forEach((a) => a.cancel());
      el.animate(reducedMotion() ? STILL : POP, { duration: 1200, easing: 'ease-out' });
    });
    draw();
    return () => {
      offFrame();
      offMoment();
    };
  }, []);

  return (
    <div className='hud' aria-hidden='true'>
      <p className='hud__speed'>
        <span ref={speed}>0</span>
        <small>km/h</small>
      </p>
      <p className='hud__cell'>
        <small>Lap</small>
        <span ref={clock}>{lapClock(0)}</span>
      </p>
      <p ref={toast} className='hud__toast' />
    </div>
  );
};

export default Hud;
