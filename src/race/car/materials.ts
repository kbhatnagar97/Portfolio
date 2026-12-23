// Car materials (gdd 13.3, car-realism 6). Every lit material carries the car light patch: the key light (the
// floodlight pool the car sits in) scaled by its smoothed visibility, ambient light by the sky visibility. The paint,
// carbon, wheels, brakes, lights and steering wheel trim also read their own vertex attributes through small shader
// patches. Uniform values change per frame; no setting ever forces a recompile. The GLSL for the livery, the wheels
// and the active flaps is shared with the rival cars.
import { Color, Matrix4, MeshBasicMaterial, MeshPhysicalMaterial, MeshStandardMaterial, NeverDepth, ShaderChunk, Vector2 } from 'three';
import type { IUniform, Material } from 'three';
import type { ITier } from '../contracts';
import { DECAL_HELPERS, decalsGlsl, samplersGlsl, samplerUniforms } from './decals';
import type { ICarDecals } from './decals';
import { FLAP_OPEN, PART } from './parts';
import { COLOURS, COMPOUNDS } from './spec';
import { WHEEL_BANDS, WHEEL_PAD } from './textures';
import type { ICarTextures } from './textures';
import { SURFACE } from './wheels';

/** Values the car view writes every frame; shared by reference with every program that reads them. */
export interface ICarUniforms {
  readonly sun: IUniform<number>; // smoothed sun visibility, 0 in shade or the tunnel
  readonly sky: IUniform<number>; // sky visibility, 0.12 deep in the tunnel
  readonly flake: IUniform<number>; // metallic flake strength: 1 on the High tier, 0 elsewhere
  readonly suspension: IUniform<Matrix4[]>; // 8: each upright seen from the body, then the same with steering
  readonly corners: IUniform<Matrix4[]>; // 4: steering about each hub, identity at the rear
  readonly spin: IUniform<Float32Array>; // 4: wheel turns as a share of one revolution
  readonly blur: IUniform<number>; // wheel atlas band, 0 sharp to 2 ring blur
  readonly glow: IUniform<Float32Array>; // 4: brake disc glow
  readonly lights: IUniform<Vector2>; // rain light and amber mirror strips, 0..1
  readonly aero: IUniform<number>; // active aero: 0 corner mode, 1 straight line mode with the flaps open
  readonly hoop: IUniform<number>; // metres the halo's hoop is lifted by, in the cockpit view only
}

export interface ICarMaterials {
  readonly paint: MeshPhysicalMaterial;
  readonly carbon: MeshPhysicalMaterial;
  readonly glass: MeshStandardMaterial;
  readonly lights: MeshStandardMaterial;
  readonly exhaust: MeshPhysicalMaterial;
  readonly wheels: MeshStandardMaterial;
  readonly brakes: MeshStandardMaterial;
  readonly helmet: MeshPhysicalMaterial;
  readonly visor: MeshPhysicalMaterial;
  readonly trim: MeshStandardMaterial; // the shift paddles, coloured per vertex
  readonly display: MeshBasicMaterial;
  readonly proxy: MeshBasicMaterial; // draws nothing in the main pass; the shadow pass uses its own depth material
  readonly uniforms: ICarUniforms;
  dispose(): void;
}

export const f = (x: number) => x.toFixed(5);
/** sRGB hex as a GLSL linear colour, the space the shaders light in. */
export const linear = (hex: number, scale = 1) => {
  const c = new Color(hex);
  return `vec3( ${f(c.r * scale)}, ${f(c.g * scale)}, ${f(c.b * scale)} )`;
};

export type TEdit = readonly [include: string, code: string];

interface IPatch {
  readonly uniforms?: Record<string, IUniform>;
  readonly vertexHead?: string; // declarations
  readonly vertex?: readonly TEdit[]; // code placed after the named include
  readonly fragmentHead?: string;
  readonly fragment?: readonly TEdit[];
}

/** The light patch: one smoothed sun factor and one sky factor, written once a frame for every car material. */
export interface ILight {
  readonly sun: IUniform<number>;
  readonly sky: IUniform<number>;
}

// The sun is scaled where three reads the directional light, before RE_Direct splits it into diffuse, specular and
// the clear coat's own specular, so all three darken together in shade.
const DIRECT = 'getDirectionalLightInfo( directionalLight, directLight );';
const SUN_LIGHTS = ShaderChunk.lights_fragment_begin.replace(DIRECT, `${DIRECT}\n\t\tdirectLight.color *= uSun;`);
// sky light here is ambient plus hemisphere; reflections follow the environment map, which the world swaps in the tunnel
const SKY_LIGHT = '#if defined( RE_IndirectDiffuse )\n\tirradiance *= uSky;\n#endif\n#include <lights_fragment_end>';
const LIGHT_KEY = 'car-light-v2';
/** The cars leave alpha 0 behind them: the post pipeline's motion blur keeps those pixels sharp. */
export const CAR_MASK = 'gl_FragColor.a = 0.0;';

// a three upgrade that moves an anchor would silently drop a patch; development stops on it instead
const anchorIn = (source: string, include: string) => {
  const anchor = `#include <${include}>`;
  if (import.meta.env.DEV && !source.includes(anchor)) throw new Error(`car shader patch: ${anchor} not found`);
  return anchor;
};
export const after = (source: string, include: string, code: string) => {
  const anchor = anchorIn(source, include);
  return source.replace(anchor, `${anchor}\n${code}`);
};
const swap = (source: string, include: string, code: string) => source.replace(anchorIn(source, include), code);

