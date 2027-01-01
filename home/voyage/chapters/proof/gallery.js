// Eleven framed prints hanging in the dark: the paper itself, a cream mount, a bronze frame with a polished gold lip,
// an engraved brass plate with its name and date, and two wires that go up out of sight.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { when } from '../../pages/html.js';
import { during, seg, smooth } from '../../engine/clock.js';
import { breath } from '../../../lib/breath.js';
import { painted } from '../../../lib/painted.js';
import { FRAME, HOLD, MOUNT, PRINTS } from './hang.js';

const LIP = 0.028, THICK = 0.1; // the gold lip inside the frame, and how thick the frame is
const PLATE = { wide: 1.9, high: 0.25, below: 0.2 };
const WIRE = 2.6; // how far up the wires can be seen before they are lost in the dark. Longer, and they would cross the prints that hang higher
const HOUSE = 0.45; // how bright all of them are while we come in and see them hanging together
// a phone shows a print on under 620 dots and its plate on under 360, so the print is no wider than this and the plate is painted on this part of its dots
const PHONE = { print: 640, plate: 0.5 };

// a flat ring with bevelled edges: the frame, seen from the front
function border(wide, high, band, thick, bevel) {
  const shape = new THREE.Shape().moveTo(-wide / 2 - band, -high / 2 - band).lineTo(wide / 2 + band, -high / 2 - band).lineTo(wide / 2 + band, high / 2 + band).lineTo(-wide / 2 - band, high / 2 + band).closePath();
  shape.holes.push(new THREE.Path().moveTo(-wide / 2, -high / 2).lineTo(-wide / 2, high / 2).lineTo(wide / 2, high / 2).lineTo(wide / 2, -high / 2).closePath());
  return new THREE.ExtrudeGeometry(shape, { depth: thick, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 3 }).translate(0, 0, -thick / 2);
}

// a wire that is bright where it holds the frame and goes dark toward its top
function fading(wire) {
  const at = wire.attributes.position, shade = new Float32Array(at.count * 3), tint = new THREE.Color('#8a6a2c');
  for (let i = 0; i < at.count; i++) { const k = (1 - (at.getY(i) + WIRE / 2) / WIRE) ** 1.6; shade.set([tint.r * k, tint.g * k, tint.b * k], i * 3); }
  wire.setAttribute('color', new THREE.BufferAttribute(shade, 3));
  return wire;
}

// the brass plate: letters cut into brushed metal. Gives the color and the height of the cut. fine below 1 paints the same plate on fewer dots
function engraved(cred, fine) {
  const w = 1024, h = Math.round((w * PLATE.high) / PLATE.wide);
  const letters = (x, ink) => {
    x.fillStyle = ink;
    x.textAlign = 'center';
    x.font = '700 50px Archivo';
    x.fillText(cred.title, w / 2, h * 0.47, w - 110);
    x.font = '500 30px "JetBrains Mono"';
    x.fillText(`${cred.issuer}, ${when(cred.date)}`, w / 2, h * 0.8, w - 110);
    for (const sx of [34, w - 34]) { x.beginPath(); x.arc(sx, h / 2, 9, 0, 7); x.fill(); }
  };
  const sheet = (draw, color) => painted(w * fine, h * fine, (x, across, down) => { x.scale(across / w, down / h); draw(x); }, { color });
  const map = sheet((x) => {
    const brass = x.createLinearGradient(0, 0, 0, h);
    brass.addColorStop(0, '#d9b05a'); brass.addColorStop(0.5, '#b98a36'); brass.addColorStop(1, '#cfa04a');
    x.fillStyle = brass;
    x.fillRect(0, 0, w, h);
    for (let i = 0; i < 260; i++) { x.fillStyle = `rgba(${i % 2 ? '255,240,200' : '60,36,8'},${0.05 + (i % 5) * 0.012})`; x.fillRect(0, (i * 53) % h, w, 1); }
    letters(x, '#2a1a06');
  }, true);
  const bump = sheet((x) => { x.fillStyle = '#fff'; x.fillRect(0, 0, w, h); letters(x, '#000'); }, false);
  bump.format = THREE.RedFormat; // a height is one number
  return { map, bump };
}

