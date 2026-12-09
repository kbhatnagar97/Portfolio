// {name} placeholders in the copy, filled the same way at build time (render.ts) and while racing; a name without a
// value stays visible as written, so a missing value shows in review instead of vanishing.
export const fill = (template: string, values: Readonly<Record<string, string | number>>): string =>
  template.replace(/\{(\w+)\}/g, (match, name: string) => (Object.hasOwn(values, name) ? String(values[name]) : match));