/**
 * Installs the car light patch plus a material's own edits. Every distinct patch needs its own program key, or three
 * would hand one material's program to another of the same kind; the key is 'car-light-v1' plus the patch name.
 */
export const patch = <T extends Material>(material: T, name: string, light: ILight, p: IPatch): T => {
  if (import.meta.env.DEV && !ShaderChunk.lights_fragment_begin.includes(DIRECT)) throw new Error('car shader patch: sun anchor not found');
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, p.uniforms, { uSun: light.sun, uSky: light.sky });
    // edits go in last first, so two edits after one include keep their written order
    let vertex = after(shader.vertexShader, 'common', p.vertexHead ?? '');
    for (const [include, code] of [...(p.vertex ?? [])].reverse()) vertex = after(vertex, include, code);
    let fragment = after(shader.fragmentShader, 'common', `uniform float uSun;\nuniform float uSky;\n${p.fragmentHead ?? ''}`);
    for (const [include, code] of [...(p.fragment ?? [])].reverse()) fragment = after(fragment, include, code);
    fragment = after(fragment, 'dithering_fragment', CAR_MASK);
    fragment = swap(fragment, 'lights_fragment_begin', SUN_LIGHTS);
    shader.vertexShader = vertex;
    shader.fragmentShader = swap(fragment, 'lights_fragment_end', SKY_LIGHT);
  };
  material.customProgramCacheKey = () => (name ? `${LIGHT_KEY} ${name}` : LIGHT_KEY);
  return material;
};

// Baked occlusion darkens sky light only; specular keeps half of it so recesses still catch reflections.
export const OCCLUSION: TEdit = [
  'aomap_fragment',
  `reflectedLight.indirectDiffuse *= vAO;
reflectedLight.indirectSpecular *= mix( 1.0, vAO, 0.5 );
#ifdef USE_CLEARCOAT
	clearcoatSpecularIndirect *= mix( 1.0, vAO, 0.5 );
#endif`,
];

const WEAVE_REPEAT = 31.25; // one twill tile per 32 mm: 2 mm tows (car-realism 6.2)

export const CARBON_WEAVE = /* glsl */ `
vec3 carbonWeave( vec3 p, vec3 n ) {
	vec3 w = pow( abs( n ), vec3( 4.0 ) );
	w /= w.x + w.y + w.z;
	return texture( uWeave, p.zy * ${f(WEAVE_REPEAT)} ).rgb * w.x
		+ texture( uWeave, p.xz * ${f(WEAVE_REPEAT)} ).rgb * w.y
		+ texture( uWeave, p.xy * ${f(WEAVE_REPEAT)} ).rgb * w.z;
}`;

/** GLSL: a surface's finish, soft masks that fade thin lines over the pixel footprint, and an integer hash. */
export const FINISH_GLSL = /* glsl */ `
struct Finish { vec3 colour; float rough; float metal; float coat; float coatRough; float flake; float glow; };

Finish finishMix( Finish a, Finish b, float t ) {
	return Finish( mix( a.colour, b.colour, t ), mix( a.rough, b.rough, t ), mix( a.metal, b.metal, t ), mix( a.coat, b.coat, t ),
		mix( a.coatRough, b.coatRough, t ), mix( a.flake, b.flake, t ), mix( a.glow, b.glow, t ) );
}

// 1 between lo and hi; edges soften over the pixel footprint, so thin lines fade instead of crawling
float band( float x, float lo, float hi ) {
	float w = 0.75 * fwidth( x ) + 1e-5;
	return max( 0.0, smoothstep( lo - w, lo + w, x ) - smoothstep( hi - w, hi + w, x ) );
}

float above( float x, float edge ) {
	float w = 0.75 * fwidth( x ) + 1e-5;
	return smoothstep( edge - w, edge + w, x );
}

uvec3 pcg3( uvec3 v ) {
	v = v * 1664525u + 1013904223u;
	v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
	v ^= v >> 16u;
	v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
	return v;
}`;

/** GLSL: a flap group's turn at aero01 = open, and the turn of a (z, y) point or direction by cos c and sin s. */
export const FLAP_GLSL = /* glsl */ `
float flapAngle( float group, float open ) {
	return group < 0.5 ? 0.0 : open * ( group < 1.5 ? ${f(FLAP_OPEN.front)} : ${f(FLAP_OPEN.rear)} );
}

vec2 flapTurn( vec2 zy, float c, float s ) {
	return vec2( zy.x * c - zy.y * s, zy.x * s + zy.y * c );
}`;

/** Vertex edits that turn the active flaps on their hinges; the livery reads the unturned position and normal. */
export const flapVertex = (open: string): readonly TEdit[] => [
  [
    'beginnormal_vertex',
    `float flapA = flapAngle( aFlap.x, ${open} );\nfloat flapC = cos( flapA );\nfloat flapS = sin( flapA );\nobjectNormal.zy = flapTurn( objectNormal.zy, flapC, flapS );`,
  ],
  ['begin_vertex', 'transformed.zy = aFlap.zy + flapTurn( transformed.zy - aFlap.zy, flapC, flapS );'],
];

// a satin base under a glossy clear coat: the coat alone catches the floodlights and the neon as crisp highlights
const BASE = { rough: 0.42, metal: 0.15, flake: 0.6 };

/**
 * GLSL: livery(), a car's finish from car space position and normal (vCarPos, vCarNormal) and each piece's family
 * (vPart): the part's own finish from bodywork( p, n ), then the marks, a premultiplied GLSL vec4 of p and n, over
 * every part but the cockpit and the driver.
 */
