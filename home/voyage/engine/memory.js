// The graphics card's memory. All chapters at once are too much for a phone, so what a far one keeps there is given back.
// Nothing is lost by it: three sends a shape or a picture to the card again by itself the next time it is drawn.

// every shape and picture a scene has put on the card. What is painted by the page itself while it runs (render targets) cannot be sent again, so it stays
export function goodsOf(scene) {
  const goods = new Set(), keep = (v) => { if (v?.isTexture && !v.isRenderTargetTexture && !v.isVideoTexture) goods.add(v); };
  scene.traverse((o) => {
    if (o.geometry) goods.add(o.geometry);
    if (o.isInstancedMesh) goods.add(o);
    for (const m of [o.material, o.customDepthMaterial].flat()) {
      if (!m) continue;
      Object.values(m).forEach(keep);
      for (const u of Object.values(m.uniforms || {})) [u?.value].flat().forEach(keep);
    }
  });
  return goods;
}

export const giveBack = (goods, kept) => { for (const thing of goods) if (!kept.has(thing)) thing.dispose(); };

// about how many bytes it all takes, for the bench
export function weigh(goods) {
  let shapes = 0, pictures = 0;
  const lists = (g) => [...Object.values(g.attributes || {}), g.index, g.instanceMatrix, g.instanceColor].filter(Boolean);
  for (const thing of goods) {
    if (thing.isTexture) { const { width = 0, height = 0 } = thing.image || {}; pictures += width * height * 4 * (thing.generateMipmaps ? 4 / 3 : 1); } else shapes += lists(thing).reduce((sum, a) => sum + (a.array || a.data.array).byteLength, 0);
  }
  return { shapes, pictures };
}
