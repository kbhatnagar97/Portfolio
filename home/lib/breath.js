// Long work done in one go freezes the page. Called again and again in the middle of it, this lets a picture be shown whenever enough has been done since the last one.
const ENOUGH = 10; // milliseconds of work between two pictures
let since = 0;
// done once the next picture is on its way
export const nextPicture = () => new Promise((done) => (document.hidden ? setTimeout(done) : requestAnimationFrame(() => setTimeout(done))));
export const breath = async () => {
  if (performance.now() - since < ENOUGH) return;
  await nextPicture();
  since = performance.now();
};
