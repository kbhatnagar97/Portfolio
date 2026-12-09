// Development only: a painted chase camera frame on the start straight at dusk, so the overlay lab judges contrast
// over a bright sky, a busy hillside and dark asphalt instead of a flat colour.

const seeded = (seed: number) => () => {
  seed = (seed * 1664525 + 1013904223) % 4294967296;
  return seed / 4294967296;
};

const paint = (ctx: CanvasRenderingContext2D, w: number, h: number) => {
  const random = seeded(7);
  const horizon = h * 0.57;

  const sky = ctx.createLinearGradient(0, 0, 0, horizon);
  sky.addColorStop(0, '#0f1a3c');
  sky.addColorStop(0.45, '#33427a');
  sky.addColorStop(0.8, '#b47c7a');
  sky.addColorStop(1, '#f2b072');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, horizon);

  const sun = ctx.createRadialGradient(w * 0.74, horizon, 0, w * 0.74, horizon, w * 0.45);
  sun.addColorStop(0, 'rgba(255, 214, 150, 0.85)');
  sun.addColorStop(1, 'rgba(255, 214, 150, 0)');
  ctx.fillStyle = sun;
  ctx.fillRect(0, 0, w, horizon);

  // the hillside town: stacked blocks with lit windows, taller toward the right like the climb to the Casino
  for (let i = 0; i < 70; i++) {
    const x = random() * w;
    const bw = w * (0.02 + random() * 0.05);
    const bh = h * (0.04 + random() * 0.12) * (0.6 + x / w);
    const top = horizon - bh;
    ctx.fillStyle = `hsl(${225 + random() * 20} 22% ${10 + random() * 8}%)`;
    ctx.fillRect(x, top, bw, bh);
    ctx.fillStyle = 'rgba(255, 196, 120, 0.75)';
    for (let k = 0; k < 6; k++) {
      if (random() < 0.5) ctx.fillRect(x + random() * bw, top + random() * bh, 2, 2);
    }
  }

  const sea = ctx.createLinearGradient(0, horizon, 0, h * 0.66);
  sea.addColorStop(0, '#2b3d62');
  sea.addColorStop(1, '#141f36');
  ctx.fillStyle = sea;
  ctx.fillRect(0, horizon, w, h * 0.09);
  // the run off beside the road, so no part of the frame is transparent
  ctx.fillStyle = '#1c1f27';
  ctx.fillRect(0, horizon + h * 0.09, w, h);

  // the road to a vanishing point, lighter with distance
  const vx = w * 0.5;
  const road = ctx.createLinearGradient(0, horizon, 0, h);
  road.addColorStop(0, '#4a4b52');
  road.addColorStop(1, '#17181c');
  ctx.fillStyle = road;
  ctx.beginPath();
  ctx.moveTo(vx - w * 0.03, horizon);
  ctx.lineTo(vx + w * 0.03, horizon);
  ctx.lineTo(w * 1.15, h);
  ctx.lineTo(-w * 0.15, h);
  ctx.fill();

  // barriers and kerbs along both edges
  for (const side of [-1, 1]) {
    const edge = (t: number) => vx + side * (w * 0.03 + t * w * 0.62);
    ctx.fillStyle = '#9aa0aa';
    ctx.beginPath();
    ctx.moveTo(edge(0), horizon - h * 0.004);
    ctx.lineTo(edge(1) + side * w * 0.05, h - h * 0.06);
    ctx.lineTo(edge(1) + side * w * 0.05, h - h * 0.12);
    ctx.lineTo(edge(0), horizon - h * 0.012);
    ctx.fill();
    for (let k = 0; k < 14; k++) {
      const t0 = (k / 14) ** 2;
      const t1 = ((k + 1) / 14) ** 2;
      ctx.fillStyle = k % 2 ? '#f1efe9' : '#c4252c';
      ctx.beginPath();
      ctx.moveTo(edge(t0), horizon + t0 * (h - horizon));
      ctx.lineTo(edge(t1), horizon + t1 * (h - horizon));
      ctx.lineTo(edge(t1) - side * w * 0.04 * t1, horizon + t1 * (h - horizon));
      ctx.lineTo(edge(t0) - side * w * 0.04 * t0, horizon + t0 * (h - horizon));
      ctx.fill();
    }
  }

  // the car from the chase camera: tyres, body, engine cover, rear wing and the rain light
  const unit = Math.min(w, h * 1.6);
  const cx = w / 2;
  const base = h * 0.94;
  ctx.fillStyle = '#08090c';
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.roundRect(cx + side * unit * 0.16 - unit * 0.055, base - unit * 0.12, unit * 0.11, unit * 0.12, unit * 0.012);
    ctx.fill();
  }
  ctx.fillStyle = '#0d1a3f';
  ctx.beginPath();
  ctx.moveTo(cx - unit * 0.12, base - unit * 0.02);
  ctx.lineTo(cx + unit * 0.12, base - unit * 0.02);
  ctx.lineTo(cx + unit * 0.05, base - unit * 0.16);
  ctx.lineTo(cx - unit * 0.05, base - unit * 0.16);
  ctx.fill();
  ctx.fillStyle = '#1b2d63';
  ctx.fillRect(cx - unit * 0.17, base - unit * 0.2, unit * 0.34, unit * 0.035);
  ctx.fillStyle = '#e8434b';
  ctx.fillRect(cx - unit * 0.012, base - unit * 0.07, unit * 0.024, unit * 0.012);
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
