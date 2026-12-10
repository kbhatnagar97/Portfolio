// The seven wheel buttons. The hero's legend links and the 3D caps both come from this list, so they always agree.

export type TWheelCode = 'BUILD' | 'BOOST' | 'START' | 'RADIO' | 'DATA' | 'DRIVER' | 'PIT';

export interface IWheelButton {
  readonly code: TWheelCode;
  /** Where the button goes, as the legend reads. */
  readonly label: string;
  /** The display's second line while the button is lit. */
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

// legend order: Work, Automations, Race and Contact fill the first column, the rest the second
export const WHEEL_BUTTONS: readonly IWheelButton[] = [
  { code: 'BUILD', label: 'Work', hint: 'Products built and shipped', href: '#work', track: 'hero_work', color: '#ffc21a', x: -36, y: -33, r: 6.4 },
  { code: 'BOOST', label: 'Automations', hint: 'Bots that run on their own', href: '/automations/', track: 'hero_automations', color: '#ff3048', x: 36, y: -33, r: 6.4 },
  { code: 'START', label: 'Race', hint: 'Pass a rival, win a certificate', href: '/race/', track: 'hero_race', color: '#1fd16a', x: 78, y: 36, r: 7.6 },
  { code: 'RADIO', label: 'Contact', hint: 'Email, LinkedIn or GitHub', href: '#contact', track: 'hero_contact', color: '#2f7dff', x: -78, y: 36, r: 6.4 },
  { code: 'DATA', label: 'Case studies', hint: 'Problems, numbers, results', href: '#case-studies', track: 'hero_case_studies', color: '#a46bff', x: 0, y: -34, r: 6.4 },
  { code: 'DRIVER', label: 'About', hint: 'Who is behind the wheel', href: '/about/', track: 'hero_about', color: '#f4f1ea', x: -82, y: 8, r: 6.4 },
  { code: 'PIT', label: 'Pit crew', hint: 'Ten cursors build a page', href: '/crew/', track: 'hero_crew', color: '#ff8a1f', x: 82, y: 8, r: 6.4 },
];

/** The button that plays the dive into the display before it navigates. */
export const DIVE_CODE: TWheelCode = 'START';
