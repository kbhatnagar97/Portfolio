// What each part of the journey sounds like. It is one piece of music from top to end: one key, one tempo, one round of chords.
// A chapter only chooses who plays and how much, so the music never has to change over, it just turns from one thing into the next.
export const BEAT = 60 / 84; // seconds
export const STEPS = 12; // to a bar: three beats of four
export const BARS_PER_CHORD = 2;

// D minor, slowly round. Notes are numbered as on a keyboard, 60 is the C in the middle
export const CHORDS = [
  { root: 38, notes: [62, 65, 69, 74] },
  { root: 34, notes: [62, 65, 70, 74] },
  { root: 41, notes: [60, 65, 69, 72] },
  { root: 36, notes: [60, 64, 67, 72] },
  { root: 43, notes: [62, 67, 70, 74] },
  { root: 38, notes: [62, 65, 69, 77] },
  { root: 34, notes: [58, 65, 70, 74] },
  { root: 45, notes: [57, 61, 64, 69] },
];

// play: which of the chord's notes sounds on which step, - is silence. voice: who plays it (see band.js). up: octaves above.
// beat: soft drums, x loud and . quiet. low: the bass. pad: the strings underneath. hum: the deep hum of space
export const PARTS = {
  hole: { voice: 'organ', play: '0---1---2---', up: 0, level: 0.55, pad: 0.6, hum: 1 },
  earth: { voice: 'organ', play: '0-1-2-3-2-1-', up: 0, level: 0.8, pad: 1, hum: 0.7, low: '0-----------' },
  hapnin: { voice: 'keys', play: '0--2--1--3--', up: 1, level: 0.7, pad: 0.4, low: '0-----0--0--', kick: 'x-----x-----', hat: '--.---.---.-' },
  astrolenz: { voice: 'bell', play: '0--1---2--3-', up: 1, level: 0.6, pad: 0.8, hum: 0.4 },
  contextbridge: { voice: 'pluck', play: '0-2-1-3-1-2-', up: 0, level: 0.8, pad: 0.4, low: '0-----0-----' },
  habit: { voice: 'wood', play: '0-1-2-0-1-3-', up: 1, level: 0.9, pad: 0.2, low: '0--0--0--0--', kick: 'x--x--x--x--', hat: '.-..-..-..-.' },
  videonote: { voice: 'keys', play: '0-----2--1--', up: 0, level: 0.8, pad: 0.7, low: '0-----------' },
  mitthu: { voice: 'wood', play: '0-12--3-21--', up: 1, level: 0.8, pad: 0.4, low: '0-----0-0---', hat: '--.--.--.--.' },
  twocents: { voice: 'bell', play: '0-----1---2-', up: 1, level: 0.7, pad: 0.4, low: '0---0---0---' },
  all: { voice: 'wood', play: '012321012321', up: 0, level: 0.6, pad: 0.4, hum: 0.5, hat: '............' },
  robots: { voice: 'pluck', play: '0-0-1-0-2-0-', up: 0, level: 0.9, pad: 0.3, hum: 0.3, low: '0-0---0-0---', kick: 'x-----x--.--', hat: '--.---.---.-' },
  control: { voice: 'pluck', play: '0-1-0-2-0-3-', up: 1, level: 0.6, pad: 0.6, low: '0--0--0--0--', kick: 'x-----x-----' },
  cases: { voice: 'keys', play: '0--1--2--3--', up: 1, level: 0.7, pad: 0.5, low: '0-----0-----' },
  me: { voice: 'keys', play: '0-----1-----', up: 0, level: 0.9, pad: 1, hum: 0.3 },
  career: { voice: 'pluck', play: '0-1-2-3-2-1-', up: 0, level: 0.9, pad: 0.6, low: '0-0-0-0-0-0-', kick: 'x--x--x--x--', hat: '.-x.-x.-x.-x', engine: 1 },
  proof: { voice: 'bell', play: '0---2---1---', up: 1, level: 0.8, pad: 1, hum: 0.3 },
  takes: { voice: 'organ', play: '0-----2-----', up: 1, level: 0.6, pad: 0.9, hum: 0.5 },
  end: { voice: 'organ', play: '0-1-2-3-2-1-', up: 0, level: 0.8, pad: 1, hum: 1, low: '0-----------' },
};
