// The race's tokens (contracts ITokenField) as gates of light over the road: arches as wide as the catch, gold on the
// racing line and magenta for the richer ones out wide, breathing gently on game time. One instanced mesh with room
// for every token is built up front, so showing a race's tokens only writes matrices; a collected token's arch folds
// away the frame its taken flag is set and stands again when a rewind clears it. Shared by every venue's world.
import { Color, InstancedMesh, Matrix4, MeshBasicMaterial, TorusGeometry, Vector3 } from 'three';
import type { ITokenField } from '../contracts';
import type { IPlace } from './place';

const CAPACITY = 512; // a lap's tokens; the short Las Vegas lap lays about 130, Monaco's collect mode more
const ARCH = { half: 1.5, height: 1.8, tube: 0.034 }; // metres: as wide as the game's catch either side of the token
const RICH = 25; // points: a token worth more lies off the racing line
const GOLD = new Color(2.6, 1.7, 0.45); // linear radiance, over the bloom threshold
const MAGENTA = new Color(2.6, 0.55, 2);

export interface ITokenGates {
  readonly mesh: InstancedMesh; // in the track world
  /** A race's tokens, at its start; allocation free. */
  show(field: Readonly<ITokenField>): void;
  /** Mirrors the taken flags, every frame. */
  update(): void;
  dispose(): void;
}

export const createTokenGates = (place: Pick<IPlace, 'point' | 'heading'>, time: { value: number }): ITokenGates => {
  const material = new MeshBasicMaterial({ transparent: true, depthWrite: false });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = time;
    // an arch thins out as it reaches the camera, so the one being driven through never crosses the picture as a bar
    shader.fragmentShader = `varying float vNear;\n${shader.fragmentShader}`.replace('#include <opaque_fragment>', 'diffuseColor.a *= vNear;\n#include <opaque_fragment>');
    shader.vertexShader = `uniform float uTime;\nvarying float vNear;\n${shader.vertexShader}`.replace(
      '#include <project_vertex>',
      '#include <project_vertex>\nvNear = smoothstep( 3.0, 13.0, - mvPosition.z );',
    ).replace(
      '#include <begin_vertex>',
      // each arch breathes on its own beat, keyed off where it stands
      '#include <begin_vertex>\ntransformed *= 1.0 + 0.06 * sin( uTime * 4.0 + instanceMatrix[3].x * 0.3 );',
    );
  };
  material.customProgramCacheKey = () => 'world-token-gates';
  // the upper half of a ring, stretched to the gate's width and height, standing on the road
  const geometry = new TorusGeometry(1, ARCH.tube, 8, 36, Math.PI).scale(ARCH.half, ARCH.height, 1);
  const mesh = new InstancedMesh(geometry, material, CAPACITY);
  mesh.name = 'token gates';
  mesh.frustumCulled = false; // the arches spread round the whole lap
  mesh.setColorAt(0, GOLD); // makes the colour buffer now, not when a race starts
  mesh.count = 0;

  const HIDDEN = new Matrix4().makeScale(0, 0, 0);
  const matrix = new Matrix4();
  const at = new Vector3();
  const standing = new Uint8Array(CAPACITY);
  let field: Readonly<ITokenField> | null = null;

  const stand = (i: number, s: number, d: number) => {
    place.point(s, d, at);
    // the arch's opening faces along the lap, toward the oncoming car
    matrix.makeRotationY(place.heading(s)).setPosition(at);
    mesh.setMatrixAt(i, matrix);
  };

  return {
    mesh,
    show(next) {
      field = next;
      mesh.count = Math.min(CAPACITY, next.tokens.length);
      for (let i = 0; i < mesh.count; i++) {
        mesh.setColorAt(i, next.tokens[i].value > RICH ? MAGENTA : GOLD);
        mesh.setMatrixAt(i, HIDDEN);
        standing[i] = 0;
      }
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      mesh.instanceMatrix.needsUpdate = true;
    },
    update() {
      if (!field) return;
      const { tokens, taken } = field;
      let changed = false;
      for (let i = 0; i < mesh.count; i++) {
        const stands = taken[i] === 1 ? 0 : 1;
        if (standing[i] === stands) continue;
        standing[i] = stands;
        if (stands) stand(i, tokens[i].s, tokens[i].d);
        else mesh.setMatrixAt(i, HIDDEN);
        changed = true;
      }
      if (changed) mesh.instanceMatrix.needsUpdate = true;
    },
    dispose() {
      geometry.dispose();
      material.dispose();
      mesh.dispose();
    },
  };
};
