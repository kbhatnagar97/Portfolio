// Apart from smooth.ts, so code that only asks this question never bundles the smooth scroll stack.
export const reducedMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
