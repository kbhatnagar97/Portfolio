// Marks on the bodywork without a triangle or a draw call more: each decal is a box in car space that projects one
// texture cell onto the surfaces facing it, evaluated by the paint and carbon shaders. A pair is placed on the right
// and repeated on the left; text keeps reading as on the real car, and a shape (the charging bull) is mirrored, so it
// faces the nose on both sides.
import type { IUniform, Texture } from 'three';
import type { IDecalRect } from '../brands/decal';

export type TVec3 = readonly [number, number, number];

/** A share of a cell, as fractions of the painted image from its top left: [left, top, right, bottom]. */
export type TCrop = readonly [number, number, number, number];

/** Where a mark lies on the car and how it is turned. */
export interface IPlacement {
  readonly at: TVec3; // centre in car space; a pair is given on the right, x > 0
  readonly facing: TVec3; // outward normal of the surface it lies on
  readonly up: TVec3; // roughly where the top of the mark points
  readonly width?: number; // metres along the reading direction; from height and the cell's aspect when left out
  readonly height?: number; // metres; from width and the cell's aspect when left out
  readonly tilt?: number; // radians the reading direction turns toward `up`, for a slanted mark
  readonly depth?: number; // half thickness of the box along the facing, metres
  readonly pair?: 'text' | 'shape';
  readonly mirror?: boolean; // the image is drawn flipped: a mark that faces the wrong way on the right side
}

export interface IDecal extends IPlacement {
  readonly sampler: string; // the GLSL sampler that holds the cell
  readonly cell: IDecalRect;
  readonly crop?: TCrop;
}

/** A car's marks: the decals on its paint and on its carbon, and the textures their samplers name. */
export interface ICarDecals {
  readonly textures: Readonly<Record<string, Texture>>;
  readonly paint: readonly IDecal[];
  readonly carbon: readonly IDecal[];
}

export const samplersGlsl = (decals: ICarDecals) => Object.keys(decals.textures).map((name) => `uniform sampler2D ${name};`).join('\n');

export const samplerUniforms = (decals: ICarDecals): Record<string, IUniform<Texture>> =>
  Object.fromEntries(Object.entries(decals.textures).map(([name, texture]) => [name, { value: texture }]));

const DEPTH = 0.06;
const f = (x: number) => x.toFixed(5);
const vec3 = (v: TVec3) => `vec3( ${v.map(f).join(', ')} )`;

const norm = (v: TVec3): TVec3 => {
  const l = Math.hypot(...v) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};
const cross = (a: TVec3, b: TVec3): TVec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const scale = (v: TVec3, k: number): TVec3 => [v[0] * k, v[1] * k, v[2] * k];
const add = (a: TVec3, b: TVec3): TVec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];

/** The cell's rectangle after the crop, in uv with v up, and its aspect. */
const cropped = (cell: IDecalRect, crop: TCrop = [0, 0, 1, 1]): IDecalRect => {
  const [left, top, right, bottom] = crop;
  return {
    x: cell.x + left * cell.w,
    y: cell.y + (1 - bottom) * cell.h,
    w: (right - left) * cell.w,
    h: (bottom - top) * cell.h,
    aspect: (cell.aspect * (right - left)) / (bottom - top),
  };
};

/** Unit reading, top and facing directions (u × v = w on the right side) and the size, for a mark of `aspect`. */
const frameOf = (p: IPlacement, aspect: number) => {
  const w = norm(p.facing);
  let u = norm(cross(p.up, w));
  let v = cross(w, u);
  if (p.tilt) {
    const c = Math.cos(p.tilt);
    const s = Math.sin(p.tilt);
    [u, v] = [add(scale(u, c), scale(v, s)), add(scale(v, c), scale(u, -s))];
  }
  const width = p.width ?? (p.height ?? 0.1) * aspect;
  const height = p.height ?? width / aspect;
  return { u, v, w, width, height, depth: p.depth ?? DEPTH };
};

/** GLSL helpers every decal shader needs once: the premultiplied blend and one cell read through a decal's frame. */
export const DECAL_HELPERS = /* glsl */ `
vec4 decalOver( vec4 below, vec4 above ) {
	return above + below * ( 1.0 - above.a );
}

// q is the point in the decal's frame: within ±0.5 across its face and ±1 through its depth; qx and qy its derivatives
vec4 decalRead( sampler2D atlas, vec4 cell, vec3 q, vec3 qx, vec3 qy, float facing ) {
	if ( facing <= 0.0 || cell.z <= 0.0 || any( greaterThan( abs( q ), vec3( 0.5, 0.5, 1.0 ) ) ) ) return vec4( 0.0 );
	vec2 uv = cell.xy + ( q.xy + 0.5 ) * cell.zw;
	return textureGrad( atlas, uv, qx.xy * cell.zw, qy.xy * cell.zw ) * facing;
}`;

