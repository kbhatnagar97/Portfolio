// A program is made for the kind of picture it paints into. Made for another kind, it is made again, at once and with the page waiting, the first time it is used.
export async function compileFor(renderer, target, scene, camera, within) {
  const was = renderer.getRenderTarget();
  renderer.setRenderTarget(target);
  const done = renderer.compileAsync(scene, camera, within);
  renderer.setRenderTarget(was);
  await done;
}
