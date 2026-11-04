import { asc, eq, sql } from "drizzle-orm";
import { getDb, schema } from "./db";
import { computeCategoryResult, type CategoryResult } from "./tally";

export async function getResults(electionId: string): Promise<CategoryResult[]> {
  const db = getDb();
  const cats = await db
    .select()
    .from(schema.categories)
    .where(eq(schema.categories.electionId, electionId))
    .orderBy(asc(schema.categories.sortOrder));
  const rows = (await db.execute(sql`
    SELECT n.id, n.category_id, n.name, n.photo_url, n.sort_order, count(v.id)::int AS votes
      FROM nominees n
      JOIN categories c ON c.id = n.category_id AND c.election_id = ${electionId}
      LEFT JOIN votes v ON v.nominee_id = n.id AND v.category_id = n.category_id
     GROUP BY n.id
     ORDER BY n.sort_order
  `)) as unknown as {
    id: string;
    category_id: string;
    name: string;
    photo_url: string | null;
    votes: number;
  }[];
  const ties = await db
    .select({
      categoryId: schema.tieResolutions.categoryId,
      winnerNomineeId: schema.tieResolutions.winnerNomineeId,
      note: schema.tieResolutions.note,
    })
    .from(schema.tieResolutions)
    .innerJoin(schema.categories, eq(schema.categories.id, schema.tieResolutions.categoryId))
    .where(eq(schema.categories.electionId, electionId));
  const tieBy = new Map(ties.map((t) => [t.categoryId, t]));
  return cats.map((c) =>
    computeCategoryResult(
      c,
      rows
        .filter((r) => r.category_id === c.id)
        .map((r) => ({ id: r.id, name: r.name, photoUrl: r.photo_url, votes: r.votes })),
      tieBy.get(c.id) ?? null,
    ),
  );
}

export type Turnout = {
  ballots: number;
  codesIssued: number;
  codesUsed: number;
  codesVoid: number;
  series: { t: string; total: number }[];
};

/** Turnout only. Safe to show while voting is open (no tallies). */
export async function getTurnout(electionId: string): Promise<Turnout> {
  const db = getDb();
  const [codes] = (await db.execute(sql`
    SELECT count(*) FILTER (WHERE status <> 'void')::int AS issued,
           count(*) FILTER (WHERE status = 'used')::int AS used,
           count(*) FILTER (WHERE status = 'void')::int AS void
      FROM voter_codes WHERE election_id = ${electionId}
  `)) as unknown as { issued: number; used: number; void: number }[];
  const buckets = (await db.execute(sql`
    SELECT date_bin('15 minutes', submitted_at, TIMESTAMPTZ '2000-01-01') AS t, count(*)::int AS n
      FROM ballots WHERE election_id = ${electionId}
     GROUP BY 1 ORDER BY 1
  `)) as unknown as { t: Date | string; n: number }[];
  let total = 0;
  const series = buckets.map((b) => {
    total += b.n;
    return { t: new Date(b.t).toISOString(), total };
  });
  return {
    ballots: total,
    codesIssued: codes?.issued ?? 0,
    codesUsed: codes?.used ?? 0,
    codesVoid: codes?.void ?? 0,
    series,
  };
}

export function resultsCsv(results: CategoryResult[]): string {
  const esc = (s: string | number) => {
    const v = String(s);
    return /[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
  };
  const lines = [["Category", "Rank", "Nominee", "Votes", "Percent", "Winner", "Note"].join(",")];
  for (const r of results) {
    for (const n of r.ranked) {
      lines.push(
        [
          esc(r.title),
          n.rank,
          esc(n.name),
          n.votes,
          n.pct.toFixed(1),
          n.id === r.winnerId ? "WINNER" : r.isTie && r.tiedIds.includes(n.id) && !r.winnerId ? "TIE" : "",
          esc(n.id === r.winnerId && r.resolution ? `Tie resolved: ${r.resolution.note}` : ""),
        ].join(","),
      );
    }
  }
  return lines.join("\n") + "\n";
}

export async function codeStats(electionId: string) {
  return (await getDb().execute(sql`
    SELECT b.id, b.label, b.created_at,
           count(c.id)::int AS total,
           count(c.id) FILTER (WHERE c.status = 'unused')::int AS unused,
           count(c.id) FILTER (WHERE c.status = 'used')::int AS used,
           count(c.id) FILTER (WHERE c.status = 'void')::int AS void
      FROM code_batches b LEFT JOIN voter_codes c ON c.batch_id = b.id
     WHERE b.election_id = ${electionId}
     GROUP BY b.id ORDER BY b.created_at DESC
  `)) as unknown as {
    id: string;
    label: string;
    created_at: Date;
    total: number;
    unused: number;
    used: number;
    void: number;
  }[];
}

