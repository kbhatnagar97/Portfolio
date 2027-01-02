// The light round the hole: how it bends, and where every grain of the sea belongs. Shaders and numbers only, without three.js,
// because the loading screen (hello/) draws the very same grains before the flight is there. That is why nobody sees where the one turns into the other.

export const EDGE = 1.5 * Math.sqrt(3); // rays closer to the middle than this never come back
const INNER = 3.0, OUTER = 46; // the sea reaches from the last safe orbit to far behind the lens

// how big the hole's shadow is on the screen, in the same measure as half, which is half the height of the picture
export const shadowOf = (far, tan, half) => (Math.tan(Math.asin((EDGE * Math.sqrt(1 - 1 / far)) / far)) / tan) * half;

// Light bends round the hole, so whatever stands behind it is seen pushed outward, or not at all
export const AROUND = `
  vec3 around(vec3 p, vec3 eye, inout float seen) {
    float far = length(eye); vec3 way = -eye / far; float z = dot(p - eye, way);
    if (z <= far) return p;
    vec3 foot = eye + way * z, off = p - foot; float b = max(length(off), 1e-4), straight = b * far / z, bent = 0.5 * (straight + sqrt(straight * straight + 8.0 * (z - far) * far / z));
    seen *= smoothstep(${(EDGE * 1.0).toFixed(3)}, ${(EDGE * 1.05).toFixed(3)}, bent);
    return foot + off / b * bent * z / far;
  }`;

// where a grain belongs, and what color it has, by its number. born: 0 when everything still sits in one point, 1 when the sea lies calm
export const ORBIT = `
  uniform float flow, born;
  const float TURN = 6.2831853;
  vec4 chance(int id) {
    uvec4 v = uvec4(uint(id)) * uvec4(1664525u, 22695477u, 1103515245u, 134775813u) + uvec4(1013904223u, 1u, 12345u, 1u);
    v.x += v.y * v.w; v.y += v.z * v.x; v.z += v.x * v.y; v.w += v.y * v.z;
    v ^= v >> 16u;
    v.x += v.y * v.w; v.y += v.z * v.x; v.z += v.x * v.y; v.w += v.y * v.z;
    return vec4(v) / 4294967295.0;
  }
  float reachOf(vec4 s) { return mix(${INNER.toFixed(1)}, ${OUTER.toFixed(1)}, pow(s.x, 1.9)); }
  float swellAt(vec2 p, float r) {
    float far = smoothstep(4.0, 15.0, r), t = flow;
    float w = sin(p.x * 0.62 + p.y * 0.30 - t * 0.55) * 0.5 + sin(p.y * 0.85 - p.x * 0.36 + t * 0.42) * 0.34 + sin((p.x + p.y) * 1.55 + t * 0.8) * 0.13;
    return w * mix(0.10, 0.62, far);
  }
  vec3 homeOf(int id, vec4 s) {
    float r = reachOf(s), a = s.y * TURN + flow * 2.6 / (r * sqrt(r));
    // every orbit is a little long, and each is turned a little further than the one inside it: that alone draws the spiral arms
    vec2 p = vec2(cos(a) * r, sin(a) * r * 0.86); float lean = log(r) * 3.4 - flow * 0.012, c = cos(lean), n = sin(lean); p = mat2(c, n, -n, c) * p;
    float loose = (s.z - 0.5) * 2.0, spray = loose * abs(loose) * abs(loose) * (0.16 + r * 0.05);
    vec3 home = vec3(p.x, swellAt(p, r) + spray, p.y);
    if (born >= 1.0) return home;
    // the start: all of it bursts out of one point as a ball, passes the lens, and settles flat
    float k = clamp(born * 1.45 - s.w * 0.3, 0.0, 1.0), out1 = 1.0 - pow(1.0 - k, 3.0) * cos(k * 5.0), high = s.z * 2.0 - 1.0;
    float wind = (1.0 - k) * (1.0 - k) * 9.0 / sqrt(r), cw = cos(wind), sw = sin(wind);
    vec3 ball = vec3(home.x * cw - home.z * sw, high * r * 0.75, home.x * sw + home.z * cw);
    return mix(ball, home, smoothstep(0.15, 0.95, k)) * max(0.0, out1);
  }
  // some grains are big and carry most of the light
  float beadOf(vec4 s) { return pow(fract(s.w * 31.7), 7.0); }
  float crestOf(vec3 home) { return smoothstep(-0.35, 0.55, home.y); }
  // hot and golden near the hole, and deeper and deeper blue the further out it lies, paler on the crests. lit: how hard it was just touched
  vec3 tintOf(vec3 home, vec4 s, float lit) {
    float crest = crestOf(home), pick = fract(s.z * 17.3);
    vec3 blue = mix(vec3(0.03, 0.13, 1.0), vec3(0.16, 0.62, 1.0), crest), gold = mix(vec3(1.0, 0.36, 0.07), vec3(1.0, 0.74, 0.36), pick);
    vec3 color = mix(gold * 0.7, blue, smoothstep(5.0, 9.5, reachOf(s) + (s.w - 0.5) * 4.0));
    color = pick > 0.965 ? vec3(1.0, 0.42, 0.30) : pick > 0.93 ? vec3(0.62, 0.34, 1.0) : pick > 0.87 ? vec3(0.72, 0.90, 1.0) : color;
    return mix(color, vec3(0.62, 0.92, 1.0) * 1.4, clamp(lit, 0.0, 1.0) * 0.65);
  }
  float glowOf(vec3 home, vec4 s, float lit, float time) {
    float glow = (0.55 + 0.9 * crestOf(home) + 2.6 * beadOf(s)) * (1.0 + 2.4 * lit) * (0.72 + 0.28 * sin(time * (0.7 + s.z * 1.6) + s.x * 90.0));
    if (born < 1.0) glow *= mix(0.05, 1.0, smoothstep(0.35, 1.0, born)) * (1.0 + 1.6 * (1.0 - born)); // packed together each one gives less, or the burst would be a white hole
    return glow;
  }`;
