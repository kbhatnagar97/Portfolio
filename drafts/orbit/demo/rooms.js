// every app gets its own room: ground, ink, accent, the machine's frame and its layout
export const ROOMS = {
  orbitalspace: { bg: '#07122B', ink: '#EAF2FF', acc: '#5FE08A', dark: 1, t: 'A' },
  hapnin: { bg: '#F6EFE6', ink: '#1E1712', acc: '#B8402A', t: 'B' },
  astrolenz: { bg: '#141033', ink: '#F4E9C8', acc: '#E9B949', dark: 1, t: 'C' },
  contextbridge: { bg: '#F2C230', ink: '#14110A', acc: '#14110A', t: 'B' },
  habit: { bg: '#2FD35B', ink: '#06210F', acc: '#FFFFFF', t: 'A' },
  videonote: { bg: '#2A0A0C', ink: '#FFE9E2', acc: '#FF6A55', dark: 1, t: 'C' },
  mitthu: { bg: '#D6247F', ink: '#FFF3E0', acc: '#12E0B0', dark: 1, t: 'B' },
  twocents: { bg: '#EBDDBE', ink: '#1C1A14', acc: '#D2452D', t: 'A' },
};
export const SPARE = [{ bg: '#0E2F44', ink: '#EAF6FF', acc: '#FFB703', dark: 1, t: 'A' }, { bg: '#F3D9C9', ink: '#22120B', acc: '#C2410C', t: 'B' }];
// how a machine leans when whole, how wide and tall it is whole and open, and its first angle
export const FORM = { orbitalspace: [0.3, 3.0, 2.7, 2.9, 6.3, -2.75], hapnin: [0.62, 3.0, 2.3, 2.9, 5.3, 0.6], astrolenz: [1.02, 2.9, 2.6, 2.9, 5.2, -0.5], contextbridge: [0.34, 3.5, 2.5, 4.1, 4.9, 0.42], habit: [0.86, 3.4, 2.5, 3.3, 4.9, -0.62], videonote: [0.92, 2.1, 2.1, 2.7, 4.6, 0.55], mitthu: [0.42, 2.3, 2.9, 2.7, 5.1, -0.42], twocents: [1.24, 2.3, 2.2, 2.6, 4.7, 0.3] };
