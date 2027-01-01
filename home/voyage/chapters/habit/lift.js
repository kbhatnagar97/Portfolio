// The lift under a block of keys: a lit shaft, the slab the keys ride on, and the exercise man from the app, who comes up on them out of the dark into his own light.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { makeMan } from '../../../lib/apps/man.js';
import { TOP } from './keys.js';
import { clamp, smooth } from '../../engine/clock.js';

const DEEP = 3.6, SLAB = 0.5, MAN = 1.6; // how deep the shaft is, how thick the slab, how much bigger than life he is
const IVORY = [2.3, 2.05, 1.76]; // what his grey is multiplied by: warm ivory, and a working muscle burns red
const KEY = { color: '#ffd2a0', power: 70, from: [-2.4, 6.2, 5.6], cone: 0.4 }, RIM = { color: '#e8fff0', power: 420, from: [2.6, 5.2, -6], cone: 0.42 }, EDGE = '#c8ffd8'; // his two lamps, and the light that runs along his outline
const FACING = 0.6, PLATE = 0.78 * MAN; // how far he is turned toward the lens, and how far from his middle a plate hangs
const HEAD = 0.36; // how far over the bar his head ends, in his own metres
const DROP = 0.2; // metres the bar must go down, and come back up, for a squat to count

// the walls of the shaft: dark, with bands of light the lift passes on its way
function walls() {
  const canvas = Object.assign(document.createElement('canvas'), { width: 8, height: 512 }), x = canvas.getContext('2d');
  x.fillStyle = '#000';
  x.fillRect(0, 0, 8, 512);
  for (let i = 0; i < 6; i++) { x.fillStyle = i ? '#3a3a3a' : '#ffffff'; x.fillRect(0, 6 + i * 84, 8, i ? 5 : 12); }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  return new THREE.MeshStandardMaterial({ color: '#06180e', roughness: 0.6, emissive: '#45e070', emissiveMap: map, emissiveIntensity: 1.6, side: THREE.BackSide });
}

// warm ivory instead of grey, and a line of light along his outline, which the lamps behind him would give
function dress(skin) {
  const edge = { value: new THREE.Color(0, 0, 0) }, m = skin.material;
  m.color.setRGB(...IVORY);
  Object.assign(m, { roughness: 0.46, clearcoat: 0.45, clearcoatRoughness: 0.32 });
  m.onBeforeCompile = (shader) => {
    shader.uniforms.edge = edge;
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 edge;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += edge * pow(1.0 - saturate(dot(normal, normalize(vViewPosition))), 3.2);');
  };
  m.customProgramCacheKey = () => 'habit man';
  return edge.value;
}

function lamp({ color, power, from, cone }, aim) {
  const light = new THREE.SpotLight(color, power, 0, cone, 0.7);
  light.position.set(...from);
  light.target.position.copy(aim);
  light.userData.power = power;
  return light;
}

// at: the middle of the block on the plate. size: how wide and deep it is
export async function createLift({ at, size: [wide, deep] }) {
  const group = new THREE.Group(), shaft = new THREE.Mesh(new THREE.BoxGeometry(wide, DEEP, deep).translate(0, -DEEP / 2, 0), walls());
  const slab = new THREE.Mesh(new RoundedBoxGeometry(wide - 0.03, SLAB, deep - 0.03, 3, 0.05).translate(0, -SLAB / 2, 0), new THREE.MeshStandardMaterial({ color: '#0b2616', roughness: 0.4, metalness: 0.6 }));
  group.position.copy(at);
  group.add(shaft, slab);
  const man = await makeMan(), bar = man?.g.children[1];
  const lamps = [KEY, RIM].map((l) => lamp(l, new THREE.Vector3(0, TOP + 0.9 * MAN, 0))), edgeTint = new THREE.Color(EDGE);
  let edge = null;
  if (man) { man.g.scale.setScalar(MAN); man.g.rotation.y = FACING; man.g.visible = false; edge = dress(man.g.children[0]); group.add(man.g, ...lamps, ...lamps.map((l) => l.target)); }
  let done = 0, turn = 0, wentDown = false, share = 0;
  return {
    group, tall: 1.78 * MAN, deep: DEEP - SLAB,
    // what he has done since he came up, read off the bar he holds
    count: () => done, barHigh: () => (bar ? bar.position.y : 0),
    // where the plate on the bar's left end is, in the chapter's own space
    barAt: (out, high) => out.set(at.x - PLATE * Math.cos(FACING), high + TOP + (bar ? bar.position.y * MAN : 0), at.z + PLATE * Math.sin(FACING)),
    // the top of his head
    headAt: (out, high) => out.set(at.x, high + TOP + (bar ? bar.position.y + HEAD : 0) * MAN, at.z),
    // high: how far the slab stands over the plate. here: he is on it
    set(high, here, dt) {
      slab.position.y = high;
      if (!man) return;
      man.g.visible = here;
      // the lamps and his outline come on as he clears the keys
      const out = here ? smooth(clamp(1 + high / (DEEP - SLAB))) : 0;
      for (const l of lamps) l.intensity = l.userData.power * out;
      edge.copy(edgeTint).multiplyScalar(0.55 * out);
      if (!here) { done = 0; share = 0; turn = 0; wentDown = false; return; }
      man.g.position.y = high + TOP;
      share += dt / man.seconds;
      man.set(share);
      // a squat counts when the bar has been down and is back up
      const y = bar.position.y;
      if (!wentDown) { turn = Math.max(turn, y); if (y < turn - DROP) { wentDown = true; turn = y; } } else { turn = Math.min(turn, y); if (y > turn + DROP) { wentDown = false; turn = y; done++; } }
    },
  };
}
