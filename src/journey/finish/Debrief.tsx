import { useEffect, useRef, type MouseEvent } from 'react';
import { BINS, drive, HUD_KMH, type ITrackPoint } from '../drive-stage';
import { lapClock, seconds } from '../lap/format';
import { useDriveFrame, useDriveMoment } from '../lap/useDrive';
import { plainClick, scrollToHash } from '../scroll';
import DotMatrix from '../ui/DotMatrix';

const SLOW = '#4aa8ff';
const QUICK = '#ffc21a';
const FLAT_OUT = '#ff3048';
const speedColor = (kmh: number) => (kmh < 160 ? SLOW : kmh < 270 ? QUICK : FLAT_OUT);

/** Sizes a canvas to its box at the screen's density and returns a context in CSS pixels. */
const fit = (canvas: HTMLCanvasElement) => {
  const dpr = Math.min(devicePixelRatio || 1, 2);
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  const ctx = canvas.getContext('2d');
  ctx?.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { ctx, w, h };
};

const a: ITrackPoint = { x: 0, y: 0, heading: 0 };
const b: ITrackPoint = { x: 0, y: 0, heading: 0 };

/** The visitor's line around the map, coloured by speed. */
const drawLine = (canvas: HTMLCanvasElement) => {
  const { ctx, w, h } = fit(canvas);
  if (!ctx) return;
  const { track, telemetry } = drive;
  const k = Math.min(w / track.box.w, h / track.box.h);
  ctx.translate((w - track.box.w * k) / 2, (h - track.box.h * k) / 2);
  ctx.scale(k, k);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = 'rgb(160 182 235 / 0.16)';
  ctx.lineWidth = 30;
  ctx.stroke(new Path2D(track.path));
  ctx.lineWidth = 8;
  for (let i = 0; i < BINS - 1; i++) {
    if (!telemetry.seen[i] || !telemetry.seen[i + 1]) continue;
    track.atLane((i + 0.5) / BINS, telemetry.lane[i], a);
    track.atLane((i + 1.5) / BINS, telemetry.lane[i + 1], b);
    ctx.strokeStyle = speedColor(telemetry.speed[i]);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  }
};

/** Speed (yellow) and steering (blue) across the lap, left to right; gaps where the car was towed. */
const drawTrace = (canvas: HTMLCanvasElement) => {
  const { ctx, w, h } = fit(canvas);
  if (!ctx) return;
  const { telemetry } = drive;
  ctx.strokeStyle = 'rgb(160 182 235 / 0.14)';
  ctx.lineWidth = 1;
  for (let q = 1; q < 4; q++) {
    const y = Math.round((h * q) / 4) + 0.5;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
  }
  const plot = (value: (i: number) => number, color: string) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = 3;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    let pen = false;
    for (let i = 0; i < BINS; i++) {
      if (!telemetry.seen[i]) {
        pen = false;
        continue;
      }
      const x = ((i + 0.5) / BINS) * w;
      if (pen) ctx.lineTo(x, value(i));
      else ctx.moveTo(x, value(i));
      pen = true;
    }
    ctx.stroke();
  };
  plot((i) => h - 6 - (Math.min(HUD_KMH.top, telemetry.speed[i]) / HUD_KMH.top) * (h - 12), QUICK);
  plot((i) => h / 2 + telemetry.lane[i] * h * 0.3, SLOW);
};

interface IStat {
  readonly label: string;
  /** The number, on the dot matrix. */
  readonly value: string;
  /** Beside the number, smaller and lighter. */
  readonly unit?: string;
  /** A line under the number. */
  readonly note?: string;
  /** Nothing to show yet: the dots stay unlit. */
  readonly empty: boolean;
  /** Words in place of the number, for a stat this lap could not have. */
  readonly missed?: string;
  /** A personal best: the value reads purple, as on a timing screen. */
  readonly best?: boolean;
}

const Stat = ({ label, value, unit, note, empty, missed, best }: IStat) => (
  <li className={`stat${empty ? ' is-empty' : ''}${best ? ' is-best' : ''}`}>
    <span className='stat__label'>{label}</span>
    {missed ? (
      <p className='stat__missed'>{missed}</p>
    ) : (
      <p className='stat__figure'>
        <DotMatrix className='stat__value' text={value} label={empty ? `${label}: not set yet` : `${label}: ${value}${unit ? ` ${unit}` : ''}`} />
        {unit && (
          <span className='stat__unit' aria-hidden='true'>
            {unit}
          </span>
        )}
      </p>
    )}
    {note && <span className='stat__note'>{note}</span>}
  </li>
);

