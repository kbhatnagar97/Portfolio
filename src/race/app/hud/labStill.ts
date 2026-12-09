// Development only: a painted chase camera frame of the night race, so the overlay lab judges contrast over the worst
// the canvas offers: a bright screen behind the tower, floodlight glare behind the buttons, neon, and dark asphalt.

const seeded = (seed: number) => () => {
  seed = (seed * 1664525 + 1013904223) % 4294967296;
  return seed / 4294967296;
};

const glow = (ctx: CanvasRenderingContext2D, x: number, y: number, r: number, colour: string) => {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, colour);
  g.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(x - r, y - r, r * 2, r * 2);
};

const sky = (ctx: CanvasRenderingContext2D, w: number, horizon: number) => {
  const g = ctx.createLinearGradient(0, 0, 0, horizon);
  g.addColorStop(0, '#02030a');
  g.addColorStop(0.6, '#0b1030');
  g.addColorStop(1, '#3a1d4a');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, horizon);
  // the far mountains as one dark band against the city glow
  ctx.fillStyle = '#0a0a18';
  ctx.beginPath();
  ctx.moveTo(0, horizon);
  for (let x = 0; x <= w; x += w / 12) ctx.lineTo(x, horizon - (0.03 + 0.02 * Math.sin(x * 0.01)) * horizon);
  ctx.lineTo(w, horizon);
  ctx.fill();
};

const towers = (ctx: CanvasRenderingContext2D, w: number, h: number, horizon: number) => {
  const random = seeded(11);
  for (let i = 0; i < 46; i++) {
    const x = random() * w;
    const bw = w * (0.025 + random() * 0.05);
    const bh = h * (0.08 + random() * 0.3) * (i % 7 === 0 ? 1.6 : 1);
    const top = horizon - bh;
    ctx.fillStyle = `hsl(${230 + random() * 30} 30% ${7 + random() * 6}%)`;
    ctx.fillRect(x, top, bw, bh);
    ctx.fillStyle = random() < 0.5 ? 'rgba(255, 214, 160, 0.8)' : 'rgba(170, 220, 255, 0.75)';
    for (let k = 0; k < 40; k++) if (random() < 0.45) ctx.fillRect(x + random() * bw, top + random() * bh, 2, 3);
    // a crown light on the tall ones
    if (i % 7 === 0) glow(ctx, x + bw / 2, top, bw, 'rgba(255, 120, 220, 0.7)');
  }
  // the orb: a big sphere with a slow abstract gradient
  const ox = w * 0.82;
  const oy = horizon - h * 0.16;
  const r = h * 0.12;
  const orb = ctx.createRadialGradient(ox - r * 0.3, oy - r * 0.3, r * 0.1, ox, oy, r);
  orb.addColorStop(0, '#ffd1f4');
  orb.addColorStop(0.5, '#7a5cff');
  orb.addColorStop(1, '#1a1a6a');
  ctx.fillStyle = orb;
  ctx.beginPath();
  ctx.arc(ox, oy, r, 0, Math.PI * 2);
  ctx.fill();
  // the worst cases for the HUD: a bright screen behind the tower, floodlight glare behind the buttons
  ctx.fillStyle = '#f4f0ff';
  ctx.fillRect(w * 0.02, h * 0.04, w * 0.2, h * 0.16);
  glow(ctx, w * 0.95, h * 0.06, h * 0.2, 'rgba(255, 255, 240, 0.95)');
  glow(ctx, w * 0.5, horizon, w * 0.35, 'rgba(255, 80, 200, 0.25)');
};

