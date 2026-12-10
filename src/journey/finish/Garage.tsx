import type { CSSProperties } from 'react';
import cards from 'virtual:case-cards';
import { PROJECTS, storyLink } from '../../site/data';

const LIVE = PROJECTS.filter((p) => p.live && p.poster);
const CASE_SLUGS = new Set(cards.map((c) => c.slug));
// a product with a case study shows once, as its case study
const PRODUCT_TILES = LIVE.filter((p) => !CASE_SLUGS.has(p.slug));

/** The work, as posters: the live products open their story here, the case studies are pages of their own. */
const Garage = ({ onOpen }: { onOpen: (id: string) => void }) => (
  <section id='work' className='garage' aria-labelledby='work-title'>
    <header className='fin-head'>
      <h2 id='work-title' className='fin-title'>
        The <em>garage</em>
      </h2>
      <p className='fin-note'>
        {LIVE.length} products live on the web, {cards.length} case studies.
      </p>
    </header>
    <h3 className='garage__label'>Live products</h3>
    <ul className='garage__tiles'>
      {PRODUCT_TILES.map((p) => (
        <li key={p.id}>
          <a className='tile' {...storyLink(p, onOpen)} style={{ '--accent': p.accent } as CSSProperties} data-track={p.id}>
            <img src={p.poster} alt='' width={640} height={400} loading='lazy' decoding='async' />
            <span className='tile__name'>{p.name}</span>
            <span className='tile__meta'>{p.category}</span>
          </a>
        </li>
      ))}
    </ul>
    <h3 id='case-studies' className='garage__label'>
      Case studies
    </h3>
    <ul className='garage__tiles garage__tiles--cases'>
      {cards.map((c) => (
        <li key={c.slug}>
          <a className='tile' href={`/case-studies/${c.slug}/`} style={{ '--accent': c.accent } as CSSProperties} data-track={c.slug} data-track-type='case_study'>
            {c.poster.src && (
              <picture>
                {c.poster.webp && <source type='image/webp' srcSet={c.poster.webp} />}
                <img src={c.poster.src} width={c.poster.width} height={c.poster.height} alt='' loading='lazy' decoding='async' />
              </picture>
            )}
            <span className='tile__name'>{c.title}</span>
            <span className='tile__meta'>{c.industry}</span>
          </a>
        </li>
      ))}
      <li>
        <a className='tile tile--more' href='/case-studies/' data-track='all_case_studies'>
          <span className='tile__name'>All case studies</span>
        </a>
      </li>
    </ul>
  </section>
);

export default Garage;
