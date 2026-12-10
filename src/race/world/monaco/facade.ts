// One facade material for every building in Monaco: city instances, their far copy and the landmarks. Windows,
// shutters, balconies and shopfronts come from a painted atlas, one cell per bay and storey, laid out in metres by the
// shader, with parallax so openings read as recessed. Instance colour tints only the plaster.
import { BufferGeometry, Float32BufferAttribute, MeshStandardMaterial } from 'three';
import { createCanvasTexture, type ICanvasTexture } from '../canvas';
import type { IFarBand } from '../far';
import { createRandom, type TRandom } from '../random';
import { OPEN_SKY, WORLD_LIGHT, worldLight } from './sun';

export const BAY = 3.4; // metres per window bay
export const STOREY = 3.2;
export const GROUND = 4.4; // the street level storey is taller
export const PARAPET = 0.9;

/** Atlas rows. A building has an upper style and a street level style; roofs pick their own cells. */
export const STYLE = {
  classic: 0, // tall windows with louvred shutters and French balconies
  modern: 1, // wide glazing behind balcony bands, the 1970s towers
  ornate: 2, // Belle Epoque openings between pilasters
  terrace: 3, // hotel style full height glazing behind slab edges
  shops: 4, // street level: shopfronts and doors
  lobby: 5, // street level: glass lobbies and garage doors
  roof: 6, // flat roofs 0 to 3, terracotta tiles 4 to 7
  plain: 7, // small service windows, for side walls at street level
} as const;

/** Packs the facade attribute's x: upper style plus 8 times street style. */
export const facadeStyle = (upper: number, street: number) => upper + 8 * street;

/** Wall height for a building with this many upper floors, so storeys line up with the atlas. */
export const facadeHeight = (floors: number) => GROUND + floors * STOREY + PARAPET;

const CELL_PX = 128;
const ATLAS_PX = CELL_PX * 8;

const SHUTTERS = ['#4f6b4a', '#5f7a62', '#6d8473', '#56708a', '#7a8a7d', '#6a5240', '#8a8f86', '#3f5a52'];
const INTERIORS = ['#1a1c20', '#24221f', '#16181b', '#2a2724', '#1e2226', '#33302b'];
const CURTAINS = ['#c9b89a', '#d8d0c0', '#b8a48a', '#e2dccf', '#a89880'];
const PLASTER = '#d6d6d4'; // tinted per building; kept below white so tints stay saturated
/** The atlas plaster in linear light: a building colour divided by this reproduces itself on the plaster. */
export const PLASTER_LINEAR = 0.665;
const STONE = '#e6e0d2';
const IRON = '#2a2b2c';

type TMode = 'albedo' | 'data';

// The colour map and the data map are painted in two passes with the same seeds, so they line up exactly.
interface IPainter {
  random: TRandom;
  cell(col: number, row: number, width: number, height: number): void; // later coordinates are metres in this cell
  rect(x: number, y: number, w: number, h: number, colour: string, tint: number, roughness: number, opening: number, alpha?: number): void;
}

const createPainter = (ctx: CanvasRenderingContext2D, mode: TMode): IPainter => {
  let ox = 0;
  let oy = 0;
  let sx = 1;
  let sy = 1;
  return {
    random: createRandom(1),
    cell(col, row, width, height) {
      ox = col * CELL_PX;
      oy = (7 - row) * CELL_PX; // the upload flips the canvas, so row 0 is painted at the bottom
      sx = CELL_PX / width;
      sy = CELL_PX / height;
    },
    rect(x, y, w, h, colour, tint, roughness, opening, alpha = 1) {
      if (mode === 'data') {
        if (alpha < 1) return; // weathering marks change colour only
        ctx.fillStyle = `rgb(${Math.round(tint * 255)},${Math.round(roughness * 255)},${Math.round(opening * 255)})`;
      } else {
        ctx.fillStyle = colour;
        ctx.globalAlpha = alpha;
      }
      ctx.fillRect(ox + x * sx, oy + CELL_PX - (y + h) * sy, w * sx, h * sy);
      ctx.globalAlpha = 1;
    },
  };
};

