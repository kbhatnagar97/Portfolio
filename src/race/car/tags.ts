// Rival marks: one canvas atlas, drawn once the fonts are ready, holds each rival's tag (its number on a chip in the
// livery colour, its code in bold and the driver's surname) and the number painted on its nose and fin. The tags draw as
// one instanced mesh of quads that keep the same size on screen, above the cars.
import {
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  DynamicDrawUsage,
  InstancedBufferAttribute,
  InstancedMesh,
  ShaderMaterial,
  SRGBColorSpace,
  Vector2,
} from 'three';
import { VIEW_LAYER } from '../world/surface';
import type { IRivalInfo } from '../contracts';
import { canvas, css, drawNumber, FONT } from './textures';

const SIZE = 1024;
const TAG = { width: 512, height: 128, cols: 2, margin: 8 }; // the tags fill the top six rows
const NUMBER = { top: 768, cell: 128, cols: 8 }; // the body numbers fill the two rows below
export const MAX_TAGS = 4;
const CODE_FONT = `800 46px ${FONT}`;
const NAME_FONT = `500 40px ${FONT}`;
const CODE_GAP = 14;

/** GLSL: the atlas origin (bottom left, in uv) of rival k's body number cell, and its size. */
export const NUMBER_GLSL = /* glsl */ `
vec2 numberCell( float k ) {
	return vec2( mod( k, ${NUMBER.cols}.0 ), ${(SIZE - NUMBER.top) / NUMBER.cell - 1}.0 - floor( k / ${NUMBER.cols}.0 ) ) * ${(NUMBER.cell / SIZE).toFixed(5)};
}
const float NUMBER_SIZE = ${(NUMBER.cell / SIZE).toFixed(5)};`;

const roundRect = (ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) => {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fill();
};

/** Draws every tag and body number; returns each tag's used share of its cell width. */
const draw = (ctx: CanvasRenderingContext2D, info: readonly IRivalInfo[], widths: Float32Array) => {
  ctx.clearRect(0, 0, SIZE, SIZE);
  ctx.textBaseline = 'middle';
  info.forEach((rival, k) => {
    const { base, text } = rival.livery;
    const x0 = (k % TAG.cols) * TAG.width + TAG.margin;
    const y0 = Math.floor(k / TAG.cols) * TAG.height + TAG.margin;
    const h = TAG.height - 2 * TAG.margin;
    const chip = h - 24;
    ctx.font = CODE_FONT;
    const codeWidth = ctx.measureText(rival.code).width;
    ctx.font = NAME_FONT;
    const name = rival.driver.slice(rival.driver.lastIndexOf(' ') + 1);
    // a long name is squeezed into what the cell has left after the chip and the code
    const nameWidth = Math.min(ctx.measureText(name).width, TAG.width - 2 * TAG.margin - chip - 64 - codeWidth - CODE_GAP);
    const w = 12 + chip + 20 + codeWidth + CODE_GAP + nameWidth + 28;
    widths[k] = (w + 2 * TAG.margin) / TAG.width;
    ctx.fillStyle = 'rgba(8, 10, 18, 0.82)';
    roundRect(ctx, x0, y0, w, h, h / 2);
    ctx.fillStyle = css(base);
    roundRect(ctx, x0 + 12, y0 + 12, chip, chip, 18);
    ctx.textAlign = 'center';
    ctx.fillStyle = css(text);
    ctx.font = `700 54px ${FONT}`;
    ctx.fillText(String(rival.number), x0 + 12 + chip / 2, y0 + h / 2 + 2, chip - 12);
    ctx.textAlign = 'left';
    ctx.fillStyle = '#f2f4f8';
    ctx.font = CODE_FONT;
    ctx.fillText(rival.code, x0 + 12 + chip + 20, y0 + h / 2 + 2);
    ctx.fillStyle = '#c9cfdb';
    ctx.font = NAME_FONT;
    ctx.fillText(name, x0 + 12 + chip + 20 + codeWidth + CODE_GAP, y0 + h / 2 + 2, nameWidth);
    // the body number: livery text colour on the transparent cell, painted over the car's base colour
    const nx = (k % NUMBER.cols) * NUMBER.cell;
    const ny = NUMBER.top + Math.floor(k / NUMBER.cols) * NUMBER.cell;
    drawNumber(ctx, rival.number, css(text), nx, ny, NUMBER.cell);
  });
};

