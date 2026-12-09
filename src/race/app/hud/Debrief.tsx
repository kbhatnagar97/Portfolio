import { useEffect, useId, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import type { IBoardView, IDebriefView, IRaceActions } from '../../contracts';
import { Board } from './Board';
import { Button } from './Button';
import { Chip } from './Chip';
import { COPY, DEBRIEF_MOUNT_ID, fill, RIVALS } from './copy';
import { points, signed, tenths } from './format';
import { PositionChart } from './PositionChart';
import { TrackMap } from './TrackMap';

const D = COPY.debrief;
const RIVAL_BY_ANCHOR = new Map(RIVALS.map((rival) => [rival.chapter.anchor, rival]));

interface IDebriefProps {
  readonly view: IDebriefView;
  readonly board: IBoardView;
  readonly calm: boolean;
  readonly actions: IRaceActions;
}

type TActions = { readonly actions: IRaceActions };

/** A link to a chapter's dossier section that glides there through the race's own scroll handling. */
const ChapterLink = ({ anchor, actions, children }: TActions & { readonly anchor: string; readonly children: ReactNode }) => (
  <a
    className='hud-link'
    href={`#${anchor}`}
    onClick={(event) => {
      event.preventDefault();
      actions.openChapter(anchor);
    }}
  >
    {children}
  </a>
);

const Tile = ({ title, className = '', children }: { readonly title: string; readonly className?: string; readonly children: ReactNode }) => {
  const id = useId();
  return (
    <section className={`hud-tile ${className}`} aria-labelledby={id}>
      <h3 id={id} className='hud-tile__title'>
        {title}
      </h3>
      {children}
    </section>
  );
};

/** Place, time, gap, places gained and points, then the one next goal and the two actions. */
const Result = ({ view, actions }: TActions & { readonly view: IDebriefView }) => {
  const id = useId();
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(timer);
  }, [copied]);
  const owner = view.devOwnerRace;
  const best = view.isBest ? D.best : view.bestTime && fill(D.bestTime, { time: view.bestTime });
  return (
    <section className='hud-tile hud-result' aria-labelledby={id}>
      <h3 id={id} className='hud-result__place'>
        {view.title}
      </h3>
      <dl className='hud-facts'>
        <div>
          <dt>{D.raceTime}</dt>
          <dd>{view.raceTime}</dd>
        </div>
        <div>
          <dt>{D.gap}</dt>
          <dd>{view.gap ?? D.won}</dd>
        </div>
        <div>
          <dt>{D.gained}</dt>
          <dd>{signed(view.gained)}</dd>
        </div>
        <div className='hud-result__points'>
          <dt>{D.points}</dt>
          <dd>{points(view.points)}</dd>
        </div>
      </dl>
      {best && <p className={view.isBest ? 'hud-tag hud-tag--accent' : 'hud-tag'}>{best}</p>}
      {view.autodrive && <p className='hud-note'>{D.autodrive}</p>}
      {view.nextGoal && (
        <p className='hud-result__goal'>
          <strong>{D.goal}</strong> {view.nextGoal}
        </p>
      )}
      <div className='hud-actions'>
        <Button className='hud-button hud-button--go' onClick={actions.restart}>
          {D.again}
        </Button>
        <Button
          onClick={() => {
            actions.copyResult();
            setCopied(true);
          }}
        >
          {copied ? D.copied : D.copy}
        </Button>
        {owner && (
          <Button className='hud-link' onClick={() => void navigator.clipboard.writeText(owner)}>
            {D.devCopy}
          </Button>
        )}
      </div>
    </section>
  );
};

