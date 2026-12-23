import { useEffect, useRef, useState } from 'react';
import credentials from '../../content/credentials.json';
import { PROFILE } from '../../site/data';
import ApartPanel, { type IApartPart, type IApartStep } from '../apart/Panel';
import { usePinned } from '../apart/usePinned';
import { carStepAt } from './moves';
import type { ICarStage } from './stage';
import './car.scss';

// The career told by the car, front to back: each group of parts stands for a part of it. School, awards and their dates
// come from the content files; the lines are written here. A name on a part is for the eye only, so whatever it says is
// in the lines as well.
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const COUNTS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight'];
const monthOf = (yyyyMm: string) => `${MONTHS[Number(yyyyMm.slice(5, 7)) - 1]} ${yyyyMm.slice(0, 4)}`;
const SPOTS = credentials.filter((c) => c.title === 'Spot Award');
const [SCHOOL] = PROFILE.education;
const TYRES = ['tyreFL', 'tyreFR', 'tyreRL', 'tyreRR'] as const;

const STEPS: readonly IApartStep[] = [
  {
    id: 'start',
    layer: 'Where it started',
    title: 'From circuits to code',
    lines: [`Electronics at ${SCHOOL.institution}, ${SCHOOL.grade}.`, '5G research at Ericsson India.', 'Then from intern to full time engineer in 8 months.'],
    color: '#ffc21a',
  },
  {
    id: 'build',
    layer: 'What I build',
    title: 'Fast, and safe at speed',
    lines: ['Event check in cut from 8 minutes to 8 seconds, on a platform I built alone.', 'Pages that load 30 to 40% faster.', 'Sign in behind multi factor authentication.'],
    color: '#4aa8ff',
  },
  {
    id: 'lead',
    layer: 'How I lead',
    title: 'The engine of the team',
    lines: ['An AI pipeline that gives each engineer 4+ hours back, every day.', 'About twice the sprint velocity, about 60% less manual testing.', '200 engineers interviewed, 5+ mentored.'],
    color: '#ff3048',
  },
  {
    id: 'earned',
    layer: 'What it earned',
    title: `Four tyres, ${COUNTS[SPOTS.length] ?? SPOTS.length} Spot Awards`,
    lines: ['The latest for a bug the client’s own developers could not fix.', 'Honored for five years of service.', 'Promoted three times, from intern to Software Engineer III.'],
    color: '#2fd27a',
  },
];
const PARTS: readonly IApartPart[] = [
  { part: 'frontWing', name: `${SCHOOL.institution}, ${SCHOOL.grade}`, step: 0 },
  { part: 'nose', name: '5G research at Ericsson', step: 0 },
  { part: 'rearWing', name: 'Intern to engineer in 8 months', step: 0 },
  { part: 'halo', name: 'Multi factor sign in', step: 1 },
  { part: 'helmet', name: '8 minutes to 8 seconds', step: 1 },
  { part: 'chassis', name: '30 to 40% faster pages', step: 1 },
  { part: 'battery', name: '5+ engineers mentored', step: 2 },
  { part: 'engine', name: '4+ hours back, every day', step: 2 },
  { part: 'turbo', name: 'About 2x sprint velocity', step: 2 },
  { part: 'gearbox', name: 'About 60% less manual testing', step: 2 },
  { part: 'radiator', name: '200 interviewed', step: 2 },
  ...SPOTS.slice(-TYRES.length).map((award, i) => ({ part: TYRES[i], name: `Spot Award, ${monthOf(award.date)}`, step: 3 })),
  { part: 'floor', name: 'Five years of service', step: 3 },
];
const NEAR = '120% 0px'; // builds this far ahead of the section, and lets the GPU go once it is this far behind

/** What I have done so far, a piece of the race car at a time: the scroll takes it apart and puts it back together. */
const CarApart = () => {
  const pin = useRef<HTMLDivElement>(null);
  const section = useRef<HTMLElement>(null);
  const host = useRef<HTMLDivElement>(null);
  const stage = useRef<ICarStage | null>(null);
  const share = useRef(0);
  const [step, setStep] = useState(-1);

  usePinned(pin, section, (p) => {
    share.current = p;
    setStep(carStepAt(p));
    stage.current?.apart(p);
  });

  useEffect(() => {
    const track = pin.current;
    const root = section.current;
    const el = host.current;
    const saveData = (navigator as { connection?: { saveData?: boolean } }).connection?.saveData;
    if (!track || !root || !el || saveData || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let near = false;
    let loading = false;
    const drop = () => {
      stage.current?.dispose();
      stage.current = null;
    };
    const build = async () => {
      if (loading || stage.current) return;
      loading = true;
      try {
        const [{ mountCar }, { calloutsIn }] = await Promise.all([import('./stage'), import('../apart/callouts')]);
        const built = await mountCar({ host: el, callouts: calloutsIn(root), share: () => share.current });
        stage.current = built;
        built?.apart(share.current);
        if (!near) drop();
      } catch (error) {
        // the still under the stage stays, and the steps read on beside it
        if (import.meta.env.DEV) console.warn('[car]', error);
      } finally {
        loading = false;
      }
    };
    const watch = new IntersectionObserver(
      ([entry]) => {
        near = entry.isIntersecting;
        if (near) void build();
        else if (!loading) drop();
      },
      { rootMargin: NEAR },
    );
    watch.observe(track);
    return () => {
      near = false;
      watch.disconnect();
      drop();
    };
  }, []);

  return (
    <div ref={pin} className='car-pin'>
      <section ref={section} id='car' className='car' aria-labelledby='car-title'>
        <div ref={host} className='car__view'>
          <picture>
            <source media='(max-aspect-ratio: 21/20)' srcSet='/car/parts-tall.webp' />
            <img className='car__still' src='/car/parts-wide.webp' width={1440} height={900} alt='' loading='lazy' decoding='async' />
          </picture>
        </div>
        <header className={`car__head${step >= 0 ? ' is-off' : ''}`}>
          <h2 id='car-title' className='fin-title'>
            What I am <em>made of</em>
          </h2>
          <p className='fin-note'>My career so far, one piece of the car at a time.</p>
        </header>
        <ApartPanel label='My career, piece by piece' steps={STEPS} parts={PARTS} step={step} />
      </section>
    </div>
  );
};

export default CarApart;
