// The planet: one sheet of points that is a drop of molten rock, a newborn world, the real Earth, and at the end a paper map.
// Everything is one shader, so no stage ever cuts to the next: form, layers, flatten and paper are numbers that slide.
import * as THREE from 'three';

export const RADIUS = 6.4;
const AIR_TOP = 1.07; // where the air ends, in radii
const TAU = Math.PI * 2;
const MAP_LIGHT = '0.4'; // how brightly the open map is lit all over. More and its snow and clouds burn out to white

// Where a place on the planet is while the ball opens out into a sheet: the curvature goes down and the sheet stays where the ball faced you.
// ll: longitude from the middle of the sheet and latitude, in radians
export const UNROLL = `
  uniform float flatten, radius;
  vec3 normalAt(vec2 ll) { float k = max(1.0 - flatten, 0.001); vec2 s = ll * k; return vec3(cos(s.y) * sin(s.x), sin(s.y), cos(s.y) * cos(s.x)); }
  vec3 placeAt(vec2 ll, float lift) { float k = max(1.0 - flatten, 0.001); vec3 n = normalAt(ll); return vec3(n.x, n.y, n.z - 1.0) * (radius / k) + vec3(0.0, 0.0, radius) + n * lift; }`;
// the same for things placed by hand
export const placeAt = (lon, lat, flatten, out, lift = 0) => {
  const k = Math.max(1 - flatten, 0.001), a = lon * k, b = lat * k, r = RADIUS / k, x = Math.cos(b) * Math.sin(a), y = Math.sin(b), z = Math.cos(b) * Math.cos(a);
  return out.set(x * r + x * lift, y * r + y * lift, (z - 1) * r + RADIUS + z * lift);
};

const NOISE = `
  float hash(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
  float noise(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(hash(i), hash(i + vec3(1, 0, 0)), f.x), mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), f.x), f.y), mix(mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), f.x), mix(hash(i + vec3(0, 1, 1)), hash(i + vec3(1, 1, 1)), f.x), f.y), f.z); }
  float fbm(vec3 p) { float s = 0.0, a = 0.5; for (int i = 0; i < OCTAVES; i++) { s += a * noise(p); p = p * 2.03 + 7.1; a *= 0.5; } return s; }
  float fbm3(vec3 p) { return noise(p) * 0.55 + noise(p * 2.1 + 3.7) * 0.3 + noise(p * 4.3 + 9.1) * 0.15; }`;

const VERTEX = `
  varying vec2 vLL; varying vec3 vAt, vN, vBall; uniform float turn, time, ripple; ${UNROLL}
  void main() {
    vLL = vec2((uv.x - 0.5) * 6.28318, (uv.y - 0.5) * 3.14159);
    vN = normalAt(vLL); vAt = placeAt(vLL, 0.0);
    vAt.z += sin(vLL.x * 3.0 + time * 0.5) * cos(vLL.y * 2.0) * ripple; // the sheet breathes a little once it lies open
    float lon = vLL.x + turn; vBall = vec3(cos(vLL.y) * sin(lon), sin(vLL.y), cos(vLL.y) * cos(lon));
    gl_Position = projectionMatrix * modelViewMatrix * vec4(vAt, 1.0);
  }`;

