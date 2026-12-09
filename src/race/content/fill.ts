// {name} placeholders in the copy, filled the same way at build time (render.ts) and while driving. A name without a
// value stays visible as written, and checkContent() fails on any template it cannot fill.
export const fill = (template: string, values: Readonly<Record<string, string | number>>): string =>
  template.replace(/\{(\w+)\}/g, (match, name: string) => (Object.hasOwn(values, name) ? String(values[name]) : match));
