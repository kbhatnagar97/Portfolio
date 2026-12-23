// The rival cars' one material, shared by the near and the far mesh: the livery masks in each rival's own colours with
// its team's marks and its number on the nose and the fin, then carbon, glass, lamps, tailpipe, helmet and wheels picked
// by aKind. Per car values come from instance attributes, so all 11 cars share one program.
import { Color, MeshPhysicalMaterial } from 'three';
import type { Texture } from 'three';
import type { IRivalInfo } from '../contracts';
import { DECAL_HELPERS } from './decals';
import {
  CAR_VARYINGS,
  CARBON_WEAVE,
  carNumberGlsl,
  f,
  FINISH_GLSL,
  finishFragment,
  FLAP_GLSL,
  flapVertex,
  linear,
  liveryGlsl,
  patch,
  UNDER_COAT_SPECULAR,
  wheelAtlasGlsl,
  WHEEL_GLSL,
  wheelInward,
  wheelU,
} from './materials';
import type { ILight, TEdit } from './materials';
import { KIND } from './rival-mesh';
import { COLOURS, COMPOUNDS, FRONT_AXLE, HELMET_CENTRE } from './spec';
import { NUMBER_GLSL } from './tags';
import type { ITeamMarks } from './team-marks';

const VARYINGS = /* glsl */ `
varying float vPart;
varying vec2 vLivery;
varying vec2 vWheel;
varying float vInward;
varying vec3 vBase;
varying vec3 vAccent;
varying vec3 vText;
varying vec3 vCompound;
varying float vRival;
varying float vTeam;
varying float vLight;
varying float vBlur;
${CAR_VARYINGS}`;

const vertexHead = (count: number) => /* glsl */ `
attribute float aKind;
attribute vec2 aUv;
attribute float aCorner;
attribute vec3 aFlap;
attribute float aAO;
attribute float aRival;
attribute vec4 aSpin; // the four wheels' turns, as shares of a revolution
attribute vec4 aMotion; // steer, aero01, rain light, wheel blur band
uniform vec3 uBase[ ${count} ];
uniform vec3 uAccent[ ${count} ];
uniform vec3 uText[ ${count} ];
uniform vec3 uCompound[ ${count} ];
uniform float uTeam[ ${count} ];
${VARYINGS}
${FLAP_GLSL}`;

// The front wheels steer about their hubs, both by the same angle: no rival is close enough to show Ackermann.
const VERTEX: readonly TEdit[] = [
  ...flapVertex('aMotion.y'),
  [
    'beginnormal_vertex',
    `bool steered = aCorner > -0.5 && aCorner < 1.5;
float steerC = steered ? cos( aMotion.x ) : 1.0;
float steerS = steered ? sin( aMotion.x ) : 0.0;
objectNormal.xz = vec2( objectNormal.x * steerC + objectNormal.z * steerS, objectNormal.z * steerC - objectNormal.x * steerS );`,
  ],
  [
    'begin_vertex',
    `vec2 hub = vec2( aCorner < 0.5 ? ${f(-FRONT_AXLE.x)} : ${f(FRONT_AXLE.x)}, ${f(FRONT_AXLE.z)} );
vec2 fromHub = transformed.xz - hub;
transformed.xz = hub + vec2( fromHub.x * steerC + fromHub.y * steerS, fromHub.y * steerC - fromHub.x * steerS );
float spin = aCorner < 0.5 ? aSpin.x : aCorner < 1.5 ? aSpin.y : aCorner < 2.5 ? aSpin.z : aSpin.w;
int rival = int( aRival + 0.5 );
vPart = aKind;
vLivery = aUv;
vWheel = vec2( ${wheelU('aCorner', 'aUv.x + spin')}, aUv.y );
vInward = ${wheelInward('aCorner', 'normal.x')};
vBase = uBase[ rival ];
vAccent = uAccent[ rival ];
vText = uText[ rival ];
vCompound = uCompound[ rival ];
vRival = aRival;
vTeam = uTeam[ rival ];
vLight = aMotion.z;
vBlur = aMotion.w;
vAO = aAO;
vCarPos = position;
vCarNormal = normal;`,
  ],
];