/** Plaster with faint mottling, the base of every wall cell. */
const paintWall = (p: IPainter, w: number, h: number, shade = 1) => {
  p.rect(0, 0, w, h, PLASTER, 1, 0.88, 0);
  for (let i = 0; i < 40; i++) {
    const v = Math.round((0.78 + p.random() * 0.12) * shade * 255);
    p.rect(p.random() * w, p.random() * h, 0.2 + p.random() * 0.8, 0.1 + p.random() * 0.5, `rgb(${v},${v},${v})`, 1, 0.9, 0, 0.08);
  }
};

/** An opening: dark interior behind glass, curtains, a frame and optional glazing bars. */
const paintOpening = (p: IPainter, x: number, y: number, w: number, h: number, frame: string, bars: boolean) => {
  p.rect(x, y, w, h, INTERIORS[Math.floor(p.random() * INTERIORS.length)], 0, 0.06, 1);
  if (p.random() < 0.55) {
    const curtain = CURTAINS[Math.floor(p.random() * CURTAINS.length)];
    const share = 0.2 + p.random() * 0.3;
    p.rect(x + 0.06, y + 0.06, w * share, h - 0.12, curtain, 0, 0.1, 1);
    if (p.random() < 0.6) p.rect(x + w * (1 - share) - 0.06, y + 0.06, w * share, h - 0.12, curtain, 0, 0.1, 1);
  }
  const bar = 0.07;
  p.rect(x, y, w, bar, frame, 0, 0.5, 1);
  p.rect(x, y + h - bar, w, bar, frame, 0, 0.5, 1);
  p.rect(x, y, bar, h, frame, 0, 0.5, 1);
  p.rect(x + w - bar, y, bar, h, frame, 0, 0.5, 1);
  if (bars) {
    p.rect(x + w / 2 - bar / 2, y, bar, h, frame, 0, 0.5, 1);
    p.rect(x, y + h * 0.62, w, bar * 0.8, frame, 0, 0.5, 1);
  }
};

/** Louvred shutter leaf, flat on the wall. */
const paintShutter = (p: IPainter, x: number, y: number, w: number, h: number, colour: string) => {
  p.rect(x, y, w, h, colour, 0, 0.55, 0);
  for (let s = y + 0.1; s < y + h - 0.08; s += 0.09) p.rect(x + 0.05, s, w - 0.1, 0.035, 'rgba(0,0,0,0.28)', 0, 0.6, 0);
  p.rect(x, y, 0.05, h, 'rgba(0,0,0,0.3)', 0, 0.6, 0);
};

/** Wrought iron railing across the lower part of an opening, in the wall plane so the interior shows behind it. */
const paintRailing = (p: IPainter, x: number, y: number, w: number, h: number) => {
  p.rect(x, y + h - 0.06, w, 0.06, IRON, 0, 0.45, 0);
  p.rect(x, y, w, 0.05, IRON, 0, 0.45, 0);
  for (let b = x + 0.06; b < x + w - 0.03; b += 0.13) p.rect(b, y, 0.035, h, IRON, 0, 0.45, 0);
};

const paintSill = (p: IPainter, x: number, y: number, w: number) => {
  p.rect(x - 0.12, y - 0.12, w + 0.24, 0.12, STONE, 0.25, 0.8, 0);
  p.rect(x - 0.1, y - 0.2, w + 0.2, 0.08, 'rgba(60,55,50,0.55)', 0.6, 0.9, 0);
};

const paintClassic = (p: IPainter, variant: number) => {
  paintWall(p, BAY, STOREY);
  const door = variant >= 4;
  const ow = 1.3;
  const ox = (BAY - ow) / 2;
  const oy = door ? 0.05 : 0.85;
  const oh = door ? 2.45 : 1.75;
  p.rect(ox - 0.16, oy - 0.05, ow + 0.32, oh + 0.21, STONE, 0.3, 0.8, 0);
  paintOpening(p, ox, oy, ow, oh, '#ece6da', true);
  p.rect(ox - 0.18, oy + oh + 0.16, ow + 0.36, 0.12, 'rgba(70,64,58,0.45)', 0.6, 0.9, 0);
  if (door) paintRailing(p, ox - 0.05, oy, ow + 0.1, 1.0);
  else paintSill(p, ox, oy, ow);
  const colour = SHUTTERS[Math.floor(p.random() * SHUTTERS.length)];
  const state = variant % 4; // 0 open, 1 closed, 2 one leaf closed, 3 none
  if (state === 0 || state === 2) {
    paintShutter(p, ox - ow / 2 - 0.18, oy, ow / 2, oh, colour);
    paintShutter(p, state === 0 ? ox + ow + 0.18 : ox + ow / 2, oy, ow / 2, oh, colour);
  } else if (state === 1) {
    paintShutter(p, ox, oy, ow / 2, oh, colour);
    paintShutter(p, ox + ow / 2, oy, ow / 2, oh, colour);
  }
};

