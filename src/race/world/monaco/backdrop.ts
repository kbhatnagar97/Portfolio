// The land and the sea, drawn in the far band: one terrain mesh from the harbour floor to Mont Agel and the sea to
// the horizon, lit by the main scene's sun and fog so the city sits in them seamlessly.
import {
  Box3,
  BufferAttribute,
  BufferGeometry,
  Color,
  DataTexture,
  Group,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  MeshStandardMaterial,
  RepeatWrapping,
  Sphere,
  Vector2,
  Vector3,
  type WebGLRenderer,
} from 'three';
import type { IBuildJob, IDisposable, ILoadQuality, ITier } from '../../contracts';
import type { IFarBand } from '../far';
import { slicedJobs } from '../jobs';
import { fbm2 } from './noise';
import { createRandom } from '../random';
import type { IShade } from './shade';
import { CITY_BOUNDS, ROCK, WATER_Y, pointInPolygon, smoothstep, type ISite } from './site';
import { withSunVisibility } from './sun';

// GDD 15.1, one density everywhere. FogExp2 squares distance: 5 percent at 1 km, 19 at the Tete de Chien, 62 at
// Mont Agel, 95 at the sea horizon.
export const HAZE = 0.00022;
const SPAN = 9000; // terrain and sea reach this far from the city
const INNER_STEP = 10;
const GROWTH = 1.12;
const TWIN_TILE = 200; // metres a side of the terrain depth twin's tiles: small enough that Low's 550 m reach culls most
const SEA_RINGS = 48;
const SEA_SEGMENTS = 96;
const SEA_INNER = 20; // radius of the first ring round the centre; the rest grow geometrically out to SPAN
const RIPPLE_PX = 512;
const RIPPLE_SLOPE = (3 * 28) / 255; // normal map slope per unit of wave height
// tileable ripples: waves on whole number wave vectors, so the tile repeats without a seam
const RIPPLE_WAVES = (() => {
  const random = createRandom(7);
  return Array.from({ length: 14 }, () => {
    const k = 4 + Math.floor(random() * 22);
    const angle = random() * Math.PI * 2;
    return { kx: Math.round(Math.cos(angle) * k), ky: Math.round(Math.sin(angle) * k), phase: random() * Math.PI * 2, amplitude: 1 / (1 + k * 0.08) };
  });
})();

// Albedo, linear: urban ground, garden, maquis, pine, limestone, shore rock (monaco.md 6.7 and the CC0 photos).
const PAVING = new Color('#857e74');
const GARDEN = new Color('#55663f');
const MAQUIS = new Color('#5d6644');
const PINES = new Color('#3e4d31');
const DRY_GRASS = new Color('#8a7a4c'); // summer grass and bare earth between the scrub
const LIMESTONE = new Color('#a0957f'); // kept well below white: paler stone under the haze read as snow
const HIGH_GROUND = new Color('#7d7660'); // thin soil and scrub over the ridge tops
const WALLS = new Color('#b3a68f'); // retaining walls of the terraced gardens
const BUSH = new Color('#34452a'); // holm oak and lentisk clinging to cliffs
const CLIFF_CREAM = new Color('#c2b394'); // the Rock's and the Tete de Chien's beds, from cream to weathered grey
const CLIFF_GREY = new Color('#8e877a');
const SHORE = new Color('#8f877a');
const HARBOUR_WATER = new Color('#1f5f7a');
const OPEN_WATER = new Color('#0e3b5a');

