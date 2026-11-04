// WCAG contrast helpers for the branding accent colour.

export function parseHex(hex: string): [number, number, number] | null {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return null;
  const n = parseInt(m[1]!, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function luminance([r, g, b]: [number, number, number]): number {
  const f = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}

export function contrast(a: string, b: string): number {
  const ca = parseHex(a);
  const cb = parseHex(b);
  if (!ca || !cb) return 1;
  const [l1, l2] = [luminance(ca), luminance(cb)].sort((x, y) => y - x) as [number, number];
  return (l1 + 0.05) / (l2 + 0.05);
}

/** Text colour (black or white) with the better contrast on the given fill. */
export function inkFor(fill: string): "#000000" | "#FFFFFF" {
  return contrast(fill, "#FFFFFF") >= contrast(fill, "#000000") ? "#FFFFFF" : "#000000";
}

/**
 * The accent is used as a button fill with black or white text on it, so it must reach
 * AA (4.5:1) with that text. It is also used for borders and badges on the page
 * background, so we require 3:1 (WCAG non-text contrast) against white or black.
 */
export function accentReport(fill: string) {
  const ink = inkFor(fill);
  const ratio = contrast(fill, ink);
  const onWhite = contrast(fill, "#FFFFFF");
  const onBlack = contrast(fill, "#000000");
  return { ink, ratio, onWhite, onBlack, passes: ratio >= 4.5 };
}