const fragmentHead = (team: ITeamMarks) => /* glsl */ `
uniform sampler2D uWeave;
uniform sampler2D uWheel;
uniform sampler2D uMarks;
${VARYINGS}
${FINISH_GLSL}
${CARBON_WEAVE}
${WHEEL_GLSL}
${NUMBER_GLSL}
${DECAL_HELPERS}
${team.glsl}
${wheelAtlasGlsl('uWheel')}

${carNumberGlsl((uv) => `texture( uMarks, numberCell( floor( vRival + 0.5 ) ) + ${uv} * NUMBER_SIZE )`)}

${liveryGlsl('vBase', 'vAccent', 'vText', 'decalOver( teamMarks( p, n, vTeam ), carNumber( p, n, abs( p.x ) ) )')}

Finish rivalFinish() {
	// every texture read and derivative before the branch, as in livery()
	float lowerBand = min( floor( vBlur ), 1.0 );
	vec3 printed = mix( atlas( lowerBand ), atlas( lowerBand + 1.0 ), vBlur - lowerBand );
	float treadPx = fwidth( vWheel.y );
	Finish paint = livery();
	vec3 weave = carbonWeave( vCarPos, normalize( vCarNormal ) );
	vec3 rel = vCarPos - vec3( ${HELMET_CENTRE.map(f).join(', ')} );
	float visor = band( rel.y, -0.01, 0.04 ) * above( -rel.z, 0.06 );
	// only the outer lip ring takes the livery colour; the barrel and the back of the rim stay dark
	vec3 lip = mix( ${linear(0x15161a)}, vBase, step( 0.3, normalize( vCarNormal ).x * sign( vCarPos.x ) ) );

	int kind = int( vPart + 0.5 );
	if ( kind < ${KIND.carbon} ) return paint;
	if ( kind == ${KIND.carbon} ) return Finish( weave, 0.6, 0.0, 0.15, 0.3, 0.0, 0.0 );
	if ( kind == ${KIND.glass} ) return Finish( vec3( 0.6 ), 0.05, 1.0, 0.0, 0.0, 0.0, 0.0 );
	if ( kind == ${KIND.lamp} ) return Finish( mix( ${linear(0x3a0a0c)}, ${linear(COLOURS.lamp)}, step( 0.01, vLight ) ), 0.2, 0.0, 0.0, 0.0, 0.0, 6.0 * vLight );
	if ( kind == ${KIND.amber} ) return Finish( ${linear(0x3a2400)}, 0.2, 0.0, 0.0, 0.0, 0.0, 0.0 );
	if ( kind == ${KIND.exhaust} ) return Finish( ${linear(0x8d9096)}, 0.32, 1.0, 0.0, 0.0, 0.0, 0.0 );
	if ( kind == ${KIND.helmet} ) return finishMix( Finish( vAccent, 0.3, 0.1, 1.0, 0.0, 0.0, 0.0 ), Finish( vec3( 0.01 ), 0.05, 0.0, 1.0, 0.0, 0.0, 0.0 ), visor );
	return wheelFinish( kind - ${KIND.wheel}, printed, lip, vCompound, vWheel, treadPx );
}`;

export interface IRivalTextures {
  readonly weave: Texture;
  readonly wheel: Texture;
  readonly marks: Texture;
}

/** Linear colours of every rival, three floats each, for the uniform arrays. */
const colours = (info: readonly IRivalInfo[], pick: (rival: IRivalInfo) => number) => {
  const out = new Float32Array(info.length * 3);
  const c = new Color();
  info.forEach((rival, k) => c.setHex(pick(rival)).toArray(out, k * 3));
  return out;
};

// Las Vegas 2026 ran the three softest compounds; most cars raced the soft and the medium (replica spec b)
const RACE_COMPOUNDS = [COMPOUNDS.medium, COMPOUNDS.soft, COMPOUNDS.medium, COMPOUNDS.soft, COMPOUNDS.hard] as const;

export const createRivalMaterial = (info: readonly IRivalInfo[], textures: IRivalTextures, team: ITeamMarks, light: ILight) =>
  patch(new MeshPhysicalMaterial({ roughness: 0.4, clearcoat: 1, clearcoatRoughness: 0.05, specularIntensity: UNDER_COAT_SPECULAR }), 'rival', light, {
    uniforms: {
      uWeave: { value: textures.weave },
      uWheel: { value: textures.wheel },
      uMarks: { value: textures.marks },
      uBase: { value: colours(info, (r) => r.livery.base) },
      uAccent: { value: colours(info, (r) => r.livery.accent) },
      uText: { value: colours(info, (r) => r.livery.text) },
      uCompound: { value: colours(info, (r) => RACE_COMPOUNDS[r.index % RACE_COMPOUNDS.length]) },
      uTeam: { value: team.teamOf },
      ...team.uniforms,
    },
    vertexHead: vertexHead(info.length),
    vertex: VERTEX,
    fragmentHead: fragmentHead(team),
    fragment: [['color_fragment', 'Finish finish = rivalFinish();'], ...finishFragment('0.0')],
  });
