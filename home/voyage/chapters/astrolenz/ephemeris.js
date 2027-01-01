// Where the Sun, the Moon and five planets stand in the zodiac at a given moment, seen from the Earth.
// Low precision orbits with their largest corrections (after Paul Schlyter's method): good to a few minutes of arc for these decades.
// Astrolenz reads the sky the Indian way, against the stars, so the reading is the longitude along the Sun's path minus the Lahiri offset.
const RAD = Math.PI / 180, turn = (deg) => ((deg % 360) + 360) % 360;
const sin = (deg) => Math.sin(deg * RAD), cos = (deg) => Math.cos(deg * RAD);
const DAY = 86400000, EPOCH = Date.UTC(1999, 11, 31); // the orbits below are counted in days from here
const J2000 = Date.UTC(2000, 0, 1, 12), YEAR = 365.2425;
const LAHIRI_2000 = 23.853, LAHIRI_A_YEAR = 0.013969; // the stars have slid this far against the seasons, and slide on

export const SIGNS = ['Aries', 'Taurus', 'Gemini', 'Cancer', 'Leo', 'Virgo', 'Libra', 'Scorpio', 'Sagittarius', 'Capricorn', 'Aquarius', 'Pisces'];

// N: where the orbit crosses the Sun's path, i: its lean, w: where it comes nearest, a: size, e: how oval, M: how far round it is. Each [at the start, change a day]
const ORBITS = {
  sun: { N: [0, 0], i: [0, 0], w: [282.9404, 4.70935e-5], a: 1, e: [0.016709, -1.151e-9], M: [356.047, 0.9856002585] },
  moon: { N: [125.1228, -0.0529538083], i: [5.1454, 0], w: [318.0634, 0.1643573223], a: 60.2666, e: [0.0549, 0], M: [115.3654, 13.0649929509] },
  mercury: { N: [48.3313, 3.24587e-5], i: [7.0047, 5e-8], w: [29.1241, 1.01444e-5], a: 0.387098, e: [0.205635, 5.59e-10], M: [168.6562, 4.0923344368] },
  venus: { N: [76.6799, 2.4659e-5], i: [3.3946, 2.75e-8], w: [54.891, 1.38374e-5], a: 0.72333, e: [0.006773, -1.302e-9], M: [48.0052, 1.6021302244] },
  mars: { N: [49.5574, 2.11081e-5], i: [1.8497, -1.78e-8], w: [286.5016, 2.92961e-5], a: 1.523688, e: [0.093405, 2.516e-9], M: [18.6021, 0.5240207766] },
  jupiter: { N: [100.4542, 2.76854e-5], i: [1.303, -1.557e-7], w: [273.8777, 1.64505e-5], a: 5.20256, e: [0.048498, 4.469e-9], M: [19.895, 0.0830853001] },
  saturn: { N: [113.6634, 2.3898e-5], i: [2.4886, -1.081e-7], w: [339.3939, 2.97661e-5], a: 9.55475, e: [0.055546, -9.499e-9], M: [316.967, 0.0334442282] },
};

const at = ([start, daily], d) => start + daily * d;
const elements = (name, d) => { const o = ORBITS[name]; return { N: at(o.N, d), i: at(o.i, d), w: at(o.w, d), a: o.a, e: at(o.e, d), M: turn(at(o.M, d)) }; };

// where a body is on its own orbit: its distance, and the angle from the nearest point
function onOrbit({ a, e, M }) {
  let E = M + (e / RAD) * sin(M) * (1 + e * cos(M));
  for (let k = 0; k < 6; k++) E -= (E - (e / RAD) * sin(E) - M) / (1 - e * cos(E));
  const x = a * (cos(E) - e), y = a * Math.sqrt(1 - e * e) * sin(E);
  return { r: Math.hypot(x, y), v: Math.atan2(y, x) / RAD };
}