const markedLiveryGlsl = (marks: string) => /* glsl */ `
Finish livery() {
	vec3 n = normalize( vCarNormal );
	vec3 p = vCarPos;
	// the marks first: their derivatives need the whole pixel quad, before any part returns early
	vec4 mark = ${marks};
	Finish finish = bodywork( p, n );
	int part = int( vPart + 0.5 );
	if ( part == ${PART.interior} || part == ${PART.suit} ) return finish;
	finish.colour = finish.colour * ( 1.0 - mark.a ) + mark.rgb;
	finish.rough = mix( finish.rough, 0.3, mark.a );
	finish.metal *= 1.0 - mark.a;
	finish.flake *= 1.0 - mark.a;
	return finish;
}`;

/**
 * GLSL: a rival's livery from car space position and normal and each piece's family and own coordinates (vPart,
 * vLivery), car-realism 5.9 and 12.3. base, accent and line are GLSL colours; marks is a premultiplied GLSL vec4 of p
 * and n, such as the team's marks and the car's number.
 */
export const liveryGlsl = (base: string, accent: string, line: string, marks = 'vec4( 0.0 )') => /* glsl */ `
Finish bodywork( vec3 p, vec3 n ) {
	float ax = abs( p.x );
	float outward = n.x * sign( p.x );
	Finish navy = Finish( ${base}, ${f(BASE.rough)}, ${f(BASE.metal)}, 1.0, 0.0, ${f(BASE.flake)}, 0.0 );
	Finish red = Finish( ${accent}, 0.38, 0.0, 1.0, 0.0, 0.0, 0.0 );
	Finish yellow = Finish( ${line}, 0.4, 0.0, 1.0, 0.0, 0.0, 0.0 );
	Finish carbon = Finish( carbonWeave( p, n ), 0.5, 0.0, 0.6, 0.22, 0.0, 0.0 );

	// every mask is computed before the part is chosen, so derivatives and texture reads stay in uniform control flow
	float tip = above( -p.z, 2.58 + 1.43 * ax );
	float zr = p.z + 0.3;
	float centre = 0.5 - ( zr < 0.0 ? 0.25 / 1.69 : 0.42 / 1.96 ) * zr * zr;
	float halfWidth = 0.045 * smoothstep( -1.6, -1.1, p.z ) * ( 1.0 - smoothstep( 0.7, 1.1, p.z ) );
	float flank = smoothstep( 0.45, 0.6, abs( n.x ) ) * step( 0.12, ax );
	float rise = p.y - centre;
	float sweep = band( rise, -halfWidth, halfWidth ) * flank;
	float pin = band( rise, halfWidth, halfWidth + 0.006 ) * flank * smoothstep( 0.0, 0.01, halfWidth );
	float spine = band( p.x, -0.02, 0.02 ) * band( p.z, 0.8, 2.0 ) * step( 0.3, n.y );
	float seam = band( p.z, -1.752, -1.748 );

	Finish body = finishMix( navy, red, max( tip, max( sweep, spine ) ) );
	body = finishMix( body, yellow, pin );
	body.colour *= 1.0 - 0.6 * seam;

	Finish wing = finishMix( carbon, navy, smoothstep( -0.15, 0.15, n.y ) );
	float outer = smoothstep( 0.1, 0.3, outward );
	float trailing = 1.0 - above( vLivery.y, 0.015 );
	float plateTop = 1.0 - above( vLivery.y, 0.06 );
	float platePin = band( vLivery.y, 0.06, 0.066 );
	float foot = above( p.y, 0.1 );
	float rearTop = 1.0 - above( vLivery.y, 0.1 );
	float rearPin = band( vLivery.y, 0.1, 0.108 );
	float haloLine = band( vLivery.x, 0.2335, 0.2665 );

	int part = int( vPart + 0.5 );
	if ( part == ${PART.carbon} ) return carbon;
	if ( part == ${PART.halo} ) return finishMix( carbon, yellow, haloLine );
	if ( part == ${PART.wing} ) return wing;
	if ( part == ${PART.wingStripe} ) return finishMix( wing, red, trailing );
	if ( part == ${PART.frontPlate} ) return finishMix( carbon, finishMix( finishMix( navy, red, plateTop ), yellow, platePin ), outer * foot );
	if ( part == ${PART.rearPlate} ) return finishMix( carbon, finishMix( finishMix( navy, red, rearTop ), yellow, rearPin ), outer );
	if ( part == ${PART.lip} ) return red;
	if ( part == ${PART.tcam} ) return Finish( ${linear(COLOURS.tcam)}, 0.42, 0.0, 1.0, 0.0, 0.0, 0.15 );
	if ( part == ${PART.interior} ) return Finish( ${linear(COLOURS.interior)}, 0.85, 0.0, 0.0, 0.0, 0.0, 0.0 );
	if ( part == ${PART.navy} ) return navy;
	if ( part == ${PART.suit} ) return Finish( ${base} * 0.8, 0.9, 0.0, 0.0, 0.0, 0.0, 0.0 );
	return body;
}
${markedLiveryGlsl(marks)}`;

// the nose number lies on the flat top just ahead of the front suspension, where the slim nose is wide enough for it
const NOSE_NUMBER = { z: -1.95, length: 0.15, width: 0.16 };

/**
 * GLSL: carNumber( p, n, ax ), the car's number, premultiplied, on top of the nose (read from in front of the car) and
 * on both faces of the fin. `read` turns a GLSL uv in the number's unit square into the GLSL that samples it.
 */
