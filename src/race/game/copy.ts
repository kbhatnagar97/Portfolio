// The game's own short lines: messages of four words or fewer, hints, the launch line, polite announcements and the
// share text. Built at 10 Hz or once at the finish, never inside a fixed step. No dashes, no emojis.
const thousands = (value: number) => Math.round(value).toLocaleString('en-US');

export const GAME_COPY = {
  overtake: (points: number) => `Overtake +${thousands(points)}`,
  lead: (points: number) => `Into the lead +${thousands(points)}`,
  retake: (position: number) => `Back to P${position}`,
  lost: (code: string) => `${code} gets by`,
  collect: (points: number, row: string) => `${row} row +${thousands(points)}`,
  combo: (combo: number) => `Combo x${combo}`,
  nearMiss: (points: number) => `Near miss +${thousands(points)}`,
  slipstream: (points: number) => `Slipstream +${thousands(points)}`,
  rewind: (left: number) => (left === 0 ? 'Last rewind used' : `Rewind, ${left} left`),
  perfectLaunch: 'Perfect launch',
  reaction: (seconds: string) => `Reaction ${seconds} s`,
  hintDesktop: 'Scroll or W to drive, mouse to steer',
  hintKeys: 'W to drive, A and D to steer',
  hintTouch: 'Hold to drive, slide to steer',
  hintBrake: 'Pro: S or scroll back to brake',
  hintBoostDesktop: 'Drive through the rings to boost',
  hintBoostTouch: 'Drive through the rings to boost',
  hintRewindDesktop: 'Backspace goes back 5 seconds',
  hintRewindTouch: 'Tap Rewind to go back 5 seconds',
  stopped: 'Scroll, hold the click or press W to drive',
  ready: 'Ready',
  announceLights: (lit: number) => `Lights ${lit} of 5`,
  announceGo: 'Lights out',
  announcePass: (driver: string, position: number) => `Passed ${driver}, now P${position}`,
  announceLost: (driver: string, position: number) => `${driver} passed you, now P${position}`,
  announceFinish: (place: string, time: string, points: number) => `${place} in ${time} with ${thousands(points)} points`,
  won: 'You won',
  points: (points: number) => `${thousands(points)} points`,
  place: (position: number, field: number) => `P${position} of ${field}`,
  share: (result: string, venue: string, time: string, points: number, url: string) =>
    `${result} in ${venue}, ${time}, ${thousands(points)} points. Race me at ${url}`,
} as const;
