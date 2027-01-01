// Memory. All stops at once are too much for a phone: its browser ends a page that takes too much, and starts it again from the top.
// So a stop far away gives back what it holds on the graphics card, and has it all again before anyone gets there.
// A shape is sent again by three itself the next time it is drawn. Anything else says for itself how it goes and comes back:
//   userData.again: brings back what the card will ask for, such as a file that has to be unpacked. May take a while, and does nothing if it is still there
//   userData.drop: lets go of more than the card's copy
// Pictures painted on a canvas need neither (see lib/painted.js).
// A thing in the scene, or its material, may keep more than can be seen on it: a scene of its own, what it paints into, a picture only its shader knows of. Those stand in its userData.holds.

export function goodsOf(scene) {
  const goods = new Set();
  // what the card paints itself can only go if it can be painted again. How deep the picture is belongs to all stops
  const keep = (v) => { if (v?.isTexture && !v.isDepthTexture && (!v.isRenderTargetTexture || v.userData.again)) goods.add(v); };
  const holds = ({ userData: { holds: list = [] } }) => { for (const held of list) if (held.isScene) gather(held); else if (held.isTexture) keep(held); else goods.add(held); };
  const gather = (from) => {
    if (from.userData.room) goods.add(from.userData.room);
    from.traverse((o) => {
      if (o.geometry) goods.add(o.geometry);
      if (o.isInstancedMesh || o.shadow) goods.add(o);
      for (const m of [o.material, o.customDepthMaterial].flat()) {
        if (!m) continue;
        Object.values(m).forEach(keep);
        holds(m);
        if (m.uniforms) for (const { value } of Object.values(m.uniforms)) [value].flat().forEach(keep);
      }
      holds(o);
    });
  };
  gather(scene);
  return goods;
}

const drop = (thing) => (thing.userData?.drop ? thing.userData.drop() : thing.dispose());
export const giveBack = (goods, kept) => { for (const thing of goods) if (!kept.has(thing)) drop(thing); };