export const carNumberGlsl = (read: (uv: string) => string) => /* glsl */ `
vec4 numberMark( vec2 uv, float mask ) {
	vec2 inside = step( vec2( 0.0 ), uv ) * step( uv, vec2( 1.0 ) );
	vec4 t = ${read('clamp( uv, 0.0, 1.0 )')};
	return vec4( t.rgb * t.a, t.a ) * ( inside.x * inside.y * mask );
}

vec4 carNumber( vec3 p, vec3 n, float ax ) {
	vec2 nose = vec2( ( ${f(NOSE_NUMBER.width / 2)} - p.x ) / ${f(NOSE_NUMBER.width)}, ( p.z - ${f(NOSE_NUMBER.z)} ) / ${f(NOSE_NUMBER.length)} );
	return numberMark( nose, step( 0.4, n.y ) * step( p.y, 0.6 ) )
		+ numberMark( vec2( p.x > 0.0 ? ( 1.15 - p.z ) / 0.2 : ( p.z - 0.95 ) / 0.2, ( p.y - 0.75 ) / 0.14 ), step( ax, 0.01 ) * step( 0.8, abs( n.x ) ) );
}`;

// a satin coat, thinner and rougher than the rivals' gloss, spreads the floodlights into soft highlights
const PLAYER_COAT = { strength: 0.7, rough: 0.28 };
const JACQUARD = { cell: 0.032, gap: 0.12 }; // diamond diagonal in metres; gap is the blue left round each, in cells
const JACQUARD_FILL = (1 - 2 * JACQUARD.gap) ** 2; // share of a cell its diamond covers

/**
 * GLSL: the jacquard, dark diamonds on a 45 degree lattice projected along each axis. Density is read at a cell's
 * centre so a gradient adds whole diamonds, never cut ones; below about a pixel per diamond it fades to its mean.
 */
const JACQUARD_GLSL = /* glsl */ `
struct Fleck { vec2 centre; float mask; float hash; float footprint; };

Fleck jacquardCell( vec2 q, int salt ) {
	vec2 g = vec2( q.x + q.y, q.y - q.x ) * ${f(1 / JACQUARD.cell)};
	vec2 id = floor( g );
	vec2 c = fract( g ) - 0.5;
	float footprint = fwidth( g.x ) + fwidth( g.y );
	float w = 0.5 * footprint + 1e-5;
	float mask = smoothstep( ${f(JACQUARD.gap)} - w, ${f(JACQUARD.gap)} + w, 0.5 - max( abs( c.x ), abs( c.y ) ) );
	vec2 mid = ( id + 0.5 ) * ${f(JACQUARD.cell)};
	uvec3 h = pcg3( uvec3( ivec3( ivec2( id ), salt ) + 32768 ) );
	return Fleck( 0.5 * vec2( mid.x - mid.y, mid.x + mid.y ), mask, float( h.x ) * ( 1.0 / 4294967295.0 ), footprint );
}

float fleckCover( Fleck cell, float density ) {
	float sharp = step( cell.hash, density ) * cell.mask;
	return mix( sharp, density * ${f(JACQUARD_FILL)}, smoothstep( 0.4, 1.0, cell.footprint ) );
}

// the dark line runs low along the nose and at mid flank from the sidepods back
float darkLine( float z ) {
	return mix( 0.17, 0.45, smoothstep( -1.5, -0.7, z ) );
}

// sparse over the top; on the flanks closing up toward the dark line and thickening toward the gearbox
float fleckDensity( float y, float z, float side ) {
	float line = darkLine( z );
	float low = 1.0 - smoothstep( line - 0.05, line + 0.28, y );
	return clamp( 0.05 + side * ( 0.95 * low + 0.3 * smoothstep( 0.8, 1.7, z ) ), 0.0, 1.0 );
}

float jacquard( vec3 p, vec3 n, float side ) {
	vec3 w = pow( abs( n ), vec3( 6.0 ) );
	w /= w.x + w.y + w.z;
	Fleck sx = jacquardCell( p.zy, 1 );
	Fleck sy = jacquardCell( p.xz, 2 );
	Fleck sz = jacquardCell( p.xy, 3 );
	return fleckCover( sx, fleckDensity( sx.centre.y, sx.centre.x, side ) ) * w.x
		+ fleckCover( sy, fleckDensity( p.y, sy.centre.y, side ) ) * w.y
		+ fleckCover( sz, fleckDensity( sz.centre.y, p.z, side ) ) * w.z;
}`;

/**
 * GLSL: the player's RB22 livery (replica spec a.2): gloss blue with the dark jacquard speckle, black below the dark
 * line, the yellow nose cone and airbox; the brand marks and the number come over it as decals. The halo, carbon,
 * cockpit and suit keep the finishes of the rivals' livery.
 */