// Detail finer than the terrain grid's vertex colours can draw. Gentle ground: clumps of shrubs, trees and stone a
// few metres across. Steep faces: limestone beds a few metres thick, a shadow line under each ledge, dark weathering
// streaks running down the face, and small shrubs rooted on the ledges and in the gullies; far off the shrubs settle
// into an average share, so the face reads as rock, not patches. Value noise, each scale fading out before a pixel
// spans its cells.
const glslColour = (colour: Color) => `vec3( ${colour.r.toFixed(4)}, ${colour.g.toFixed(4)}, ${colour.b.toFixed(4)} )`;
const TERRAIN_DETAIL = /* glsl */ `
varying vec3 vTerrainPoint;
varying vec3 vTerrainNormal;
float terrainHash( vec2 p ) {
  vec3 q = fract( p.xyx * 0.1031 );
  q += dot( q, q.yzx + 33.33 );
  return fract( ( q.x + q.y ) * q.z );
}
float terrainNoise( vec2 p ) {
  vec2 i = floor( p );
  vec2 f = fract( p );
  f = f * f * ( 3.0 - 2.0 * f );
  return mix( mix( terrainHash( i ), terrainHash( i + vec2( 1.0, 0.0 ) ), f.x ), mix( terrainHash( i + vec2( 0.0, 1.0 ) ), terrainHash( i + vec2( 1.0, 1.0 ) ), f.x ), f.y );
}
float terrainOctave( vec2 p, vec2 cell, float blur ) {
  return ( terrainNoise( p / cell + cell.x ) - 0.5 ) * ( 1.0 - smoothstep( 0.25, 1.0, blur / min( cell.x, cell.y ) ) );
}
vec3 cliffSurface( vec2 across, float blur, float green ) {
  float farness = smoothstep( 1.5, 8.0, blur );
  // beside the road the face is metres away: grain, cracks and leaves no bigger than a hand, gone before a pixel spans them
  float close = 1.0 - smoothstep( 0.05, 0.3, blur );
  // beds about 2.4 m thick, each its own tone, wandering a little along the face, with a shadow line under each
  float bedAt = across.y / 2.4 + 0.3 * terrainOctave( across, vec2( 14.0, 60.0 ), blur ) + close * ( 0.34 * terrainOctave( across, vec2( 2.6, 5.0 ), blur ) + 0.1 * terrainOctave( across, vec2( 0.7, 1.4 ), blur ) );
  float inBed = fract( bedAt );
  float tone = mix( terrainHash( vec2( floor( bedAt ), 3.7 ) ), 0.5, farness );
  float ledge = ( 1.0 - smoothstep( 0.0, 0.1 + 0.2 * blur, inBed ) ) * ( 1.0 - farness );
  // weathering streaks: narrow across, tall down the face
  float streak = max( 0.0, terrainOctave( across, vec2( 1.4, 30.0 ), blur ) + terrainOctave( across, vec2( 4.5, 90.0 ), blur ) );
  vec3 rock = mix( ${glslColour(CLIFF_CREAM)}, ${glslColour(CLIFF_GREY)}, tone ) * ( 1.0 - 0.5 * ledge ) * ( 1.0 - 0.8 * streak );
  if ( close > 0.0 ) {
    float grain = terrainOctave( across, vec2( 0.9, 0.5 ), blur ) + 0.8 * terrainOctave( across, vec2( 0.3, 0.17 ), blur );
    float crack = 1.0 - smoothstep( 0.0, 0.05 + blur, abs( terrainOctave( across + 7.0, vec2( 1.7, 3.4 ), blur ) + 0.4 * terrainOctave( across, vec2( 0.6, 0.9 ), blur ) ) );
    float layer = 1.0 - smoothstep( 0.0, 0.12, fract( bedAt * 4.0 + 0.6 * grain ) );
    rock *= 1.0 + close * ( 0.75 * grain - 0.38 * crack - 0.16 * layer );
  }
  // shrubs: low wide tufts rooted just above each ledge; a steady share once they are smaller than a pixel
  float tuft = terrainOctave( across, vec2( 2.2, 0.9 ), blur ) + 0.5 * terrainOctave( across, vec2( 6.0, 2.5 ), blur );
  tuft += close * ( 0.42 * terrainOctave( across, vec2( 0.45, 0.35 ), blur ) + 0.3 * terrainOctave( across, vec2( 0.16, 0.13 ), blur ) );
  float foothold = 0.3 * ( 1.0 - smoothstep( 0.05, 0.35, inBed ) ) + 0.25 * green;
  float edge = clamp( blur / 6.0, 0.05, 0.3 );
  float cover = mix( smoothstep( 0.4 - edge, 0.4 + edge, tuft + foothold ), 0.18 + 0.3 * green, farness );
  float leaf = 1.0 + close * ( 1.5 * terrainOctave( across + 3.0, vec2( 0.2, 0.16 ), blur ) + 0.9 * terrainOctave( across, vec2( 0.8, 0.6 ), blur ) );
  return mix( rock, ${glslColour(BUSH)} * mix( 1.0, 1.5, close ) * leaf, cover );
}
vec3 terrainSurface( vec3 albedo ) {
  vec3 n = normalize( vTerrainNormal );
  vec3 footprint = fwidth( vTerrainPoint );
  float blur = max( max( footprint.x, footprint.y ), footprint.z );
  float green = smoothstep( 0.0, 0.04, albedo.g - albedo.r );
  // the same slopes the vertex paint turns to limestone: 29 to 48 degrees
  float face = smoothstep( 0.12, 0.33, 1.0 - n.y );
  if ( face < 1.0 ) {
    float grain = terrainOctave( vTerrainPoint.xz, vec2( 2.5 ), blur ) + terrainOctave( vTerrainPoint.xz, vec2( 11.0 ), blur );
    albedo *= 1.0 + ( 1.0 - face ) * grain * mix( 0.3, 0.75, green );
  }
  if ( face > 0.0 ) {
    vec2 across = vec2( abs( n.x ) > abs( n.z ) ? vTerrainPoint.z : vTerrainPoint.x, vTerrainPoint.y );
    albedo = mix( albedo, cliffSurface( across, blur, green ), face );
  }
  return albedo;
}
`;

