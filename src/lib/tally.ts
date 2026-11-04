// Pure tally logic: ranking, percentages and tie detection.

export type NomineeCount = { id: string; name: string; photoUrl: string | null; votes: number };

export type CategoryResult = {
  categoryId: string;
  title: string;
  totalVotes: number;
  ranked: (NomineeCount & { pct: number; rank: number })[];
  /** Nominees sharing the top count (only when the top count is above zero). */
  tiedIds: string[];
  isTie: boolean;
  /** Winner after applying a tie resolution, or null if no votes / unresolved tie. */
  winnerId: string | null;
  resolution: { winnerNomineeId: string; note: string } | null;
};

export function computeCategoryResult(
  category: { id: string; title: string },
  counts: NomineeCount[],
  resolution: { winnerNomineeId: string; note: string } | null = null,
): CategoryResult {
  const total = counts.reduce((s, c) => s + c.votes, 0);
  const sorted = [...counts].sort((a, b) => b.votes - a.votes || a.name.localeCompare(b.name));
  let rank = 0;
  let prev = -1;
  const ranked = sorted.map((c, i) => {
    if (c.votes !== prev) {
      rank = i + 1;
      prev = c.votes;
    }
    return { ...c, pct: total ? (c.votes / total) * 100 : 0, rank };
  });
  const top = sorted[0]?.votes ?? 0;
  const tiedIds = top > 0 ? sorted.filter((c) => c.votes === top).map((c) => c.id) : [];
  const isTie = tiedIds.length > 1;
  const validResolution = resolution && tiedIds.includes(resolution.winnerNomineeId) ? resolution : null;
  let winnerId: string | null = null;
  if (top > 0) winnerId = isTie ? (validResolution?.winnerNomineeId ?? null) : tiedIds[0]!;
  return {
    categoryId: category.id,
    title: category.title,
    totalVotes: total,
    ranked,
    tiedIds,
    isTie,
    winnerId,
    resolution: isTie ? validResolution : null,
  };
}