const playerLiveryGlsl = (decals: ICarDecals) => /* glsl */ `
${JACQUARD_GLSL}
${DECAL_HELPERS}
${decalsGlsl('carDecals', decals.paint)}

Finish bodywork( vec3 p, vec3 n ) {
	float ax = abs( p.x );
	float outward = n.x * sign( p.x );
	Finish blue = Finish( ${linear(COLOURS.blue)}, ${f(BASE.rough)}, ${f(BASE.metal)}, ${f(PLAYER_COAT.strength)}, ${f(PLAYER_COAT.rough)}, ${f(BASE.flake)}, 0.0 );
	Finish fleck = Finish( ${linear(COLOURS.fleck)}, 0.42, 0.0, ${f(PLAYER_COAT.strength)}, ${f(PLAYER_COAT.rough)}, 0.0, 0.0 );
	Finish ink = Finish( ${linear(COLOURS.ink)}, 0.42, 0.0, ${f(PLAYER_COAT.strength)}, ${f(PLAYER_COAT.rough)}, 0.0, 0.0 );
	Finish gold = Finish( ${linear(COLOURS.gold)}, 0.4, 0.0, ${f(PLAYER_COAT.strength)}, ${f(PLAYER_COAT.rough)}, 0.0, 0.0 );
	Finish red = Finish( ${linear(COLOURS.scarlet)}, 0.38, 0.0, ${f(PLAYER_COAT.strength)}, ${f(PLAYER_COAT.rough)}, 0.0, 0.0 );
	Finish maroon = Finish( ${linear(COLOURS.maroon)}, 0.4, 0.0, ${f(PLAYER_COAT.strength)}, ${f(PLAYER_COAT.rough)}, 0.0, 0.0 );
	Finish haloLine = Finish( ${linear(COLOURS.yellow)}, 0.4, 0.0, 1.0, 0.0, 0.0, 0.0 );
	Finish carbon = Finish( carbonWeave( p, n ), 0.5, 0.0, 0.6, 0.22, 0.0, 0.0 );

	// every mask is computed before the part is chosen, so derivatives and texture reads stay in uniform control flow
	float side = smoothstep( 0.25, 0.65, abs( n.x ) + max( -n.y, 0.0 ) );
	float line = darkLine( p.z );
	float solid = side * ( 1.0 - smoothstep( line - 0.14, line - 0.03, p.y ) );
	// the cockpit's inner walls stay plain, so the onboard view keeps its calm frame
	float facingIn = 1.0 - smoothstep( -0.4, -0.1, outward );
	float speckle = jacquard( p, n, side ) * ( 1.0 - facingIn );
	// yellow nose cone: ahead of a line rising from the nose's lower edge to its top, a hand's width ahead of the number
	float noseGold = above( p.y - 0.83 * p.z, 2.22 ) * step( -0.35, n.y );
	// yellow airbox: the head of the engine cover down its flanks, the back edge leaning forward toward the sidepods; the
	// cockpit's inner walls stay plain
	float finFace = step( ax, 0.01 ) * step( 0.8, abs( n.x ) );
	float airbox = above( p.y, 0.64 ) * ( 1.0 - above( p.z, 0.47 + 0.5 * ( p.y - 0.86 ) ) ) * ( 1.0 - finFace ) * ( 1.0 - facingIn );
	float seam = band( p.z, -1.752, -1.748 );

	Finish body = finishMix( finishMix( blue, fleck, speckle ), ink, solid );
	body = finishMix( body, gold, max( noseGold, airbox ) );
	body.colour *= 1.0 - 0.6 * seam;

	// wings: blue over the front elements, black over the rear ones, carbon underneath; the active flaps' trailing edges
	// in red show which elements move
	Finish wing = finishMix( carbon, finishMix( blue, ink, step( 0.9, p.z ) ), smoothstep( -0.15, 0.15, n.y ) );
	float trailing = 1.0 - above( vLivery.y, 0.012 );
	float outer = smoothstep( 0.1, 0.3, outward );
	float foot = above( p.y, 0.1 );
	float rearTop = 1.0 - above( vLivery.y, 0.1 );
	float haloBand = band( vLivery.x, 0.2335, 0.2665 );

	int part = int( vPart + 0.5 );
	if ( part == ${PART.carbon} ) return carbon;
	if ( part == ${PART.halo} ) return finishMix( carbon, haloLine, haloBand );
	if ( part == ${PART.wing} ) return wing;
	if ( part == ${PART.wingStripe} ) return finishMix( wing, red, trailing );
	if ( part == ${PART.frontPlate} ) return finishMix( carbon, blue, outer * foot );
	if ( part == ${PART.rearPlate} ) return finishMix( carbon, finishMix( maroon, blue, rearTop ), outer );
	if ( part == ${PART.lip} ) return finishMix( ink, gold, above( p.y, 0.7 ) );
	if ( part == ${PART.tcam} ) return Finish( ${linear(0x0e0f12)}, 0.35, 0.0, 1.0, 0.0, 0.0, 0.0 );
	if ( part == ${PART.interior} ) return Finish( ${linear(COLOURS.interior)}, 0.85, 0.0, 0.0, 0.0, 0.0, 0.0 );
	if ( part == ${PART.navy} ) return blue;
	if ( part == ${PART.suit} ) return Finish( ${linear(COLOURS.navy, 0.8)}, 0.9, 0.0, 0.0, 0.0, 0.0, 0.0 );
	return body;
}
${markedLiveryGlsl('carDecals( p, n )')}`;

/**
 * GLSL: one wheel surface, printed from the atlas, with the lip ring in the car's own colour and the nut faintly lit.
 * The sidewall's marks are white in the atlas and take the compound's colour here. The tread is a slick at work, grey
 * and not black: the road scrubs its middle pale and dull, the shoulders stay darker with a sheen, and the rings it combs
 * round the tyre hold still as the tyre turns. at is the atlas place, px how much of it one pixel covers, read before any
 * branch.
 */
