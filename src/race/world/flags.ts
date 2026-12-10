// Flags flying along the roofs of the grandstands and the pit building, in the race's colours, their cloth flying
// along the track so the drivers see them full on. The ripple is worked out in the vertex shader from game time, so
// the flags cost nothing per frame and slow down with the race's slow motion.
import { BufferAttribute, BufferGeometry, Color, DoubleSide, Mesh, MeshStandardMaterial, Vector3 } from 'three';
import type { IBuildJob } from '../contracts';
import type { IPlace } from './place';
import type { IRoofLine } from './structures';
import { withSunVisibility } from './sun';

const SPACING = 9; // metres along a roof between poles
const POLE = { height: 4.6, size: 0.12 };
const CLOTH = { length: 2.6, height: 1.6, columns: 6, ripple: 0.35 };
const SELF_LIGHT = 0.35; // lit from the stands' own lamps between the floodlight pools
// linear: F1 red, white, T-Mobile magenta, Red Bull navy, yellow, aramco green, cyan
const COLOURS = [
  new Color(0.75, 0.01, 0.0),
  new Color(0.85, 0.85, 0.85),
  new Color(0.75, 0.0, 0.18),
  new Color(0.01, 0.02, 0.12),
  new Color(0.95, 0.65, 0.0),
  new Color(0.0, 0.38, 0.08),
  new Color(0.0, 0.45, 0.75),
];
const STEEL = new Color(0.25, 0.26, 0.28);

export interface IFlags {
  readonly mesh: Mesh; // in the track world
  /** Plants the flags along the roofs; run after the structures' layout. */
  jobs(): IBuildJob[];
  dispose(): void;
}

export interface IFlagDeps {
  readonly place: IPlace;
  readonly groundY: number;
  readonly reach: { value: number };
  readonly time: { value: number };
  readonly sunAt: (s: number, d: number, height: number) => number;
  readonly roofs: () => readonly IRoofLine[];
}

export const createFlags = (deps: IFlagDeps): IFlags => {
  const { place, groundY, reach, time, sunAt } = deps;
  const material = withSunVisibility(new MeshStandardMaterial({ vertexColors: true, roughness: 0.8, metalness: 0, side: DoubleSide }), 'flags', {
    reach,
    then: (shader) => {
      shader.uniforms.uTime = time;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float uTime;\nattribute vec3 aFlag;\nattribute vec3 aSway;')
        // aFlag: share of the cloth out from the pole, phase, ripple in metres; aSway: the cloth's normal
        .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed += aSway * ( aFlag.z * aFlag.x * sin( aFlag.y + aFlag.x * 5.0 - uTime * 6.5 ) );');
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * ${SELF_LIGHT.toFixed(2)};`,
      );
    },
  });
  const mesh = new Mesh(new BufferGeometry(), material);
  mesh.name = 'flags';
  mesh.frustumCulled = false; // round the lap; the fade at reach bounds what it costs

  const build = () => {
    const positions: number[] = [];
    const normals: number[] = [];
    const colours: number[] = [];
    const visibility: number[] = [];
    const flag: number[] = [];
    const sway: number[] = [];
    const index: number[] = [];
    const point = new Vector3();
    const vertex = (p: Vector3, n: readonly [number, number, number], colour: Color, s: number, d: number, share: number, phase: number, normal: readonly [number, number, number]) => {
      positions.push(p.x, p.y, p.z);
      normals.push(...n);
      colours.push(colour.r, colour.g, colour.b);
      visibility.push(sunAt(s, d, p.y - groundY));
      flag.push(share, phase, CLOTH.ripple);
      sway.push(...normal);
      return positions.length / 3 - 1;
    };
    let count = 0;
    for (const roof of deps.roofs()) {
      const length = place.length(roof.span);
      for (let along = SPACING / 2; along < length; along += SPACING, count++) {
        const s = place.at(roof.span, along / length);
        const d = roof.side * roof.front(s);
        const h = place.heading(s);
        const tangent = [Math.sin(h), 0, Math.cos(h)] as const;
        const left = [-Math.cos(h), 0, Math.sin(h)] as const;
        place.point(s, d, point).setY(groundY + roof.height);
        // the pole: a thin square post, its faces wound out
        const corners = [[1, 1], [1, -1], [-1, -1], [-1, 1]].map(([a, b]) => [a * POLE.size, b * POLE.size]);
        for (let k = 0; k < 4; k++) {
          const [a0, b0] = corners[k];
          const [a1, b1] = corners[(k + 1) % 4];
          const n = [(tangent[0] * (a0 + a1) + left[0] * (b0 + b1)) / (2 * POLE.size), 0, (tangent[2] * (a0 + a1) + left[2] * (b0 + b1)) / (2 * POLE.size)] as const;
          const at = (a: number, b: number, up: number) => new Vector3(point.x + tangent[0] * a + left[0] * b, point.y + up, point.z + tangent[2] * a + left[2] * b);
          const ids = [at(a0, b0, 0), at(a1, b1, 0), at(a1, b1, POLE.height), at(a0, b0, POLE.height)].map((p) => vertex(p, n, STEEL, s, d, 0, 0, left));
          index.push(ids[0], ids[2], ids[1], ids[0], ids[3], ids[2]);
        }
        // the cloth, flying along the track from the top of the pole
        const colour = COLOURS[count % COLOURS.length];
        const phase = (count * 2.39) % (Math.PI * 2);
        const first = positions.length / 3;
        for (let c = 0; c <= CLOTH.columns; c++) {
          const share = c / CLOTH.columns;
          for (const up of [POLE.height - CLOTH.height, POLE.height]) {
            const p = new Vector3(point.x + tangent[0] * share * CLOTH.length, point.y + up, point.z + tangent[2] * share * CLOTH.length);
            vertex(p, left, colour, s, d, share, phase, left);
          }
        }
        for (let c = 0; c < CLOTH.columns; c++) {
          const a = first + c * 2;
          index.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
        }
      }
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
    geometry.setAttribute('normal', new BufferAttribute(new Float32Array(normals), 3));
    geometry.setAttribute('color', new BufferAttribute(new Float32Array(colours), 3));
    geometry.setAttribute('sunVisibility', new BufferAttribute(new Float32Array(visibility), 1));
    geometry.setAttribute('aFlag', new BufferAttribute(new Float32Array(flag), 3));
    geometry.setAttribute('aSway', new BufferAttribute(new Float32Array(sway), 3));
    geometry.setIndex(index);
    geometry.computeBoundingSphere();
    mesh.geometry.dispose();
    mesh.geometry = geometry;
  };

  return {
    mesh,
    jobs: () => [{ label: 'flags', weight: 1, run: build }],
    dispose() {
      mesh.geometry.dispose();
      material.dispose();
    },
  };
};
