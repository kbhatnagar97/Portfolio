import { VENUES } from '../../race/venues/info';
import { CV_HREF, PROFILE } from '../../site/data';

const link = (label: string) => PROFILE.links.find((l) => l.label === label)?.href ?? '';
const fixed = (v: number) => Math.round(v * 10) / 10;

// Las Vegas: a grid of 12 seen from above, racing to the right, the visitor last on the inside row
const FIELD = 12;
const GRID = Array.from({ length: FIELD }, (_, i) => ({ x: 158 - Math.floor(i / 2) * 27 - (i % 2) * 12, y: i % 2 ? 31 : 11, angle: 0 }));
// Monaco: one car on a winding street with points to collect
const BEND = (Math.PI * 2.2) / 150;
const wave = (x: number) => 22 - 12 * Math.sin(x * BEND);
const headingAt = (x: number) => Math.round((Math.atan(-12 * BEND * Math.cos(x * BEND)) * 180) / Math.PI);
const ROAD = Array.from({ length: 31 }, (_, i) => `${i ? 'L' : 'M'}${i * 5} ${fixed(wave(i * 5))}`).join('');
const COINS = [44, 64, 84, 104, 124, 142].map((x) => ({ x, y: fixed(wave(x)) }));
const MONACO_CAR = { x: 16, y: fixed(wave(16)), angle: headingAt(16) };

const Arrow = () => (
  <svg viewBox='0 0 24 24' aria-hidden='true'>
    <path d='M7 17L17 7M9 7h8v8' />
  </svg>
);

/** A single seater from above, pointing right: wings at both ends, two axles of tyres, a tapered nose. */
const Car = ({ x, y, angle, you }: { x: number; y: number; angle: number; you?: boolean }) => (
  <g className={you ? 'game__car is-you' : 'game__car'} transform={`translate(${x} ${y}) rotate(${angle})`}>
    <rect className='game__tyres' x='-8' y='-5.5' width='4' height='11' rx='1.2' />
    <rect className='game__tyres' x='3' y='-5.5' width='3.6' height='11' rx='1.2' />
    <path className='game__body' d='M-11 -4h2v8h-2zM-9 -2.6h11L10 -1v2L2 2.6h-11zM8.6 -5h2v10h-2z' />
  </g>
);

const VegasGrid = () => (
  <svg className='game__art' viewBox='0 0 170 44' aria-hidden='true'>
    {GRID.map((c, i) => (
      <Car key={i} {...c} you={i === FIELD - 1} />
    ))}
  </svg>
);

const MonacoRun = () => (
  <svg className='game__art' viewBox='0 0 150 44' aria-hidden='true'>
    <path className='game__road' d={ROAD} />
    {COINS.map((c) => (
      <circle key={c.x} className='game__coin' cx={c.x} cy={c.y} r='3.6' />
    ))}
    <Car {...MONACO_CAR} you />
  </svg>
);

// the big email link above them is the one way to write; the header already reaches About and Automations
const BUTTONS = [
  { label: 'LinkedIn', href: link('LinkedIn'), track: 'contact_linkedin', away: true },
  { label: 'GitHub', href: link('GitHub'), track: 'contact_github', away: true },
  { label: 'Download CV', href: CV_HREF, track: 'contact_cv', download: true },
];

/** The way out: the two games side by side, then the email and three big buttons. */
const PitLane = () => (
  <>
    <section id='play' className='games' aria-labelledby='play-title'>
      <header className='fin-head'>
        <h2 id='play-title' className='fin-title'>
          Pick a <em>race</em>
        </h2>
        <p className='fin-note'>The lap above runs on your scroll. These two are the real games: you drive, brake and boost yourself.</p>
      </header>
      <ul className='games__pair'>
        {[VENUES.vegas, VENUES.monaco].map((v) => (
          <li key={v.id}>
            <a className={`game game--${v.id}`} href={v.page.path} data-track={`play_${v.id}`}>
              {v.id === 'vegas' ? <VegasGrid /> : <MonacoRun />}
              <span className='game__mode'>
                <span className='game__real'>Real race game</span>
                {v.mode === 'compete' ? 'Race day' : 'Qualifying'}
              </span>
              <span className='game__title'>{v.title}</span>
              <span className='game__line'>{v.page.line}</span>
              <span className='game__go'>Play {v.title}</span>
            </a>
          </li>
        ))}
      </ul>
    </section>
    <section id='contact' className='contact' aria-labelledby='contact-title'>
      <h2 id='contact-title' className='contact__title'>
        Say <em>hello</em>
      </h2>
      <a className='contact__mail' href={`mailto:${PROFILE.email}`} data-track='contact_mail'>
        {PROFILE.email}
      </a>
      <ul className='contact__buttons'>
        {BUTTONS.map((b) => (
          <li key={b.label}>
            <a
              className='big-btn'
              href={b.href}
              data-track={b.track}
              download={b.download || undefined}
              target={b.away ? '_blank' : undefined}
              rel={b.away ? 'noopener noreferrer me' : undefined}
            >
              {b.label}
              <Arrow />
            </a>
          </li>
        ))}
      </ul>
    </section>
  </>
);

export default PitLane;
