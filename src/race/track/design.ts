// What a venue gives the track builder (track.ts): its lap and the design data along it, all in lap s.
import type { ITrackLandmark, ITrackSection, TSide } from '../contracts';
import type { TXZ } from './layout';

/** brake: a braking point; lift: a lift or part throttle; flat: taken flat out, so apexKmh is not a grip limit. */
export type TCornerPhase = 'brake' | 'lift' | 'flat';

export interface ICornerRow {
  readonly id: string;
  readonly label: string;
  readonly name: string;
  readonly turns: readonly number[];
  readonly markerS: number;
  readonly apexS: number;
  readonly apexKmh: number | null; // null: whatever the lap's own racing line allows, at grip scale 1
  readonly brakeS: number | null; // null unless phase is brake
  readonly phase: TCornerPhase;
}

/** A stretch beside the road on one side, from above to wrapping through s 0. */
export interface ISideZone {
  readonly from: number;
  readonly to: number;
  readonly side: TSide;
}

/** Asphalt run off between the edge line and a wall set back by depth metres. */
export interface IRunOff extends ISideZone {
  readonly depth: number;
}

export interface ILapDesign {
  readonly length: number;
  readonly points: readonly TXZ[]; // centreline about 5 m apart, the first on the control line
  lineAt(s: number): number; // racing line, left positive
  roadWidth(s: number): number; // edge line to edge line
  readonly wallGap: number; // edge line to wall face outside the run offs
  readonly corners: readonly ICornerRow[]; // lap order
  readonly elevation: readonly (readonly [number, number])[]; // [s, metres], the first at s 0
  readonly kerbs: readonly ISideZone[];
  readonly runOffs: readonly IRunOff[];
  readonly sectors: readonly [number, number, number]; // s where sectors 1 to 3 start
  readonly sections: readonly ITrackSection[]; // lap order, tiling the lap
  readonly straightNames: Readonly<Record<string, string>>; // by section id: what the HUD calls a straight there
  readonly grid: { readonly slots: number; readonly spacing: number; readonly columnD: number; readonly poleS: number };
  readonly landmarks: readonly ITrackLandmark[];
}
