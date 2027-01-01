// A price breaks into grains of gold light that fly into the bag. One canvas over the page, there only while something flies.
const GRAINS = 38, FLIGHT = 760, SPREAD = 200; // how many, how long one flies in ms, and how far apart they leave
const GOLD = '224, 163, 62';
const SHARPEST = 2;

const between = (low, high) => low + Math.random() * (high - low);
const eased = (k) => (k < 0.5 ? 4 * k * k * k : 1 - (-2 * k + 2) ** 3 / 2);

// one grain: from somewhere on the price, over a bend, to somewhere near the middle of the bag
function grainFrom(from, to, now) {
  const start = [between(from.left, from.right), between(from.top, from.bottom)];
  const end = [to.left + to.width / 2 + between(-14, 14), to.top + to.height / 2 + between(-6, 6)];
  const bend = [(start[0] + end[0]) / 2 + between(-90, 90), Math.min(start[1], end[1]) - between(30, 150)];
  return { start, bend, end, leaves: now + between(0, SPREAD), size: between(0.9, 2.3) };
}

function place(grain, k) {
  const a = (1 - k) ** 2, b = 2 * (1 - k) * k, c = k * k;
  return [a * grain.start[0] + b * grain.bend[0] + c * grain.end[0], a * grain.start[1] + b * grain.bend[1] + c * grain.end[1]];
}

export function createGrains(host) {
  let canvas = null, ctx = null, frame = 0, flying = [];

  function open() {
    const sharp = Math.min(SHARPEST, devicePixelRatio || 1);
    canvas = Object.assign(document.createElement('canvas'), { className: 'grains', width: innerWidth * sharp, height: innerHeight * sharp });
    canvas.setAttribute('aria-hidden', 'true');
    host.append(canvas);
    ctx = canvas.getContext('2d');
    ctx.scale(sharp, sharp);
    ctx.globalCompositeOperation = 'lighter';
  }
  function close() {
    cancelAnimationFrame(frame);
    canvas?.remove();
    canvas = ctx = null;
    flying = [];
  }

  function dot([x, y], size, light) {
    ctx.fillStyle = `rgba(${GOLD}, ${light * 0.22})`;
    ctx.beginPath(); ctx.arc(x, y, size * 3.2, 0, 7); ctx.fill();
    ctx.fillStyle = `rgba(${GOLD}, ${light})`;
    ctx.beginPath(); ctx.arc(x, y, size, 0, 7); ctx.fill();
  }

  function draw(now) {
    ctx.clearRect(0, 0, innerWidth, innerHeight);
    for (const grain of flying) {
      const k = (now - grain.leaves) / FLIGHT;
      if (k < 0) { dot(grain.start, grain.size, 0.8); continue; }
      if (k >= 1) { if (!grain.landed) { grain.landed = true; grain.onLand?.(); } continue; }
      dot(place(grain, eased(k)), grain.size * (1 - 0.45 * k), Math.min(1, 1.5 - k));
    }
    flying = flying.filter((grain) => !grain.landed);
    if (flying.length) frame = requestAnimationFrame(draw); else close();
  }

  return {
    // from and to are places on the screen, as getBoundingClientRect gives them. onLand is called once, when the first grain arrives
    fly(from, to, onLand) {
      if (!canvas) open();
      const now = performance.now(), grains = Array.from({ length: GRAINS }, () => grainFrom(from, to, now));
      grains.reduce((first, grain) => (grain.leaves < first.leaves ? grain : first)).onLand = onLand;
      flying.push(...grains);
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(draw);
    },
    end: close,
  };
}