const FRAGMENT = `precision highp float;
  varying vec2 vLL; varying vec3 vAt, vN, vBall;
  uniform sampler2D dayMap, nightMap, cloudMap, heightMap, dataMap, noiseMap;
  uniform vec3 sun, eye, touch, paperLand, paperSea, ink, accent;
  uniform vec4 scan;
  uniform float time, turn, flatten, radius, form, layers, paper, touched, sunPower, dayLong;
  ${NOISE}
  // how rock glows as it gets hotter
  vec3 fire(float t) { return vec3(1.0, 0.28, 0.035) * 1.25 * t * t + vec3(1.0, 0.72, 0.30) * 0.55 * pow(t, 6.0); }
  // cold to hot, the way a weather map paints it
  vec3 warmth(float t) { t = clamp(t, 0.0, 1.0); return t < 0.33 ? mix(vec3(0.10, 0.22, 0.95), vec3(0.08, 0.80, 0.78), t / 0.33) : t < 0.66 ? mix(vec3(0.08, 0.80, 0.78), vec3(1.0, 0.80, 0.18), (t - 0.33) / 0.33) : mix(vec3(1.0, 0.80, 0.18), vec3(1.0, 0.22, 0.10), (t - 0.66) / 0.34); }
  // streets as a printer draws them: the same few pixels wide from any height, some blocks left whole, and left out where they would run together
  float streets(vec2 p, float per, float wide, float turned) {
    vec2 q = mat2(cos(turned), -sin(turned), sin(turned), cos(turned)) * p * per;
    q += (vec2(texture2D(noiseMap, q * 0.007).r, texture2D(noiseMap, q * 0.007 + 0.37).r) - 0.5) * 5.0;
    vec2 cell = floor(q), g = abs(fract(q - 0.5) - 0.5), w = fwidth(q); float px = max(w.x, w.y);
    float alongX = step(0.32, hash(vec3(floor(q.x + 0.5), cell.y, per))), alongY = step(0.32, hash(vec3(cell.x, floor(q.y + 0.5), per + 3.0)));
    vec2 drawn = (1.0 - smoothstep(wide * px, (wide + 1.3) * px, g)) * vec2(alongX, alongY);
    return max(drawn.x, drawn.y) * (1.0 - smoothstep(0.07, 0.26, px));
  }
  void main() {
    vec3 N = normalize(vN), V = normalize(eye - vAt), P = normalize(vBall);
    float lon = vLL.x + turn, lat = vLL.y; vec2 uv = vec2(lon / 6.28318 + 0.5, lat / 3.14159 + 0.5);
    vec2 s = vLL * max(1.0 - flatten, 0.001);
    vec3 east = vec3(cos(s.x), 0.0, -sin(s.x)), north = vec3(-sin(s.y) * sin(s.x), cos(s.y), -sin(s.y) * cos(s.x));
    float f = form, airK = smoothstep(0.45, 0.8, f), cloudK = smoothstep(0.66, 0.96, f), lightsK = smoothstep(0.88, 1.0, f);

    // ---- the ground, from the maps, with finer grain laid over what the maps cannot hold ----
    vec3 day = texture2D(dayMap, uv).rgb; float h = texture2D(heightMap, uv).r, across = float(textureSize(heightMap, 0).x), e = 1.0 / across;
    float fine = texture2D(noiseMap, uv * vec2(34.0, 17.0)).g, grain = texture2D(noiseMap, uv * vec2(110.0, 55.0)).a, weave = texture2D(noiseMap, uv * vec2(260.0, 130.0)).a;
    float water = smoothstep(1.35, 1.9, day.b / max(day.r, 0.003)) * (1.0 - smoothstep(0.006, 0.04, h));
    // where the sun lies low every square of the height map would throw its own orange shadow, so the relief is read wider and gentler there
    float lowSun = (1.0 - smoothstep(0.02, 0.34, dot(N, sun))) * (1.0 - dayLong), wide = e * (1.0 + 2.5 * lowSun), h0 = texture2D(heightMap, uv, 2.4 * lowSun).r;
    vec2 slope = vec2(texture2D(heightMap, uv + vec2(wide, 0.0), 2.4 * lowSun).r - h0, texture2D(heightMap, uv + vec2(0.0, wide), 2.4 * lowSun).r - h0) * 15.0 * (across / 2048.0) * (1.0 - 0.65 * lowSun) / (1.0 + 2.5 * lowSun) + (vec2(fine, grain) - 0.5) * 0.08 * (1.0 - water) * (1.0 - 0.6 * lowSun);
    vec3 Nb = normalize(N - (east * slope.x + north * slope.y));
    float sunUp = mix(dot(N, sun), MAP_LIGHT, dayLong), light = max(mix(dot(Nb, sun), MAP_LIGHT, dayLong), 0.0);
    vec3 sunTint = mix(vec3(1.0, 0.40, 0.14), vec3(1.0, 0.97, 0.93), smoothstep(-0.02, 0.34, sunUp)) * sunPower;
    vec3 ground = day * (0.78 + 0.26 * fine + 0.2 * grain) * mix(vec3(1.0), vec3(0.62, 0.84, 1.12), water) + vec3(0.0, 0.003, 0.012) * water;

    // ---- clouds, the shade they throw toward the dark side, and the sea catching the sun ----
    // they gather out of their thickest parts, and a little noise moves every sample so the squares of the map never show from close by
    vec2 cuv = uv + vec2(time * 0.0006, 0.0);
    float torn = texture2D(noiseMap, cuv * vec2(26.0, 13.0) + time * 0.0005).g, wisp = texture2D(noiseMap, cuv * vec2(90.0, 45.0) - time * 0.0008).r;
    vec2 loose = (vec2(torn, wisp) - 0.5) * 0.0024;
    float c0 = texture2D(cloudMap, cuv + loose).r, body = c0 + ((torn - 0.5) * 0.2 + (wisp - 0.5) * 0.1) * smoothstep(0.02, 0.35, c0), thin = (1.0 - cloudK) * 0.6;
    float cloud = smoothstep(0.13 + thin, 0.8 + thin * 0.4, body) * smoothstep(0.0, 0.25, cloudK);
    vec2 toSun = vec2(dot(sun, east), dot(sun, north)) * vec2(0.5, 1.0) * (0.0035 / max(abs(sunUp), 0.3));
    float lee = texture2D(cloudMap, cuv + loose + toSun, 1.2).r, shade = 1.0 - 0.4 * smoothstep(0.15, 0.85, lee) * cloudK;
    vec3 col = ground * light * sunTint * shade + ground * 0.03 * sunPower * smoothstep(-0.1, 0.2, sunUp);
    // the sea catching the sun: a path of sparks broken by the waves, not a lamp
    vec3 H = normalize(sun + V), Nw = normalize(N + (east * (fine - 0.5) + north * (weave - 0.5)) * 0.05);
    col += sunTint * (pow(max(dot(Nw, H), 0.0), 520.0) * 0.4 * (0.35 + 1.3 * weave * fine) + pow(max(dot(N, H), 0.0), 48.0) * 0.035) * water * shade * (1.0 - cloud) * (1.0 - cloud) * (1.0 - dayLong) * step(0.0, sunUp);
    vec3 over = max(col - 0.72, 0.0); col = min(col, 0.72) + over / (1.0 + over * 2.6); // snow keeps its shape instead of burning out

    // ---- the young world under it: fire, plates of dark crust creeping over it, seas running into the low ground ----
    float real = 1.0;
    if (f < 0.999) {
      vec3 p = P * 2.3; float tt = time * 0.035;
      vec2 q = vec2(fbm(p + tt), fbm(p + vec3(5.2, 1.3, 2.8) - tt));
      vec2 r = vec2(fbm(p + 3.5 * vec3(q, q.x) + vec3(1.7, 9.2, 0.0)), fbm(p + 3.5 * vec3(q.y, q) + vec3(8.3, 2.8, 4.1)));
      float flow = fbm(p + 3.2 * vec3(r, r.x * r.y)), cracks = pow(1.0 - abs(noise(P * 6.0 + vec3(r, q.x) * 1.6) * 2.0 - 1.0), 6.0);
      float heat = smoothstep(0.0, 0.06, f), cooled = smoothstep(0.10, 0.58, f), level = mix(0.08, 0.98, cooled);
      float plates = (1.0 - smoothstep(level - 0.05, level + 0.05, flow)) * (1.0 - cracks * 0.92 * (1.0 - smoothstep(0.45, 0.72, f)));
      float solid = mix(1.0 - cracks * 0.75, plates, heat);
      vec3 glow = fire(mix(0.34, 1.0, heat) * (1.0 - 0.45 * cooled) * (0.5 + 0.75 * flow));
      vec3 rock = mix(vec3(0.012, 0.010, 0.011), vec3(0.075, 0.058, 0.05), fbm3(P * 9.0 + r.x)) * (0.75 + 0.5 * grain) * mix(0.5, 1.0, heat);
      vec3 young = mix(glow, rock * (light * sunTint + 0.03) + glow * 0.05, solid) + fire(0.75) * solid * (1.0 - solid) * 0.6;
      float sea = smoothstep(0.46, 0.76, f), basin = clamp(fbm3(P * 1.7 + 3.0) * 1.5 - 0.25, 0.05, 0.92), filled = smoothstep(-0.08, 0.0, sea - basin);
      float green = smoothstep(0.6, 0.88, f), field = clamp(fbm3(P * 3.1 + 9.0) * 1.5 - 0.25, 0.05, 0.92), grown = smoothstep(-0.1, 0.0, green - field);
      real = mix(grown, filled, water);
      float steam = water * filled * (1.0 - smoothstep(0.0, 0.14, sea - basin)) * (1.0 - smoothstep(0.78, 0.96, f));
      col = mix(young, col, real) + vec3(0.85, 0.9, 1.0) * steam * (0.25 + light) * 0.3 * smoothstep(0.4, 0.7, fbm3(P * 6.0 + time * 0.03));
    }

    // ---- lights of the cities on the dark side ----
    float dayK = smoothstep(-0.12, 0.18, sunUp), built = texture2D(nightMap, uv).r;
    float lamps = pow(built, 1.45) * (0.5 + 1.0 * grain) * smoothstep(0.0, 0.1, lightsK * 1.1 - weave);
    col += vec3(1.0, 0.64, 0.30) * lamps * 3.2 * (1.0 - dayK) * real + ground * vec3(0.3, 0.45, 1.0) * 0.12 * (1.0 - dayK) * real;
    // tops in the sun, bellies and the side away from it in shade, thin edges that let the ground through
    float heap = texture2D(cloudMap, cuv + loose, 2.5).r, lit = clamp(0.6 + (c0 - lee) * 1.1 + (heap - 0.35) * 0.55 + (wisp - 0.5) * 0.12, 0.36, 1.18);
    vec3 cloudCol = mix(vec3(0.30, 0.32, 0.37), vec3(0.33, 0.33, 0.33), lit) * (sunTint * pow(max(sunUp + 0.1, 0.0), 0.7) * smoothstep(-0.1, 0.2, sunUp) * 0.9 * min(lit, 1.06) + vec3(0.25, 0.4, 1.0) * 0.06); // light goes round inside a cloud, so its top is never a lamp
    col = mix(col, cloudCol, cloud * (0.72 + 0.24 * cloud));

    // ---- air: blue over the day side, thick toward the rim, fire colored along the edge of night ----
    float graze = 1.0 - max(dot(N, V), 0.0), thick = pow(graze, 3.0) * (1.0 - flatten), lamp = smoothstep(-0.22, 0.3, sunUp);
    vec3 dusk = vec3(1.0, 0.36, 0.10) * smoothstep(-0.16, 0.0, sunUp) * (1.0 - smoothstep(0.0, 0.2, sunUp));
    col = mix(col, col * (1.0 - thick * 0.5 * lamp) + vec3(0.14, 0.40, 1.0) * lamp * (0.16 + thick * 1.25) * 0.6 * (1.0 - flatten * 0.8) + dusk * thick * 0.45, airK);

    // ---- what the app lays on it, one layer after another as the line passes ----
    if (layers > 0.001) {
      float x = vAt.x / radius; vec3 data = texture2D(dataMap, uv).rgb;
      vec4 gone = smoothstep(vec4(0.0), vec4(0.012), scan - x); // 1 where a line has already passed
      float w1 = gone.x * (1.0 - gone.y), w2 = gone.y * (1.0 - gone.z), w3 = gone.z * (1.0 - gone.w);
      col *= 1.0 - 0.42 * (w1 + w2 + w3) * layers;
      // Stratum: how warm it is, with lines of equal warmth, and a dot for every city
      float warm = 1.02 - abs(lat) / 1.3 - h * 0.55 + (texture2D(noiseMap, uv * vec2(7.0, 3.5) + time * 0.0015).r - 0.5) * 0.34, bands = warm * 11.0 - time * 0.012;
      float line = 1.0 - smoothstep(0.0, 1.4, abs(fract(bands - 0.5) - 0.5) / fwidth(bands));
      col += (warmth(warm) * (0.16 + line * 0.42) + warmth(warm + 0.08) * data.r * (2.6 + 1.2 * sin(time * 2.0 + lon * 40.0))) * w1 * layers;
      // Signal: rings running out from every place the ground moved
      float ring = pow(max(0.0, 1.0 - abs(fract(data.g * 2.0 + time * 0.28 + data.b * 7.0) - 0.5) * 2.0), 12.0) * smoothstep(0.0, 0.25, data.g);
      col += vec3(1.0, 0.30, 0.12) * (ring * 1.7 + smoothstep(0.88, 0.97, data.g) * 2.6 + data.g * 0.14) * w2 * layers;
      // Meridian: the grid every map hangs on, and the land drawn in light
      vec2 grid = vec2(lon, lat) * 3.81972; vec2 d = abs(fract(grid - 0.5) - 0.5) / fwidth(grid);
      col += vec3(0.42, 0.80, 1.0) * ((1.0 - smoothstep(0.0, 1.3, min(d.x, d.y))) * 0.55 + (1.0 - water) * 0.10 + (1.0 - smoothstep(0.0, 0.5, abs(water - 0.5) * 2.0)) * 0.5) * w3 * layers;
      vec4 away = abs(scan - x), on = smoothstep(vec4(1.24), vec4(1.1), abs(scan));
      col += vec3(0.6, 0.92, 1.0) * dot(exp(-away * 150.0) * 3.0 + exp(-away * 9.0) * gone * 0.22, on) * layers;
    }
    // the place under the pointer
    if (touched > 0.001) { float d = acos(clamp(dot(P, touch), -1.0, 1.0)), px = fwidth(d); col += vec3(1.0, 0.78, 0.42) * ((1.0 - smoothstep(0.0, px * 1.6, abs(d - 0.055))) * 1.6 + (1.0 - smoothstep(0.004, 0.007, d)) * 2.0 + exp(-d * 30.0) * 0.12) * touched; }

    // ---- paper: the sea and the land go pale, and what is left is a map with its streets printed on ----
    if (paper > 0.001) {
      vec2 deg = vec2(lon, lat) * 57.29578; float land = 1.0 - water;
      float bleed = smoothstep(0.0, 0.18, paper * 2.1 - length(vAt.xy - vec2(0.0, 2.2)) / 23.0 - (fbm3(P * 16.0) - 0.5) * 0.45);
      float town = smoothstep(0.03, 0.3, built), coast = 1.0 - smoothstep(0.0, 0.55, abs(water - 0.5) * 2.0);
      vec3 sheet = mix(paperLand * mix(vec3(1.0), vec3(0.955, 0.925, 0.885), town * 0.7), paperSea, water) * (1.0 - h * 0.14 * land);
      // lines of equal height, as long as the map is fine enough to draw them
      float steps = h * 22.0, texel = max(fwidth(uv.x) * 2048.0, fwidth(uv.y) * 1024.0);
      sheet = mix(sheet, ink, (1.0 - smoothstep(0.0, 1.3, abs(fract(steps - 0.5) - 0.5) / fwidth(steps))) * land * 0.16 * smoothstep(0.12, 0.3, texel));
      sheet = mix(sheet, ink, coast * 0.55);
      sheet = mix(sheet, ink, (streets(deg, 55.0, 0.15, 0.5) * 0.36 * town + streets(deg, 11.0, 0.3, 0.2) * 0.42 * mix(0.3, 1.0, town) + streets(deg, 2.2, 0.5, 0.9) * 0.4) * land);
      sheet *= 0.975 + 0.05 * weave;
      col = mix(col, sheet, bleed) + accent * bleed * (1.0 - bleed) * 0.7;
    }
    gl_FragColor = vec4(col, 1.0);
  }`;

