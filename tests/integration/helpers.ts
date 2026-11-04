import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { generateBatch } from "@/lib/admin/code-batches";
import { getDb, schema } from "@/lib/db";

export async function resetDb() {
  await getDb().execute(sql`
    TRUNCATE votes, ballots, voter_codes, code_batches, tie_resolutions, nominees, categories,
             elections, rate_limits, audit_log, images, admins RESTART IDENTITY CASCADE
  `);
}

/** Active election, open now, with `cats` categories × 3 nominees and `codes` codes. */
export async function makeElection(opts: { cats?: number; codes?: number; mode?: "code" | "link"; allowSkip?: boolean } = {}) {
  const db = getDb();
  const now = Date.now();
  const [election] = await db
    .insert(schema.elections)
    .values({
      slug: `test-${randomUUID()}`,
      title: "Test Awards",
      isActive: true,
      accessMode: opts.mode ?? "code",
      allowSkip: opts.allowSkip ?? true,
      opensAt: new Date(now - 3600_000),
      closesAt: new Date(now + 3600_000),
    })
    .returning();
  const categories: { id: string; nominees: string[] }[] = [];
  for (let i = 0; i < (opts.cats ?? 3); i++) {
    const [c] = await db.insert(schema.categories).values({ electionId: election!.id, title: `Cat ${i}`, sortOrder: i }).returning();
    const noms = await db
      .insert(schema.nominees)
      .values([0, 1, 2].map((j) => ({ categoryId: c!.id, name: `Nominee ${i}.${j}`, sortOrder: j })))
      .returning();
    categories.push({ id: c!.id, nominees: noms.map((n) => n.id) });
  }
  let codes: { id: string; code: string }[] = [];
  if (opts.codes) {
    await generateBatch({ electionId: election!.id, label: "Test", quantity: opts.codes, requestId: randomUUID(), adminId: null });
    codes = await db.select({ id: schema.voterCodes.id, code: schema.voterCodes.code }).from(schema.voterCodes);
  }
  return { election: election!, categories, codes };
}

export const picksFor = (cats: { id: string; nominees: string[] }[], which = 0) =>
  cats.map((c) => ({ categoryId: c.id, nomineeId: c.nominees[which]! }));
