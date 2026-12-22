// The ten round buttons of the real wheel, each carrying its real label and leading to the part of the site its job
// fits. The 3D caps and their DOM twins (focusable links over the caps) both come from this list, so they always agree.
import { VENUES } from '../../race/venues/info';
import { span, spot } from './model/layout';

export type TWheelCode = 'N' | 'PIT' | '-10' | '+1' | 'RADIO' | 'FAIL' | 'BB-' | 'BB+' | 'DRINK' | 'REV';

export interface IWheelButton {
  readonly code: TWheelCode;
  /** Where the button goes; the display's title (Saira caps subset) and the twin's link text. */
  readonly label: string;
  /** The display's second line and the tooltip's while the button is lit. */
  readonly hint: string;
  readonly href: string;
  /** The data-track id the analytics click listener reports. */
  readonly track: string;
  readonly color: string;
  /** Cap centre in millimetres from the wheel's centre, y up. */
  readonly x: number;
  readonly y: number;
  /** Cap radius in millimetres. */
  readonly r: number;
  /** The ink printed on the cap: none on the real wheel's plain yellow one. */
  readonly ink: string | null;
}

const cap = (px: number, py: number, r: number) => {
  const [x, y] = spot(px, py);
  return { x, y, r: span(r) };
};
const DARK = '#14161a';
const WHITE = '#ffffff';

// keyboard order: down the left side, then down the right
export const WHEEL_BUTTONS: readonly IWheelButton[] = [
  { code: 'N', label: 'Home', hint: 'Neutral: back to the main site', href: '/', track: 'hero_home', color: '#078035', ink: WHITE, ...cap(293, 198, 45) },
  { code: '-10', label: 'Career', hint: 'Back through the years', href: '#stints', track: 'hero_career', color: '#c4c7cd', ink: DARK, ...cap(423, 262, 37) },
  { code: 'RADIO', label: 'Contact', hint: 'Email, LinkedIn or GitHub', href: '#contact', track: 'hero_contact', color: '#b8060f', ink: WHITE, ...cap(493, 420, 32) },
  { code: 'BB-', label: 'Automations', hint: 'Bots that run on their own', href: '/automations/', track: 'hero_automations', color: '#8cc4ea', ink: DARK, ...cap(535, 638, 33) },
  { code: 'DRINK', label: 'Monaco', hint: 'Qualifying: one car, one lap', href: VENUES.monaco.page.path, track: 'hero_monaco', color: '#e0b200', ink: null, ...cap(537, 748, 33) },
  { code: 'PIT', label: 'Pit stop', hint: 'Skills, four tyres of them', href: '#pit', track: 'hero_pit', color: '#b8060f', ink: WHITE, ...cap(1490, 198, 45) },
  { code: '+1', label: 'About', hint: 'Who is behind the wheel', href: '/about/', track: 'hero_about', color: '#c4c7cd', ink: DARK, ...cap(1357, 262, 37) },
  { code: 'FAIL', label: 'Case studies', hint: 'Problems I took apart', href: '#case-studies', track: 'hero_case_studies', color: '#e07c00', ink: DARK, ...cap(1297, 420, 32) },
  { code: 'BB+', label: 'Work', hint: 'Products built and shipped', href: '#work', track: 'hero_work', color: '#8cc4ea', ink: DARK, ...cap(1270, 638, 33) },
  { code: 'REV', label: 'Las Vegas', hint: 'Race day: start last of 12', href: VENUES.vegas.page.path, track: 'hero_race', color: '#e0b200', ink: DARK, ...cap(1272, 746, 33) },
];

/** The button that plays the dive into the display before it navigates. */
export const DIVE_CODE: TWheelCode = 'REV';
