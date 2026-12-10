// The real Monaco trace (3327 m, points about 5 m apart, from the first Monaco game). centreline.json keeps it as second
// differences of centimetres, which gzip to under half the size of plain points; this decodes it once, exactly.
import type { IRealLap } from '../layout';
import encoded from './centreline.json';

const integrate = (steps: readonly number[]) => {
  let sum = 0;
  return steps.map((step) => (sum += step));
};

const xs = integrate(integrate(encoded.x));
const zs = integrate(integrate(encoded.z));

export const REAL_LAP: IRealLap = {
  length: encoded.length,
  points: xs.map((x, i) => [x / 100, zs[i] / 100]),
  line: integrate(encoded.line),
};
