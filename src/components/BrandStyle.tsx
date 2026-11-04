import { inkFor, parseHex } from "@/lib/color";

/** Injects the election's accent colour as CSS variables. */
export function BrandStyle({ accent }: { accent: string | null | undefined }) {
  if (!accent || !parseHex(accent)) return null;
  const css = `:root{--accent:${accent};--accent-ink:${inkFor(accent)}}`;
  return <style dangerouslySetInnerHTML={{ __html: css }} />;
}
