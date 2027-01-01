import { useEffect, useState, type MouseEvent } from 'react';
import { openReport, REPORT } from '../../../home/lib/report.js';
import { SITE_NAV } from '../../html/nav';
import { JOURNEY_PAGE } from '../meta';
import { PROFILE } from '../../site/data';
import { lockScroll, plainClick, scrollToHash } from '../scroll';

// this page has the same sections the site's links name on the home, and Play is its own games section, so here they
// are plain anchors
const LINKS = SITE_NAV.map((l) => ({ label: l.label, href: l.href === JOURNEY_PAGE.path ? '#play' : l.href.replace(/^\/#/, '#') }));
const ANCHORS = LINKS.filter((l) => l.href.startsWith('#'));

/** The journey's header: the monogram back to the home, the site's links, and a sheet on small screens. */
const Nav = () => {
  const [active, setActive] = useState('');
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const io = new IntersectionObserver((entries) => entries.forEach((e) => e.isIntersecting && setActive(`#${e.target.id}`)), { rootMargin: '-45% 0px -50% 0px' });
    ANCHORS.forEach((l) => {
      const el = document.querySelector(l.href);
      if (el) io.observe(el);
    });
    const onScroll = () => {
      setScrolled(scrollY > 40);
      if (scrollY < innerHeight * 0.5) setActive('');
    };
    addEventListener('scroll', onScroll, { passive: true });
    onScroll();
    return () => {
      io.disconnect();
      removeEventListener('scroll', onScroll);
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    lockScroll(true);
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    addEventListener('keydown', onKey);
    return () => {
      lockScroll(false);
      removeEventListener('keydown', onKey);
    };
  }, [open]);

  const go = (e: MouseEvent<HTMLAnchorElement>, href: string) => {
    if (!href.startsWith('#') || !plainClick(e)) return;
    e.preventDefault();
    // unlock first: a locked page cannot scroll
    lockScroll(false);
    setOpen(false);
    void scrollToHash(href);
  };

  const links = LINKS.map((l) => (
    <a key={l.href} href={l.href} onClick={(e) => go(e, l.href)} className={active === l.href ? 'is-active' : undefined} aria-current={active === l.href ? 'true' : undefined}>
      {l.label}
    </a>
  ));

  return (
    <header className={`nav${scrolled ? ' nav--scrolled' : ''}${open ? ' nav--open' : ''}`}>
      <a href='/' className='nav__mark' aria-label={`${PROFILE.name}, home`}>
        <span className='nav__logo' aria-hidden='true'>
          KB
        </span>
        <span className='nav__name'>{PROFILE.name}</span>
      </a>
      <nav className='nav__links' aria-label='Site'>
        {links}
      </nav>
      <button type='button' className='nav__menu' aria-expanded={open} aria-controls='nav-sheet' onClick={() => setOpen((o) => !o)}>
        <span className='sr-only'>{open ? 'Close menu' : 'Open menu'}</span>
        <span aria-hidden='true' />
        <span aria-hidden='true' />
      </button>
      <div id='nav-sheet' className='nav__sheet' hidden={!open}>
        {links}
        <a href={`mailto:${PROFILE.email}`} className='nav__sheet-mail'>
          {PROFILE.email}
        </a>
        <button type='button' className='nav__sheet-report' onClick={openReport}>
          {REPORT}
        </button>
      </div>
    </header>
  );
};

export default Nav;
