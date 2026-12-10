// The Sphere: an LED ball 157 m across beside the lap, its skin a lamp grid in the far band that reads as one smooth
// screen up close. It idles on a slow blue to magenta swirl. As the player's car comes near it plays the race's driver
// profile (number, name, team) wiping up the side the camera looks at, peaks as the car passes, and runs a ring of
// light over itself when the game marks the pass.
import { BufferAttribute, BufferGeometry, Mesh, ShaderMaterial, UniformsLib, UniformsUtils, Vector2, Vector3, type PerspectiveCamera, type WebGLRenderer } from 'three';
import { brand, type TBrandId } from '../brands';
import { loadMarks, paintMark } from '../brands/decal';
import type { IBuildJob, ICarSnapshot, ILoadQuality } from '../contracts';
import { createCanvasTexture } from './canvas';
import { PATTERN_GLSL } from './facade';
import type { IFarBand } from './far';
import type { INear, IPlace } from './place';

export const SPHERE = { radius: 78.6, lift: 33, clear: 12 }; // 157.3 m wide, 111.6 m tall: the centre stands 33 m up
const RINGS = 40;
const SEGMENTS = 96;
const LAMP_M = 3; // the skin's lamp pitch
const SMOOTH_M = { from: 140, to: 320 }; // nearer than this the lamps blend into one screen: 3 m pucks up close read as tiles
const LOOK_M = 90; // the profile faces this far ahead of the camera along its view, so it stands in frame at the pass
const SHOW = { from: 650, to: 160 }; // metres from the skin: the profile starts wiping in, then shows whole
const PEAK = { from: 230, to: 60 };
const PROFILE = { driver: 'MAX VERSTAPPEN', number: '#33', race: 'LAS VEGAS GRAND PRIX' };
const MARKS: readonly TBrandId[] = ['red-bull-racing', 'f1'];
const FONT = '"Arial Black", "Helvetica Neue", Arial, sans-serif';
const PROFILE_PX = 1024; // the lamp grid shows about 65 lamps across the profile, so more pixels only cost upload time

const VERTEX = /* glsl */ `
#include <common>
#include <fog_pars_vertex>
varying vec3 vDir;
varying float vDepth;
void main() {
  vDir = normal;
  #include <begin_vertex>
  #include <project_vertex>
  vDepth = -mvPosition.z;
  #include <fog_vertex>
}
`;

const FRAGMENT = /* glsl */ `
#include <common>
#include <fog_pars_fragment>
uniform float uTime;
uniform float uShow;
uniform float uPeak;
uniform float uRing;
uniform vec2 uFront; // horizontal, from the centre toward the player's car
uniform sampler2D uProfile;
varying vec3 vDir;
varying float vDepth;
${PATTERN_GLSL}
const vec2 SPAN = vec2( 2.5, 1.05 ); // the profile's reach in longitude and latitude, radians
const float FLOOR = -0.2;
float sq( float x ) { return x * x; } // pow is undefined below zero

vec3 idle( vec3 n, float lon ) {
  float t = uTime * 0.04;
  float k = 0.5 + 0.25 * ( sin( n.y * 3.0 - t * 9.0 ) + sin( lon * 2.0 + n.y * 2.5 + t * 6.0 ) );
  vec3 colour = mix( vec3( 0.05, 0.12, 0.95 ), vec3( 1.0, 0.1, 0.55 ), k );
  return colour * ( 0.55 + 0.25 * k );
}

void main() {
  vec3 n = normalize( vDir );
  vec3 front = vec3( uFront.x, 0.0, uFront.y );
  vec3 right = vec3( uFront.y, 0.0, -uFront.x ); // the right hand of someone at the car facing the ball
  float lon = atan( dot( n, right ), dot( n, front ) );
  float lat = asin( clamp( n.y, -1.0, 1.0 ) );
  vec2 uv = vec2( 0.5 + lon / SPAN.x, ( lat - FLOOR ) / SPAN.y );
  float inside = step( 0.0, uv.x ) * step( uv.x, 1.0 ) * step( 0.0, uv.y ) * step( uv.y, 1.0 );
  // the profile wipes up from its foot on the approach, a bright scan line at its front edge
  float edge = uShow * 1.25 - 0.1;
  float wipe = inside * smoothstep( 0.0, 0.03, edge - uv.y );
  float scan = inside * step( 0.01, uShow ) * step( uShow, 0.99 ) * exp( -sq( ( uv.y - edge ) / 0.012 ) );
  vec3 profile = texture2D( uProfile, uv ).rgb * ( 1.1 + 1.2 * uPeak );
  // as the car passes: a sheen sweeping across, then a ring of light running out over the ball
  profile += vec3( 1.0, 0.9, 1.0 ) * 0.8 * uPeak * exp( -sq( ( uv.x - fract( uTime * 0.5 ) * 1.4 + 0.2 ) / 0.06 ) );
  vec3 colour = mix( idle( n, lon ), profile, wipe ) + vec3( 0.6, 0.85, 1.0 ) * 3.0 * scan;
  float since = uTime - uRing;
  float angle = acos( clamp( dot( n, normalize( front + vec3( 0.0, 0.35, 0.0 ) ) ), -1.0, 1.0 ) );
  colour += vec3( 1.0, 0.85, 0.5 ) * 4.0 * exp( -sq( ( angle - since * 1.3 ) / 0.06 ) ) * ( 1.0 - smoothstep( 0.0, 2.4, since ) ) * step( 0.0, since );
  // the lamp grid, which melts into its mean further off
  vec2 lamps = vec2( lon, lat ) * ${(SPHERE.radius / LAMP_M).toFixed(2)};
  vec2 g = abs( fract( lamps ) - 0.5 );
  vec2 gw = fwidth( lamps );
  float pucks = mix( 1.0 - smoothstep( 0.28, 0.28 + gw.x + gw.y, max( g.x, g.y ) ), 0.42, smoothstep( 0.2, 0.5, max( gw.x, gw.y ) ) );
  pucks = mix( 0.42, pucks, smoothstep( ${SMOOTH_M.from.toFixed(1)}, ${SMOOTH_M.to.toFixed(1)}, vDepth ) );
  gl_FragColor = vec4( colour * ( 0.4 + 1.45 * pucks ), 1.0 );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}
`;