const road = (ctx: CanvasRenderingContext2D, w: number, h: number, horizon: number) => {
  ctx.fillStyle = '#0d0e14';
  ctx.fillRect(0, horizon, w, h - horizon);
  const vx = w * 0.5;
  const edge = (side: number, t: number) => vx + side * (w * 0.02 + t * w * 0.7);
  const g = ctx.createLinearGradient(0, horizon, 0, h);
  g.addColorStop(0, '#2c2e38');
  g.addColorStop(1, '#101117');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(edge(-1, 0), horizon);
  ctx.lineTo(edge(1, 0), horizon);
  ctx.lineTo(edge(1, 1), h);
  ctx.lineTo(edge(-1, 1), h);
  ctx.fill();
  for (const side of [-1, 1]) {
    // white edge lines, then the barrier with its debris fence
    ctx.strokeStyle = 'rgba(240, 240, 240, 0.85)';
    ctx.lineWidth = Math.max(2, w * 0.003);
    ctx.beginPath();
    ctx.moveTo(edge(side, 0) - side * w * 0.004, horizon);
    ctx.lineTo(edge(side, 1) - side * w * 0.06, h);
    ctx.stroke();
    ctx.fillStyle = '#5d626e';
    ctx.beginPath();
    ctx.moveTo(edge(side, 0), horizon - h * 0.01);
    ctx.lineTo(edge(side, 1) + side * w * 0.04, h * 0.84);
    ctx.lineTo(edge(side, 1) + side * w * 0.04, h);
    ctx.lineTo(edge(side, 0), horizon);
    ctx.fill();
  }
  // floodlight pools on the asphalt
  for (const t of [0.15, 0.4, 0.8]) glow(ctx, vx + (t - 0.4) * w * 0.3, horizon + t * (h - horizon), w * 0.18 * (0.4 + t), 'rgba(220, 230, 255, 0.18)');
};

const car = (ctx: CanvasRenderingContext2D, cx: number, base: number, unit: number, body: string, accent: string) => {
  ctx.fillStyle = '#07080b';
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.roundRect(cx + side * unit * 0.16 - unit * 0.055, base - unit * 0.12, unit * 0.11, unit * 0.12, unit * 0.012);
    ctx.fill();
  }
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.moveTo(cx - unit * 0.12, base - unit * 0.02);
  ctx.lineTo(cx + unit * 0.12, base - unit * 0.02);
  ctx.lineTo(cx + unit * 0.05, base - unit * 0.16);
  ctx.lineTo(cx - unit * 0.05, base - unit * 0.16);
  ctx.fill();
  ctx.fillStyle = accent;
  ctx.fillRect(cx - unit * 0.17, base - unit * 0.2, unit * 0.34, unit * 0.035);
  ctx.fillStyle = '#ff2a3a';
  ctx.fillRect(cx - unit * 0.012, base - unit * 0.07, unit * 0.024, unit * 0.012);
};

const paint = (ctx: CanvasRenderingContext2D, w: number, h: number) => {
  const horizon = h * 0.55;
  sky(ctx, w, horizon);
  towers(ctx, w, h, horizon);
  road(ctx, w, h, horizon);
  const unit = Math.min(w, h * 1.6);
  // a rival ahead, then the player's car from the chase camera: dark blue with a red and yellow wing
  car(ctx, w * 0.53, horizon + (h - horizon) * 0.3, unit * 0.16, '#6fdb63', '#2c2378');
  car(ctx, w / 2, h * 0.9, unit * 0.5, '#0d1a3f', '#e8b923');
};

/** Paints the frame into the stage and keeps it sized; returns the cleanup. */
export const mountStill = (stage: HTMLElement): (() => void) => {
  const canvas = document.createElement('canvas');
  Object.assign(canvas.style, { display: 'block', width: '100%', height: '100%' });
  stage.append(canvas);
  const ctx = canvas.getContext('2d');
  const draw = () => {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(stage.clientWidth * dpr);
    canvas.height = Math.round(stage.clientHeight * dpr);
    if (ctx) paint(ctx, canvas.width, canvas.height);
  };
  const observer = new ResizeObserver(draw);
  observer.observe(stage);
  draw();
  return () => {
    observer.disconnect();
    canvas.remove();
  };
};
