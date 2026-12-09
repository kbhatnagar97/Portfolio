// The ten cursors of the crew: one job, one colour and one way of moving each. Read by the page render (the roster)
// and by the engine. a and b are the role's Fitts constants in ms, lean its largest tilt in degrees.
export const ROLES = [
  { id: 'layout', colour: '#FFC21A', job: 'draws the boxes', a: 90, b: 80, lean: 7 },
  { id: 'grid', colour: '#B36BFF', job: 'sets guides and spacing', a: 130, b: 100, lean: 3 },
  { id: 'type', colour: '#8FA2FF', job: 'sets the headings', a: 80, b: 85, lean: 8 },
  { id: 'copy', colour: '#F07FE0', job: 'writes the words', a: 150, b: 110, lean: 3 },
  { id: 'colour', colour: '#FF7A9C', job: 'drops in colour', a: 120, b: 95, lean: 6 },
  { id: 'media', colour: '#FF9A52', job: 'places the images', a: 110, b: 90, lean: 5 },
  { id: 'motion', colour: '#5CC8FF', job: 'adds the easing', a: 90, b: 80, lean: 9 },
  { id: 'access', colour: '#3FE0C5', job: 'checks focus and contrast', a: 140, b: 105, lean: 2 },
  { id: 'checks', colour: '#C6F03C', job: 'checks the numbers', a: 110, b: 90, lean: 5 },
  { id: 'ship', colour: '#2BD46A', job: 'ships each section', a: 90, b: 80, lean: 7 },
] as const;

export type IRole = (typeof ROLES)[number];
export type TRole = IRole['id'];
