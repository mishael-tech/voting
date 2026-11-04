"use server";

import { and, asc, eq, inArray } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { audit } from "../../audit";
import { getDb, schema } from "../../db";
import { batchSchema, uuid } from "../../validation";
import { generateBatch } from "../code-batches";
import { adminContext, codesBelong, errResult, okResult, type ActionResult } from "../context";

export async function generateBatchAction(input: {
  label: string;
  quantity: number;
  requestId: string;
}): Promise<ActionResult<{ batchId: string }>> {
  const ctx = await adminContext();
  if (!ctx.ok) return errResult(ctx.error);
  const parsed = batchSchema.safeParse(input);
  if (!parsed.success) return errResult(parsed.error.issues[0]?.message ?? "Invalid input.");
  const { batchId, created } = await generateBatch({
    electionId: ctx.election.id,
    adminId: ctx.me.id,
    ...parsed.data,
  });
  if (created) {
    await audit(ctx.me.id, "batch.generated", { batchId, label: parsed.data.label, quantity: parsed.data.quantity });
  }
  revalidatePath("/admin/vote", "layout");
  return okResult({ batchId });
}

/** Voids unused codes. Used codes can never be reset or voided. Irreversible. */
export async function voidCodesAction(ids: string[]): Promise<ActionResult<{ voided: number }>> {
  const ctx = await adminContext();
  if (!ctx.ok) return errResult(ctx.error);
  if (!z.array(uuid).min(1).max(5000).safeParse(ids).success) return errResult("Select at least one code.");
  if (!(await codesBelong(ids, ctx.election.id))) return errResult("Some codes were not found.");
  const rows = await getDb()
    .update(schema.voterCodes)
    .set({ status: "void" })
    .where(and(inArray(schema.voterCodes.id, ids), eq(schema.voterCodes.status, "unused")))
    .returning({ id: schema.voterCodes.id });
  await audit(ctx.me.id, "codes.voided", { count: rows.length, scope: "selected" });
  revalidatePath("/admin/vote", "layout");
  return okResult({ voided: rows.length });
}

export async function voidUnusedInBatchAction(batchId: string): Promise<ActionResult<{ voided: number }>> {
  const ctx = await adminContext();
  if (!ctx.ok) return errResult(ctx.error);
  if (!uuid.safeParse(batchId).success) return errResult("Invalid batch.");
  const rows = await getDb()
    .update(schema.voterCodes)
    .set({ status: "void" })
    .where(
      and(
        eq(schema.voterCodes.batchId, batchId),
        eq(schema.voterCodes.electionId, ctx.election.id),
        eq(schema.voterCodes.status, "unused"),
      ),
    )
    .returning({ id: schema.voterCodes.id });
  await audit(ctx.me.id, "codes.voided", { count: rows.length, scope: "batch", batchId });
  revalidatePath("/admin/vote", "layout");
  return okResult({ voided: rows.length });
}

/** Unused codes in a batch, for "Copy for WhatsApp". */
export async function batchCodesAction(batchId: string): Promise<ActionResult<{ codes: string[] }>> {
  const ctx = await adminContext();
  if (!ctx.ok) return errResult(ctx.error);
  if (!uuid.safeParse(batchId).success) return errResult("Invalid batch.");
  const rows = await getDb()
    .select({ code: schema.voterCodes.code })
    .from(schema.voterCodes)
    .where(
      and(
        eq(schema.voterCodes.batchId, batchId),
        eq(schema.voterCodes.electionId, ctx.election.id),
        eq(schema.voterCodes.status, "unused"),
      ),
    )
    .orderBy(asc(schema.voterCodes.createdAt), asc(schema.voterCodes.code));
  await audit(ctx.me.id, "codes.exported", { batchId, format: "whatsapp", count: rows.length });
  return okResult({ codes: rows.map((r) => r.code) });
}