// The sea's normal map is a data texture, so a lost context re-uploads it without help.
export interface IBackdrop extends IDisposable {
  readonly root: Group; // main scene: far band meshes and the hills' depth twin
  jobs(): IBuildJob[];
  update(timeS: number): void; // drifts the sea's ripples
  setTier(tier: ITier): void; // Low draws the land from every other grid line, a quarter of the triangles
}

/** The lowest corner of the terrain cell under a point in the city: the ground as drawn never dips below it there. */
export const terrainFloor = (site: ISite, x: number, z: number) => {
  const x0 = CITY_BOUNDS.minX + Math.floor((x - CITY_BOUNDS.minX) / INNER_STEP) * INNER_STEP;
  const z0 = CITY_BOUNDS.minZ + Math.floor((z - CITY_BOUNDS.minZ) / INNER_STEP) * INNER_STEP;
  return Math.min(site.ground(x0, z0), site.ground(x0 + INNER_STEP, z0), site.ground(x0, z0 + INNER_STEP), site.ground(x0 + INNER_STEP, z0 + INNER_STEP));
};

/** One axis of the terrain grid: 10 m steps across the city, then steps growing outward to the far edge. */
const axis = (from: number, to: number, centre: number) => {
  const values: number[] = [];
  for (let v = from; v <= to; v += INNER_STEP) values.push(v);
  let step = INNER_STEP;
  let v = to;
  while (v < centre + SPAN) {
    step *= GROWTH;
    v += step;
    values.push(v);
  }
  step = INNER_STEP;
  v = from;
  while (v > centre - SPAN) {
    step *= GROWTH;
    v -= step;
    values.unshift(v);
  }
  return values;
};

export interface IBackdropDeps {
  readonly site: ISite;
  readonly shade: IShade;
  readonly load: ILoadQuality;
  readonly renderer: WebGLRenderer;
  readonly band: IFarBand;
  readonly isGarden: (x: number, z: number) => boolean; // landmark lawns and planted slopes
}