const VERTEX = /* glsl */ `
attribute vec4 aAnchor; // world position, then opacity
attribute vec2 aCell; // atlas cell, then the used share of its width
uniform vec2 uPx; // clip units per CSS pixel
uniform float uHeight; // tag height in CSS pixels
varying vec2 vUv;
varying float vAlpha;
void main() {
	vec4 clip = projectionMatrix * viewMatrix * vec4( aAnchor.xyz, 1.0 );
	float aspect = aCell.y * ${(TAG.width / TAG.height).toFixed(1)};
	clip.xy += vec2( position.x * aspect, position.y ) * uHeight * uPx * clip.w;
	gl_Position = clip;
	float col = mod( aCell.x, ${TAG.cols}.0 );
	float row = floor( aCell.x / ${TAG.cols}.0 );
	vUv = vec2( ( col + ( position.x + 0.5 ) * aCell.y ) * ${(TAG.width / SIZE).toFixed(5)}, 1.0 - ( row + 1.0 - position.y ) * ${(TAG.height / SIZE).toFixed(5)} );
	vAlpha = aAnchor.w;
}`;

const FRAGMENT = /* glsl */ `
uniform sampler2D uAtlas;
varying vec2 vUv;
varying float vAlpha;
void main() {
	vec4 t = texture2D( uAtlas, vUv );
	gl_FragColor = vec4( t.rgb, t.a * vAlpha );
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
}`;

export interface IRivalMarks {
  readonly atlas: CanvasTexture;
  readonly tags: InstancedMesh;
  /** Sets tag slot `slot` to rival k at (x, y, z) with opacity alpha. */
  place(slot: number, k: number, x: number, y: number, z: number, alpha: number): void;
  /** Shows `count` slots at a height of `heightPx` on a stage of `size` CSS pixels. */
  show(count: number, heightPx: number, size: Vector2): void;
  dispose(): void;
}

export const createRivalMarks = (info: readonly IRivalInfo[], fontsReady: Promise<unknown>): IRivalMarks => {
  const { c, ctx } = canvas(SIZE, SIZE);
  const atlas = new CanvasTexture(c);
  atlas.colorSpace = SRGBColorSpace;
  atlas.anisotropy = 4;
  const widths = new Float32Array(info.length).fill(0.5);
  void fontsReady.then(() => {
    draw(ctx, info, widths);
    atlas.needsUpdate = true;
  });

  const quad = new BufferGeometry();
  quad.setAttribute('position', new BufferAttribute(new Float32Array([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0]), 3));
  quad.setIndex([0, 1, 2, 0, 2, 3]);
  const anchor = new InstancedBufferAttribute(new Float32Array(MAX_TAGS * 4), 4).setUsage(DynamicDrawUsage);
  const cell = new InstancedBufferAttribute(new Float32Array(MAX_TAGS * 2), 2).setUsage(DynamicDrawUsage);
  quad.setAttribute('aAnchor', anchor);
  quad.setAttribute('aCell', cell);
  const px = new Vector2();
  const height = { value: 28 };
  const material = new ShaderMaterial({
    uniforms: { uAtlas: { value: atlas }, uPx: { value: px }, uHeight: height },
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    transparent: true,
    depthWrite: false,
  });
  const tags = new InstancedMesh(quad, material, MAX_TAGS);
  tags.layers.set(VIEW_LAYER);
  tags.name = 'rival tags';
  tags.frustumCulled = false; // the quads move in clip space, so no world bound holds them
  tags.renderOrder = 30;
  tags.count = 0;

  return {
    atlas,
    tags,
    place(slot, k, x, y, z, alpha) {
      anchor.setXYZW(slot, x, y, z, alpha);
      cell.setXY(slot, k, widths[k]);
    },
    show(count, heightPx, size) {
      tags.count = count;
      tags.visible = count > 0;
      height.value = heightPx;
      px.set(2 / Math.max(1, size.x), 2 / Math.max(1, size.y));
      anchor.needsUpdate = true;
      cell.needsUpdate = true;
    },
    dispose() {
      atlas.dispose();
      quad.dispose();
      material.dispose();
    },
  };
};
