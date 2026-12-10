// The brands lab (?lab=brands): the RB22 atlas with its white marks, a board atlas with plates, and a few marks cut
// out of them with toCell on the car's blue, so the layout, the tints and the uvs can be judged by eye.
import { Color, Mesh, MeshBasicMaterial, OrthographicCamera, PlaneGeometry, Scene, WebGLRenderer } from 'three';
import { runJobs } from '../engine/jobs';
import { LOADS } from '../engine/quality';
import { brandsFor } from '.';
import { createDecalAtlas, DECAL_BLEND, toCell, type IDecalAtlas, type IDecalSpec } from './decal';

// on the RB22 these marks are white, whatever colour their file has (spec a.3)
const WHITE_ON_CAR = new Set(['oracle', 'at-t', 'carlyle', '1password', 'indeed', 'siemens', 'hexagon', 'clear', 'rokt']);

export default async (stage: HTMLElement) => {
  const renderer = new WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(2, devicePixelRatio));
  renderer.setSize(stage.clientWidth, stage.clientHeight);
  stage.append(renderer.domElement);
  const aspect = stage.clientWidth / stage.clientHeight;
  const camera = new OrthographicCamera(-aspect, aspect, 1, -1, 0, 1);
  const scene = new Scene();
  scene.background = new Color('#1B2A6E');

  const car = createDecalAtlas(
    brandsFor('rb22').map((b): IDecalSpec => (WHITE_ON_CAR.has(b.id) ? { id: b.id, tint: '#FFFFFF' } : { id: b.id })),
    LOADS.high,
    'rb22 marks',
  );
  const boards = createDecalAtlas(
    [
      { id: 'aramco', key: 'aramco-green', plate: '#00A651', tint: '#FFFFFF', aspect: 4 },
      { id: 'aramco', key: 'aramco-blue', plate: '#0072CE', tint: '#FFFFFF', aspect: 4 },
      { id: 'tag-heuer', plate: '#000000', aspect: 4 },
      { id: 'f1', plate: '#15151E', aspect: 4 },
      { id: 'heineken', plate: '#FFFFFF', aspect: 4 },
    ],
    LOADS.medium,
    'boards',
  );
  await runJobs([...car.jobs(renderer), ...boards.jobs(renderer)], 8, () => {});

  // any cell gives the whole atlas's width over height: its pixel aspect times its uv height over its uv width
  const bull = car.rect('red-bull');
  const carAtlasAspect = (bull.aspect * bull.h) / bull.w;
  // a plane at (x, y) showing one cell, or the whole car atlas when key is null
  const show = (atlas: IDecalAtlas, key: string | null, x: number, y: number, height: number) => {
    const rect = key ? atlas.rect(key) : null;
    const width = height * (rect ? rect.aspect : carAtlasAspect);
    const geometry = new PlaneGeometry(width, height);
    if (rect) toCell(geometry, rect);
    const mesh = new Mesh(geometry, new MeshBasicMaterial({ map: atlas.texture, ...DECAL_BLEND }));
    mesh.position.set(x + width / 2, y, 0);
    scene.add(mesh);
  };
  show(car, null, -aspect + 0.05, 0.3, 1.2);
  (
    [
      ['red-bull', 0.6],
      ['oracle', 0.4],
      ['mobil-1', 0.2],
      ['pirelli', 0],
      ['ford-racing', -0.25],
    ] as const
  ).forEach(([key, y]) => show(car, key, aspect * 0.35, y, 0.16));
  ['aramco-green', 'aramco-blue', 'tag-heuer', 'f1', 'heineken'].forEach((key, i) => show(boards, key, -aspect + 0.05, -0.5 - i * 0.1, 0.09));
  renderer.render(scene, camera);
  stage.dataset.ready = 'true';
};
