// The ghost car (gdd 8.6): the car's own shape at low detail, drawn as one translucent blue surface. A depth prepass
// keeps only the nearest layer, so parts behind parts never stack up into a muddle; the edges glow so the shape reads
// in sun and in the tunnel alike. A label floats above it, and it fades out within 8 m of the camera. The ghost has no
// load jobs, so it is built at once when created.
import {
  CanvasTexture,
  Color,
  Group,
  LinearFilter,
  Mesh,
  MeshBasicMaterial,
  ShaderMaterial,
  SRGBColorSpace,
  Sprite,
  SpriteMaterial,
  UniformsLib,
  UniformsUtils,
  Vector3,
} from 'three';
import type { TCreateGhostCar } from '../contracts';
import { aeroJobs } from './aero';
import { bodyJobs } from './body';
import { mergeParts, smoothstep } from './geometry';
import { createBins } from './parts';
import { FONT } from './textures';
import { wheelJobs } from './wheels';

const DETAIL = 0.12; // LOD2 of car-realism 13.1, about 20 k triangles
// too hidden or too small to read on the translucent shell: brakes inside the wheels; pads, shoulders, exhaust, rain light
const HIDDEN_JOBS = new Set(['brakes', 'cockpit trim']);
const FADE_FROM = 3; // metres from the camera: gone at this distance, whole from FADE_TO
const FADE_TO = 8;
const LABEL_HEIGHT = 1.6;
const LABEL_SIZE = [256, 64] as const;
const LABEL_WIDTH = 1.4; // metres

const VERTEX = /* glsl */ `
#include <common>
#include <fog_pars_vertex>
varying vec3 vNormal;
varying vec3 vView;
void main() {
	vec4 mvPosition = modelViewMatrix * vec4( position, 1.0 );
	vNormal = normalize( normalMatrix * normal );
	vView = -mvPosition.xyz;
	gl_Position = projectionMatrix * mvPosition;
	#include <fog_vertex>
}`;

const FRAGMENT = /* glsl */ `
uniform vec3 uBody;
uniform vec3 uEdge;
uniform float uOpacity;
#include <common>
#include <fog_pars_fragment>
varying vec3 vNormal;
varying vec3 vView;
void main() {
	float edge = pow( 1.0 - abs( dot( normalize( vNormal ), normalize( vView ) ) ), 2.0 );
	gl_FragColor = vec4( mix( uBody, uEdge, edge ), uOpacity * ( 0.6 + 0.4 * edge ) );
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
	#include <fog_fragment>
}`;

export const createGhostCar: TCreateGhostCar = ({ fontsReady }) => {
  const bins = createBins();
  for (const job of [...bodyJobs(bins, DETAIL), ...aeroJobs(bins, DETAIL), ...wheelJobs(bins, DETAIL)]) {
    if (!HIDDEN_JOBS.has(job.label)) void job.run();
  }
  for (const part of bins.proxy) part.dispose();
  const { paint, carbon, glass, lights, exhaust, wheels } = bins;
  const geometry = mergeParts([...paint, ...carbon, ...glass, ...lights, ...exhaust, ...wheels], ['position', 'normal']);

  // the prepass sits in the transparent queue too, after the opaque world, so it never punches holes in what lies behind
  const depth = new MeshBasicMaterial({ colorWrite: false, transparent: true });
  const surface = new ShaderMaterial({
    uniforms: UniformsUtils.merge([
      UniformsLib.fog,
      { uBody: { value: new Color(0x7fa8e8) }, uEdge: { value: new Color(0xd8e6ff) }, uOpacity: { value: 0 } },
    ]),
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    transparent: true,
    depthWrite: false,
    fog: true,
  });
  const prepass = new Mesh(geometry, depth);
  prepass.renderOrder = 10;
  const body = new Mesh(geometry, surface);
  body.renderOrder = 11;

  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = LABEL_SIZE;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2d canvas unavailable');
  const labelTexture = new CanvasTexture(canvas);
  labelTexture.colorSpace = SRGBColorSpace;
  labelTexture.minFilter = LinearFilter;
  labelTexture.generateMipmaps = false;
  const labelMaterial = new SpriteMaterial({ map: labelTexture, transparent: true, depthWrite: false });
  const label = new Sprite(labelMaterial);
  label.renderOrder = 12;
  label.position.y = LABEL_HEIGHT;
  label.scale.set(LABEL_WIDTH, (LABEL_WIDTH * LABEL_SIZE[1]) / LABEL_SIZE[0], 1);

  const root = new Group();
  root.name = 'ghost';
  root.add(prepass, body, label);
  root.visible = false;

  let fontsLoaded = false;
  void fontsReady.then(() => {
    fontsLoaded = true;
  });
  let drawn = '';
  const drawLabel = (text: string) => {
    const [w, h] = LABEL_SIZE;
    ctx.clearRect(0, 0, w, h);
    ctx.font = `600 ${Math.round(h * 0.5)}px ${FONT}`;
    const width = Math.min(w - 4, ctx.measureText(text).width + h * 0.7);
    ctx.fillStyle = 'rgba(21, 33, 74, 0.72)';
    ctx.beginPath();
    ctx.roundRect((w - width) / 2, 2, width, h - 4, (h - 4) / 2);
    ctx.fill();
    ctx.fillStyle = '#eef2fa';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, w / 2, h / 2 + 1);
    labelTexture.needsUpdate = true;
    drawn = text;
  };

  const eye = new Vector3();
  return {
    root,
    update(pose, camera) {
      root.position.copy(pose.position);
      root.quaternion.copy(pose.quaternion);
      const fade = smoothstep(FADE_FROM, FADE_TO, eye.setFromMatrixPosition(camera.matrixWorld).distanceTo(pose.position));
      root.visible = pose.visible && fade > 0;
      if (!root.visible) return;
      surface.uniforms.uOpacity.value = pose.opacity * fade;
      labelMaterial.opacity = fade;
      // canvas text waits for the page fonts, so the label never keeps a fallback face
      if (fontsLoaded && pose.label !== drawn) drawLabel(pose.label);
      label.visible = drawn !== '';
      root.updateMatrixWorld();
    },
    // geometry and the label canvas upload again by themselves after a context restore
    rebuildGpu() {},
    dispose() {
      geometry.dispose();
      depth.dispose();
      surface.dispose();
      labelTexture.dispose();
      labelMaterial.dispose();
    },
  };
};
