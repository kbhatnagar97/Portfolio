import { useEffect, useRef, type CSSProperties } from 'react';
import { drive, type ITrackPoint } from '../drive-stage';
import { tokenColor } from './groups';

const { track, tokens } = drive;
const round = (v: number) => Math.round(v * 10) / 10;
const scratch: ITrackPoint = { x: 0, y: 0, heading: 0 };

const DOTS = tokens.map((t) => {
  const { x, y } = track.atLane(t.at, t.lane, scratch);
  return { cx: round(x), cy: round(y), color: tokenColor(t), coin: t.skill === null };
});
const pose = ({ x, y, heading }: ITrackPoint) => `translate(${round(x)} ${round(y)}) rotate(${round((heading * 180) / Math.PI)})`;
const LINE = pose(track.line);
const GRID = pose(track.at(0, scratch));
// a token the car passed by more than this without catching it counts as missed
const MISS_AFTER = 0.004;

/** The lap from above: the road, the skills waiting in their lanes, the stretch already driven and the car. */
const TrackMap = () => {
  const driven = useRef<SVGPathElement>(null);
  const car = useRef<SVGGElement>(null);
  const dots = useRef<SVGGElement>(null);

  useEffect(() => {
    const marks = new Uint8Array(tokens.length); // 0 ahead, 1 caught, 2 missed
    const point: ITrackPoint = { x: 0, y: 0, heading: 0 };
    const draw = () => {
      const { progress, lane } = drive.state;
      driven.current?.setAttribute('stroke-dashoffset', String(1000 - track.driven(progress) * 1000));
      car.current?.setAttribute('transform', pose(track.atLane(progress, lane, point)));
      const children = dots.current?.children;
      if (!children) return;
      for (let i = 0; i < tokens.length; i++) {
        const t = tokens[i];
        const mark = t.caught ? 1 : progress > t.at + MISS_AFTER ? 2 : 0;
        if (mark === marks[i]) continue;
        marks[i] = mark;
        children[i].setAttribute('class', mark === 1 ? 'is-caught' : mark === 2 ? 'is-missed' : '');
      }
    };
    draw();
    return drive.subscribe(draw);
  }, []);

  return (
    <svg className='map' viewBox={`0 0 ${track.box.w} ${track.box.h}`} aria-hidden='true' focusable='false'>
      <path className='map__glow' d={track.path} />
      <path className='map__kerb' d={track.path} />
      <path className='map__road' d={track.path} />
      <path className='map__centre' d={track.path} />
      <path ref={driven} className='map__driven' d={track.path} pathLength={1000} strokeDasharray='1000 1000' strokeDashoffset={1000} />
      <g className='map__start' transform={LINE}>
        <rect x='-4' y='-16' width='8' height='32' />
        <path d='M-4 -16h4v8h-4zM0 -8h4v8h-4zM-4 0h4v8h-4zM0 8h4v8h-4z' />
      </g>
      <g ref={dots} className='map__tokens'>
        {DOTS.map((d, i) => (
          <circle key={i} cx={d.cx} cy={d.cy} r={d.coin ? 3.5 : 5.5} style={{ '--c': d.color } as CSSProperties} />
        ))}
      </g>
      <g ref={car} className='map__car' transform={GRID}>
        <g className='map__car-shape'>
          <circle className='map__car-glow' r='26' />
          <path className='map__car-body' d='M18 0 L-11 11 L-5 0 L-11 -11 Z' />
        </g>
      </g>
    </svg>
  );
};

export default TrackMap;
