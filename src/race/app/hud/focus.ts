/** Hands keyboard focus back to the lap without scrolling the page under it. */
export const focusLap = () => document.getElementById('race')?.focus({ preventScroll: true });
