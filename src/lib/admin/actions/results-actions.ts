"use server";

import { revalidatePath } from "next/cache";
import { audit } from "../../audit";
import { getDb, schema } from "../../db";
import { resultsUnlocked } from "../../election";
import { getResults } from "../../results";
import { tieSchema } from "../../validation";
import { adminContext, errResult, okResult, type ActionResult } from "../context";

export async function resolveTieAction(input: {
  categoryId: string;
  winnerNomineeId: string;
  note: string;
}): Promise<ActionResult> {
  const ctx = await adminContext();
  if (!ctx.ok) return errResult(ctx.error);
  if (!resultsUnlocked(ctx.election)) return errResult("Results are locked until voting closes.");
  const parsed = tieSchema.safeParse(input);
  if (!parsed.success) return errResult(parsed.error.issues[0]?.message ?? "Add a note explaining the decision.");
  const result = (await getResults(ctx.election.id)).find((r) => r.categoryId === parsed.data.categoryId);
  if (!result?.isTie) return errResult("This category has no tie.");
  if (!result.tiedIds.includes(parsed.data.winnerNomineeId)) return errResult("Pick one of the tied nominees.");
  await getDb()
    .insert(schema.tieResolutions)
    .values({ ...parsed.data, resolvedBy: ctx.me.id })
    .onConflictDoUpdate({
      target: schema.tieResolutions.categoryId,
      set: {
        winnerNomineeId: parsed.data.winnerNomineeId,
        note: parsed.data.note,
        resolvedBy: ctx.me.id,
        resolvedAt: new Date(),
      },
    });
  await audit(ctx.me.id, "tie.resolved", parsed.data);
  revalidatePath("/admin/vote", "layout");
  return okResult(undefined, "Tie resolved.");
}
