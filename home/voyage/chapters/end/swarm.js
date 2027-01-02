// How the small things move: each keeps a slow orbit round the hole, has weight, bumps into its neighbours, and makes way for the pointer.
// Everything is worked out in plain rows of numbers, so several hundred of them cost next to nothing.
import { aroundPoint } from '../../cast/hole.js';
import { EDGE } from '../../../lib/orbits.js';
import { TAU } from '../../engine/clock.js';
import * as THREE from 'three';

const INNER = 3.6, OUTER = 7.8, LOW = 0.2, HIGH = 2.1; // the belt they float in: how far from the hole, how high over its disc
const ROUND = 0.085; // how fast one goes round at 5 radii, in turns of 1 radian a second. Nearer ones are faster, as in any orbit
const HOME = 4.2, SLOW = 2.0; // how hard its place pulls it back, and how quickly it loses speed
const REACH = 0.42, WIDER = 0.085, SHOVE = 30, DRAG = 0.55; // the pointer: how wide at the lens, how much wider with every unit of depth, how hard it pushes, how much it carries along
const BOUNCE = 0.25, STEP = 1 / 30;
const CLEAR = 70, LENS = 1.15; // how hard the pieces are kept out of the place where the words stand, and how much room the lens itself takes among them

export function createSwarm({ kinds, random }) {
  const N = kinds.reduce((sum, k) => sum + k.count, 0), row = (n = N) => new Float32Array(n);
  const x = row(), y = row(), z = row(), vx = row(), vy = row(), vz = row(), far = row(), turn = row(), high = row(), pace = row(), sway = row(), size = row(), round = row(), mass = row();
  const q = row(N * 4), spin = row(N * 3), rest = row(N * 3), order = new Int16Array(N), meshOf = [], slotOf = new Int16Array(N);
  let n = 0, widest = 0;
  for (const kind of kinds) for (let i = 0; i < kind.count; i++, n++) {
    const u = random();
    far[n] = INNER + (OUTER - INNER) * u ** 0.8; turn[n] = random() * TAU; high[n] = LOW + (HIGH - LOW) * random() ** 1.7 * (0.5 + 0.5 * u); pace[n] = ROUND * (5 / far[n]) ** 1.5; sway[n] = random() * TAU;
    size[n] = kind.sizes[i]; round[n] = size[n] * 0.56; mass[n] = kind.heavy * size[n] ** 3; widest = Math.max(widest, round[n] * 2);
    x[n] = Math.cos(turn[n]) * far[n]; y[n] = high[n]; z[n] = Math.sin(turn[n]) * far[n];
    const a = random() * TAU, b = Math.acos(random() * 2 - 1), c = random() * TAU, s = 0.12 + 0.4 * random();
    q.set([Math.sin(b / 2) * Math.cos(a), Math.sin(b / 2) * Math.sin(a), Math.cos(b / 2) * Math.sin(c), Math.cos(b / 2) * Math.cos(c)], n * 4);
    rest.set([Math.sin(b) * Math.cos(a) * s, Math.cos(b) * s, Math.sin(b) * Math.sin(a) * s], n * 3);
    spin.set(rest.subarray(n * 3, n * 3 + 3), n * 3);
    order[n] = n; meshOf[n] = kind.mesh; slotOf[n] = i;
  }
  const bent = new THREE.Vector3();

  // moves everything on by one short moment. ray: where the pointer points from and to. sweep: how fast it moves sideways, for each unit of depth. push: how strong it is, 0 to 1
  // shield: a window on the screen the pieces keep out of: ahead, right and up for the lens, then for every unit of depth where its middle lies (x, y) and how far it opens (wide, high), and how strong
  const step = (dt, t, ray, sweep, push, shield) => {
    const { origin: o, dir: d } = ray, slow = Math.exp(-SLOW * dt), { ahead: s, right: r, up: u } = shield;
    for (let i = 0; i < N; i++) {
      turn[i] += pace[i] * dt;
      const hx = Math.cos(turn[i]) * far[i], hz = Math.sin(turn[i]) * far[i], hy = high[i] + Math.sin(t * 0.5 + sway[i]) * 0.09;
      vx[i] = (vx[i] + (hx - x[i]) * HOME * dt) * slow; vy[i] = (vy[i] + (hy - y[i]) * HOME * dt) * slow; vz[i] = (vz[i] + (hz - z[i]) * HOME * dt) * slow;
      if (push > 0.01) {
        const wx = x[i] - o.x, wy = y[i] - o.y, wz = z[i] - o.z, deep = wx * d.x + wy * d.y + wz * d.z;
        if (deep > 0.3) {
          const ax = wx - d.x * deep, ay = wy - d.y * deep, az = wz - d.z * deep, off2 = ax * ax + ay * ay + az * az, reach = REACH + deep * WIDER + round[i];
          if (off2 < reach * reach) {
            const off = Math.sqrt(off2) || 1e-3, k = 1 - off / reach, hit = (k * SHOVE * push * dt) / (0.35 + mass[i] * 6), j = i * 3;
            vx[i] += (ax / off) * hit + sweep.x * deep * k * DRAG * push; vy[i] += (ay / off) * hit + sweep.y * deep * k * DRAG * push; vz[i] += (az / off) * hit + sweep.z * deep * k * DRAG * push;
            spin[j] += az * k * 9 * dt; spin[j + 1] += (ax - az) * k * 9 * dt; spin[j + 2] -= ay * k * 9 * dt; // a shove also sets it tumbling
          }
        }
      }
      const wx = x[i] - o.x, wy = y[i] - o.y, wz = z[i] - o.z, gap2 = wx * wx + wy * wy + wz * wz;
      if (gap2 < LENS * LENS) { const gap = Math.sqrt(gap2) || 1e-3, k = (1 - gap / LENS) * 14 * dt; vx[i] += (wx / gap) * k; vy[i] += (wy / gap) * k; vz[i] += (wz / gap) * k; } // nothing drifts through the lens
      if (shield.strong > 0.01) {
        const deep = wx * s.x + wy * s.y + wz * s.z;
        if (deep > 0.4) {
          const ex = (wx * r.x + wy * r.y + wz * r.z - shield.x * deep) / (shield.wide * deep + round[i]), ey = (wx * u.x + wy * u.y + wz * u.z - shield.y * deep) / (shield.high * deep + round[i]), m = ex * ex + ey * ey;
          if (m < 1) { const k = (1 - Math.sqrt(m)) * CLEAR * shield.strong * dt, gx = ex * shield.high, gy = ey * shield.wide, l = Math.hypot(gx, gy) || 1e-3; vx[i] += ((r.x * gx + u.x * gy) / l) * k; vy[i] += ((r.y * gx + u.y * gy) / l) * k; vz[i] += ((r.z * gx + u.z * gy) / l) * k; }
        }
      }
      x[i] += vx[i] * dt; y[i] += vy[i] * dt; z[i] += vz[i] * dt;
    }
    // neighbours: sorted from left to right, so each one only has to ask the few just beside it
    for (let a = 1; a < N; a++) { const who = order[a]; let b = a - 1; while (b >= 0 && x[order[b]] > x[who]) { order[b + 1] = order[b]; b--; } order[b + 1] = who; }
    for (let a = 0; a < N; a++) {
      const i = order[a];
      for (let b = a + 1; b < N; b++) {
        const j = order[b], dx = x[j] - x[i];
        if (dx > widest) break;
        const dy = y[j] - y[i], dz = z[j] - z[i], sum = round[i] + round[j], d2 = dx * dx + dy * dy + dz * dz;
        if (d2 >= sum * sum || d2 < 1e-9) continue;
        const dist = Math.sqrt(d2), nx = dx / dist, ny = dy / dist, nz = dz / dist, share = mass[j] / (mass[i] + mass[j]), over = sum - dist;
        x[i] -= nx * over * share; y[i] -= ny * over * share; z[i] -= nz * over * share;
        x[j] += nx * over * (1 - share); y[j] += ny * over * (1 - share); z[j] += nz * over * (1 - share);
        const closing = (vx[j] - vx[i]) * nx + (vy[j] - vy[i]) * ny + (vz[j] - vz[i]) * nz;
        if (closing < 0) {
          const kick = closing * (1 + BOUNCE);
          vx[i] += nx * kick * share; vy[i] += ny * kick * share; vz[i] += nz * kick * share;
          vx[j] -= nx * kick * (1 - share); vy[j] -= ny * kick * (1 - share); vz[j] -= nz * kick * (1 - share);
        }
      }
    }
    // each one turns about itself, and comes back to its own slow turning after a shove
    const calm = Math.exp(-1.1 * dt);
    for (let i = 0; i < N; i++) {
      const j = i * 3, k = i * 4;
      for (let c = 0; c < 3; c++) spin[j + c] = rest[j + c] + (spin[j + c] - rest[j + c]) * calm;
      const sx = spin[j] * dt * 0.5, sy = spin[j + 1] * dt * 0.5, sz = spin[j + 2] * dt * 0.5, qx = q[k], qy = q[k + 1], qz = q[k + 2], qw = q[k + 3];
      const ax = qx + sx * qw + sy * qz - sz * qy, ay = qy - sx * qz + sy * qw + sz * qx, az = qz + sx * qy - sy * qx + sz * qw, aw = qw - sx * qx - sy * qy - sz * qz, l = 1 / Math.hypot(ax, ay, az, aw);
      q[k] = ax * l; q[k + 1] = ay * l; q[k + 2] = az * l; q[k + 3] = aw * l;
    }
  };

  // writes where every piece is drawn. here: the lens, measured from the hole. Light bends round the hole, so what is behind it is seen pushed outward, or not at all
  // drawn: 1 in orbit, 0 when all of them have fallen into the middle
  const draw = (here, drawn, hush) => {
    const away = here.length(), { ahead: d, right: r, up: u } = hush;
    for (let i = 0; i < N; i++) {
      let px = x[i] * drawn, py = y[i] * drawn, pz = z[i] * drawn, s = size[i] * drawn;
      if (hush.strong > 0.01) { // what still strays behind the words grows small there, and is gone
        const wx = px - here.x, wy = py - here.y, wz = pz - here.z, deep = wx * d.x + wy * d.y + wz * d.z;
        if (deep > 0.4) { const ex = (wx * r.x + wy * r.y + wz * r.z - hush.x * deep) / (hush.wide * deep), ey = (wx * u.x + wy * u.y + wz * u.z - hush.y * deep) / (hush.high * deep), m = Math.max(Math.abs(ex), Math.abs(ey)); if (m < 1.15) s *= 1 - hush.strong * (1 - Math.min(1, Math.max(0, (m - 0.9) / 0.25))); }
      }
      const depth = -(px * here.x + py * here.y + pz * here.z) / away; // how far behind the hole, seen from the lens
      if (depth > 0) {
        const total = away + depth, ox = px + (here.x / away) * depth, oy = py + (here.y / away) * depth, oz = pz + (here.z / away) * depth, straight = (Math.hypot(ox, oy, oz) * away) / total;
        s *= Math.min(1, Math.max(0, (straight - EDGE * 0.45) / (EDGE * 0.6)));
        aroundPoint(bent.set(px, py, pz), here);
        px = bent.x; py = bent.y; pz = bent.z;
      }
      const m = meshOf[i].instanceMatrix.array, o = slotOf[i] * 16, k = i * 4, qx = q[k], qy = q[k + 1], qz = q[k + 2], qw = q[k + 3];
      const x2 = qx + qx, y2 = qy + qy, z2 = qz + qz, xx = qx * x2, xy = qx * y2, xz = qx * z2, yy = qy * y2, yz = qy * z2, zz = qz * z2, wx = qw * x2, wy = qw * y2, wz = qw * z2;
      m[o] = (1 - yy - zz) * s; m[o + 1] = (xy + wz) * s; m[o + 2] = (xz - wy) * s; m[o + 3] = 0;
      m[o + 4] = (xy - wz) * s; m[o + 5] = (1 - xx - zz) * s; m[o + 6] = (yz + wx) * s; m[o + 7] = 0;
      m[o + 8] = (xz + wy) * s; m[o + 9] = (yz - wx) * s; m[o + 10] = (1 - xx - yy) * s; m[o + 11] = 0;
      m[o + 12] = px; m[o + 13] = py; m[o + 14] = pz; m[o + 15] = 1;
    }
    for (const kind of kinds) kind.mesh.instanceMatrix.needsUpdate = true;
  };

  return {
    count: N,
    orbitOf: (i, out) => out.set(x[i], y[i], z[i]),
    // hush: a second window, drawn like the shield, in which nothing is shown at all
    set(dt, t, here, ray, sweep, push, shield, hush, drawn) {
      if (dt > 0) step(Math.min(dt, STEP), t, ray, sweep, push, shield);
      draw(here, drawn, hush);
    },
  };
}