export interface ISphere {
  readonly mesh: Mesh; // in the far band
  readonly twin: Mesh; // depth only, so the track world never draws through it
  centre(): Vector3 | null; // once placed
  /** Finds its ground beside the lap and reserves it; run after the place jobs, before the city fills its lots. */
  layoutJobs(): IBuildJob[];
  buildJobs(renderer: WebGLRenderer): IBuildJob[];
  update(camera: PerspectiveCamera, pose: Readonly<ICarSnapshot>): void;
  ring(): void; // the game marked the pass: a ring of light runs over the ball
  rebuildGpu(renderer: WebGLRenderer): void;
  dispose(): void;
}

export interface ISphereDeps {
  readonly place: IPlace;
  readonly band: IFarBand;
  readonly groundY: number;
  readonly time: { value: number };
  readonly load: ILoadQuality;
}

const smoothstep = (from: number, to: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - from) / (to - from)));
  return t * t * (3 - 2 * t);
};

/** Lines of the profile's heavy italic, one size for all, as large as size while the widest fits width; y per line. */
const fitLines = (ctx: CanvasRenderingContext2D, lines: readonly string[], x: number, ys: readonly number[], size: number, width: number) => {
  ctx.font = `italic 900 ${size}px ${FONT}`;
  const widest = Math.max(...lines.map((line) => ctx.measureText(line).width));
  ctx.font = `italic 900 ${Math.floor(size * Math.min(1, width / widest))}px ${FONT}`;
  lines.forEach((line, k) => ctx.fillText(line, x, ys[k]));
};

