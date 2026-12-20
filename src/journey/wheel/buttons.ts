// The seven wheel buttons. The 3D caps and their DOM twins (focusable links over the caps) both come from this list, so
// they always agree.
import { VENUES } from '../../race/venues/info';

export type TWheelCode = 'BUILD' | 'BOOST' | 'START' | 'RADIO' | 'DATA' | 'DRIVER' | 'PIT';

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
  /** Cap centre on the faceplate in millimetres, origin at the faceplate centre, y up. */
  readonly x: number;
  readonly y: number;
  /** Cap radius in millimetres. */
  readonly r: number;
}

// keyboard order: the row under the screen, then the side buttons top down, left before right
export const WHEEL_BUTTONS: readonly IWheelButton[] = [
  { code: 'BUILD', label: 'Work', hint: 'Products built and shipped', href: '#work', track: 'hero_work', color: '#ffc21a', x: -36, y: -33, r: 6.4 },
  { code: 'DATA', label: 'Case studies', hint: 'Problems, numbers, results', href: '#case-studies', track: 'hero_case_studies', color: '#a46bff', x: 0, y: -34, r: 6.4 },
  { code: 'BOOST', label: 'Automations', hint: 'Bots that run on their own', href: '/automations/', track: 'hero_automations', color: '#ff3048', x: 36, y: -33, r: 6.4 },
  { code: 'DRIVER', label: 'About', hint: 'Who is behind the wheel', href: '/about/', track: 'hero_about', color: '#f4f1ea', x: -82, y: 8, r: 6.4 },
  { code: 'PIT', label: 'Pit stop', hint: 'Skills, four tyres of them', href: '#pit', track: 'hero_pit', color: '#ff8a1f', x: 82, y: 8, r: 6.4 },
  { code: 'RADIO', label: 'Contact', hint: 'Email, LinkedIn or GitHub', href: '#contact', track: 'hero_contact', color: '#2f7dff', x: -78, y: 36, r: 6.4 },
  { code: 'START', label: 'Las Vegas', hint: 'The real race game, start last of 12', href: VENUES.vegas.page.path, track: 'hero_race', color: '#1fd16a', x: 78, y: 36, r: 7.6 },
];

/** The button that plays the dive into the display before it navigates. */
export const DIVE_CODE: TWheelCode = 'START';