export async function createGallery({ stock, small }) {
  const group = new THREE.Group(), pictures = await Promise.all(PRINTS.map((p) => stock.picture(p.cred.pic, { apart: true, most: small ? PHONE.print : Infinity })));
  await Promise.all([document.fonts.load('700 50px Archivo'), document.fonts.load('500 30px "JetBrains Mono"')]);
  const bronze = new THREE.MeshPhysicalMaterial({ color: '#4a3418', metalness: 1, roughness: 0.38, envMapIntensity: 1.2 }), gold = new THREE.MeshPhysicalMaterial({ color: '#f0b54a', metalness: 1, roughness: 0.16, envMapIntensity: 1.6 }), wire = new THREE.MeshBasicMaterial({ vertexColors: true });
  const wires = [];
  const hang = (p, map) => {
    const one = new THREE.Group(), { wide, high } = p;
    one.position.set(...p.at);
    one.rotation.set(-p.tilt, p.yaw, 0, 'YXZ');
    const paper = new THREE.Mesh(new THREE.PlaneGeometry(wide, high), new THREE.MeshStandardMaterial({ color: '#6f6a60', map, emissive: '#ffffff', emissiveMap: map, emissiveIntensity: 0.1, roughness: 0.6 }));
    paper.position.z = 0.012;
    const mount = new THREE.Mesh(new THREE.BoxGeometry(wide + MOUNT * 2 + 0.02, high + MOUNT * 2 + 0.02, 0.02), new THREE.MeshStandardMaterial({ color: '#8c8371', emissive: '#efe4cc', emissiveIntensity: 0.05, roughness: 0.92 }));
    const outer = new THREE.Mesh(border(wide + MOUNT * 2, high + MOUNT * 2, FRAME, THICK, 0.018), bronze), lip = new THREE.Mesh(border(wide + MOUNT * 2 - LIP * 2, high + MOUNT * 2 - LIP * 2, LIP, THICK * 0.7, 0.008), gold);
    lip.position.z = 0.02;
    const { map: face, bump } = engraved(p.cred, small ? PHONE.plate : 1), plate = new THREE.Mesh(new THREE.BoxGeometry(PLATE.wide, PLATE.high, 0.03), [gold, gold, gold, gold, new THREE.MeshPhysicalMaterial({ map: face, bumpMap: bump, bumpScale: 1.5, metalness: 1, roughness: 0.34, emissive: '#ffffff', emissiveMap: face, emissiveIntensity: 0.05 }), gold]);
    plate.position.set(0, -high / 2 - MOUNT - FRAME - PLATE.below - PLATE.high / 2, 0.02);
    one.add(paper, mount, outer, lip, plate);
    one.updateMatrix();
    for (const side of [-1, 1]) wires.push(fading(new THREE.CylinderGeometry(0.006, 0.006, WIRE, 5, 6)).translate(side * (wide / 2 + MOUNT * 0.5), high / 2 + MOUNT + FRAME + WIRE / 2, -0.03).applyMatrix4(new THREE.Matrix4().makeRotationY(p.yaw).setPosition(...p.at)));
    group.add(one);
    return { ...p, one, paper, mount, plate: plate.material[4], warm: 0 };
  };
  const prints = [];
  for (const [i, p] of PRINTS.entries()) { prints.push(hang(p, pictures[i])); await breath(); }
  group.add(new THREE.Mesh(mergeGeometries(wires), wire));
  // one lamp goes from print to print with the lens
  const lamp = new THREE.PointLight('#fff0d6', 0, 14, 1.4), spot = new THREE.Vector3();
  group.add(lamp);

  return {
    group, prints, papers: prints.map((p) => p.paper),
    // c: the clock. hot: the print under the pointer, if any. Each print is fully lit while the camera stays with it, and only that one
    set(c, ctx, hot) {
      const house = HOUSE * (1 - smooth(seg(c, -0.3, 0)));
      let best = prints[0];
      for (const p of prints) {
        p.lit = during(c, p.t - HOLD - 0.13, p.t - HOLD, p.t + HOLD, p.t + HOLD + 0.13);
        p.warm += ((p === hot ? 1 : 0) - p.warm) * Math.min(1, ctx.dt * 6);
        const power = Math.max(p.lit, p.warm * 0.85, house);
        p.paper.material.emissiveIntensity = 0.05 + 0.87 * power;
        p.mount.material.emissiveIntensity = 0.03 + 0.42 * power;
        p.plate.emissiveIntensity = 0.03 + 0.3 * power;
        p.one.scale.setScalar(1 + p.warm * 0.02);
        if (p.lit > best.lit) best = p;
      }
      const p = best;
      lamp.intensity = 26 * p.lit;
      lamp.position.set(...p.at).add(spot.set(...p.facing).multiplyScalar(3.2)).y += 1.8;
      group.visible = c < 3.6;
    },
  };
}
