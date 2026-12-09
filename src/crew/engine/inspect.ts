// What the inspector chips print: values read from the live page when a gesture starts, never typed in.

const channels = (value: string) => {
  const n = (value.match(/[\d.]+/g) ?? []).map(Number);
  // color(srgb r g b) serialises channels from 0 to 1, rgb() from 0 to 255
  const scale = value.startsWith('color(') ? 255 : 1;
  return { rgb: [n[0] ?? 0, n[1] ?? 0, n[2] ?? 0].map((v) => v * scale), alpha: n[3] ?? 1 };
};

const luminance = (rgb: number[]) => {
  const [r, g, b] = rgb.map((v) => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

const backdrop = (el: Element) => {
  for (let node: Element | null = el; node; node = node.parentElement) {
    const bg = channels(getComputedStyle(node).backgroundColor);
    if (bg.alpha >= 0.5) return bg.rgb;
  }
  return channels(getComputedStyle(document.documentElement).backgroundColor).rgb;
};

// WCAG 2.2 contrast ratio of an element's text against the first solid background behind it
export const contrast = (el: Element) => {
  const a = luminance(channels(getComputedStyle(el).color).rgb);
  const b = luminance(backdrop(el));
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
};

export const grade = (ratio: number) => `contrast ${ratio.toFixed(2)}:1 ${ratio >= 7 ? 'AAA' : ratio >= 4.5 ? 'AA' : 'below AA'}`;

export const fontOf = (el: Element) => {
  const s = getComputedStyle(el);
  const size = parseFloat(s.fontSize);
  const leading = parseFloat(s.lineHeight) / size;
  const family = s.fontFamily.split(',')[0].replace(/["']/g, '').trim();
  return `font ${s.fontWeight} ${Math.round(size)}px${leading ? `/${+leading.toFixed(2)}` : ''} ${family}`;
};

export const radiusOf = (el: Element) => parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0;

const KEYWORDS: Record<string, string> = {
  ease: '0.25, 0.1, 0.25, 1',
  linear: '0, 0, 1, 1',
  'ease-in': '0.42, 0, 1, 1',
  'ease-out': '0, 0, 0.58, 1',
  'ease-in-out': '0.42, 0, 0.58, 1',
};

// the first transition curve on the element, as four control numbers
export const curveOf = (el: Element) => {
  const first = getComputedStyle(el).transitionTimingFunction.split(/,\s*(?![^()]*\))/)[0]?.trim() ?? 'ease';
  const points = first.match(/cubic-bezier\(([^)]+)\)/)?.[1] ?? KEYWORDS[first] ?? KEYWORDS.ease;
  return points.split(',').map((n) => +n);
};

// a design token the renderer named on the element, with the value the stylesheet gives it right now
export const tokenOf = (el: HTMLElement) => {
  const name = el.dataset.tok;
  return name ? { name, value: getComputedStyle(el).getPropertyValue(name).trim().toUpperCase() } : null;
};
