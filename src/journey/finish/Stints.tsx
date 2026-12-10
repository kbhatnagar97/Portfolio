import { ROLES } from '../../site/data';
import DotMatrix from '../ui/DotMatrix';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const TIMES = ['never', 'once', 'twice', 'three times', 'four times', 'five times'];

/** 'Feb 2022' as a month count, so two of them subtract to the months between. */
const monthOf = (label: string) => {
  const [m, y] = label.split(' ');
  const i = MONTHS.indexOf(m);
  if (i < 0 || !Number(y)) throw new Error(`stints: cannot read the month "${label}" in professional.json`);
  return Number(y) * 12 + i;
};

interface IStint {
  readonly role: string;
  readonly tag?: string;
  readonly from: string;
  readonly to: string;
  readonly months: number;
}

const stint = (role: string, from: string, to: string, tag?: string): IStint => ({ role, tag, from, to, months: monthOf(to) - monthOf(from) });

const spans = ROLES.map((r) => {
  const [from, to] = r.DURATION.split(' to ');
  return { role: r.POSITION, from, to, lead: 'LEAD_FROM' in r ? r.LEAD_FROM : undefined };
});
const CURRENT = spans.find((s) => s.to === 'Present');
const INTERN = spans.find((s) => s.role === 'Intern');
// every finished stint after the internship, the tech lead years as their own, ranked by months
const STINTS = spans
  .filter((s) => s !== CURRENT && s !== INTERN)
  .flatMap((s) => (s.lead ? [stint(s.role, s.lead, s.to, 'Tech lead'), stint(s.role, s.from, s.lead)] : [stint(s.role, s.from, s.to)]))
  .sort((a, b) => b.months - a.months)
  .slice(0, 3);

const started = INTERN ? `${MONTH_NAMES[monthOf(INTERN.from) % 12]} ${INTERN.from.split(' ')[1]}` : null;
const NOTE = started ? `Intern in ${started}, promoted ${TIMES[spans.length - 1] ?? `${spans.length - 1} times`} since.` : null;

/** The finished roles ranked like a podium by months, each on a timing screen, with the current role flagged above. */
const Stints = () => (
  <section id='stints' className='stints' aria-labelledby='stints-title'>
    <header className='fin-head'>
      <h2 id='stints-title' className='fin-title'>
        Career <em>stints</em>
      </h2>
      {NOTE && <p className='fin-note'>{NOTE}</p>}
    </header>
    {CURRENT && (
      <p className='stints__now'>
        <span className='stints__flag'>Now</span>
        <span className='stints__current'>{CURRENT.role}</span>
        <span className='stints__since'>since {CURRENT.from}</span>
      </p>
    )}
    <ol className='stints__podium'>
      {STINTS.map((s, i) => (
        <li key={`${s.role} ${s.from}`} className='stint' data-place={i + 1}>
          <p className='stint__role'>
            {s.role}
            {s.tag && <span className='stint__tag'>{s.tag}</span>}
          </p>
          <p className='stint__months'>
            <DotMatrix className='stint__count' text={String(s.months)} label={`${s.months} months`} />
            <span aria-hidden='true'>months</span>
          </p>
          <p className='stint__dates'>
            {s.from} to {s.to}
          </p>
          <div className='stint__step'>
            <DotMatrix className='stint__place' text={`P${i + 1}`} />
          </div>
        </li>
      ))}
    </ol>
  </section>
);

export default Stints;
