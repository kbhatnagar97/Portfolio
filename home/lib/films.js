// The films that play inside the picture and on the pages.
// Each is fetched whole and played from memory: a shared copy of this page may only play films it already holds.
const RESTS_AFTER = 700; // milliseconds after which a film nobody shows stops

export function createFilms({ calm }) {
  const reels = new Map(), addresses = new Map();

  // the address of a film in memory. If it cannot be fetched, the plain address is still worth a try
  const address = (id) => {
    if (!addresses.has(id)) {
      const file = `home/media/${id}.mp4`;
      addresses.set(id, fetch(file).then((answer) => { if (!answer.ok) throw new Error(`${file}: ${answer.status}`); return answer.blob(); }).then((film) => URL.createObjectURL(film)).catch(() => file));
    }
    return addresses.get(id);
  };
  const reelOf = (id) => {
    if (!reels.has(id)) {
      const video = Object.assign(document.createElement('video'), { muted: true, loop: true, playsInline: true, preload: 'auto' });
      reels.set(id, { video, asked: 0 });
      address(id).then((from) => { video.src = from; });
    }
    return reels.get(id);
  };

  return {
    address,
    // gets a film ready a moment before it is shown
    warm(id) { if (!calm) reelOf(id); },
    // the film as it plays now, or null until its first picture is there
    now(id) {
      if (calm) return null;
      const reel = reelOf(id), { video } = reel;
      reel.asked = performance.now();
      if (video.src && video.paused) video.play().catch(() => {});
      return video.readyState > 1 ? video : null;
    },
    // stops the ones nobody has shown for a while
    rest(time) { for (const { video, asked } of reels.values()) if (!video.paused && time - asked > RESTS_AFTER) video.pause(); },
    // gives every film inside a piece of a page its picture. The film is named in data-film
    fill(root) { for (const video of root.querySelectorAll('video[data-film]')) address(video.dataset.film).then((from) => { video.src = from; if (video.autoplay) video.play().catch(() => {}); }); },
  };
}
