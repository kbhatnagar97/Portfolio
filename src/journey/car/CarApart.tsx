import { useEffect, useRef, useState } from 'react';
import ApartPanel, { type IApartPart, type IApartStep } from '../apart/Panel';
import { usePinned } from '../apart/usePinned';
import { carStepAt } from './moves';
import type { ICarStage } from './stage';
import './car.scss';

// what the parts are, in the order the scroll reaches them; the figures are the 2026 rules' own
const STEPS: readonly IApartStep[] = [
  { id: 'aero', layer: 'Wings and nose', title: 'It changes shape', lines: ['Both wings lie flat on the straights', 'and stand up again for the corners.'], color: '#ffc21a' },
  { id: 'cell', layer: 'Halo and cockpit', title: 'Built around one person', lines: ['A titanium halo over a carbon tub.', 'The wheel you just took apart sits in here.'], color: '#4aa8ff' },
  { id: 'power', layer: 'Power unit', title: 'Nearly half electric', lines: ['A 1.6 litre V6 turbo,', 'and a 350 kW motor driving the same crankshaft.'], color: '#ff3048' },
  { id: 'grip', layer: 'Tyres and floor', title: 'Four small patches of grip', lines: ['18 inch Pirellis hold it to the road,', 'and the floor pulls it down.'], color: '#2fd27a' },
];
const PARTS: readonly IApartPart[] = [
  { part: 'frontWing', name: 'Active front wing', step: 0 },
  { part: 'nose', name: 'Nose cone', step: 0 },
  { part: 'rearWing', name: 'Active rear wing', step: 0 },
  { part: 'halo', name: 'Halo', step: 1 },
  { part: 'helmet', name: 'Driver', step: 1 },
  { part: 'chassis', name: 'Carbon tub', step: 1 },
  { part: 'battery', name: 'Fuel cell and battery', step: 2 },
  { part: 'engine', name: 'V6', step: 2 },
  { part: 'turbo', name: 'Turbo', step: 2 },
  { part: 'gearbox', name: 'Gearbox', step: 2 },
  { part: 'radiator', name: 'Radiator', step: 2 },
  { part: 'tyre', name: 'Rear tyre', step: 3 },
  { part: 'floor', name: 'Floor', step: 3 },
];
const NEAR = '120% 0px'; // builds this far ahead of the section, and lets the GPU go once it is this far behind

/** The race car, taken to pieces by the scroll and put back together before the games. */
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
        const built = await mountCar({ host: el, callouts: calloutsIn(root) });
        stage.current = built;
        built?.apart(share.current);
        if (!near) drop();
      } catch (error) {
        // the still behind the stage stays, and the steps read on without it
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
        <div ref={host} className='car__view' />
        <header className={`car__head${step >= 0 ? ' is-off' : ''}`}>
          <h2 id='car-title' className='fin-title'>
            Under the <em>skin</em>
          </h2>
          <p className='fin-note'>The car you are about to race, piece by piece.</p>
        </header>
        <ApartPanel label='The car, piece by piece' steps={STEPS} parts={PARTS} step={step} />
      </section>
    </div>
  );
};

export default CarApart;
