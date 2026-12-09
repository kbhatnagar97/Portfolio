import { useId } from 'react';
import type { IChapterCard, IRaceActions } from '../../contracts';
import { Chip } from './Chip';
import { COPY } from './copy';

/** A chapter the visitor just passed, sliding in on the right; a newer pass replaces it, the game expires it. */
export const ChapterCard = ({ card, actions }: { readonly card: IChapterCard; readonly actions: IRaceActions }) => {
  const id = useId();
  // a role chapter's one item is the role itself, which the title already says
  const items = card.items.filter((title) => title !== card.title);
  return (
    <article key={card.id} className='hud-chapter hud-box' aria-labelledby={`${id}title`}>
      <p className='hud-chapter__kicker'>
        <span className='hud-chapter__place'>{card.position}</span>
        <Chip number={card.number} colour={card.colour} />
        <b className='hud-code'>{card.code}</b>
        <span className={card.fresh ? 'hud-tag hud-tag--accent' : 'hud-tag'}>{card.fresh ? COPY.card.fresh : COPY.card.passed}</span>
      </p>
      <h2 id={`${id}title`} className='hud-chapter__title'>
        {card.title}
      </h2>
      <p className='hud-chapter__years'>{card.years}</p>
      <p className='hud-chapter__line'>{card.line}</p>
      {items.length > 0 && (
        <ul className='hud-chapter__items'>
          {items.map((title) => (
            <li key={title}>{title}</li>
          ))}
        </ul>
      )}
      <a
        className='hud-link'
        href={`#${card.anchor}`}
        data-hud
        onClick={(event) => {
          event.preventDefault();
          actions.openChapter(card.anchor);
        }}
      >
        {COPY.card.read}
      </a>
    </article>
  );
};
