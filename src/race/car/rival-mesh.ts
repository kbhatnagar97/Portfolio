// Rival car geometry. The near mesh is the player's car rebuilt at the lowest detail by the same builders and merged
// into one geometry with one attribute set, so all 11 cars draw in one instanced call; the far mesh is a coarse stand
// in of about a thousand triangles with the same attributes, drawn by the same material.
import { BufferAttribute } from 'three';
import type { BufferGeometry } from 'three';
import type { IBuildJob } from '../contracts';
import { aeroJobs, farAero } from './aero';
import { bodyJobs, farBody } from './body';
import { blob, mergeParts, plate, rect } from './geometry';
import { createBins, keep, LIGHT, lightPart, paintPart } from './parts';
import type { IBins } from './parts';
import { HELMET_CENTRE } from './spec';
import { farWheels, wheelJobs } from './wheels';

/** Surfaces the rival shader picks by aKind: the paint families keep their PART codes, wheels add their SURFACE. */
export const KIND = { carbon: 20, glass: 21, lamp: 22, amber: 23, exhaust: 24, helmet: 25, wheel: 30 } as const;

export const RIVAL_ATTRIBUTES = ['position', 'normal', 'aKind', 'aUv', 'aCorner', 'aFlap', 'aAO'] as const;

// the brakes hide inside the wheels and the shadow caster has no use without the contact shadow
type TBin = Exclude<keyof IBins, 'brakes' | 'proxy'>;
const BINS: readonly TBin[] = ['paint', 'carbon', 'glass', 'lights', 'exhaust', 'wheels'];

/** Where each bin's attributes come from; anything not named takes the neutral value. */
const SOURCE: Record<TBin, { kind: number | string; uv?: string; corner?: boolean; flap?: boolean; ao?: boolean }> = {
  paint: { kind: 'aPart', uv: 'aLivery', flap: true, ao: true },
  carbon: { kind: KIND.carbon, ao: true },
  glass: { kind: KIND.glass },
  lights: { kind: 'aLight' },
  exhaust: { kind: KIND.exhaust },
  wheels: { kind: 'aTag', uv: 'uv', corner: true },
};
const KIND_BASE: Partial<Record<TBin, number>> = { lights: KIND.lamp, wheels: KIND.wheel };

const fill = (geometry: BufferGeometry, name: string, size: number, from: string | undefined, neutral: number, add = 0) => {
  const count = geometry.getAttribute('position').count;
  const source = from ? geometry.getAttribute(from) : undefined;
  const array = new Float32Array(count * size);
  if (source) {
    for (let i = 0; i < count; i++) for (let k = 0; k < size; k++) array[i * size + k] = source.getComponent(i, k) + add;
  } else {
    array.fill(neutral);
  }
  geometry.setAttribute(name, new BufferAttribute(array, size));
};

/** Rewrites a builder part into the rival attribute set. */
const unify = (geometry: BufferGeometry, bin: TBin) => {
  const source = SOURCE[bin];
  if (typeof source.kind === 'number') fill(geometry, 'aKind', 1, undefined, source.kind);
  else fill(geometry, 'aKind', 1, source.kind, 0, KIND_BASE[bin] ?? 0);
  fill(geometry, 'aUv', 2, source.uv, 0);
  fill(geometry, 'aCorner', 1, source.corner ? 'aCorner' : undefined, -1);
  fill(geometry, 'aFlap', 3, source.flap ? 'aFlap' : undefined, 0);
  fill(geometry, 'aAO', 1, source.ao ? 'aAO' : undefined, 1);
  return keep(geometry, RIVAL_ATTRIBUTES);
};

/** The driver's helmet; the shader paints it in the rival's accent colour with a dark visor. */
const helmet = (rows: number, segments: number) =>
  paintPart(blob(0.11, 0.125, 0.14, 2, 2, rows, segments).translate(HELMET_CENTRE[0], HELMET_CENTRE[1], HELMET_CENTRE[2]), KIND.helmet);

// the builders' lowest detail, but wheels round enough that a tyre alongside shows no corners
const NEAR_DETAIL = { body: 0, wheels: 0.5 };

/** Build jobs for the near mesh; `done` receives the merged geometry. */
export const nearMeshJobs = (done: (geometry: BufferGeometry) => void): IBuildJob[] => {
  const bins = createBins();
  const jobs = [...bodyJobs(bins, NEAR_DETAIL.body), ...aeroJobs(bins, NEAR_DETAIL.body), ...wheelJobs(bins, NEAR_DETAIL.wheels)];
  return [
    ...jobs.map((job) => ({ ...job, label: `rival ${job.label}` })),
    {
      label: 'rival near mesh',
      weight: 1,
      run: () => {
        bins.paint.push(helmet(10, 16));
        for (const part of [...bins.brakes, ...bins.proxy]) part.dispose();
        done(mergeParts(BINS.flatMap((bin) => bins[bin].map((part) => unify(part, bin))), RIVAL_ATTRIBUTES));
      },
    },
  ];
};

/** The far mesh: the same outlines as flat plates and coarse sections, with the rain light kept for the night. */
export const farMesh = () => {
  const lamp = lightPart(plate(rect(-0.05, 0.28, 0.05, 0.34), 0.01, 'xy', 2.455, 0.005, 1), LIGHT.rear);
  return mergeParts(
    [
      ...[...farBody(), ...farAero(), helmet(5, 8)].map((part) => unify(part, 'paint')),
      unify(lamp, 'lights'),
      ...farWheels().map((part) => unify(part, 'wheels')),
    ],
    RIVAL_ATTRIBUTES,
  );
};