const Classification = ({ view, actions }: TActions & { readonly view: IDebriefView }) => (
  <Tile title={D.classification}>
    <table className='hud-table'>
      <thead>
        <tr>
          <th scope='col'>{D.place}</th>
          <th scope='col'>{D.car}</th>
          <th scope='col'>{D.gapShort}</th>
          <th scope='col'>
            <span className='hud-sr'>{D.chapter}</span>
          </th>
        </tr>
      </thead>
      <tbody>
        {view.classification.map((row) => (
          <tr key={row.car} data-you={row.you || undefined}>
            <td>{row.position}</td>
            <td>
              <span className='hud-car'>
                <Chip number={row.number} colour={row.colour} />
                {row.code && <b className='hud-code'>{row.code}</b>}
                {row.short}
                {row.passed && <span className='hud-tag'>{D.passed}</span>}
              </span>
            </td>
            <td>{row.gap}</td>
            <td>
              {row.anchor && (
                <ChapterLink anchor={row.anchor} actions={actions}>
                  {D.read}
                  <span className='hud-sr'> {row.short}</span>
                </ChapterLink>
              )}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  </Tile>
);

const Overtakes = ({ view }: { readonly view: IDebriefView }) => (
  <Tile title={D.overtakes}>
    {view.overtakes.length === 0 ? (
      <p className='hud-note'>{D.none}</p>
    ) : (
      <ol className='hud-passes'>
        {view.overtakes.map((pass) => (
          <li key={`${pass.number}${pass.at}`}>
            <span className='hud-car'>
              <Chip number={pass.number} colour={pass.colour} />
              <b className='hud-code'>{pass.code}</b>
              {pass.rival}
            </span>
            <b className='hud-passes__points'>{signed(pass.points)}</b>
            <span className='hud-passes__meta'>
              {pass.where} · {pass.at}
              {pass.clean && <span className='hud-tag'>{D.clean}</span>}
              {pass.late && <span className='hud-tag'>{D.late}</span>}
              {pass.tow && <span className='hud-tag'>{D.tow}</span>}
            </span>
          </li>
        ))}
      </ol>
    )}
  </Tile>
);

const Points = ({ view }: { readonly view: IDebriefView }) => (
  <Tile title={D.points}>
    <dl className='hud-lines'>
      {view.pointsLines.map((line) => (
        <div key={line.label}>
          <dt>{line.label}</dt>
          <dd>{signed(line.points)}</dd>
        </div>
      ))}
      <div className='hud-lines__total'>
        <dt>{D.total}</dt>
        <dd>{points(view.points)}</dd>
      </div>
    </dl>
  </Tile>
);

const Numbers = ({ view }: { readonly view: IDebriefView }) => (
  <Tile title={D.numbers}>
    <ol className='hud-sectors' aria-label={D.sectors}>
      {view.sectors.map((tile) => (
        <li key={tile.name} data-state={tile.state}>
          <span>{tile.name}</span>
          <b>{tile.split}</b>
          {tile.letter && <i>{tile.letter}</i>}
        </li>
      ))}
    </ol>
    <dl className='hud-facts hud-facts--grid'>
      <div>
        <dt>{D.top}</dt>
        <dd>{fill(D.kmh, { n: view.topKmh })}</dd>
      </div>
      <div>
        <dt>{D.avg}</dt>
        <dd>{fill(D.kmh, { n: view.avgKmh })}</dd>
      </div>
      {view.reaction && (
        <div>
          <dt>{D.reaction}</dt>
          <dd>{view.reaction}</dd>
        </div>
      )}
      <div>
        <dt>{D.contacts}</dt>
        <dd>{view.contacts}</dd>
      </div>
      <div>
        <dt>{D.towS}</dt>
        <dd>{fill(D.seconds, { n: tenths(view.towS) })}</dd>
      </div>
      <div>
        <dt>{D.boostS}</dt>
        <dd>{fill(D.seconds, { n: tenths(view.boostS) })}</dd>
      </div>
    </dl>
  </Tile>
);

const Chapters = ({ view, actions }: TActions & { readonly view: IDebriefView }) => (
  <Tile title={D.chapters} className='hud-debrief__full'>
    <p className='hud-note'>{fill(D.count, { n: view.chapters.filter((chapter) => chapter.reached).length, total: view.chapters.length })}</p>
    <ol className='hud-chapters'>
      {view.chapters.map((chapter) => {
        const rival = RIVAL_BY_ANCHOR.get(chapter.anchor);
        return (
          <li key={chapter.anchor} data-reached={chapter.reached || undefined}>
            <ChapterLink anchor={chapter.anchor} actions={actions}>
              {rival && <Chip number={rival.number} colour={rival.livery.base} ghost={!chapter.reached} />}
              <span className='hud-chapters__text'>
                <span className='hud-chapters__title'>{chapter.title}</span>
                <small>{chapter.years}</small>
              </span>
              {chapter.reached && <span className='hud-sr'> {D.passed}</span>}
            </ChapterLink>
          </li>
        );
      })}
    </ol>
  </Tile>
);

/** The whole debrief: the result, then tiles in pairs of a kind (two lists, two pictures, two sets of numbers), then the board. */
const Debrief = ({ view, board, calm, actions }: IDebriefProps) => {
  const count = view.map.points.length / 2;
  const sectors = count > 0 ? view.sectors.map((sector, i) => ({ at01: view.map.sectorStarts[i] / count, name: sector.name })) : [];
  const from = view.positions[0] ?? view.position + view.gained;
  return (
    <div className='hud-debrief' data-calm={calm || undefined}>
      <Result view={view} actions={actions} />
      <Classification view={view} actions={actions} />
      <Overtakes view={view} />
      <Tile title={D.chart}>
        <PositionChart
          positions={view.positions}
          field={view.fieldSize}
          sectors={sectors}
          label={fill(D.chartLabel, { from, to: view.position, n: view.overtakes.length })}
        />
      </Tile>
      <Tile title={D.map}>
        <TrackMap map={view.map} />
      </Tile>
      <Points view={view} />
      <Numbers view={view} />
      <Tile title={D.realRace} className='hud-debrief__full'>
        {view.realRace.map((line) => (
          <p key={line} className='hud-note'>
            {line}
          </p>
        ))}
      </Tile>
      <Chapters view={view} actions={actions} />
      <Board board={board} actions={actions} />
    </div>
  );
};

/** Renders into the prerendered #race-debrief section, which mount shows while a debrief exists. */
export const DebriefPortal = (props: IDebriefProps) => {
  const [node] = useState(() => document.getElementById(DEBRIEF_MOUNT_ID));
  return node ? createPortal(<Debrief key={props.view.id} {...props} />, node) : null;
};