const paintModern = (p: IPainter, variant: number) => {
  paintWall(p, BAY, STOREY);
  const slab = 0.32;
  p.rect(0, 0, BAY, slab, '#efede8', 0.15, 0.75, 0);
  p.rect(0, slab, BAY, 0.08, 'rgba(40,40,40,0.5)', 0, 0.9, 0);
  paintOpening(p, 0.25, slab + 0.1, BAY - 0.5, STOREY - slab - 0.4, '#b8bcbe', false);
  const blind = variant % 4;
  if (blind === 1 || blind === 2) {
    const awning = ['#2d6fb6', '#e07b2d', '#e9e4d8', '#3d7f6e'][Math.floor(p.random() * 4)];
    const drop = blind === 1 ? 0.7 : 1.4;
    p.rect(0.2, STOREY - 0.3 - drop, BAY - 0.4, drop, awning, 0, 0.8, 0);
    for (let x = 0.2; x < BAY - 0.3; x += 0.5) p.rect(x, STOREY - 0.3 - drop, 0.22, drop, 'rgba(255,255,255,0.35)', 0, 0.8, 0);
  }
  // balcony front across the bay: frosted glass or painted metal, with a rail on top
  p.rect(0.1, slab + 0.08, BAY - 0.2, 1.0, variant >= 4 ? '#93a6aa' : '#e1e1dc', 0, variant >= 4 ? 0.15 : 0.6, 0);
  p.rect(0.1, slab + 1.03, BAY - 0.2, 0.06, '#9aa0a3', 0, 0.35, 0);
};

const paintOrnate = (p: IPainter, variant: number) => {
  paintWall(p, BAY, STOREY);
  p.rect(0, 0, 0.42, STOREY, STONE, 0.35, 0.8, 0);
  p.rect(0.42, 0, 0.06, STOREY, 'rgba(70,64,58,0.35)', 0.5, 0.9, 0);
  p.rect(BAY - 0.42, 0, 0.42, STOREY, STONE, 0.35, 0.8, 0);
  p.rect(0, STOREY - 0.28, BAY, 0.28, STONE, 0.3, 0.8, 0);
  p.rect(0, STOREY - 0.36, BAY, 0.08, 'rgba(70,64,58,0.5)', 0.5, 0.9, 0);
  const ow = 1.25;
  const ox = (BAY - ow) / 2;
  const oy = variant >= 4 ? 0.1 : 0.7;
  const oh = STOREY - oy - 0.75;
  p.rect(ox - 0.14, oy - 0.04, ow + 0.28, oh + 0.3, STONE, 0.3, 0.8, 0);
  paintOpening(p, ox, oy, ow, oh, '#efe9dd', true);
  p.rect(ox + ow / 2 - 0.14, oy + oh + 0.02, 0.28, 0.32, STONE, 0.2, 0.8, 0); // keystone
  if (variant >= 4) paintRailing(p, ox - 0.1, oy, ow + 0.2, 0.95);
  else paintSill(p, ox, oy, ow);
  if (variant % 2) {
    const colour = SHUTTERS[Math.floor(p.random() * SHUTTERS.length)];
    paintShutter(p, ox - ow / 2 - 0.15, oy, ow / 2, oh, colour);
    paintShutter(p, ox + ow + 0.15, oy, ow / 2, oh, colour);
  }
};

const paintTerrace = (p: IPainter, variant: number) => {
  p.rect(0, 0, BAY, STOREY, PLASTER, 1, 0.85, 0);
  p.rect(0, 0, BAY, 0.45, '#f2f0ea', 0.1, 0.7, 0);
  p.rect(0, 0.45, BAY, 0.1, 'rgba(30,30,30,0.6)', 0, 0.9, 0);
  paintOpening(p, 0.08, 0.55, BAY - 0.16, STOREY - 0.65, '#8e979b', false);
  p.rect(0, 0.45, BAY, 1.0, variant % 2 ? '#a3b8bc' : '#ebebe6', 0, variant % 2 ? 0.12 : 0.6, 0);
  p.rect(0, 1.42, BAY, 0.05, '#c9ccce', 0, 0.3, 0);
  if (variant >= 6) p.rect(0.1, STOREY - 1.0, BAY - 0.2, 0.8, ['#e9e4d8', '#2d6fb6'][variant - 6], 0, 0.8, 0);
};

