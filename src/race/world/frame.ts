// Points at spots of the camera's frame, so a volley bursts in view on any screen and from any camera: x and y from -1
// to 1 across the frame's width and height, out metres away. Written in place, so placing allocates nothing.
import { MathUtils, Vector3, type PerspectiveCamera } from 'three';

export interface IFrameSpot {
  readonly out: number;
  readonly x: number;
  readonly y: number;
}

export interface IFrameSpots {
  /** The camera of the frame being drawn. */
  follow(camera: PerspectiveCamera): void;
  /** The point at a spot of the last followed frame, into a shared vector; deep underground before the first frame. */
  at(spot: IFrameSpot): Vector3;
}

export const createFrameSpots = (): IFrameSpots => {
  const at = new Vector3();
  const across = new Vector3();
  const upward = new Vector3();
  const toward = new Vector3();
  let view: PerspectiveCamera | null = null;
  return {
    follow(camera) {
      view = camera;
    },
    at({ out, x, y }) {
      if (!view) return at.set(0, -1e4, 0);
      const tanY = Math.tan(MathUtils.degToRad(view.fov / 2));
      across.setFromMatrixColumn(view.matrixWorld, 0).multiplyScalar(x * tanY * view.aspect * out);
      upward.setFromMatrixColumn(view.matrixWorld, 1).multiplyScalar(y * tanY * out);
      toward.setFromMatrixColumn(view.matrixWorld, 2).multiplyScalar(-out);
      return at.setFromMatrixPosition(view.matrixWorld).add(across).add(upward).add(toward);
    },
  };
};

export interface IFinaleVolley extends IFrameSpot {
  readonly afterS: number; // game seconds after the flag
}

export interface IFinale {
  /** The flag fell at game time timeS: every volley is due afterS later. */
  start(timeS: number): void;
  /** A rewind or a new race: nothing is due. */
  stop(): void;
  /** Every frame, after follow: each volley that came due goes up at its spot of this frame. */
  update(timeS: number): void;
}

/** The finish volleys, placed in the frame of the moment each goes up, so the finish camera always has them in view. */
export const createFinale = (frame: IFrameSpots, volleys: readonly IFinaleVolley[], fire: (k: number, at: Vector3) => void): IFinale => {
  const due = volleys.map(() => -1);
  return {
    start(timeS) {
      volleys.forEach(({ afterS }, k) => (due[k] = timeS + afterS));
    },
    stop() {
      due.fill(-1);
    },
    update(timeS) {
      for (let k = 0; k < due.length; k++) {
        if (due[k] < 0 || timeS < due[k]) continue;
        due[k] = -1;
        fire(k, frame.at(volleys[k]));
      }
    },
  };
};
