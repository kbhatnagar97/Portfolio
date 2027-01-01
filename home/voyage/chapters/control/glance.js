// What a monitor shows from across the room: the same workflow drawn small, in light only. The wing monitors carry the other workflows,
// and the main one carries this drawing until we stand in front of it and the real program takes over in its place.
import * as THREE from 'three';
import { KINDS } from './screen.js';

const TAU = Math.PI * 2, bounds = new Map();
// the grid a workflow's stages stand on, worked out once
const boundsOf = (flow) => {
  if (!bounds.has(flow)) { const xs = flow.nodes.map((n) => n.at[0]), ys = flow.nodes.map((n) => n.at[1]); bounds.set(flow, { minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys), byId: Object.fromEntries(flow.nodes.map((n) => [n.id, n])) }); }
  return bounds.get(flow);
};

export function createGlance(wide, high) {
  const canvas = Object.assign(document.createElement('canvas'), { width: wide, height: high }), g = canvas.getContext('2d'), map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  // sent to the graphics card as it is, without turning or shrinking it first: that keeps a redraw cheap
  Object.assign(map, { flipY: false, generateMipmaps: false, minFilter: THREE.LinearFilter });
  map.repeat.y = -1;
  map.offset.y = 1;
  const at = { x: 0, y: 0 };
  return {
    map,
    // flow: the workflow. box: [x0, y0, x1, y1] of the canvas the stages fill. lit(id) says how bright a stage is, 0 to 1. packets: messages under way
    draw({ flow, box, spots, lit, packets, name, note, bars }) {
      const [x0, y0, x1, y1] = box, { minX, maxX, minY, maxY, byId } = boundsOf(flow);
      const cols = (maxX - minX) / 250 + 1, rows = (maxY - minY) / 200 + 1, w = ((x1 - x0) / cols) * 0.78, h = Math.min(((y1 - y0) / rows) * 0.42, w * 0.42);
      const place = (id) => {
        if (spots) { at.x = spots.of[id].x * spots.scale + spots.left; at.y = spots.of[id].y * spots.scale + spots.top; return at; }
        const n = byId[id];
        at.x = x0 + ((n.at[0] - minX) / 250 + 0.5) * ((x1 - x0) / cols);
        at.y = y0 + ((n.at[1] - minY) / 200 + 0.5) * ((y1 - y0) / rows);
        return at;
      };
      g.fillStyle = '#0b0f15';
      g.fillRect(0, 0, wide, high);
      if (bars) { g.fillStyle = '#141b25'; g.fillRect(0, 0, wide, bars[0]); g.fillRect(0, high - bars[1], wide, bars[1]); g.fillRect(wide - bars[2], 0, bars[2], high); g.fillStyle = flow.accent; g.fillRect(wide - bars[2] + 14, bars[0] + 16, bars[2] * 0.5, 7); g.fillStyle = 'rgba(234,240,245,0.5)'; for (let i = 0; i < 4; i++) g.fillRect(wide - bars[2] + 14, bars[0] + 40 + i * 13, bars[2] * (0.78 - (i % 2) * 0.2), 4); g.fillStyle = flow.accent; g.fillRect(14, high - bars[1] * 0.72, 86, bars[1] * 0.44); }
      g.lineWidth = Math.max(1.5, high / 220);
      g.strokeStyle = 'rgba(234,240,245,0.3)';
      g.beginPath();
      for (const [a, b] of flow.edges) { const p = place(a), ax = p.x, ay = p.y, q = place(b); g.moveTo(ax, ay); g.lineTo(q.x, q.y); }
      g.stroke();
      for (const n of flow.nodes) {
        const p = place(n.id), k = lit(n.id), color = KINDS[n.kind][1] || flow.accent;
        g.globalAlpha = 0.3 + 0.7 * k;
        g.fillStyle = color;
        g.fillRect(p.x - w / 2, p.y - h / 2, w, h);
        g.globalAlpha = 1;
        g.fillStyle = '#0b0f15';
        g.fillRect(p.x - w / 2 + w * 0.06, p.y - h / 2 + 1.5, w * 0.94 - 1.5, h - 3);
        g.globalAlpha = 0.16 + 0.84 * k;
        g.fillStyle = color;
        g.fillRect(p.x - w / 2 + w * 0.06, p.y - h / 2 + 1.5, w * 0.94 - 1.5, h - 3);
        g.globalAlpha = 1;
      }
      if (packets) for (const m of packets) {
        const p = place(m.from), ax = p.x, ay = p.y, q = place(m.to), k = m.k * m.k * (3 - 2 * m.k);
        g.fillStyle = '#ffffff';
        g.beginPath();
        g.arc(ax + (q.x - ax) * k, ay + (q.y - ay) * k, Math.max(3, high / 70), 0, TAU);
        g.fill();
      }
      if (name) {
        g.fillStyle = '#eaf0f5';
        g.font = `600 ${Math.round(high * 0.1)}px Archivo, sans-serif`;
        g.textBaseline = 'top';
        g.fillText(name, wide * 0.045, high * 0.06);
        g.fillStyle = flow.accent;
        g.font = `500 ${Math.round(high * 0.062)}px "JetBrains Mono", monospace`;
        g.fillText(note, wide * 0.045, high * 0.875);
      }
      map.needsUpdate = true;
    },
  };
}