const paintShops = (p: IPainter, variant: number) => {
  paintWall(p, BAY, GROUND, 0.92);
  for (let y = 0.45; y < GROUND; y += 0.45) p.rect(0, y, BAY, 0.04, 'rgba(60,55,50,0.35)', 0.6, 0.9, 0); // rusticated joints
  if (variant % 4 === 3) {
    const dw = 1.3;
    p.rect((BAY - dw) / 2 - 0.15, 0, dw + 0.3, 3.05, STONE, 0.3, 0.8, 0);
    p.rect((BAY - dw) / 2, 0, dw, 2.9, '#5a4030', 0, 0.55, 1);
    p.rect((BAY - dw) / 2 + dw / 2 - 0.03, 0, 0.06, 2.9, '#3a2a20', 0, 0.6, 1);
    return;
  }
  const frames = ['#2f3b35', '#3a3330', '#1f2a33', '#e8e2d4', '#5b2f2a'];
  const frame = frames[Math.floor(p.random() * frames.length)];
  p.rect(0.15, 3.15, BAY - 0.3, 0.6, variant >= 4 ? frame : STONE, variant >= 4 ? 0 : 0.3, 0.6, 0);
  paintOpening(p, 0.25, 0.25, BAY - 0.5, 2.8, frame, false);
  p.rect(0.25, 0, BAY - 0.5, 0.25, frame, 0, 0.6, 0);
  if (variant % 4 === 1) p.rect(BAY / 2 - 0.5, 0.25, 1.0, 2.6, '#c8c2b6', 0, 0.12, 1);
};

const paintLobby = (p: IPainter, variant: number) => {
  paintWall(p, BAY, GROUND, 0.95);
  if (variant % 4 === 3) {
    p.rect(0.3, 0, BAY - 0.6, 3.0, '#6f7478', 0, 0.5, 0);
    for (let y = 0.15; y < 3; y += 0.22) p.rect(0.3, y, BAY - 0.6, 0.04, 'rgba(0,0,0,0.3)', 0, 0.5, 0);
    return;
  }
  paintOpening(p, 0.1, 0.05, BAY - 0.2, 3.6, '#c4c8ca', false);
  p.rect(0, 3.7, BAY, 0.25, '#e8e6e0', 0.2, 0.7, 0);
};

const paintRoof = (p: IPainter, variant: number) => {
  const size = 6;
  if (variant < 4) {
    p.rect(0, 0, size, size, ['#8d8a84', '#9a958c', '#7e7c78', '#a39d92'][variant], 0, 0.95, 0);
    for (let i = 0; i < 14; i++) {
      const v = Math.round((0.35 + p.random() * 0.3) * 255);
      p.rect(p.random() * size, p.random() * size, 0.4 + p.random() * 2, 0.4 + p.random() * 2, `rgb(${v},${v},${v})`, 0, 0.95, 0, 0.25);
    }
    p.rect(0, 0, size, 0.12, '#cfcac0', 0, 0.9, 0);
    return;
  }
  p.rect(0, 0, size, size, ['#b5643f', '#a8583a', '#c0714a', '#9e5538'][variant - 4], 0, 0.82, 0);
  for (let y = 0; y < size; y += 0.32) {
    p.rect(0, y, size, 0.07, 'rgba(60,25,15,0.45)', 0, 0.85, 0);
    for (let x = (y / 0.32) % 2 ? 0 : 0.11; x < size; x += 0.22) p.rect(x, y + 0.07, 0.03, 0.25, 'rgba(60,25,15,0.25)', 0, 0.85, 0);
  }
  for (let i = 0; i < 10; i++) {
    p.rect(p.random() * size, p.random() * size, 0.5 + p.random(), 0.3 + p.random(), p.random() < 0.5 ? '#5a4a3a' : '#e0b08a', 0, 0.85, 0, 0.18);
  }
};

const paintPlain = (p: IPainter, variant: number) => {
  paintWall(p, BAY, STOREY);
  if (variant % 3 === 2) return;
  const ow = 0.8;
  const ox = (BAY - ow) / 2 + (variant % 2 ? -0.6 : 0.6);
  paintOpening(p, ox, 1.1, ow, 1.0, '#d8d4cc', false);
  paintSill(p, ox, 1.1, ow);
};