export const createSphere = (deps: ISphereDeps): ISphere => {
  const { place, band, groundY, time, load } = deps;
  let marks: ReadonlyMap<TBrandId, HTMLImageElement> = new Map();
  const width = Math.min(PROFILE_PX, load.maxTexture);
  const profile = createCanvasTexture({
    width,
    height: width / 2,
    srgb: true,
    opaque: true,
    anisotropy: load.anisotropy,
    parts: 4,
    label: 'sphere',
    // one centred stack, so whatever part of the ball the camera sees round its middle carries the number and the name
    draw: (ctx, w, h, part) => {
      if (part === 0) {
        const glow = ctx.createRadialGradient(w / 2, h * 0.45, h * 0.05, w / 2, h * 0.5, w * 0.55);
        glow.addColorStop(0, '#1f3fe0');
        glow.addColorStop(0.55, '#0b0c48');
        glow.addColorStop(1, '#b0106f');
        ctx.fillStyle = glow;
        ctx.fillRect(0, 0, w, h);
        return;
      }
      if (part === 1) {
        const series = marks.get('f1');
        const f1h = h * 0.09;
        if (series) paintMark(ctx, series, { id: 'f1', tint: '#ffffff' }, w / 2 - (f1h * brand('f1').aspect) / 2, h * 0.04, f1h * brand('f1').aspect, f1h);
        const team = marks.get('red-bull-racing');
        if (team) paintMark(ctx, team, { id: 'red-bull-racing' }, w * 0.36, h * 0.78, w * 0.28, h * 0.19);
        return;
      }
      ctx.textAlign = 'center';
      ctx.textBaseline = 'alphabetic';
      if (part === 2) {
        ctx.fillStyle = '#ffffff';
        fitLines(ctx, [PROFILE.race], w / 2, [h * 0.21], h * 0.06, w * 0.5);
        ctx.fillStyle = '#ffd21a';
        fitLines(ctx, [PROFILE.number], w / 2, [h * 0.52], h * 0.3, w * 0.4);
        return;
      }
      ctx.fillStyle = '#ffffff';
      fitLines(ctx, [PROFILE.driver], w / 2, [h * 0.72], h * 0.16, w * 0.8);
    },
  });

  const uniforms = UniformsUtils.merge([
    UniformsLib.fog,
    { uTime: { value: 0 }, uShow: { value: 0 }, uPeak: { value: 0 }, uRing: { value: -100 }, uFront: { value: new Vector2(0, 1) }, uProfile: { value: null } },
  ]);
  uniforms.uTime = time;
  uniforms.uProfile.value = profile.texture;
  const material = new ShaderMaterial({ vertexShader: VERTEX, fragmentShader: FRAGMENT, uniforms, fog: true });
  material.onBeforeCompile = (shader) => band.patch(shader);
  material.customProgramCacheKey = () => 'world-sphere';
  const mesh = new Mesh(new BufferGeometry(), material);
  mesh.name = 'sphere';
  band.add(mesh);
  const twin = band.depthTwin(mesh.geometry);
  twin.name = 'sphere depth';

  let centre: Vector3 | null = null;
  const near: INear = { s: 0, d: 0, distance: 0, clearance: 0 };
  const point = new Vector3();
  const look = new Vector3();
  const footprint = Math.sqrt(SPHERE.radius ** 2 - SPHERE.lift ** 2);

  const claim = (x: number, z: number) => {
    if (place.near(x, z, near).clearance < footprint + SPHERE.clear) return false;
    if (!place.free(x, z, 0, footprint * 2, footprint * 2)) return false;
    place.reserve(x, z, 0, footprint * 2, footprint * 2);
    centre = new Vector3(x, groundY + SPHERE.lift, z);
    return true;
  };

  // its real place when the venue knows it, else beside the hairpin behind it, clear of every barrier
  const layout = () => {
    const real = place.landmark('sphere');
    if (real && claim(real.x, real.z)) return;
    const corner = place.corner('T8') ?? place.corner('T7');
    if (!corner) return;
    const anchor = corner.apexS ?? corner.markerS;
    for (const side of [1, -1] as const) {
      for (const along of [0, -40, 40, -80, 80]) {
        for (const offset of [110, 130, 155, 185, 220]) {
          place.point(anchor + along, side * offset, point);
          if (claim(point.x, point.z)) return;
        }
      }
    }
  };

  const build = () => {
    if (!centre) return;
    const from = Math.asin(-SPHERE.lift / SPHERE.radius); // where the ball meets the ground
    const positions: number[] = [];
    const normals: number[] = [];
    const index: number[] = [];
    for (let r = 0; r <= RINGS; r++) {
      const lat = from + ((Math.PI / 2 - from) * r) / RINGS;
      for (let k = 0; k <= SEGMENTS; k++) {
        const lon = (k / SEGMENTS) * Math.PI * 2;
        const n = [Math.cos(lat) * Math.cos(lon), Math.sin(lat), Math.cos(lat) * Math.sin(lon)];
        positions.push(centre.x + SPHERE.radius * n[0], centre.y + SPHERE.radius * n[1], centre.z + SPHERE.radius * n[2]);
        normals.push(...n);
        if (r < RINGS && k < SEGMENTS) {
          const a = r * (SEGMENTS + 1) + k;
          const b = a + SEGMENTS + 1;
          index.push(a, b, a + 1, a + 1, b, b + 1);
        }
      }
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
    geometry.setAttribute('normal', new BufferAttribute(new Float32Array(normals), 3));
    geometry.setIndex(index);
    geometry.computeBoundingSphere();
    mesh.geometry.dispose();
    mesh.geometry = geometry;
    twin.geometry = geometry;
  };

  return {
    mesh,
    twin,
    centre: () => centre,
    layoutJobs: () => [{ label: 'sphere', weight: 1, run: layout }],
    buildJobs: (renderer) => [
      { label: 'sphere', weight: 1, run: build },
      {
        label: 'sphere',
        weight: 1,
        run: async () => {
          marks = await loadMarks(MARKS);
        },
      },
      ...profile.jobs(renderer),
    ],
    update(camera, pose) {
      if (!centre) return;
      // the show turns to where the camera looks: the lap runs round the ball, so any fixed side would face away, and
      // at the pass the camera looks down the road past the ball rather than at it
      camera.getWorldDirection(look).multiplyScalar(LOOK_M).add(camera.position);
      const fx = look.x - centre.x;
      const fz = look.z - centre.z;
      const reach = Math.hypot(fx, fz) || 1;
      uniforms.uFront.value.set(fx / reach, fz / reach);
      const skin = Math.hypot(pose.position.x - centre.x, pose.position.z - centre.z) - SPHERE.radius;
      uniforms.uShow.value = smoothstep(SHOW.from, SHOW.to, skin);
      uniforms.uPeak.value = smoothstep(PEAK.from, PEAK.to, skin);
    },
    ring() {
      uniforms.uRing.value = time.value;
    },
    rebuildGpu: (renderer) => profile.upload(renderer),
    dispose() {
      mesh.geometry.dispose();
      material.dispose();
      profile.dispose();
    },
  };
};
