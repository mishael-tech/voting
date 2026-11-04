import { count, eq, sql } from "drizzle-orm";
import { generateCode } from "../codes";
import { getDb, schema } from "../db";

/**
 * Creates a batch of unique codes. Idempotent per `requestId`: a retried request
 * tops up the same batch to `quantity` instead of creating a second one.
 */
export async function generateBatch(input: {
  electionId: string;
  label: string;
  quantity: number;
  requestId: string;
  adminId: string | null;
}): Promise<{ batchId: string; created: boolean }> {
  const db = getDb();
  return db.transaction(async (tx) => {
    const inserted = await tx
      .insert(schema.codeBatches)
      .values({
        electionId: input.electionId,
        label: input.label,
        quantity: input.quantity,
        requestId: input.requestId,
        createdBy: input.adminId,
      })
      .onConflictDoNothing({ target: schema.codeBatches.requestId })
      .returning({ id: schema.codeBatches.id });

    let batchId = inserted[0]?.id;
    let quantity = input.quantity;
    if (!batchId) {
      // Retry of an earlier request: lock that batch so two retries can't overfill it.
      const rows = (await tx.execute(sql`
        SELECT id, quantity FROM code_batches WHERE request_id = ${input.requestId} FOR UPDATE
      `)) as unknown as { id: string; quantity: number }[];
      if (!rows[0]) throw new Error("Batch not found");
      batchId = rows[0].id;
      quantity = rows[0].quantity;
    }

    const [election] = await tx
      .select()
      .from(schema.elections)
      .where(eq(schema.elections.id, input.electionId));
    if (!election) throw new Error("Election not found");

    for (let attempt = 0; attempt < 50; attempt++) {
      const [{ have } = { have: 0 }] = await tx
        .select({ have: count() })
        .from(schema.voterCodes)
        .where(eq(schema.voterCodes.batchId, batchId));
      const need = quantity - have;
      if (need <= 0) break;
      const fresh = new Set<string>();
      while (fresh.size < need) fresh.add(generateCode(election.codePrefix));
      await tx
        .insert(schema.voterCodes)
        .values([...fresh].map((code) => ({ electionId: input.electionId, batchId: batchId!, code })))
        .onConflictDoNothing({ target: [schema.voterCodes.electionId, schema.voterCodes.code] });
    }
    return { batchId, created: inserted.length > 0 };
  });
}