const ROWS: readonly { readonly row: number; readonly w: number; readonly h: number; readonly paint: (p: IPainter, v: number) => void }[] = [
  { row: STYLE.classic, w: BAY, h: STOREY, paint: paintClassic },
  { row: STYLE.modern, w: BAY, h: STOREY, paint: paintModern },
  { row: STYLE.ornate, w: BAY, h: STOREY, paint: paintOrnate },
  { row: STYLE.terrace, w: BAY, h: STOREY, paint: paintTerrace },
  { row: STYLE.shops, w: BAY, h: GROUND, paint: paintShops },
  { row: STYLE.lobby, w: BAY, h: GROUND, paint: paintLobby },
  { row: STYLE.roof, w: 6, h: 6, paint: paintRoof },
  { row: STYLE.plain, w: BAY, h: STOREY, paint: paintPlain },
];

/** One row of the atlas: the eight variants of a style. */
const paintAtlasRow = (ctx: CanvasRenderingContext2D, mode: TMode, part: number) => {
  const { row, w, h, paint } = ROWS[part];
  const painter = createPainter(ctx, mode);
  for (let variant = 0; variant < 8; variant++) {
    painter.random = createRandom(row * 101 + variant * 7 + 3);
    painter.cell(variant, row, w, h);
    paint(painter, variant);
  }
};

const glsl = (n: number) => n.toFixed(3);

// aFacade: x upper style plus 8 times street style, y seed 0..1, z shade height in metres (instances) or baked sun
// visibility 0..1 (landmarks), w hip roof height in metres (instances only).
const VERTEX_PARS = /* glsl */ `
attribute vec4 aFacade;
varying vec2 vFacadeUv; // metres along and up the wall, bays stretched to fit the wall exactly
varying vec4 vFacadeInfo; // upper style, street style, seed, wall height
varying float vFacadeKind; // 0 side wall, 1 street wall, 2 flat roof, 3 tiled roof
varying float vFacadeLevel; // metres above the building's base
varying vec2 vFacadeSun; // shade height, sun visibility
#ifdef FACADE_FAR
uniform float facadeReach;
uniform float facadeDensity;
attribute float aRank; // order within its chunk, 0..1 nearest the kerb first; 2 for buildings only drawn here
attribute vec4 aBounds; // landmarks: centre and radius of the whole landmark
#endif
`;

const VERTEX_NORMAL = /* glsl */ `
#ifdef USE_INSTANCING
  // hip roof faces are stretched to the instance's roof height: correct their normals to match
  if ( abs( normal.y ) > 0.01 && abs( normal.y ) < 0.99 ) {
    float fWallHeight = length( instanceMatrix[ 1 ].xyz );
    objectNormal = normalize( vec3( objectNormal.x, objectNormal.y * fWallHeight / max( aFacade.w, 0.01 ), objectNormal.z ) );
  }
#endif
`;

const VERTEX_MAIN = /* glsl */ `
float fUpper = mod( aFacade.x, 8.0 );
float fStreet = floor( aFacade.x / 8.0 );
#ifdef USE_INSTANCING
  vec3 fScale = vec3( length( instanceMatrix[ 0 ].xyz ), length( instanceMatrix[ 1 ].xyz ), length( instanceMatrix[ 2 ].xyz ) );
  if ( position.y > 1.0 ) transformed.y = 1.0 + ( position.y - 1.0 ) * aFacade.w / fScale.y;
  vFacadeLevel = transformed.y * fScale.y;
  bool fHip = abs( normal.y ) > 0.01 && abs( normal.y ) < 0.99;
  if ( fHip || abs( normal.y ) > 0.5 ) {
    vFacadeUv = ( position.xz + 0.5 ) * fScale.xz;
    vFacadeKind = fHip ? 3.0 : 2.0;
  } else {
    float fWidth = abs( normal.x ) > 0.5 ? fScale.z : fScale.x;
    float fAlong = abs( normal.x ) > 0.5 ? ( 0.5 - normal.x * position.z ) * fScale.z : ( 0.5 + normal.z * position.x ) * fScale.x;
    float fBays = max( 1.0, floor( fWidth / ( ${glsl(BAY)} * ( 0.88 + 0.24 * fract( aFacade.y * 7.3 ) ) ) + 0.5 ) );
    vFacadeUv = vec2( fAlong * fBays * ${glsl(BAY)} / fWidth, vFacadeLevel );
    vFacadeKind = normal.z > 0.5 ? 1.0 : 0.0;
  }
  vFacadeInfo = vec4( fUpper, fStreet, aFacade.y, fScale.y );
  vFacadeSun = vec2( aFacade.z, 1.0 );
#else
  vFacadeUv = uv;
  vFacadeLevel = uv.y;
  vFacadeKind = normal.y > 0.5 ? ( normal.y < 0.97 ? 3.0 : 2.0 ) : 1.0;
  vFacadeInfo = vec4( fUpper, fStreet, aFacade.y, 1e4 );
  vFacadeSun = vec2( -1e4, aFacade.z );
#endif
`;