// the air seen past the edge of the planet: thin, blue, and red where the sunlight has come a long way through it
const AIR = {
  vertexShader: 'varying vec3 vAt; void main() { vAt = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `precision highp float; varying vec3 vAt; uniform vec3 eye, sun; uniform float radius, top, amount, sunPower;
    void main() {
      vec3 d = normalize(vAt - eye); float along = -dot(eye, d); vec3 near = eye + d * along; float far = length(near);
      if (far < radius || along < 0.0) discard;
      float high = (far - radius) / (top - radius), air = exp(-high * 5.0) * (1.0 - smoothstep(0.7, 1.0, high));
      float up = dot(near / far, sun), slant = 1.0 / max(up + 0.30, 0.04);
      vec3 blue = vec3(0.17, 0.42, 1.0), kept = exp(-blue * air * slant * 1.5);
      float ahead = max(dot(d, sun), 0.0), glare = 0.7 + 0.5 * ahead * ahead + pow(ahead, 14.0) * 5.0;
      vec3 c = (blue * 1.6 + vec3(1.0, 0.5, 0.2) * pow(ahead, 20.0) * 1.2) * air * kept * smoothstep(-0.34, 0.08, up) * glare;
      gl_FragColor = vec4(c * amount * sunPower * 0.42, 0.0);
    }`,
};

// what the app shows, painted once into one picture: red is cities, green is how near a quake is, blue tells the quakes apart
function paintData({ cities, quakes }, wide) {
  const canvas = Object.assign(document.createElement('canvas'), { width: wide, height: wide / 2 }), x = canvas.getContext('2d'), per = wide / 360;
  const spot = (lat, lon, radius, draw) => { x.save(); x.translate((lon + 180) * per, (90 - lat) * per); x.scale(1 / Math.max(0.25, Math.cos((lat * Math.PI) / 180)), 1); draw(radius * per); x.restore(); };
  x.fillStyle = '#000';
  x.fillRect(0, 0, wide, wide / 2);
  quakes.forEach(([lat, lon], i) => spot(lat, lon, 7, (r) => { x.fillStyle = `rgb(0,0,${40 + ((i * 53) % 200)})`; x.beginPath(); x.arc(0, 0, r, 0, TAU); x.fill(); }));
  x.globalCompositeOperation = 'lighten'; // where two quakes meet, the nearer one counts
  for (const [lat, lon] of quakes) spot(lat, lon, 7, (r) => { const g = x.createRadialGradient(0, 0, 0, 0, 0, r); g.addColorStop(0, 'rgb(0,255,0)'); g.addColorStop(1, 'rgb(0,0,0)'); x.fillStyle = g; x.beginPath(); x.arc(0, 0, r, 0, TAU); x.fill(); });
  x.globalCompositeOperation = 'lighter';
  for (const [lat, lon] of cities) spot(lat, lon, 0.62, (r) => { const g = x.createRadialGradient(0, 0, r * 0.45, 0, 0, r); g.addColorStop(0, 'rgb(255,0,0)'); g.addColorStop(1, 'rgb(0,0,0)'); x.fillStyle = g; x.beginPath(); x.arc(0, 0, r, 0, TAU); x.fill(); });
  const map = new THREE.CanvasTexture(canvas);
  Object.assign(map, { colorSpace: THREE.NoColorSpace, wrapS: THREE.RepeatWrapping, anisotropy: 8 });
  return map;
}

// maps: { day, night, clouds, height }, places: { cities, quakes }, and the colors the paper ends in
export function createGlobe({ maps, noise, places, small, paperLand, paperSea, ink, accent }) {
  const value = (v) => ({ value: v }), group = new THREE.Group();
  const u = {
    dayMap: value(maps.day), nightMap: value(maps.night), cloudMap: value(maps.clouds), heightMap: value(maps.height), dataMap: value(paintData(places, small ? 1024 : 2048)), noiseMap: value(noise),
    sun: value(new THREE.Vector3(0, 0, 1)), eye: value(new THREE.Vector3()), touch: value(new THREE.Vector3(0, 0, 1)), scan: value(new THREE.Vector4(-2, -2, -2, -2)),
    paperLand: value(new THREE.Color(paperLand)), paperSea: value(new THREE.Color(paperSea)), ink: value(new THREE.Color(ink)), accent: value(new THREE.Color(accent)),
    time: value(0), turn: value(0), flatten: value(0), radius: value(RADIUS), form: value(0), layers: value(0), paper: value(0), touched: value(0), sunPower: value(2.7), dayLong: value(0), ripple: value(0),
  };
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1, small ? 160 : 288, small ? 80 : 144), new THREE.ShaderMaterial({ uniforms: u, vertexShader: VERTEX, fragmentShader: FRAGMENT.replaceAll('OCTAVES', '3').replaceAll('MAP_LIGHT', MAP_LIGHT), toneMapped: false, extensions: { derivatives: true } }));
  mesh.frustumCulled = false;
  const airU = { eye: u.eye, sun: u.sun, radius: u.radius, top: value(RADIUS * AIR_TOP), amount: value(0), sunPower: u.sunPower };
  const air = new THREE.Mesh(new THREE.SphereGeometry(RADIUS * AIR_TOP, 96, 64), new THREE.ShaderMaterial({ ...AIR, uniforms: airU, transparent: true, depthWrite: false, toneMapped: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor }));
  air.renderOrder = 2;
  group.add(mesh, air);
  const local = new THREE.Vector3(), spin = new THREE.Quaternion(), hit = new THREE.Vector3(), inward = new THREE.Matrix4();
  return {
    group, mesh, air, u,
    // sun: where the light comes from, in the chapter's own space
    set(ctx, sun) {
      group.updateWorldMatrix(true, false);
      u.eye.value.copy(mesh.worldToLocal(local.copy(ctx.camera.position)));
      u.sun.value.copy(sun).applyQuaternion(spin.copy(group.quaternion).invert()).normalize();
      u.time.value = ctx.t;
      airU.amount.value = THREE.MathUtils.smoothstep(u.form.value, 0.45, 0.8) * (1 - THREE.MathUtils.smoothstep(u.flatten.value, 0, 0.12));
      air.visible = airU.amount.value > 0.002;
    },
    // where a look from the camera along a direction (both in the world) meets the ball: longitude and latitude in radians, or null
    under(ctx, direction, out) {
      const eye = u.eye.value, d = local.copy(direction).transformDirection(inward.copy(mesh.matrixWorld).invert()), b = eye.dot(d), inner = b * b - eye.lengthSq() + RADIUS * RADIUS;
      if (inner <= 0 || u.flatten.value > 0.02) return null;
      const far = -b - Math.sqrt(inner);
      if (far <= 0) return null;
      hit.copy(eye).addScaledVector(d, far).normalize();
      return out.set(Math.atan2(hit.x, hit.z) + u.turn.value, Math.asin(hit.y));
    },
  };
}
