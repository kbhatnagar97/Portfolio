// A program is made for the kind of picture it paints into. Made for another kind, it is made again, at once and with the page waiting, the first time it is used.
//
// Writing the programs of a whole chapter in one go holds the page up, so each thing gets its own turn, and `breath` may let a picture be shown in between.
const NOTHING = () => {};

export async function compileFor(renderer, target, scene, camera, { within = scene, breath } = {}) {
  const things = [], ready = [], lights = within === scene ? NOTHING : (see) => scene.traverseVisible(see);
  scene.traverse((o) => { if (o.material) things.push(o); });
  for (const thing of things) {
    const was = renderer.getRenderTarget(), { mask } = camera.layers;
    renderer.setRenderTarget(target);
    camera.layers.enableAll();
    // one thing that looks to the renderer like a scene of its own
    ready.push(renderer.compileAsync({ traverse: (see) => see(thing), traverseVisible: lights }, camera, within));
    camera.layers.mask = mask;
    renderer.setRenderTarget(was);
    await breath?.();
  }
  await Promise.all(ready);
}