export const WHEEL_GLSL = /* glsl */ `
float treadRing( float x ) {
	float cell = floor( x );
	float t = fract( x );
	vec2 h = fract( sin( vec2( cell, cell + 1.0 ) * 91.7 ) * 4375.5 );
	return mix( h.x, h.y, t * t * ( 3.0 - 2.0 * t ) );
}
Finish wheelFinish( int tag, vec3 printed, vec3 lip, vec3 compound, vec2 at, float px ) {
	if ( tag == ${SURFACE.rubber} ) {
		if ( at.y < 0.5 ) return Finish( mix( printed, compound, smoothstep( 0.04, 0.6, printed.g ) ), 0.72, 0.0, 0.0, 0.0, 0.0, 0.0 );
		float across = abs( at.y * 4.0 - 3.0 );
		float scrub = 1.0 - smoothstep( 0.5, 0.92, across + 0.12 * treadRing( at.y * 22.0 ) );
		// rings finer than a pixel would crawl: they fade to their mean
		float rings = mix( 0.5, treadRing( at.y * 26.0 ) * 0.6 + treadRing( at.y * 71.0 ) * 0.4, 1.0 - smoothstep( 0.004, 0.014, px ) );
		vec3 rubber = printed * mix( 0.8, 1.75, scrub ) * ( 0.66 + 0.68 * rings );
		return Finish( rubber, mix( 0.5, 0.74, scrub ) - 0.12 * rings, 0.0, 0.0, 0.0, 0.0, 0.0 );
	}
	if ( tag == ${SURFACE.rim} ) return Finish( lip, 0.3, 0.0, 1.0, 0.0, 0.0, 0.0 );
	if ( tag == ${SURFACE.cover} ) return Finish( printed, 0.55, 0.1, 0.0, 0.0, 0.0, 0.0 );
	if ( tag == ${SURFACE.hub} ) return Finish( printed, 0.45, 0.8, 0.0, 0.0, 0.0, 0.0 );
	return Finish( printed, 0.35, 0.2, 0.0, 0.0, 0.0, 0.3 );
}`;

const paintHead = (decals: ICarDecals) => /* glsl */ `
uniform sampler2D uWeave;
${samplersGlsl(decals)}
uniform float uFlake;
varying float vPart;
varying vec2 vLivery;
varying float vAO;
varying vec3 vCarPos;
varying vec3 vCarNormal;
${FINISH_GLSL}
${CARBON_WEAVE}
${playerLiveryGlsl(decals)}`;

const FLAKE_CELLS = 1500; // per metre: flakes about 0.7 mm, far below a pixel beyond arm's length (car-realism 6.1)
// pigment and resin under a clear coat meet the coat, not air, so they reflect far less than a bare surface: the navy
// stays navy and the lamps and neon show only as the coat's crisp highlights (research car-2026 6.1)
export const UNDER_COAT_SPECULAR = 0.35;

/** Lamp brightness for a tier: without bloom a lamp bright enough to glow tone maps to peach, so it is dimmed to stay red. */
export const lampGain = (tier: ITier) => (tier.bloomScale > 0 ? 1 : 0.4);

/** Fragment edits that apply a Finish named `finish`: colour, roughness, metalness, flake, glow and clear coat. */
export const finishFragment = (flake: string): readonly TEdit[] => [
  ['color_fragment', 'diffuseColor.rgb = finish.colour;'],
  ['roughnessmap_fragment', 'roughnessFactor = finish.rough;'],
  ['metalnessmap_fragment', 'metalnessFactor = finish.metal;'],
  [
    'normal_fragment_maps',
    `{
	vec3 flakeCell = floor( vCarPos * ${f(FLAKE_CELLS)} );
	vec3 jitter = vec3( pcg3( uvec3( ivec3( flakeCell ) + 32768 ) ) ) * ( 1.0 / 4294967295.0 ) - 0.5;
	float footprint = length( fwidth( vCarPos ) ) * ${f(FLAKE_CELLS)};
	normal = normalize( normal + jitter * ( 0.18 * ${flake} * finish.flake * ( 1.0 - smoothstep( 0.4, 1.2, footprint ) ) ) );
}`,
  ],
  ['emissivemap_fragment', 'totalEmissiveRadiance += finish.colour * finish.glow;'],
  [
    'lights_physical_fragment',
    `#ifdef USE_CLEARCOAT
	material.clearcoat *= finish.coat;
	material.clearcoatRoughness = min( material.clearcoatRoughness + finish.coatRough, 1.0 );
#endif`,
  ],
  OCCLUSION,
];

export const CAR_VARYINGS = 'varying float vAO;\nvarying vec3 vCarPos;\nvarying vec3 vCarNormal;';

// Wheels and brakes turn about each hub's vertical axis; the atlas scrolls by the wheel's own turn, mirrored on the
// right, so the sidewall reads clockwise on both sides.
const STEERED_VERTEX: readonly TEdit[] = [
  ['beginnormal_vertex', 'int corner = int( aCorner + 0.5 );\nmat4 steering = uCorner[ corner ];\nobjectNormal = mat3( steering ) * objectNormal;'],
  ['begin_vertex', 'transformed = ( steering * vec4( transformed, 1.0 ) ).xyz;'],
];

/** GLSL: a wheel's atlas u for its turn; the right hand wheels (corners 1 and 3) mirror it, so the sidewall reads clockwise. */
export const wheelU = (corner: string, u: string) => `( mod( ${corner}, 2.0 ) > 0.5 ? -1.0 : 1.0 ) * ( ${u} )`;

/** GLSL: how far a wheel's unsteered normal x points in toward the car's centre line, for the varying vInward. */
export const wheelInward = (corner: string, normalX: string) => `( mod( ${corner}, 2.0 ) > 0.5 ? -1.0 : 1.0 ) * ( ${normalX} )`;