// the same place in the plane of the Sun's path, as [x, y, z] from the orbit's middle
function inSpace(o) {
  const { r, v } = onOrbit(o), u = v + o.w;
  return [r * (cos(o.N) * cos(u) - sin(o.N) * sin(u) * cos(o.i)), r * (sin(o.N) * cos(u) + cos(o.N) * sin(u) * cos(o.i)), r * sin(u) * sin(o.i)];
}
const longitudeOf = ([x, y]) => turn(Math.atan2(y, x) / RAD);
const spun = ([x, y, z], by) => { const r = Math.hypot(x, y), l = Math.atan2(y, x) / RAD + by; return [r * cos(l), r * sin(l), z]; };

// the pulls of the Sun on the Moon, and of Jupiter and Saturn on each other, in degrees of longitude
function moonPull(sun, moon) {
  const Ms = sun.M, Mm = moon.M, D = moon.M + moon.w + moon.N - (sun.M + sun.w), F = moon.M + moon.w;
  return -1.274 * sin(Mm - 2 * D) + 0.658 * sin(2 * D) - 0.186 * sin(Ms) - 0.059 * sin(2 * Mm - 2 * D) - 0.057 * sin(Mm - 2 * D + Ms) + 0.053 * sin(Mm + 2 * D)
    + 0.046 * sin(2 * D - Ms) + 0.041 * sin(Mm - Ms) - 0.035 * sin(D) - 0.031 * sin(Mm + Ms) - 0.015 * sin(2 * F - 2 * D) + 0.011 * sin(Mm - 4 * D);
}
const jupiterPull = (Mj, Ms) => -0.332 * sin(2 * Mj - 5 * Ms - 67.6) - 0.056 * sin(2 * Mj - 2 * Ms + 21) + 0.042 * sin(3 * Mj - 5 * Ms + 21) - 0.036 * sin(Mj - 2 * Ms) + 0.022 * cos(Mj - Ms) + 0.023 * sin(2 * Mj - 3 * Ms + 52) - 0.016 * sin(Mj - 5 * Ms - 69);
const saturnPull = (Mj, Ms) => 0.812 * sin(2 * Mj - 5 * Ms - 67.6) - 0.229 * cos(2 * Mj - 4 * Ms - 2) + 0.119 * sin(Mj - 2 * Ms - 3) + 0.046 * sin(2 * Mj - 6 * Ms - 69) + 0.014 * sin(Mj - 3 * Ms + 32);

// longitudes along the Sun's path as the seasons count them, in degrees from the spring point: { sun, moon, mercury, ... }
export function seasonal(date) {
  const d = (date.getTime() - EPOCH) / DAY, o = Object.fromEntries(Object.keys(ORBITS).map((name) => [name, elements(name, d)]));
  const sunAt = onOrbit(o.sun), sunLon = sunAt.v + o.sun.w, earth = [sunAt.r * cos(sunLon), sunAt.r * sin(sunLon), 0]; // the Sun as seen from here
  const pulls = { jupiter: jupiterPull(o.jupiter.M, o.saturn.M), saturn: saturnPull(o.jupiter.M, o.saturn.M) }, out = { sun: turn(sunLon), moon: turn(longitudeOf(inSpace(o.moon)) + moonPull(o.sun, o.moon)) };
  for (const name of ['mercury', 'venus', 'mars', 'jupiter', 'saturn']) {
    const place = spun(inSpace(o[name]), pulls[name] || 0);
    out[name] = longitudeOf([place[0] + earth[0], place[1] + earth[1]]);
  }
  return out;
}

export const lahiri = (date) => LAHIRI_2000 + (LAHIRI_A_YEAR * (date.getTime() - J2000)) / (DAY * YEAR);

// the same against the stars, as Astrolenz reads it: { sun: { lon, sign: 0 to 11, name, deg: 0 to 30 }, ... }
export function reading(date = new Date()) {
  const from = seasonal(date), slid = lahiri(date);
  return Object.fromEntries(Object.entries(from).map(([body, lon]) => { const l = turn(lon - slid), sign = Math.floor(l / 30); return [body, { lon: l, sign, name: SIGNS[sign], deg: l - sign * 30 }]; }));
}
