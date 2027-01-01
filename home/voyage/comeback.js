// A phone that runs short of memory ends the page without a word and opens it again from the top.
// This notices it, so the visitor comes back to the place they had reached, in a lighter flight, and after a few times in the plain page.
const KEY = 'orbit-flight';
const EVERY = 1000; // ms between two notes of where we are
const LONG_AGO = 60000; // ms. A page that ended longer ago than this was simply left
const SAFE = 180000; // ms. Who has flown this long is not falling again and again
const GIVE_UP = 3; // falls one after another

const read = () => { try { return JSON.parse(sessionStorage.getItem(KEY)) || {}; } catch { return {}; } };
const write = (what) => { try { sessionStorage.setItem(KEY, JSON.stringify(what)); } catch { /* a private window may not keep anything */ } };

export function createComeback() {
  const was = read(), fell = was.flying && Date.now() - was.when < LONG_AGO, falls = fell ? was.falls + 1 : 0;
  let place = fell ? was.place : 0, noted = 0, over = false;
  const note = (flying) => { if (!over) write({ flying, place, falls: performance.now() > SAFE ? Math.min(falls, 1) : falls, when: Date.now() }); };
  note(true); // a page can also end while it is still being put together
  addEventListener('pagehide', () => note(false));
  document.addEventListener('visibilitychange', () => note(!document.hidden)); // what nobody looks at may be ended at any time, and that is no fault of ours
  return {
    place, lighter: falls > 0, givenUp: falls >= GIVE_UP,
    at(p, now) { place = Math.max(0, p); if (now - noted > EVERY) { noted = now; note(true); } },
    // The chip has taken the picture away. To start over is then the same as after a fall
    fall() { note(true); over = true; location.reload(); },
    forget() { over = true; write({}); },
  };
}
