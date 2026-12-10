import { PROFILE } from '../../site/data';

/** The checkered band that closes the page. */
const Footer = () => (
  <footer className='finish'>
    <div className='finish__band' aria-hidden='true' />
    <p>
      © {new Date().getFullYear()} {PROFILE.name}, {PROFILE.location}
    </p>
    <a href='/privacy/'>Privacy</a>
  </footer>
);

export default Footer;
