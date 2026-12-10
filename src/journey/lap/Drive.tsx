import { useEffect, useRef, type RefObject } from 'react';
import { FAN_MADE } from '../../race/venues/info';
import { attachHaptics } from '../drive/haptics';
import { drive, type IDriveStage } from '../drive-stage';
import Flag from './Flag';
import Hud from './Hud';
import LapCards from './LapCards';
import Lights from './Lights';
import RoadAhead from './RoadAhead';
import TrackMap from './TrackMap';
import { useDriveFrame } from './useDrive';
import './lap.scss';

type TMountView = (host: HTMLElement, stage: IDriveStage) => Promise<(() => void) | null>;
// the drive lane's 3D view, once its file exists; until then, and wherever it resolves null, the 2D stage is the lap
const VIEWS = import.meta.glob<TMountView>('../drive/mount.ts', { import: 'mountDriveView' });

/** Mounts the 3D view after the page has loaded and the lap is near, never on Save Data. */
const useDriveView = (section: RefObject<HTMLElement | null>, host: RefObject<HTMLElement | null>) => {
  useEffect(() => {
    const load = Object.values(VIEWS)[0];
    const sec = section.current;
    const el = host.current;
    const saveData = (navigator as { connection?: { saveData?: boolean } }).connection?.saveData;
    if (!load || !sec || !el || saveData) return;
    let detach: (() => void) | null = null;
    let gone = false;
    const near = new IntersectionObserver(
      ([e]) => {
        if (!e.isIntersecting) return;
        near.disconnect();
        const idle = window.requestIdleCallback ?? ((cb: () => void) => window.setTimeout(cb, 200));
        idle(() => {
          load()
            .then((mount) => mount(el, drive))
            .then((stop) => {
              if (gone) stop?.();
              else detach = stop;
            })
            .catch(() => undefined);
        });
      },
      { rootMargin: '100% 0px' },
    );
    const watch = () => near.observe(sec);
    if (document.readyState === 'complete') watch();
    else addEventListener('load', watch, { once: true });
    return () => {
      gone = true;
      near.disconnect();
      removeEventListener('load', watch);
      detach?.();
    };
  }, [section, host]);
};

/** The lap: a pinned stage that scroll drives, with the lights, the HUD, the cards and the flag at the end. */
const Drive = () => {
  const section = useRef<HTMLElement>(null);
  const road = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const view = useRef<HTMLDivElement>(null);
  // the view zooms from the grid into the drive at lights out, or as soon as the car rolls
  const rolling = useDriveFrame((s) => s.lights === 'done' || s.progress > 0.01, false);

  useEffect(() => {
    if (!section.current || !road.current || !stage.current) return;
    const detach = drive.attach({ section: section.current, road: road.current, stage: stage.current });
    const quiet = attachHaptics(drive);
    return () => {
      detach();
      quiet();
    };
  }, []);
  useDriveView(section, view);

  return (
    <section id='drive' ref={section} className='lap' aria-labelledby='lap-title'>
      <div ref={stage} className={`lap__stage${rolling ? ' is-rolling' : ''}`}>
        <div className='lap__scene'>
          <div ref={view} className='lap__view' data-drive-view='' />
          <TrackMap />
        </div>
        <h2 id='lap-title' className='sr-only'>
          The lap: scroll to drive through the career and collect every skill, arrow keys steer into the gold coins
        </h2>
        <Hud />
        <RoadAhead />
        <LapCards />
        <p className='lap__fan'>{FAN_MADE}</p>
        <Lights />
      </div>
      <div ref={road} className='lap__road' aria-hidden='true' />
      <Flag />
    </section>
  );
};

export default Drive;
