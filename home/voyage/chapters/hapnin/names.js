// The cities, in giant letters, gliding behind the houses in rows: each row at its own depth, its own speed and its own way.
import * as THREE from 'three';
import { createLettering } from '../../engine/lettering.js';

const SEEN = 46; // a row is at least this long, so that a name leaves and comes back out of sight

// rows: [{ names, high, y, z, gap, glide: units for one screen of scroll, creep: units a second, day, dusk: colors, amount: [by day, at dusk], ...how the letters look }]
export function createNames(rows) {
  const group = new THREE.Group(), tint = new THREE.Color();
  const lines = rows.map(({ names, high, y, z, gap = high * 0.9, glide, creep, day, dusk, amount = [1, 1], ...looks }) => {
    // a name is painted once: its copies along the row show the same picture through the same material
    const made = names.map((name) => createLettering(name, { high, color: day, sharp: 300, ...looks }));
    const one = names.reduce((sum, name) => sum + name.length * high * 0.62 + gap, 0), times = Math.ceil(SEEN / one), words = [];
    let from = 0;
    for (let k = 0; k < times; k++) for (const { mesh: first, wide } of made) {
      const mesh = k ? new THREE.Mesh(first.geometry, first.material) : first;
      mesh.position.set(0, y, z);
      mesh.renderOrder = -1;
      group.add(mesh);
      words.push({ mesh, from: from + wide / 2 });
      from += wide + gap;
    }
    return { words, inks: made.map((word) => word.u), total: from, glide, creep, day: new THREE.Color(day), dusk: new THREE.Color(dusk), amount };
  });
  return {
    group,
    // c: the chapter's clock. night: how far the evening has come
    set(c, ctx, night) {
      for (const line of lines) {
        const shift = c * line.glide + ctx.t * line.creep - ctx.ptr.sx * 0.5;
        tint.copy(line.day).lerp(line.dusk, night);
        for (const { mesh, from } of line.words) mesh.position.x = ((((from + shift) % line.total) + line.total) % line.total) - line.total / 2;
        for (const u of line.inks) { u.tint.value.copy(tint); u.amount.value = line.amount[0] + (line.amount[1] - line.amount[0]) * night; }
      }
    },
  };
}