// The far copy skips buildings the near pass is sure to draw: inside the reach and kept by the tier's density.
const VERTEX_FAR = /* glsl */ `
#if defined( FACADE_FAR ) && defined( USE_INSTANCING )
  vec3 fCentre = ( modelMatrix * instanceMatrix * vec4( 0.0, 0.5, 0.0, 1.0 ) ).xyz;
  if ( aRank < facadeDensity && distance( fCentre, cameraPosition ) + 0.5 * length( fScale ) + aFacade.w < facadeReach ) gl_Position = vec4( 0.0, 0.0, -2.0, 1.0 );
#elif defined( FACADE_FAR )
  if ( distance( aBounds.xyz, cameraPosition ) + aBounds.w < facadeReach ) gl_Position = vec4( 0.0, 0.0, -2.0, 1.0 );
#endif
`;

const FRAGMENT_PARS = /* glsl */ `
uniform sampler2D facadeAlbedo;
uniform sampler2D facadeData;
varying vec2 vFacadeUv;
varying vec4 vFacadeInfo;
varying float vFacadeKind;
varying float vFacadeLevel;
varying vec2 vFacadeSun;

float facadeHash( vec3 p ) {
  p = fract( p * vec3( 0.1031, 0.1030, 0.0973 ) );
  p += dot( p, p.yxz + 33.33 );
  return fract( ( p.x + p.y ) * p.z );
}
`;