/** The shared start of a decal function: derivatives in uniform control flow, then the mirrored point for pairs. */
const PROLOGUE = /* glsl */ `
	vec3 dx = dFdx( p );
	vec3 dy = dFdy( p );
	float side = p.x < 0.0 ? -1.0 : 1.0;
	vec3 pm = vec3( abs( p.x ), p.y, p.z );
	vec3 nm = vec3( n.x * side, n.y, n.z );
	vec3 dxm = vec3( dx.x * side, dx.y, dx.z );
	vec3 dym = vec3( dy.x * side, dy.y, dy.z );
	vec4 acc = vec4( 0.0 );`;

/**
 * One decal's GLSL: its cell from `cell` (a GLSL vec4), the mark shrunk inside the box by `fit` (a GLSL vec2). The
 * axis aligned bounds skip the frame for every point outside the box.
 */
const decalCall = (p: IPlacement, sampler: string, aspect: number, cell: string, fit = 'vec2( 1.0 )') => {
  const { u, v, w, width, height, depth } = frameOf(p, aspect);
  const half = (i: number) => Math.abs(u[i]) * (width / 2) + Math.abs(v[i]) * (height / 2) + Math.abs(w[i]) * depth + 1e-3;
  const bound: TVec3 = [half(0), half(1), half(2)];
  const axes = [...scale(u, 1 / width), ...scale(v, 1 / height), ...scale(w, 1 / depth)];
  const [at, n, dx, dy] = p.pair ? ['pm', 'nm', 'dxm', 'dym'] : ['p', 'n', 'dx', 'dy'];
  const sign = p.mirror ? '-1.0' : '1.0';
  const flip = p.pair === 'text' ? `side * ${sign}` : sign;
  return /* glsl */ `
	{
		vec3 r = ${at} - ${vec3(p.at)};
		if ( all( lessThan( abs( r ), ${vec3(bound)} ) ) ) {
			mat3 frame = mat3( ${axes.map(f).join(', ')} );
			vec2 k = vec2( ${flip}, 1.0 ) * ${fit};
			vec3 q = r * frame;
			vec3 qx = ${dx} * frame;
			vec3 qy = ${dy} * frame;
			q.xy *= k;
			qx.xy *= k;
			qy.xy *= k;
			acc = decalOver( acc, decalRead( ${sampler}, ${cell}, q, qx, qy, smoothstep( 0.2, 0.45, dot( ${n}, ${vec3(w)} ) ) ) );
		}
	}`;
};

const cellVec4 = (rect: IDecalRect) => `vec4( ${[rect.x, rect.y, rect.w, rect.h].map(f).join(', ')} )`;

/** GLSL: vec4 name( vec3 p, vec3 n ), every decal over car space point p with normal n, premultiplied, later on top. */
export const decalsGlsl = (name: string, decals: readonly IDecal[]) => /* glsl */ `
vec4 ${name}( vec3 p, vec3 n ) {${PROLOGUE}
${decals
  .map((d) => {
    const rect = cropped(d.cell, d.crop);
    return decalCall(d, d.sampler, rect.aspect, cellVec4(rect));
  })
  .join('\n')}
	return acc;
}`;

/** A slot's width over its height: the box every car's own mark is fitted into. */
export const slotAspect = (slot: IPlacement) => {
  if (slot.width === undefined || slot.height === undefined) throw new Error('a decal slot needs its width and height');
  return slot.width / slot.height;
};

/** How much smaller than a slot of `slotRatio` a mark of `aspect` shows, so it keeps its shape: [across, up]. */
export const fitIn = (aspect: number, slotRatio: number): readonly [number, number] =>
  aspect > slotRatio ? [1, aspect / slotRatio] : [slotRatio / aspect, 1];

/**
 * GLSL: vec4 name( vec3 p, vec3 n, int base ), marks whose cells change per car: slot i reads its cell from
 * `cells[ base + i ]` and its fit from `fits[ base + i ].xy`; an empty cell draws nothing. Boxes are fixed in car space.
 */
export const slotDecalsGlsl = (name: string, slots: readonly IPlacement[], sampler: string, cells: string, fits: string) => /* glsl */ `
vec4 ${name}( vec3 p, vec3 n, int base ) {${PROLOGUE}
${slots.map((slot, i) => decalCall(slot, sampler, slotAspect(slot), `${cells}[ base + ${i} ]`, `${fits}[ base + ${i} ].xy`)).join('\n')}
	return acc;
}`;