export const createBackdrop = (deps: IBackdropDeps): IBackdrop => {
  const { site, shade, load, band, isGarden } = deps;
  const root = new Group();

  // terrain grid
  const centreX = (CITY_BOUNDS.minX + CITY_BOUNDS.maxX) / 2;
  const centreZ = (CITY_BOUNDS.minZ + CITY_BOUNDS.maxZ) / 2;
  const xs = axis(CITY_BOUNDS.minX, CITY_BOUNDS.maxX, centreX);
  const zs = axis(CITY_BOUNDS.minZ, CITY_BOUNDS.maxZ, centreZ);
  const cols = xs.length;
  const rows = zs.length;
  const heights = new Float32Array(cols * rows);
  const positions = new Float32Array(cols * rows * 3);
  const normals = new Float32Array(cols * rows * 3);
  const colours = new Float32Array(cols * rows * 3);
  const sunVisibility = new Float32Array(cols * rows).fill(1);
  const colour = new Color();
  const terraced = new Color();

  const paint = (x: number, z: number, h: number, steep: number) => {
    const coast = site.coast(x, z);
    if (coast < 12 && h < 6) return colour.copy(SHORE);
    if (isGarden(x, z)) return colour.copy(GARDEN);
    if (site.inCity(x, z) && !pointInPolygon(x, z, ROCK)) {
      // streets and courtyards where it is level; where it climbs, gardens behind stone retaining walls
      colour.copy(PAVING).lerp(GARDEN, smoothstep(0.45, 0.7, fbm2(x / 40, z / 40, 3)));
      terraced.copy(WALLS).lerp(PINES, smoothstep(0.38, 0.62, fbm2(x / 18, z / 18, 2)));
      return colour.lerp(terraced, smoothstep(0.3, 0.7, steep));
    }
    colour.copy(MAQUIS).lerp(PINES, smoothstep(0.4, 0.65, fbm2(x / 180, z / 180, 3)));
    colour.lerp(DRY_GRASS, 0.55 * smoothstep(0.5, 0.75, fbm2(x / 90 + 7, z / 90, 3)));
    // bare limestone where it is steep (the Tete de Chien, the Rock's faces), evenly: noise here, interpolated across
    // 10 m triangles, was the camouflage; the detail shader draws the beds and shrubs. The ridge tops thin out to scrub.
    colour.lerp(LIMESTONE, smoothstep(0.55, 1.1, steep));
    return colour.lerp(HIGH_GROUND, 0.5 * smoothstep(450, 800, h) * (0.6 + fbm2(x / 60, z / 60, 2)));
  };

  const fillRows = (from: number, to: number) => {
    for (let j = from; j < to; j++) {
      for (let i = 0; i < cols; i++) {
        const k = j * cols + i;
        heights[k] = site.ground(xs[i], zs[j]);
        positions[k * 3] = xs[i];
        positions[k * 3 + 1] = heights[k];
        positions[k * 3 + 2] = zs[j];
      }
    }
  };

  const shadeRows = (from: number, to: number) => {
    for (let j = from; j < to; j++) {
      for (let i = 0; i < cols; i++) {
        const k = j * cols + i;
        const x = xs[i];
        const z = zs[j];
        const left = heights[j * cols + Math.max(0, i - 1)];
        const right = heights[j * cols + Math.min(cols - 1, i + 1)];
        const back = heights[Math.max(0, j - 1) * cols + i];
        const front = heights[Math.min(rows - 1, j + 1) * cols + i];
        const dx = xs[Math.min(cols - 1, i + 1)] - xs[Math.max(0, i - 1)];
        const dz = zs[Math.min(rows - 1, j + 1)] - zs[Math.max(0, j - 1)];
        const gx = (right - left) / dx;
        const gz = (front - back) / dz;
        const steep = Math.hypot(gx, gz);
        const length = Math.sqrt(1 + steep * steep);
        normals[k * 3] = -gx / length;
        normals[k * 3 + 1] = 1 / length;
        normals[k * 3 + 2] = -gz / length;
        paint(x, z, heights[k], steep).toArray(colours, k * 3);
        if (site.inCity(x, z)) sunVisibility[k] = shade.visibility(x, heights[k] + 0.3, z);
      }
    }
  };

  // The quads between each row and the next, skipping those under the sea plane, and the same over every other grid
  // line for Low. The depth twin only matters over the city, where the track world stands, and comes in square tiles
  // there so three culls what is out of view or reach; it stays fine on every tier, so the city meets the land exactly.
  const index = new Uint32Array((cols - 1) * (rows - 1) * 6);
  let indexCount = 0;
  const coarseIndex = new Uint32Array(Math.ceil((cols - 1) / 2) * Math.ceil((rows - 1) / 2) * 6);
  let coarseCount = 0;
  const twinTilesX = Math.ceil((CITY_BOUNDS.maxX - CITY_BOUNDS.minX) / TWIN_TILE);
  const twinTilesZ = Math.ceil((CITY_BOUNDS.maxZ - CITY_BOUNDS.minZ) / TWIN_TILE);
  const twinTiles = Array.from({ length: twinTilesX * twinTilesZ }, () => ({
    index: new Uint32Array(Math.ceil(TWIN_TILE / INNER_STEP) ** 2 * 6),
    count: 0,
    low: Infinity,
    high: -Infinity,
  }));
  const dry = (k: number) => heights[k] > WATER_Y - 0.5;
  const underDeck = (k: number) => site.underDeck(positions[k * 3], positions[k * 3 + 2]);
  const coarseRow = (j: number) => {
    const j2 = Math.min(rows - 1, j + 2);
    for (let i = 0; i + 1 < cols; i += 2) {
      const i2 = Math.min(cols - 1, i + 2);
      const a = j * cols + i;
      const b = j * cols + i2;
      const c = j2 * cols + i;
      const d = j2 * cols + i2;
      if (!dry(a) && !dry(b) && !dry(c) && !dry(d)) continue;
      coarseIndex.set([a, c, b, b, c, d], coarseCount);
      coarseCount += 6;
    }
  };
  const indexRows = (from: number, to: number) => {
    for (let j = from; j < Math.min(to, rows - 1); j++) {
      if (j % 2 === 0) coarseRow(j);
      for (let i = 0; i + 1 < cols; i++) {
        const a = j * cols + i;
        const b = a + 1;
        const c = a + cols;
        const d = c + 1;
        if (!dry(a) && !dry(b) && !dry(c) && !dry(d)) continue;
        const quad = [a, c, b, b, c, d] as const;
        index.set(quad, indexCount);
        indexCount += 6;
        const tx = Math.floor((xs[i] - CITY_BOUNDS.minX) / TWIN_TILE);
        const tz = Math.floor((zs[j] - CITY_BOUNDS.minZ) / TWIN_TILE);
        if (tx < 0 || tz < 0 || tx >= twinTilesX || tz >= twinTilesZ) continue;
        // 10 m triangles cannot step down beside a road deck: they slope out through its retaining wall, so in depth
        // they give way and the wall draws over them
        if (quad.some(underDeck)) continue;
        const tile = twinTiles[tz * twinTilesX + tx];
        tile.index.set(quad, tile.count);
        tile.count += 6;
        tile.low = Math.min(tile.low, heights[a], heights[b], heights[c], heights[d]);
        tile.high = Math.max(tile.high, heights[a], heights[b], heights[c], heights[d]);
      }
    }
  };

  const terrainMaterial = withSunVisibility(new MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0 }), 'terrain', {
    then: (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vTerrainPoint;\nvarying vec3 vTerrainNormal;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvTerrainPoint = position;\nvTerrainNormal = normal;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>\n${TERRAIN_DETAIL}`)
        .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb = terrainSurface( diffuseColor.rgb );');
      band.patch(shader);
    },
  });
  const terrain: BufferGeometry[] = []; // the band's meshes, then the twin's tiles
  const land: Mesh[] = []; // fine, then coarse
  let coarse = false;
  let twinFar = SPAN; // setTier narrows it to the tier's far plane
  const showTier = () => land.forEach((mesh, k) => (mesh.visible = (k === 1) === coarse));
  const buildTerrain = () => {
    const attributes = {
      position: new BufferAttribute(positions, 3),
      normal: new BufferAttribute(normals, 3),
      color: new BufferAttribute(colours, 3),
      sunVisibility: new BufferAttribute(sunVisibility, 1),
    };
    const sharing = (part: Uint32Array) => {
      const geometry = new BufferGeometry();
      for (const [name, attribute] of Object.entries(attributes)) geometry.setAttribute(name, attribute);
      geometry.setIndex(new BufferAttribute(part, 1));
      terrain.push(geometry);
      return geometry;
    };
    for (const part of [index.subarray(0, indexCount), coarseIndex.subarray(0, coarseCount)]) {
      const mesh = new Mesh(sharing(part), terrainMaterial);
      band.add(mesh);
      root.add(mesh);
      land.push(mesh);
    }
    showTier();
    twinTiles.forEach((tile, t) => {
      if (tile.count === 0) return;
      const x = CITY_BOUNDS.minX + (t % twinTilesX) * TWIN_TILE;
      const z = CITY_BOUNDS.minZ + Math.floor(t / twinTilesX) * TWIN_TILE;
      const geometry = sharing(tile.index.subarray(0, tile.count));
      // from the tile's own extent: computing it would walk every vertex of the shared attributes
      geometry.boundingSphere = new Box3(new Vector3(x, tile.low, z), new Vector3(x + TWIN_TILE, tile.high, z + TWIN_TILE)).getBoundingSphere(new Sphere());
      root.add(band.depthTwin(geometry));
    });
  };

  // sea: rings round the city, coloured from harbour teal to open water by distance from the shore, under ripples
  // summed in load jobs into a tileable normal map
  let rippleHeights = new Float32Array(RIPPLE_PX * RIPPLE_PX);
  const along = new Float32Array(RIPPLE_PX * 2);
  const rippleRows = (from: number, to: number) => {
    for (const { kx, ky, phase, amplitude } of RIPPLE_WAVES) {
      for (let x = 0; x < RIPPLE_PX; x++) {
        const a = (2 * Math.PI * kx * x) / RIPPLE_PX;
        along[x * 2] = Math.sin(a) * amplitude;
        along[x * 2 + 1] = Math.cos(a) * amplitude;
      }
      for (let y = from; y < to; y++) {
        const b = (2 * Math.PI * ky * y) / RIPPLE_PX + phase;
        const sinB = Math.sin(b);
        const cosB = Math.cos(b);
        // sin(a + b) = sin a cos b + cos a sin b: two products a pixel instead of a sine
        for (let x = 0; x < RIPPLE_PX; x++) rippleHeights[y * RIPPLE_PX + x] += along[x * 2] * cosB + along[x * 2 + 1] * sinB;
      }
    }
  };
  const ripplePixels = new Uint8Array(RIPPLE_PX * RIPPLE_PX * 4);
  const rippleNormals = (from: number, to: number) => {
    const at = (x: number, y: number) => rippleHeights[((y + RIPPLE_PX) % RIPPLE_PX) * RIPPLE_PX + ((x + RIPPLE_PX) % RIPPLE_PX)];
    for (let y = from; y < to; y++) {
      for (let x = 0; x < RIPPLE_PX; x++) {
        // rows run up the texture (no flip), so the slope along v is the row below less the row above
        const nx = (at(x - 1, y) - at(x + 1, y)) * RIPPLE_SLOPE;
        const ny = (at(x, y - 1) - at(x, y + 1)) * RIPPLE_SLOPE;
        const inv = 1 / Math.sqrt(nx * nx + ny * ny + 1);
        const o = (y * RIPPLE_PX + x) * 4;
        ripplePixels[o] = (nx * inv * 0.5 + 0.5) * 255;
        ripplePixels[o + 1] = (ny * inv * 0.5 + 0.5) * 255;
        ripplePixels[o + 2] = (inv * 0.5 + 0.5) * 255;
        ripplePixels[o + 3] = 255;
      }
    }
  };
  const ripples = new DataTexture(ripplePixels, RIPPLE_PX, RIPPLE_PX);
  ripples.wrapS = ripples.wrapT = RepeatWrapping;
  ripples.magFilter = LinearFilter;
  ripples.minFilter = LinearMipmapLinearFilter;
  ripples.generateMipmaps = true;
  ripples.anisotropy = load.anisotropy;
  ripples.repeat.set(1800, 1800);
  const seaMaterial = new MeshStandardMaterial({ vertexColors: true, roughness: 0.07, metalness: 0, normalMap: ripples, normalScale: new Vector2(0.5, 0.5) });
  seaMaterial.onBeforeCompile = (shader) => {
    // the capture's hazy horizon would turn the bay white at grazing angles; photos of it show deep blue
    shader.fragmentShader = shader.fragmentShader.replace('#include <lights_fragment_maps>', '#include <lights_fragment_maps>\nradiance *= 0.5;');
    band.patch(shader);
  };
  seaMaterial.customProgramCacheKey = () => 'sea';
  // rings round the city, so colour can follow the shore
  const seaVertices = (SEA_RINGS + 1) * SEA_SEGMENTS;
  const seaPositions = new Float32Array(seaVertices * 3);
  const seaColours = new Float32Array(seaVertices * 3);
  const seaUvs = new Float32Array(seaVertices * 2);
  const fillRings = (from: number, to: number) => {
    for (let r = from; r < to; r++) {
      const radius = r === 0 ? 0 : SEA_INNER * Math.pow(SPAN / SEA_INNER, (r - 1) / (SEA_RINGS - 1));
      for (let k = 0; k < SEA_SEGMENTS; k++) {
        const v = r * SEA_SEGMENTS + k;
        const a = (k / SEA_SEGMENTS) * Math.PI * 2;
        const x = centreX + Math.cos(a) * radius;
        const z = centreZ + Math.sin(a) * radius;
        seaPositions[v * 3] = x;
        seaPositions[v * 3 + 1] = WATER_Y;
        seaPositions[v * 3 + 2] = z;
        seaUvs[v * 2] = x / (2 * SPAN) + 0.5;
        seaUvs[v * 2 + 1] = 0.5 - z / (2 * SPAN);
        colour.copy(HARBOUR_WATER).lerp(OPEN_WATER, smoothstep(30, 900, -site.coast(x, z))).toArray(seaColours, v * 3);
      }
    }
  };
  const uploadRipples = () => {
    ripples.needsUpdate = true;
    deps.renderer.initTexture(ripples);
    rippleHeights = new Float32Array(0);
  };
  let sea: Mesh | null = null;
  let seaTwin: BufferGeometry | null = null;
  // the depth twin only matters inside the tier's far plane: rings beyond it are never tested against
  const ringsWithin = (far: number) => Math.min(SEA_RINGS, Math.ceil(1 + ((SEA_RINGS - 1) * Math.log(far / SEA_INNER)) / Math.log(SPAN / SEA_INNER)) + 1);
  const trimTwin = () => seaTwin?.setDrawRange(0, ringsWithin(twinFar) * SEA_SEGMENTS * 6);
  const buildSea = () => {
    const index = new Uint32Array(SEA_RINGS * SEA_SEGMENTS * 6);
    for (let r = 0; r < SEA_RINGS; r++) {
      for (let k = 0; k < SEA_SEGMENTS; k++) {
        const a = r * SEA_SEGMENTS + k;
        const b = r * SEA_SEGMENTS + ((k + 1) % SEA_SEGMENTS);
        index.set([a, b + SEA_SEGMENTS, a + SEA_SEGMENTS, a, b, b + SEA_SEGMENTS], (r * SEA_SEGMENTS + k) * 6);
      }
    }
    const up = new Float32Array(seaVertices * 3);
    for (let v = 0; v < seaVertices; v++) up[v * 3 + 1] = 1;
    const rings = new BufferGeometry();
    rings.setAttribute('position', new BufferAttribute(seaPositions, 3));
    rings.setAttribute('normal', new BufferAttribute(up, 3));
    rings.setAttribute('uv', new BufferAttribute(seaUvs, 2));
    rings.setAttribute('color', new BufferAttribute(seaColours, 3));
    rings.setIndex(new BufferAttribute(index, 1));
    sea = new Mesh(rings, seaMaterial);
    band.add(sea);
    // in depth too, so nothing in the track world shows through the water from below it; its own index, so the
    // tier can trim it without touching the band's rings
    seaTwin = new BufferGeometry();
    for (const name of ['position', 'normal', 'uv', 'color']) seaTwin.setAttribute(name, rings.getAttribute(name));
    seaTwin.setIndex(rings.getIndex());
    seaTwin.boundingSphere = new Sphere(new Vector3(centreX, WATER_Y, centreZ), SPAN);
    trimTwin();
    root.add(sea, band.depthTwin(seaTwin));
  };

  return {
    root,
    jobs: () => [
      // a row a job: rows through the city cost the most, with sun visibility and the city's ground
      ...slicedJobs('hills', rows, rows, fillRows),
      ...slicedJobs('hills', rows, rows, (from, to) => {
        shadeRows(from, to);
        indexRows(from, to);
      }),
      { label: 'hills', weight: 2, run: buildTerrain },
      ...slicedJobs('sea', 32, RIPPLE_PX, rippleRows),
      ...slicedJobs('sea', 16, RIPPLE_PX, rippleNormals),
      { label: 'sea', weight: 1, run: uploadRipples },
      ...slicedJobs('sea', SEA_RINGS + 1, SEA_RINGS + 1, fillRings),
      { label: 'sea', weight: 1, run: buildSea },
    ],
    update(timeS) {
      ripples.offset.set(timeS * 0.004, timeS * 0.0025);
    },
    setTier(tier) {
      coarse = tier.name === 'low';
      showTier();
      twinFar = tier.far;
      trimTwin();
    },
    dispose() {
      for (const geometry of terrain) geometry.dispose();
      terrainMaterial.dispose();
      sea?.geometry.dispose();
      seaTwin?.dispose();
      seaMaterial.dispose();
      ripples.dispose();
    },
  };
};