// Picks the atlas cell for this fragment, then looks through recessed openings with a one step parallax test.
const FRAGMENT_MAP = /* glsl */ `
vec2 fUv = vFacadeUv;
float fSeed = vFacadeInfo.z;
bool fRoof = vFacadeKind > 1.5;
vec2 fCellSize = vec2( 6.0 );
vec2 fCell;
float fRecess = 0.0;
if ( fRoof ) {
  fCell = vec2( floor( fract( fSeed * 13.7 ) * 4.0 ) + ( vFacadeKind > 2.5 ? 4.0 : 0.0 ), ${glsl(STYLE.roof)} );
} else {
  bool fStreetLevel = fUv.y < ${glsl(GROUND)};
  float fBay = floor( fUv.x / ${glsl(BAY)} );
  float fFloor = fStreetLevel ? -1.0 : floor( ( fUv.y - ${glsl(GROUND)} ) / ${glsl(STOREY)} );
  float fUpperRow = vFacadeInfo.x;
  float fStreetRow = vFacadeKind > 0.5 ? vFacadeInfo.y : ${glsl(STYLE.plain)};
  float fStack = facadeHash( vec3( fBay, fSeed * 97.0, 1.0 ) ) < 0.35 ? 4.0 : 0.0;
  float fState = floor( facadeHash( vec3( fBay, fFloor, fSeed * 31.0 ) ) * 4.0 );
  fCellSize = vec2( ${glsl(BAY)}, fStreetLevel ? ${glsl(GROUND)} : ${glsl(STOREY)} );
  fCell = fStreetLevel ? vec2( floor( facadeHash( vec3( fBay, 7.0, fSeed * 13.0 ) ) * 8.0 ), fStreetRow ) : vec2( fStack + fState, fUpperRow );
  if ( !fStreetLevel ) fUv.y -= ${glsl(GROUND)};
  fRecess = fUpperRow == ${glsl(STYLE.modern)} || fUpperRow == ${glsl(STYLE.terrace)} ? 0.12 : 0.22;
}
vec2 fCellUv = fract( fUv / fCellSize );
vec2 fInset = vec2( 1.5 / ${glsl(CELL_PX)} );
vec2 fGradX = dFdx( vFacadeUv ) / fCellSize / 8.0;
vec2 fGradY = dFdy( vFacadeUv ) / fCellSize / 8.0;
vec2 fAtlasUv = ( fCell + clamp( fCellUv, fInset, 1.0 - fInset ) ) / 8.0;
vec3 fData = textureGrad( facadeData, fAtlasUv, fGradX, fGradY ).rgb;
vec3 fAlbedo = textureGrad( facadeAlbedo, fAtlasUv, fGradX, fGradY ).rgb;
float fTint = fData.r;
float fRough = fData.g;
if ( fData.b > 0.5 && fRecess > 0.0 ) {
  // view direction in the wall's tangent frame from screen derivatives, so curved landmark walls work too
  vec3 fQ0 = dFdx( - vViewPosition );
  vec3 fQ1 = dFdy( - vViewPosition );
  vec3 fN = normalize( vNormal );
  vec3 fQ1Perp = cross( fQ1, fN );
  vec3 fQ0Perp = cross( fN, fQ0 );
  vec3 fT = fQ1Perp * dFdx( vFacadeUv ).x + fQ0Perp * dFdy( vFacadeUv ).x;
  vec3 fB = fQ1Perp * dFdx( vFacadeUv ).y + fQ0Perp * dFdy( vFacadeUv ).y;
  float fDet = max( dot( fT, fT ), dot( fB, fB ) );
  float fScaleT = fDet == 0.0 ? 0.0 : inversesqrt( fDet );
  vec3 fView = normalize( vViewPosition );
  vec3 fTangentView = vec3( dot( fView, fT * fScaleT ), dot( fView, fB * fScaleT ), max( dot( fView, fN ), 0.15 ) );
  vec2 fDeep = fCellUv - fTangentView.xy / fTangentView.z * fRecess / fCellSize;
  vec2 fDeepUv = ( fCell + clamp( fDeep, fInset, 1.0 - fInset ) ) / 8.0;
  vec3 fBack = textureGrad( facadeData, fDeepUv, fGradX, fGradY ).rgb;
  if ( fDeep.x < 0.0 || fDeep.y < 0.0 || fDeep.x > 1.0 || fDeep.y > 1.0 || fBack.b < 0.5 ) {
    // the ray meets the side of the opening first: plaster in its own shadow
    fAlbedo = vec3( 0.55 );
    fTint = 1.0;
    fRough = 0.9;
  } else {
    fAlbedo = textureGrad( facadeAlbedo, fDeepUv, fGradX, fGradY ).rgb;
    fTint = fBack.r;
    fRough = fBack.g;
  }
}
if ( !fRoof && vFacadeLevel > vFacadeInfo.w - ${glsl(PARAPET)} ) {
  // cornice and parapet: a pale moulding with a shadow line under it
  float fBand = ( vFacadeLevel - vFacadeInfo.w + ${glsl(PARAPET)} ) / ${glsl(PARAPET)};
  fAlbedo = vec3( fBand < 0.18 ? 0.5 : fBand > 0.88 ? 0.95 : 0.84 );
  fTint = 0.85;
  fRough = 0.85;
}
// sun below the baked shade line, and a soft darkening over the bottom 2 m of every wall
float facadeSun = smoothstep( vFacadeSun.x - 0.4, vFacadeSun.x + 0.4, vFacadeLevel ) * vFacadeSun.y;
float fFoot = fRoof ? 1.0 : mix( 0.62, 1.0, smoothstep( 0.0, 2.0, vFacadeLevel ) );
diffuseColor.rgb *= fAlbedo * fFoot;
`;

const FRAGMENT_COLOR = /* glsl */ `
#if defined( USE_COLOR )
  diffuseColor.rgb *= mix( vec3( 1.0 ), vColor, fTint );
#endif
`;

export interface IFacades {
  readonly near: MeshStandardMaterial; // main scene: city instances and landmarks
  readonly far: MeshStandardMaterial; // far band copy of the city, the landmarks and the hillside blanket
  setReach(reach: number, density: number): void; // the near pass's tier far and density
  readonly canvases: readonly ICanvasTexture[]; // the colour and data atlases, painted and uploaded by the caller's jobs
  dispose(): void;
}

