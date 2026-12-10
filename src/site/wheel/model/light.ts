// The studio the wheel sits in: a soft room for reflections, a warm key, a cool rim and a low fill.
import { DirectionalLight, PMREMGenerator, type Scene, type WebGLRenderer } from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

export const lightScene = (scene: Scene, renderer: WebGLRenderer) => {
  const pmrem = new PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  const env = pmrem.fromScene(room, 0.035).texture;
  room.dispose();
  pmrem.dispose();
  scene.environment = env;

  const key = new DirectionalLight(0xfff2e2, 2.4);
  key.position.set(-3, 4, 5);
  const rim = new DirectionalLight(0x7fa6ff, 3.2);
  rim.position.set(4, 2.5, -4);
  const fill = new DirectionalLight(0xffc89a, 0.5);
  fill.position.set(2, -3, 3);
  scene.add(key, rim, fill);
  return () => env.dispose();
};
