// How the one camera looks at the world on a screen of any shape. Without three.js, because the loading screen needs it before anything else is there.
const ROOMY = 820; // a phone this high, in pixels, has room for the picture and the words under it. On a shorter one the picture steps back

export const isTall = (W, H) => W / H < 0.82;
// how much wider the lens opens than a chapter asks for, so narrow screens see it all
export const widerOn = (W, H) => (isTall(W, H) ? Math.max(1, (0.86 * H) / W) * Math.min(1.25, Math.max(1, ROOMY / H)) : Math.max(1, (1.45 * H) / W));
// half the height of the picture at a distance of one, for a moment of a chapter's camera
export const tanOf = ({ fov, tallFov = 1 }, W, H) => Math.tan((fov * Math.PI) / 360) * widerOn(W, H) * (isTall(W, H) ? tallFov : 1);