/** How the lap just driven compares with the best before it, for the line under the best lap. */
const deltaNote = (deltaMs: number | null) => {
  if (deltaMs === null) return undefined;
  return deltaMs < 0 ? `${seconds(-deltaMs)} s faster than before` : `this lap ${seconds(deltaMs)} s off`;
};

/** The visitor's own lap: the numbers, the line they drove and the trace, with a button to go again. */
const Debrief = () => {
  const line = useRef<HTMLCanvasElement>(null);
  const trace = useRef<HTMLCanvasElement>(null);
  const lap = useDriveMoment((s) => s.lapMs, null);
  const bestLap = useDriveMoment((s) => s.bestLapMs, null);
  const delta = useDriveMoment((s) => s.lapDeltaMs, null);
  const reaction = useDriveMoment((s) => s.reactionMs, null);
  const points = useDriveMoment((s) => s.points, 0);
  const bestCombo = useDriveMoment((s) => s.bestCombo, 1);
  const top = useDriveFrame((s) => Math.round(s.topSpeed), 0);
  // a lap driven by scrolling off the grid never took the lights, so it has no reaction time
  const noStart = lap !== null && reaction === null;

  useEffect(() => {
    const draw = () => {
      if (line.current) drawLine(line.current);
      if (trace.current) drawTrace(trace.current);
    };
    // the telemetry only changes while the lap is on screen, so drawing on arrival and on a reset is enough
    const sight = new IntersectionObserver(([e]) => e.isIntersecting && draw());
    const resize = new ResizeObserver(draw);
    const off = drive.onMoment((m) => (m.kind === 'reset' || m.kind === 'lap') && draw());
    if (line.current) {
      sight.observe(line.current);
      resize.observe(line.current);
    }
    return () => {
      sight.disconnect();
      resize.disconnect();
      off();
    };
  }, []);

  const again = (e: MouseEvent<HTMLAnchorElement>) => {
    if (!plainClick(e)) return;
    e.preventDefault();
    drive.reset();
    void scrollToHash('#drive').then(() => drive.arm());
  };

  return (
    <section id='debrief' className='debrief' aria-labelledby='debrief-title'>
      <header className='fin-head'>
        <h2 id='debrief-title' className='fin-title'>
          Your lap, <em>debriefed</em>
        </h2>
        <p className='fin-note'>{lap === null ? 'Drive the whole lap above and your numbers land here.' : 'Every number below is yours, from the lap you just drove.'}</p>
      </header>
      <ul className='debrief__stats'>
        <Stat label='Lap time' value={lap === null ? '0:00.000' : lapClock(lap)} empty={lap === null} />
        <Stat
          label='Best lap'
          value={bestLap === null ? '0:00.000' : lapClock(bestLap)}
          note={lap === null ? undefined : deltaNote(delta)}
          empty={bestLap === null}
          best={bestLap !== null}
        />
        <Stat
          label='Reaction'
          value={reaction === null ? '0.000' : seconds(reaction)}
          unit='s'
          empty={reaction === null}
          missed={noStart ? 'No start' : undefined}
          note={noStart ? 'Take the lights next lap to set one.' : undefined}
        />
        <Stat label='Top speed' value={String(top)} unit='km/h' empty={top === 0} />
        <Stat label='Points' value={String(points)} unit='pts' empty={points === 0} />
        <Stat label='Best combo' value={String(bestCombo)} unit='x' empty={bestCombo < 2} />
      </ul>
      <div className='debrief__charts'>
        <figure className='debrief__chart'>
          <canvas ref={line} className='debrief__line' aria-hidden='true' />
          <figcaption>
            Your line <i style={{ background: SLOW }} /> steady <i style={{ background: QUICK }} /> quick <i style={{ background: FLAT_OUT }} /> flat out
          </figcaption>
        </figure>
        <figure className='debrief__chart'>
          <canvas ref={trace} className='debrief__trace' aria-hidden='true' />
          <figcaption>
            Across the lap <i style={{ background: QUICK }} /> speed <i style={{ background: SLOW }} /> steering
          </figcaption>
        </figure>
      </div>
      <a className='big-btn big-btn--go' href='#drive' onClick={again} data-track='debrief_again'>
        Drive it again
      </a>
    </section>
  );
};

export default Debrief;
