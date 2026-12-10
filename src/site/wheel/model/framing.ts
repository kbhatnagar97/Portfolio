// How the camera frames the wheel. The live view and the poster still both go through frame(), so the still is an
// exact crop of the live view and the swap between them never jumps.
import { MathUtils, type PerspectiveCamera } from 'three';

/** Fixed camera distance in scene units; framing changes the field of view, never the distance. */
export const CAMERA_DISTANCE = 9;

const SPAN = 3.32; // the wheel's width across the grips, scene units
const FILL = 0.86; // the share of the box width the wheel fills at rest

export interface IPose {
  x: number;
  y: number;
  z: number;
}

/** Turned a little toward the copy on the left and tipped back, as if lying on a desk. */
export const REST_POSE: Readonly<IPose> = { x: 0.2, y: -0.36, z: 0.06 };

export interface IFrame {
  /** Canvas size in css px. */
  readonly w: number;
  readonly h: number;
  /** Where the wheel's centre lands on the canvas, css px. */
  readonly cx: number;
  readonly cy: number;
  /** The width of the box the wheel fills, css px; it sets the scale. */
  readonly box: number;
}

/** Scene units per css px on the wheel's plane. */
export const unitsPerPx = (box: number) => SPAN / FILL / box;

/**
 * Frames a camera that looks down -z so the origin lands at (cx, cy). The view is the crop of a larger frame centred
 * on the wheel, so the wheel is always seen square on, wherever it sits on the canvas.
 */
export const frame = (camera: PerspectiveCamera, f: IFrame) => {
  const fullW = f.w + 2 * Math.abs(f.cx - f.w / 2);
  const fullH = f.h + 2 * Math.abs(f.cy - f.h / 2);
  camera.aspect = fullW / fullH;
  camera.fov = MathUtils.radToDeg(2 * Math.atan((fullH * unitsPerPx(f.box)) / (2 * CAMERA_DISTANCE)));
  camera.setViewOffset(fullW, fullH, fullW / 2 - f.cx, fullH / 2 - f.cy, f.w, f.h);
};
