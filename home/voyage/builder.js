// Builds the stops while the first ones already play, always the one the scroll will meet next, with a pause between two so the picture goes on.
const PAUSE = 30, LOOK_AGAIN = 400; // ms
const rest = (ms) => new Promise((done) => setTimeout(done, ms));

// bound(): where the visitor is going. ahead: how many screens from there is soon enough. built(): one more is done. over(): nobody will see it any more
export async function buildAhead({ world, wanted, bound, ahead, built, over }) {
  const left = new Set(wanted);
  // what lies behind comes after everything that lies ahead
  const away = (one) => { const from = bound(); return one.at + one.len < from ? from - one.at + world.total : one.at - from; };
  while (left.size && !over()) {
    const next = [...left].reduce((a, b) => (away(b) < away(a) ? b : a));
    const unseen = document.hidden && ahead < Infinity; // a phone ends pages that work hard while nobody looks
    if (away(next) > ahead || unseen) { await rest(LOOK_AGAIN); continue; }
    left.delete(next);
    await world.build(next);
    world.finish(next).catch((err) => console.error(next.id, err)).then(built); // what a stop brings in later never holds up the next one
    if (!document.hidden) await rest(PAUSE);
  }
}
