import { useEffect, useRef } from 'react';
import { drive, type IDriveMoment } from '../drive-stage';
import { reducedMotion } from '../scroll';
import { lapClock, seconds } from './format';
import { BEST_COLOR, COIN_COLOR, tokenColor } from './groups';

const POP: Keyframe[] = [
  { opacity: 0, transform: 'translateY(10px) scale(0.94)' },
  { opacity: 1, transform: 'none', offset: 0.14 },
  { opacity: 1, transform: 'none', offset: 0.8 },
  { opacity: 0, transform: 'translateY(-6px)' },
];
const STILL: Keyframe[] = [{ opacity: 1 }, { opacity: 1, offset: 0.8 }, { opacity: 0 }];
const BUMP: Keyframe[] = [{ transform: 'scale(1.5)' }, { transform: 'none' }];
const TOAST_MS = 1200;
const HEADLINE_MS = 900; // a pass, a near miss or the lap keeps the pill this long before a catch may take it
const HINT_AHEAD = 0.05; // lap progress before the first gold coin at which the pill says how to reach it

const firstCoin = drive.tokens.find((t) => t.skill === null);

interface IToast {
  readonly text: string;
  readonly color: string;
  /** A headline holds the pill for a moment; a catch never replaces it early. */
  readonly headline: boolean;
}

/** What the pill says for a moment; null for a moment it does not show. */
const toastOf = (m: IDriveMoment): IToast | null => {
  const s = drive.state;
  switch (m.kind) {
    case 'catch': {
      const t = drive.tokens[m.token];
      return { text: t.skill ?? `+${m.points}`, color: tokenColor(t), headline: false };
    }
    case 'pass':
      return { text: s.position === 1 ? 'P1, you lead' : `Up to P${s.position}`, color: COIN_COLOR, headline: true };
    case 'nearMiss':
      return { text: `Near miss +${m.points}`, color: COIN_COLOR, headline: true };
    case 'lap': {
      // short enough for the card: the debrief tells the whole delta
      const delta = s.lapDeltaMs;
      return delta === null || delta < 0
        ? { text: 'Best lap', color: BEST_COLOR, headline: true }
        : { text: `+${seconds(delta)} s`, color: COIN_COLOR, headline: true };
    }
    default:
      return null;
  }
};

/**
 * Speed, lap clock, place, points with the combo, and a pill for the moment just scored. It writes into the DOM each
 * frame, so React never renders per frame.
 */
const Hud = () => {
  const speed = useRef<HTMLSpanElement>(null);
  const clock = useRef<HTMLSpanElement>(null);
  const place = useRef<HTMLSpanElement>(null);
  const points = useRef<HTMLSpanElement>(null);
  const combo = useRef<HTMLElement>(null);
  const toast = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    let shownSpeed = -1;
    let shownClock = -1;
    let shownPlace = -1;
    let shownPoints = -1;
    let shownCombo = -1;
    let shownChain = -1;
    let shownBest: boolean | null = null;
    let headlineUntil = 0;
    let hinted = false;

    const say = ({ text, color, headline }: IToast) => {
      const el = toast.current;
      const now = performance.now();
      if (!el || (!headline && now < headlineUntil)) return;
      if (headline) headlineUntil = now + HEADLINE_MS;
      el.textContent = text;
      el.style.setProperty('--c', color);
      el.getAnimations().forEach((a) => a.cancel());
      el.animate(reducedMotion() ? STILL : POP, { duration: TOAST_MS, easing: 'ease-out' });
    };

    const draw = () => {
      const s = drive.state;
      const kmh = Math.round(s.speed);
      const ms = Math.floor(s.clockMs);
      const chain = Math.round(s.chain * 50) / 50;
      const best = s.lapMs !== null && (s.lapDeltaMs === null || s.lapDeltaMs < 0);
      if (kmh !== shownSpeed && speed.current) speed.current.textContent = String((shownSpeed = kmh));
      if (ms !== shownClock && clock.current) clock.current.textContent = lapClock((shownClock = ms));
      if (s.position !== shownPlace && place.current) place.current.textContent = `P${(shownPlace = s.position)}`;
      if (s.points !== shownPoints && points.current) points.current.textContent = String((shownPoints = s.points));
      if (s.combo !== shownCombo && combo.current) {
        combo.current.textContent = `x${(shownCombo = s.combo)}`;
        combo.current.hidden = s.combo < 2;
      }
      if (chain !== shownChain && combo.current) combo.current.style.setProperty('--chain', String((shownChain = chain)));
      if (best !== shownBest && clock.current) clock.current.classList.toggle('is-best', (shownBest = best));
      if (!hinted && firstCoin && s.progress > firstCoin.at - HINT_AHEAD && s.progress < firstCoin.at) {
        hinted = true;
        say({ text: 'Steer for gold', color: COIN_COLOR, headline: true });
      }
    };
    const offFrame = drive.subscribe(draw);
    const offMoment = drive.onMoment((m) => {
      if (m.kind === 'combo' && !reducedMotion()) combo.current?.animate(BUMP, { duration: 320, easing: 'ease-out' });
      const t = toastOf(m);
      if (t) say(t);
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
      <p className='hud__cell'>
        <small>Place</small>
        <span ref={place}>P{drive.state.position}</span>
      </p>
      <p className='hud__cell hud__cell--points'>
        <small>Points</small>
        <span ref={points}>0</span>
        <b ref={combo} className='hud__combo' hidden>
          x1
        </b>
      </p>
      <p ref={toast} className='hud__toast' />
    </div>
  );
};

export default Hud;
