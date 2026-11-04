// Browser-safe helpers for Male/Female award pairs.

/** Heading shown on the ballot: the award name when grouped, else the full title. */
export function categoryHeading(c: { title: string; awardGroup: string | null }): string {
  return c.awardGroup ?? c.title;
}

export function divisionLabel(d: string | null | undefined): "Male" | "Female" | null {
  return d === "male" ? "Male" : d === "female" ? "Female" : null;
}

/** Groups consecutive categories that share an award (ungrouped ones stand alone). */
export function groupByAward<T extends { awardGroup: string | null }>(items: T[]): { award: string | null; items: { item: T; index: number }[] }[] {
  const out: { award: string | null; items: { item: T; index: number }[] }[] = [];
  items.forEach((item, index) => {
    const last = out[out.length - 1];
    if (item.awardGroup && last && last.award === item.awardGroup) last.items.push({ item, index });
    else out.push({ award: item.awardGroup, items: [{ item, index }] });
  });
  return out;
}