export const createFacades = (anisotropy: number, band: IFarBand): IFacades => {
  const atlas = (srgb: boolean, mode: TMode) =>
    createCanvasTexture({
      label: 'facades',
      width: ATLAS_PX,
      height: ATLAS_PX,
      srgb,
      anisotropy,
      parts: ROWS.length,
      draw: (ctx, _width, _height, part) => paintAtlasRow(ctx, mode, part),
    });
  const albedo = atlas(true, 'albedo');
  const data = atlas(false, 'data');
  const reach = { value: 1e4 };
  const density = { value: 1 };
  const create = (far: boolean) => {
    const material = new MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 0, vertexColors: true });
    material.onBeforeCompile = (shader) => {
      shader.uniforms.facadeAlbedo = { value: albedo.texture };
      shader.uniforms.facadeData = { value: data.texture };
      shader.uniforms.facadeReach = reach;
      shader.uniforms.facadeDensity = density;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `${far ? '#define FACADE_FAR\n' : ''}#include <common>\n${VERTEX_PARS}`)
        .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>\n${VERTEX_NORMAL}`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>\n${VERTEX_MAIN}`)
        .replace('#include <project_vertex>', `#include <project_vertex>\n${VERTEX_FAR}`);
      shader.fragmentShader = worldLight(
        shader.fragmentShader
          .replace('#include <common>', `#include <common>\n${FRAGMENT_PARS}`)
          .replace('#include <map_fragment>', FRAGMENT_MAP)
          .replace('#include <color_fragment>', FRAGMENT_COLOR)
          .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = fRough;'),
        'facadeSun',
        OPEN_SKY,
      );
      if (far) band.patch(shader);
    };
    material.customProgramCacheKey = () => `${WORLD_LIGHT}/${far ? 'facade-far' : 'facade-near'}`;
    return material;
  };
  const near = create(false);
  const far = create(true);
  return {
    near,
    far,
    setReach(nextReach, nextDensity) {
      reach.value = nextReach;
      density.value = nextDensity;
    },
    canvases: [albedo, data],
    dispose() {
      albedo.dispose();
      data.dispose();
      near.dispose();
      far.dispose();
    },
  };
};

/** Unit building for instancing: walls from y 0 to 1 with the street face toward +Z, and a hip roof from y 1 to 2
 * that the shader stretches to each instance's roof height (zero leaves a flat roof). */
export const createBuildingGeometry = () => {
  const positions: number[] = [];
  const normals: number[] = [];
  const face = (corners: readonly number[]) => {
    const ux = corners[3] - corners[0];
    const uy = corners[4] - corners[1];
    const uz = corners[5] - corners[2];
    const vx = corners[6] - corners[0];
    const vy = corners[7] - corners[1];
    const vz = corners[8] - corners[2];
    const nx = uy * vz - uz * vy;
    const ny = uz * vx - ux * vz;
    const nz = ux * vy - uy * vx;
    const length = Math.hypot(nx, ny, nz);
    const count = corners.length / 3;
    for (let i = 1; i + 1 < count; i++) {
      for (const k of [0, i, i + 1]) {
        positions.push(corners[k * 3], corners[k * 3 + 1], corners[k * 3 + 2]);
        normals.push(nx / length, ny / length, nz / length);
      }
    }
  };
  const h = 0.5;
  const ridge = 0.3;
  face([-h, 0, h, h, 0, h, h, 1, h, -h, 1, h]); // street
  face([h, 0, -h, -h, 0, -h, -h, 1, -h, h, 1, -h]); // back
  face([h, 0, h, h, 0, -h, h, 1, -h, h, 1, h]); // +x side
  face([-h, 0, -h, -h, 0, h, -h, 1, h, -h, 1, -h]); // -x side
  face([-h, 1, h, h, 1, h, h, 1, -h, -h, 1, -h]); // flat roof
  face([-h, 1, h, h, 1, h, ridge, 2, 0, -ridge, 2, 0]);
  face([h, 1, -h, -h, 1, -h, -ridge, 2, 0, ridge, 2, 0]);
  face([h, 1, h, h, 1, -h, ridge, 2, 0]);
  face([-h, 1, -h, -h, 1, h, -ridge, 2, 0]);
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new Float32BufferAttribute(normals, 3));
  geometry.setAttribute('color', new Float32BufferAttribute(new Float32Array(positions.length).fill(1), 3));
  return geometry;
};