/**
 * GLSL: vec3 atlas( float band ), the wheel atlas in one blur band at vWheel. The faces seen from inside the car are
 * mirrored, so their marks read the right way too; the gradients of the unmirrored uv keep the filtering seamless.
 */
export const wheelAtlasGlsl = (sampler: string) => /* glsl */ `
vec3 atlas( float band ) {
	vec2 uv = vec2( vWheel.x, ( band + ${f(WHEEL_PAD)} + vWheel.y * ${f(1 - 2 * WHEEL_PAD)} ) / ${f(WHEEL_BANDS)} );
	vec2 flip = vec2( vWheel.y < 0.5 && vInward > 0.2 ? -1.0 : 1.0, 1.0 );
	return textureGrad( ${sampler}, uv * flip, dFdx( uv ) * flip, dFdy( uv ) * flip ).rgb;
}`;

/** The brake disc's glow, #5a0a00 to #ff6a1a at 6 glow squared (gdd 13.5). */
const brakeGlow = (glow: string) => `mix( ${linear(0x5a0a00)}, ${linear(0xff6a1a)}, ${glow} ) * ( 6.0 * ${glow} * ${glow} )`;

export const createMaterials = (textures: ICarTextures, decals: ICarDecals): ICarMaterials => {
  const uniforms: ICarUniforms = {
    sun: { value: 1 },
    sky: { value: 1 },
    flake: { value: 0 },
    suspension: { value: Array.from({ length: 8 }, () => new Matrix4()) },
    corners: { value: Array.from({ length: 4 }, () => new Matrix4()) },
    spin: { value: new Float32Array(4) },
    blur: { value: 0 },
    glow: { value: new Float32Array(4) },
    lights: { value: new Vector2() },
    aero: { value: 0 },
    hoop: { value: 0 },
  };
  const light: ILight = uniforms;

  const paint = patch(
    new MeshPhysicalMaterial({ roughness: 0.36, clearcoat: 1, clearcoatRoughness: 0.035, specularIntensity: UNDER_COAT_SPECULAR }),
    'paint',
    light,
    {
      uniforms: { uWeave: { value: textures.weave }, ...samplerUniforms(decals), uFlake: uniforms.flake, uAero: uniforms.aero, uHoop: uniforms.hoop },
      vertexHead: `uniform float uAero;\nuniform float uHoop;\nattribute float aPart;\nattribute vec2 aLivery;\nattribute float aAO;\nattribute vec3 aFlap;\nvarying float vPart;\nvarying vec2 vLivery;\n${CAR_VARYINGS}\n${FLAP_GLSL}`,
      vertex: [...flapVertex('uAero'), ['begin_vertex', `if ( abs( aPart - ${f(PART.halo)} ) < 0.5 ) transformed.y += uHoop * smoothstep( 0.6, 0.77, position.y );\nvPart = aPart;\nvLivery = aLivery;\nvAO = aAO;\nvCarPos = position;\nvCarNormal = normal;`]],
      fragmentHead: paintHead(decals),
      fragment: [['color_fragment', 'Finish finish = livery();'], ...finishFragment('uFlake')],
    },
  );

  // satin carbon: a soft clear coat over the weave; suspension ends follow the uprights by their weight aT
  const carbon = patch(
    new MeshPhysicalMaterial({ roughness: 0.6, clearcoat: 0.15, clearcoatRoughness: 0.35, specularIntensity: UNDER_COAT_SPECULAR }),
    'carbon',
    light,
    {
      uniforms: { uWeave: { value: textures.weave }, ...samplerUniforms(decals), uSusp: uniforms.suspension },
      vertexHead: `uniform mat4 uSusp[ 8 ];\nattribute float aCorner;\nattribute float aT;\nattribute float aAO;\n${CAR_VARYINGS}`,
      vertex: [
        [
          'beginnormal_vertex',
          'mat4 suspension = uSusp[ int( aCorner + 0.5 ) ];\nobjectNormal = normalize( mix( objectNormal, mat3( suspension ) * objectNormal, aT ) );',
        ],
        [
          'begin_vertex',
          'transformed = mix( transformed, ( suspension * vec4( transformed, 1.0 ) ).xyz, aT );\nvAO = aAO;\nvCarPos = position;\nvCarNormal = normal;',
        ],
      ],
      fragmentHead: `uniform sampler2D uWeave;\n${samplersGlsl(decals)}\n${CAR_VARYINGS}\n${CARBON_WEAVE}\n${DECAL_HELPERS}\n${decalsGlsl('floorDecals', decals.carbon)}`,
      fragment: [
        [
          'color_fragment',
          'vec3 carbonN = normalize( vCarNormal );\nvec4 mark = floorDecals( vCarPos, carbonN );\ndiffuseColor.rgb = carbonWeave( vCarPos, carbonN ) * ( 1.0 - mark.a ) + mark.rgb;',
        ],
        OCCLUSION,
      ],
    },
  );

  const lit = <T extends Material>(material: T) => patch(material, '', light, {});

  // the brakes glow through the open centre of the wheel covers, between the rim's spokes
  const wheels = patch(new MeshStandardMaterial({ roughness: 0.8 }), 'wheel', light, {
    uniforms: { uCorner: uniforms.corners, uSpin: uniforms.spin, uGlow: uniforms.glow, uAtlas: { value: textures.wheel }, uBlur: uniforms.blur },
    vertexHead:
      'uniform mat4 uCorner[ 4 ];\nuniform float uSpin[ 4 ];\nuniform float uGlow[ 4 ];\nattribute float aCorner;\nattribute float aTag;\nvarying float vTag;\nvarying float vGlow;\nvarying vec2 vWheel;\nvarying float vInward;',
    vertex: [
      ...STEERED_VERTEX,
      [
        'begin_vertex',
        `vTag = aTag;\nvGlow = uGlow[ corner ];\nvWheel = vec2( ${wheelU('aCorner', 'uv.x + uSpin[ corner ]')}, uv.y );\nvInward = ${wheelInward('aCorner', 'normal.x')};`,
      ],
    ],
    fragmentHead: `uniform sampler2D uAtlas;\nuniform float uBlur;\nvarying float vTag;\nvarying float vGlow;\nvarying vec2 vWheel;\nvarying float vInward;\n${FINISH_GLSL}\n${WHEEL_GLSL}\n${wheelAtlasGlsl('uAtlas')}`,
    fragment: [
      [
        'color_fragment',
        `float lowerBand = min( floor( uBlur ), 1.0 );
vec3 printed = mix( atlas( lowerBand ), atlas( lowerBand + 1.0 ), uBlur - lowerBand );
float treadPx = fwidth( vWheel.y );
int wheelTag = int( vTag + 0.5 );
Finish wheel = wheelFinish( wheelTag, printed, ${linear(COLOURS.lip)}, ${linear(COMPOUNDS.soft)}, vWheel, treadPx );
float brakeGap = float( wheelTag == ${SURFACE.hub} ) * ( 1.0 - smoothstep( 0.005, 0.02, printed.g ) );
diffuseColor.rgb = wheel.colour;`,
      ],
      ['roughnessmap_fragment', 'roughnessFactor = wheel.rough;'],
      ['metalnessmap_fragment', 'metalnessFactor = wheel.metal;'],
      ['emissivemap_fragment', `totalEmissiveRadiance += wheel.colour * wheel.glow + ${brakeGlow('vGlow')} * brakeGap;`],
    ],
  });

  // carbon ceramic discs glowing past the Draper point
  const brakes = patch(new MeshStandardMaterial({ color: 0x2b2a28, roughness: 0.7 }), 'brake', light, {
    uniforms: { uCorner: uniforms.corners, uGlow: uniforms.glow },
    vertexHead: 'uniform mat4 uCorner[ 4 ];\nuniform float uGlow[ 4 ];\nattribute float aCorner;\nattribute float aGlow;\nvarying float vGlow;',
    vertex: [...STEERED_VERTEX, ['begin_vertex', 'vGlow = aGlow * uGlow[ corner ];']],
    fragmentHead: 'varying float vGlow;',
    fragment: [
      ['emissivemap_fragment', `totalEmissiveRadiance += ${brakeGlow('vGlow')};`],
    ],
  });

  // dark lenses that reflect the sky when off and bloom when lit (car-realism 6.8)
  const lights = patch(new MeshStandardMaterial({ roughness: 0.2 }), 'lamp', light, {
    uniforms: { uLights: uniforms.lights },
    vertexHead: 'attribute float aLight;\nvarying float vLight;',
    vertex: [['begin_vertex', 'vLight = aLight;']],
    fragmentHead: 'uniform vec2 uLights;\nvarying float vLight;',
    fragment: [
      ['color_fragment', `bool amber = vLight > 0.5;\ndiffuseColor.rgb = amber ? ${linear(0x3a2400)} : ${linear(0x3a0a0c)};`],
      ['emissivemap_fragment', `totalEmissiveRadiance += amber ? ${linear(COLOURS.amber, 4)} * uLights.y : ${linear(COLOURS.lamp, 6)} * uLights.x;`],
    ],
  });

  const trim = patch(new MeshStandardMaterial({ vertexColors: true }), 'trim', light, {
    vertexHead: 'attribute vec2 aSurface;\nvarying vec2 vSurface;',
    vertex: [['begin_vertex', 'vSurface = aSurface;']],
    fragmentHead: 'varying vec2 vSurface;',
    fragment: [
      ['roughnessmap_fragment', 'roughnessFactor = vSurface.x;'],
      ['metalnessmap_fragment', 'metalnessFactor = vSurface.y;'],
    ],
  });

  const materials = {
    paint,
    carbon,
    glass: lit(new MeshStandardMaterial({ color: 0xd9dce0, metalness: 1, roughness: 0.03 })),
    lights,
    exhaust: lit(
      new MeshPhysicalMaterial({
        color: 0x8d9096,
        metalness: 1,
        roughness: 0.32,
        iridescence: 0.5,
        iridescenceIOR: 1.8,
        iridescenceThicknessRange: [250, 450],
      }),
    ),
    wheels,
    brakes,
    helmet: lit(new MeshPhysicalMaterial({ map: textures.helmet, roughness: 0.3, metalness: 0.1, clearcoat: 1, clearcoatRoughness: 0.03 })),
    visor: lit(
      new MeshPhysicalMaterial({
        color: 0x08090b,
        roughness: 0.05,
        clearcoat: 1,
        iridescence: 0.8,
        iridescenceIOR: 1.6,
        iridescenceThicknessRange: [250, 650],
      }),
    ),
    trim,
    // a lit screen: brighter than paper white so it holds up after tone mapping
    display: new MeshBasicMaterial({ map: textures.display.texture, color: new Color(1.6, 1.6, 1.6) }),
    proxy: new MeshBasicMaterial({ colorWrite: false, depthWrite: false, depthFunc: NeverDepth }),
  };
  return {
    ...materials,
    uniforms,
    dispose() {
      for (const material of Object.values(materials)) material.dispose();
    },
  };
};
