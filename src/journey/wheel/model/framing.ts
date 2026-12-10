// How the camera frames the wheel. The live view and the poster still both go through frame(), so the still is an
// exact crop of the live view and the swap between them never jumps. Plain maths only (three is imported for its
// types), so the page can place things on the poster still before three.js loads.
import type { PerspectiveCamera } from 'three';
import { MM } from './layout';

/** Fixed camera distance in scene units; framing changes the field of view, never the distance. */
export const CAMERA_DISTANCE = 9;

const SPAN = 3.32; // the wheel's width across the grips, scene units
const FILL = 0.86; // the share of the box width the wheel fills at rest
const BOX_ASPECT = 3 / 4; // the box and the poster stills are 4:3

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
  camera.fov = (2 * Math.atan((fullH * unitsPerPx(f.box)) / (2 * CAMERA_DISTANCE)) * 180) / Math.PI;
  camera.setViewOffset(fullW, fullH, fullW / 2 - f.cx, fullH / 2 - f.cy, f.w, f.h);
};

/** Where a faceplate point (millimetres, z toward the driver) lands at rest, as fractions of the box's width and height. */
export const restSpot = (xMm: number, yMm: number, zMm: number) => {
  const { x: ax, y: ay, z: az } = REST_POSE;
  // the wheel turns in Euler order YXZ: about z first, then x, then y
  const x1 = xMm * MM * Math.cos(az) - yMm * MM * Math.sin(az);
  const y1 = xMm * MM * Math.sin(az) + yMm * MM * Math.cos(az);
  const y2 = y1 * Math.cos(ax) - zMm * MM * Math.sin(ax);
  const z2 = y1 * Math.sin(ax) + zMm * MM * Math.cos(ax);
  const x3 = x1 * Math.cos(ay) + z2 * Math.sin(ay);
  const z3 = -x1 * Math.sin(ay) + z2 * Math.cos(ay);
  const k = (FILL / SPAN) * (CAMERA_DISTANCE / (CAMERA_DISTANCE - z3));
  return { left: 0.5 + x3 * k, top: 0.5 - (y2 * k) / BOX_ASPECT };
};
